import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Control de procesos y combinaciones de teclas (v0.9.0).
// SOLO agente local: en modo público todo esto responde 403, porque el
// servidor de Coolify no es la PC del dueño. Nada de shell arbitraria ni
// entrada libre del panel:
// - Procesos: pid + acción cerrada, confirmación explícita y allowlist
//   de nombres exactos que el dueño pone en data/config.json
//   (processControl.allowNames). Comandos fijos por SO, sin shell.
// - Teclas: combos definidos por el dueño en config.keyCombos, teclas
//   validadas contra un conjunto cerrado y mapeadas a comandos fijos
//   (xdotool / osascript / PowerShell SendKeys). El panel solo manda el
//   id del combo.

export const PROCESS_ACTIONS = ['terminate', 'kill', 'suspend', 'resume',
  'priority-high', 'priority-normal', 'priority-low'];

const MODIFIERS = ['ctrl', 'alt', 'shift', 'meta'];
const NAMED_KEYS = [
  'enter', 'esc', 'tab', 'space', 'backspace', 'delete', 'insert',
  'home', 'end', 'pageup', 'pagedown', 'up', 'down', 'left', 'right',
  'minus', 'equal', 'comma', 'period', 'slash', 'backslash',
  'semicolon', 'apostrophe', 'bracketleft', 'bracketright', 'grave',
];
export const ALLOWED_KEYS = new Set([
  ...MODIFIERS, ...NAMED_KEYS,
  ...'abcdefghijklmnopqrstuvwxyz'.split(''),
  ...'0123456789'.split(''),
  ...Array.from({ length: 12 }, (_, i) => `f${i + 1}`),
]);
const KEY_ALIASES = {
  control: 'ctrl', cmd: 'meta', command: 'meta', win: 'meta',
  windows: 'meta', super: 'meta', option: 'alt',
  escape: 'esc', return: 'enter', ' ': 'space', spacebar: 'space',
  del: 'delete', ins: 'insert', pgup: 'pageup', pgdn: 'pagedown',
  arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right',
  '-': 'minus', '=': 'equal', ',': 'comma', '.': 'period', '/': 'slash',
  '\\': 'backslash', ';': 'semicolon', "'": 'apostrophe',
  '[': 'bracketleft', ']': 'bracketright', '`': 'grave',
};

export function normalizeKey(raw) {
  if (typeof raw !== 'string') return null;
  const key = KEY_ALIASES[raw.toLowerCase()] || raw.toLowerCase();
  return ALLOWED_KEYS.has(key) ? key : null;
}

// Valida una combinación: 1-5 teclas, modificadores sin repetir y al
// menos una tecla que no sea modificador.
export function validateKeys(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 5) {
    return { ok: false, error: 'keys debe ser un array de 1 a 5 teclas.' };
  }
  const keys = raw.map(normalizeKey);
  if (keys.some((k) => !k)) {
    return { ok: false, error: `Tecla no permitida: ${raw[keys.indexOf(null)]}` };
  }
  if (new Set(keys).size !== keys.length) {
    return { ok: false, error: 'Teclas repetidas en la combinación.' };
  }
  if (!keys.some((k) => !MODIFIERS.includes(k))) {
    return { ok: false, error: 'La combinación necesita una tecla además de los modificadores.' };
  }
  return { ok: true, keys };
}

// Combos válidos de la config del dueño; los inválidos se descartan.
export function sanitizeKeyCombos(config) {
  const out = [];
  const seen = new Set();
  for (const combo of Array.isArray(config?.keyCombos) ? config.keyCombos : []) {
    const id = typeof combo?.id === 'string' ? combo.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,60}$/.test(id) || seen.has(id)) continue;
    const { ok, keys } = validateKeys(combo.keys);
    if (!ok) continue;
    seen.add(id);
    out.push({
      id,
      label: String(combo.label || id).slice(0, 80),
      keys,
    });
  }
  return out;
}

export function processAllowNames(config) {
  const names = config?.processControl?.allowNames;
  if (!Array.isArray(names)) return [];
  return [...new Set(names
    .filter((n) => typeof n === 'string' && n.trim())
    .map((n) => n.trim().slice(0, 120)))];
}

export function controlView(config, { local = false } = {}) {
  return {
    combos: sanitizeKeyCombos(config),
    processControl: { enabled: Boolean(local), allowNames: processAllowNames(config) },
  };
}

// Ejecutor por defecto: execFile sin shell, timeout corto.
export function defaultExec(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 5000, windowsHide: true }, (err, stdout) => {
      if (!err) return resolve({ ok: true, stdout: String(stdout || '') });
      resolve({
        ok: false, code: err.code ?? null,
        error: String(err.message || err).split('\n')[0],
      });
    });
  });
}

const normalizeProcName = (name) => String(name || '')
  .trim().split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');

// Nombre del proceso por pid, según el SO. null si no existe/no se sabe.
export async function processNameFor(pid, { platform = process.platform, execImpl = defaultExec } = {}) {
  if (platform === 'linux') {
    try {
      const comm = readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
      if (comm) return comm;
    } catch { /* puede no existir: se prueba ps */ }
  }
  if (platform === 'win32') {
    const r = await execImpl('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']);
    const m = r.ok && r.stdout.match(/^"([^"]+)","(\d+)"/m);
    return m && Number(m[2]) === pid ? m[1] : null;
  }
  const r = await execImpl('ps', ['-p', String(pid), '-o', 'comm=']);
  const name = r.ok ? r.stdout.trim().split('\n')[0].trim() : '';
  return name || null;
}

const fail = (status, error) => ({ ok: false, status, error });

// Terminar/matar/suspender/reanudar un proceso de la allowlist.
export async function controlProcess(body = {}, {
  local = false, config = {}, platform = process.platform,
  execImpl = defaultExec, nameResolver = null, ownPid = process.pid,
} = {}) {
  if (!local) {
    return fail(403, 'El control de procesos solo funciona en el agente local, no en el servidor público.');
  }
  const { pid, action, confirm } = body || {};
  if (confirm !== true) return fail(400, 'Falta confirm: true para controlar un proceso.');
  if (!PROCESS_ACTIONS.includes(action)) {
    return fail(400, `action debe ser una de: ${PROCESS_ACTIONS.join(', ')}.`);
  }
  if (!Number.isInteger(pid) || pid <= 1) {
    return fail(400, 'pid inválido: debe ser un entero mayor que 1.');
  }
  if (pid === ownPid) return fail(403, 'No se puede controlar el propio agente Deck KNJ.');
  const name = nameResolver
    ? await nameResolver(pid)
    : await processNameFor(pid, { platform, execImpl });
  if (!name) return fail(404, `No existe un proceso con pid ${pid} (o ya terminó).`);
  const allow = processAllowNames(config).map(normalizeProcName);
  if (!allow.includes(normalizeProcName(name))) {
    return fail(403,
      `«${name}» no está en la allowlist. Agregalo a processControl.allowNames en data/config.json del agente local.`);
  }
  let cmd; let args;
  if (action.startsWith('priority-')) {
    // Prioridad (v0.20.0): nice en Linux/macOS, PriorityClass en Windows.
    const level = action.slice('priority-'.length);
    if (platform === 'win32') {
      const cls = { high: 'High', normal: 'Normal', low: 'BelowNormal' }[level];
      cmd = 'powershell.exe';
      args = ['-NoProfile', '-NonInteractive', '-Command',
        `(Get-Process -Id ${pid}).PriorityClass = '${cls}'`];
    } else if (platform === 'linux' || platform === 'darwin') {
      const nice = { high: '-5', normal: '0', low: '10' }[level];
      cmd = 'renice';
      args = ['-n', nice, '-p', String(pid)];
    } else {
      return fail(501, `Prioridad no soportada en ${platform}.`);
    }
  } else if (platform === 'win32') {
    if (action === 'suspend' || action === 'resume') {
      return fail(501, 'Suspender/reanudar procesos no está disponible en Windows sin herramientas extra.');
    }
    cmd = 'taskkill';
    args = action === 'kill' ? ['/PID', String(pid), '/F'] : ['/PID', String(pid)];
  } else if (platform === 'linux' || platform === 'darwin') {
    const signal = { terminate: '-TERM', kill: '-KILL', suspend: '-STOP', resume: '-CONT' }[action];
    cmd = 'kill';
    args = [signal, String(pid)];
  } else {
    return fail(501, `Control de procesos no soportado en ${platform}.`);
  }
  const r = await execImpl(cmd, args);
  if (!r.ok) return fail(400, `No se pudo (${cmd}): ${r.error || 'error desconocido'}`);
  return { ok: true, status: 200, pid, name, action };
}

// --- Combinaciones de teclas: mapeos cerrados por SO ---

const XDOTOOL_KEYS = {
  ctrl: 'ctrl', alt: 'alt', shift: 'shift', meta: 'super',
  enter: 'Return', esc: 'Escape', tab: 'Tab', space: 'space',
  backspace: 'BackSpace', delete: 'Delete', insert: 'Insert',
  home: 'Home', end: 'End', pageup: 'Prior', pagedown: 'Next',
  up: 'Up', down: 'Down', left: 'Left', right: 'Right',
  minus: 'minus', equal: 'equal', comma: 'comma', period: 'period',
  slash: 'slash', backslash: 'backslash', semicolon: 'semicolon',
  apostrophe: 'apostrophe', bracketleft: 'bracketleft',
  bracketright: 'bracketright', grave: 'grave',
};
const MAC_KEY_CODES = {
  enter: 36, esc: 53, tab: 48, space: 49, backspace: 51, delete: 117,
  insert: 114, home: 115, end: 119, pageup: 116, pagedown: 121,
  left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100,
  f9: 101, f10: 109, f11: 103, f12: 111,
};
const MAC_MODIFIERS = {
  ctrl: 'control down', alt: 'option down', shift: 'shift down', meta: 'command down',
};
const KEY_CHARS = {
  minus: '-', equal: '=', comma: ',', period: '.', slash: '/',
  backslash: '\\', semicolon: ';', apostrophe: "'", bracketleft: '[',
  bracketright: ']', grave: '`', space: ' ',
};
const SENDKEYS_KEYS = {
  enter: '{ENTER}', esc: '{ESC}', tab: '{TAB}', space: ' ',
  backspace: '{BACKSPACE}', delete: '{DELETE}', insert: '{INSERT}',
  home: '{HOME}', end: '{END}', pageup: '{PGUP}', pagedown: '{PGDN}',
  up: '{UP}', down: '{DOWN}', left: '{LEFT}', right: '{RIGHT}',
  // Caracteres con significado propio en SendKeys van entre llaves.
  minus: '-', equal: '=', comma: ',', period: '.', slash: '/',
  backslash: '\\', semicolon: ';', apostrophe: "'",
  bracketleft: '{[}', bracketright: '{]}', grave: '`',
};

// Arma el comando fijo para una combinación ya validada.
// Devuelve {cmd, args} o {error} si el SO no puede esa combinación.
export function keysCommand(keys, platform = process.platform) {
  const modifiers = keys.filter((k) => MODIFIERS.includes(k));
  const main = keys.filter((k) => !MODIFIERS.includes(k));
  if (platform === 'linux') {
    const mapped = keys.map((k) => XDOTOOL_KEYS[k]
      || (/^f\d+$/.test(k) ? k.toUpperCase() : k));
    return { cmd: 'xdotool', args: ['key', '--clearmodifiers', mapped.join('+')] };
  }
  if (platform === 'darwin') {
    const using = modifiers.length
      ? ` using {${modifiers.map((m) => MAC_MODIFIERS[m]).join(', ')}}` : '';
    const parts = main.map((k) => {
      if (MAC_KEY_CODES[k] !== undefined) return `key code ${MAC_KEY_CODES[k]}${using}`;
      const ch = (KEY_CHARS[k] || k).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `keystroke "${ch}"${using}`;
    });
    return { cmd: 'osascript', args: ['-e',
      `tell application "System Events" to ${parts.join('\n')}`] };
  }
  if (platform === 'win32') {
    if (modifiers.includes('meta')) {
      return { error: 'La tecla Windows (meta) no se puede enviar con SendKeys en Windows.' };
    }
    const prefix = modifiers.map((m) => ({ ctrl: '^', alt: '%', shift: '+' }[m])).join('');
    const body = main.map((k) => SENDKEYS_KEYS[k]
      || (/^f\d+$/.test(k) ? `{${k.toUpperCase()}}` : k)).join('');
    const send = `${prefix}${body}`.replace(/'/g, "''");
    return { cmd: 'powershell', args: ['-NoProfile', '-Command',
      `Add-Type -AssemblyName System.Windows.Forms; `
      + `[System.Windows.Forms.SendKeys]::SendWait('${send}')`] };
  }
  return { error: `Combinaciones de teclas no soportadas en ${platform}.` };
}

export async function sendKeyCombo(body = {}, {
  local = false, config = {}, platform = process.platform, execImpl = defaultExec,
} = {}) {
  if (!local) {
    return fail(403, 'Las combinaciones de teclas solo funcionan en el agente local, no en el servidor público.');
  }
  const comboId = typeof body?.comboId === 'string' ? body.comboId : '';
  const combo = sanitizeKeyCombos(config).find((c) => c.id === comboId);
  if (!combo) {
    return fail(404, 'Combinación desconocida. Definila en keyCombos de data/config.json del agente local.');
  }
  const command = keysCommand(combo.keys, platform);
  if (command.error) return fail(501, command.error);
  const r = await execImpl(command.cmd, command.args);
  if (!r.ok) {
    const missing = r.code === 'ENOENT'
      ? `Falta la herramienta ${command.cmd} en esta PC.` : null;
    return fail(400, missing || `No se pudo enviar la combinación (${command.cmd}): ${r.error || 'error desconocido'}`);
  }
  return { ok: true, status: 200, comboId: combo.id, label: combo.label, keys: combo.keys };
}
