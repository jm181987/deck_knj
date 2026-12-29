// Control de la PC (v0.27.0): finalizar procesos, abrir programas y
// desinstalar programas desde el panel, SOLO agente local.
//
// Jorge: «debo poder finalizar procesos, desinstalar programas, abrir
// programas». Reglas duras:
// - El panel nunca manda comandos: manda pid+nombre (se re-verifica
//   contra la lista real) o el id de un programa del catálogo que el
//   propio agente leyó del SO (registro/.desktop/.app). El comando sale
//   siempre de datos del sistema, parseado y ejecutado sin shell.
// - Confirmación explícita en el panel para todo; desinstalar exige
//   tipear el nombre exacto. Nada de esto se expone a automatización
//   ni a la IA: solo endpoints del panel con nivel «control».
// - Procesos críticos del SO y el propio agente están protegidos.
// - Desinstalar nunca es silencioso salvo que el usuario lo elija y el
//   programa declare cómo (QuietUninstallString / msiexec /qn /
//   flatpak --noninteractive).

import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  existsSync, readdirSync, readFileSync, renameSync, statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';

// Rutas según la plataforma DESTINO, no el SO donde corre el agente:
// un test en Windows que simula macOS/Linux debe producir rutas POSIX
// (y viceversa). path.join a secas usa el separador del host.
const pathFor = (platform) => (platform === 'win32' ? win32 : posix);
import { elevationHint, systemSection } from './pc-access.js';

const clip = (v, n) => (v == null ? null : String(v).slice(0, n));
const normName = (v) => String(v || '').trim().toLowerCase()
  .replace(/\.(exe|app)$/i, '').replace(/^\[|\]$/g, '');

// ------------------------------------------------------------- procesos --

// Procesos que nunca se finalizan desde el panel (por nombre normalizado).
export const CRITICAL_PROCESSES = {
  win32: new Set(['system', 'registry', 'smss', 'csrss', 'wininit',
    'winlogon', 'services', 'lsass', 'lsm', 'svchost', 'dwm', 'fontdrvhost',
    'sihost', 'ctfmon', 'conhost', 'dllhost', 'wmiprvse', 'spoolsv',
    'searchindexer', 'securityhealthservice', 'msmpeng', 'nissrv',
    'audiodg', 'wudfhost', 'dashost', 'brokerlogin', 'runtimebroker',
    'taskhostw', 'smartscreen', 'mpdefendercoreservice']),
  linux: new Set(['systemd', 'init', 'kthreadd', 'kworker', 'ksoftirqd',
    'migration', 'rcu_sched', 'watchdog', 'systemd-journald',
    'systemd-udevd', 'dbus-daemon', 'networkmanager', 'sshd', 'cron',
    'rsyslogd', 'polkitd', 'accounts-daemon', 'udisksd', 'upowerd']),
  darwin: new Set(['kernel_task', 'launchd', 'windowserver', 'loginwindow',
    'syslogd', 'configd', 'powerd', 'mds', 'mds_stores', 'coreaudiod',
    'opendirectoryd', 'securityd', 'distnoted', 'cfprefsd', 'logd',
    'notifyd', 'usereventagent', 'diskarbitrationd', 'fseventsd']),
};

export function isCriticalProcess(name, platform = process.platform) {
  const set = CRITICAL_PROCESSES[platform] || CRITICAL_PROCESSES.linux;
  const n = normName(name);
  if (set.has(n)) return true;
  // Hilos del kernel en Linux: [kworker/0:1H] y familia.
  if (platform === 'linux' && /^(kworker|ksoftirqd|migration|rcu|watchdog|cpuhp|idle_inject|kdevtmpfs|netns|khungtaskd|oom_reaper|writeback|kcompactd|ksmd|khugepaged|kintegrityd|kblockd|blkcg_punt_bio|tpm_dev_wq|ata_sff|md|edac-poller|devfreq_wq|kvm-)/.test(n)) return true;
  return false;
}

// Descendientes de un pid según la lista (ppid), para matar el árbol.
export function processDescendants(items, pid) {
  const byParent = new Map();
  for (const p of items || []) {
    if (!byParent.has(p.ppid)) byParent.set(p.ppid, []);
    byParent.get(p.ppid).push(p.pid);
  }
  const out = [];
  const queue = [...(byParent.get(pid) || [])];
  const seen = new Set(queue);
  while (queue.length) {
    const cur = queue.shift();
    out.push(cur);
    for (const child of byParent.get(cur) || []) {
      if (!seen.has(child)) { seen.add(child); queue.push(child); }
    }
  }
  return out;
}

function defaultExec(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, {
      timeout: opts.timeout ?? 15000,
      maxBuffer: opts.maxBuffer ?? 4 * 1024 * 1024,
      windowsHide: true,
      ...(opts.env ? { env: { ...process.env, ...opts.env } } : {}),
    }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, stdout: String(stdout || ''),
          error: String(stderr || err.message || err).trim().split('\n')[0],
          code: err.code ?? null });
      } else resolve({ ok: true, stdout: String(stdout || '') });
    });
  });
}
const run = async (execImpl, cmd, args, opts) => {
  try {
    const r = await execImpl(cmd, args, opts);
    if (r && typeof r === 'object' && ('stdout' in r || 'ok' in r || 'error' in r)) {
      return { ok: r.ok !== false, stdout: r.stdout || '',
        error: r.error || null, code: r.code ?? null };
    }
    return { ok: true, stdout: String(r ?? '') };
  } catch (e) {
    return { ok: false, stdout: '', error: String(e?.message || e), code: e?.code ?? null };
  }
};

const denied = (status, code, error, hint = null) =>
  ({ ok: false, status, code, error, ...(hint ? { hint } : {}) });

// Finaliza un proceso. body: { pid, name, confirm:true, tree?, force? }
// Re-lee la lista real: el pid tiene que existir y el nombre coincidir
// (si el pid se recicló, no se mata a otro). Sin confirmación: 400.
export async function killProcess(body, {
  platform = process.platform, execImpl = defaultExec,
  selfPid = process.pid, processItems = null, timeoutMs = 15000,
} = {}) {
  const pid = Number(body?.pid);
  const name = String(body?.name || '').trim();
  if (body?.confirm !== true) {
    return denied(400, 'confirmacion-requerida',
      'Finalizar un proceso exige confirmación explícita en el panel.');
  }
  if (!Number.isInteger(pid) || pid <= 0 || !name) {
    return denied(400, 'datos-invalidos', 'Faltan pid y nombre del proceso.');
  }
  if (pid === selfPid) {
    return denied(403, 'proceso-protegido',
      'Ese es el propio agente de Deck KNJ: no se finaliza desde el panel.');
  }
  if ((platform === 'win32' && pid <= 4) || (platform !== 'win32' && pid === 1)) {
    return denied(403, 'proceso-protegido',
      `El PID ${pid} es del sistema y está protegido.`);
  }
  if (isCriticalProcess(name, platform)) {
    return denied(403, 'proceso-protegido',
      `«${name}» es un proceso crítico del sistema y está protegido.`);
  }
  let items = processItems;
  if (!items) {
    const section = await systemSection('processes',
      { platform, execImpl, timeoutMs });
    if (!section.ok) {
      return denied(502, 'sin-lista',
        `No pude verificar el proceso antes de finalizarlo: ${section.error || 'sin datos'}`);
    }
    items = section.items || [];
  }
  const target = items.find((p) => Number(p.pid) === pid);
  if (!target) {
    return denied(404, 'proceso-no-existe',
      `El proceso ${name} (PID ${pid}) ya no existe. Actualizá la lista.`);
  }
  if (normName(target.name) !== normName(name)) {
    return denied(409, 'proceso-cambio',
      `El PID ${pid} ahora es «${target.name}», no «${name}»: no se finalizó nada. Actualizá la lista.`);
  }
  if (isCriticalProcess(target.name, platform)) {
    return denied(403, 'proceso-protegido',
      `«${target.name}» es un proceso crítico del sistema y está protegido.`);
  }
  const tree = body.tree === true;
  const force = body.force !== false; // por defecto forzado tras confirmar
  const descendants = tree ? processDescendants(items, pid) : [];
  // Nunca arrastrar al agente ni a críticos dentro del árbol.
  const safeDescendants = descendants.filter((d) => {
    if (d === selfPid) return false;
    const item = items.find((p) => Number(p.pid) === d);
    return item && !isCriticalProcess(item.name, platform);
  });

  if (platform === 'win32') {
    const args = ['/PID', String(pid)];
    if (tree) args.push('/T');
    if (force) args.push('/F');
    const r = await run(execImpl, 'taskkill', args, { timeout: timeoutMs });
    if (!r.ok) {
      const deniedByOs = /access is denied|acceso denegado/i.test(r.error || '');
      return denied(deniedByOs ? 403 : 502, 'finalizar-fallo',
        `No se pudo finalizar ${name} (PID ${pid}): ${r.error || 'taskkill falló'}`,
        deniedByOs ? elevationHint('win32', false) : null);
    }
    return { ok: true, pid, name: target.name, tree, force,
      killed: [pid, ...safeDescendants],
      label: `Proceso ${target.name} (PID ${pid}) finalizado${tree ? ' con su árbol' : ''}.` };
  }
  const signal = force ? 'KILL' : 'TERM';
  // Hijos primero (de hojas a raíz) para que no queden huérfanos vivos.
  const order = [...safeDescendants].reverse();
  const killed = [];
  const failures = [];
  for (const targetPid of [...order, pid]) {
    const r = await run(execImpl, 'kill', [`-${signal}`, String(targetPid)],
      { timeout: timeoutMs });
    if (r.ok) killed.push(targetPid);
    else failures.push({ pid: targetPid, error: r.error });
  }
  if (!killed.includes(pid)) {
    const f = failures.find((x) => x.pid === pid);
    const deniedByOs = /not permitted|permission/i.test(f?.error || '');
    return denied(deniedByOs ? 403 : 502, 'finalizar-fallo',
      `No se pudo finalizar ${name} (PID ${pid}): ${f?.error || 'kill falló'}`,
      deniedByOs ? elevationHint(platform, false) : null);
  }
  return { ok: true, pid, name: target.name, tree, force, killed,
    ...(failures.length ? { failures } : {}),
    label: `Proceso ${target.name} (PID ${pid}) finalizado${tree ? ' con su árbol' : ''}.` };
}

// ------------------------------------------------------------ programas --

// Tokeniza una línea de comando de Windows sin shell: respeta comillas
// dobles y devuelve [exe, ...args]. null si no se puede parsear seguro.
export function parseWindowsCommandLine(raw) {
  const s = String(raw || '').trim();
  if (!s || /[\u0000-\u001f\u007f]/.test(s)) return null;
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i += 1;
    if (i >= s.length) break;
    let token = '';
    if (s[i] === '"') {
      i += 1;
      while (i < s.length && s[i] !== '"') { token += s[i]; i += 1; }
      if (i >= s.length) return null; // comilla sin cerrar
      i += 1;
      // Pegado a la comilla puede seguir el resto del token (raro).
      while (i < s.length && !/\s/.test(s[i])) { token += s[i]; i += 1; }
    } else {
      while (i < s.length && !/\s/.test(s[i])) { token += s[i]; i += 1; }
    }
    tokens.push(token);
  }
  return tokens.length ? tokens : null;
}

const GUID_RE = /\{[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\}/;
const SCRIPT_EXT = new Set(['.bat', '.cmd', '.ps1', '.vbs', '.vbe', '.js',
  '.jse', '.wsf', '.wsh', '.scr', '.com', '.pif', '.hta']);

// Plan de desinstalación Windows desde UninstallString registrado.
// Devuelve { cmd, args, silentArgs|null } o { ok:false, error }.
// MsiExec /I{GUID} se convierte a /X{GUID} (desinstalar, no reparar).
export function planWindowsUninstall(entry, { silent = false } = {}) {
  const source = silent && entry?.quietUninstallString
    ? entry.quietUninstallString : entry?.uninstallString;
  if (!source) {
    return { ok: false, error: 'Este programa no registra desinstalador (UninstallString vacío).' };
  }
  const tokens = parseWindowsCommandLine(source);
  if (!tokens) return { ok: false, error: 'No se pudo parsear el desinstalador registrado de forma segura.' };
  const [exe, ...args] = tokens;
  const exeBase = posix.basename(exe.replace(/\\/g, '/')).toLowerCase();
  if (exeBase === 'msiexec.exe' || exeBase === 'msiexec') {
    const guid = args.join(' ').match(GUID_RE)?.[0]
      || String(source).match(GUID_RE)?.[0];
    if (!guid) return { ok: false, error: 'Desinstalador MSI sin GUID reconocible.' };
    const cmdArgs = ['/X', guid];
    if (silent) cmdArgs.push('/qn', '/norestart');
    return { ok: true, cmd: 'msiexec.exe', args: cmdArgs, msi: true };
  }
  if (SCRIPT_EXT.has(posix.extname(exeBase))) {
    return { ok: false, error: `El desinstalador registrado es un script (${exeBase}): Deck KNJ no lo ejecuta por seguridad. Desinstalalo desde Configuración de Windows.` };
  }
  if (posix.extname(exeBase) !== '.exe') {
    return { ok: false, error: `El desinstalador registrado no es un .exe (${exeBase}): no se ejecuta.` };
  }
  if (!/^[a-zA-Z]:[\\/]/.test(exe) && !exe.startsWith('\\\\')) {
    return { ok: false, error: 'El desinstalador registrado no tiene ruta absoluta: no se ejecuta.' };
  }
  if (silent && !entry?.quietUninstallString) {
    return { ok: false, code: 'sin-silencioso',
      error: 'Este programa no declara desinstalación silenciosa: desmarcala y se abrirá su desinstalador normal.' };
  }
  return { ok: true, cmd: exe, args };
}

export function isProtectedProgram(entry, platform = process.platform) {
  if (!entry) return true;
  if (platform === 'win32') {
    if (entry.systemComponent === 1 || entry.systemComponent === true
      || entry.noRemove === 1 || entry.noRemove === true) return true;
    const name = normName(entry.name);
    return /^(microsoft (edge|onedrive|visual c\+\+|windows)|windows (security|defender|update)|.net|directx|deck knj)/.test(name)
      && entry.publisher && /microsoft|knj/i.test(entry.publisher);
  }
  if (platform === 'darwin') {
    const path = String(entry.path || '');
    return path.startsWith('/System/') || path.startsWith('/Library/Apple/')
      || normName(entry.name) === 'deck knj';
  }
  // Linux: paquetes del sistema no se tocan; solo flatpak del usuario.
  return !entry.flatpakId;
}

const programId = (entry) => createHash('sha256')
  .update([entry.name, entry.version || '', entry.key || entry.path || '',
    entry.uninstallString || entry.flatpakId || ''].join('|'))
  .digest('hex').slice(0, 16);

const WIN_PROGRAMS_SCRIPT = [
  "@('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
  "'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
  "'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')",
  '| ForEach-Object { Get-ItemProperty $_ -ErrorAction SilentlyContinue }',
  '| Where-Object DisplayName | Select-Object',
  "@{n='name';e={$_.DisplayName}},@{n='version';e={$_.DisplayVersion}},",
  "@{n='publisher';e={$_.Publisher}},@{n='installDate';e={$_.InstallDate}},",
  "@{n='installLocation';e={$_.InstallLocation}},@{n='displayIcon';e={$_.DisplayIcon}},",
  "@{n='uninstallString';e={$_.UninstallString}},",
  "@{n='quietUninstallString';e={$_.QuietUninstallString}},",
  "@{n='systemComponent';e={$_.SystemComponent}},@{n='noRemove';e={$_.NoRemove}},",
  "@{n='key';e={$_.PSChildName}}",
].join(' ');

function parseJsonItems(stdout) {
  const text = String(stdout || '').trim();
  if (!text) return [];
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

// .desktop de Linux: Name/Exec/Icon/X-Flatpak. Exec se tokeniza sin
// shell y se quitan los códigos de campo (%f %u %i %c %k…).
export function parseDesktopEntry(text, path = '') {
  const fields = {};
  let inEntry = false;
  for (const line of String(text || '').split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) { inEntry = trimmed === '[Desktop Entry]'; continue; }
    if (!inEntry) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) fields[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  if (!fields.Name || fields.NoDisplay === 'true' || fields.Hidden === 'true') return null;
  if (fields.Type && fields.Type !== 'Application') return null;
  let execTokens = null;
  if (fields.Exec) {
    const cleaned = fields.Exec.replace(/%[fFuUdDnNickvm]/g, '').trim();
    execTokens = parseWindowsCommandLine(cleaned.replace(/\\"/g, '"'));
    if (execTokens) {
      const [cmd] = execTokens;
      // Sin metacaracteres de shell en el comando.
      if (/[;&|<>$`\\]/.test(cmd)) execTokens = null;
    }
  }
  return {
    name: fields.Name,
    version: null,
    publisher: null,
    path,
    icon: fields.Icon || null,
    execTokens,
    flatpakId: fields['X-Flatpak'] || null,
    comment: fields.Comment || null,
  };
}

// Catálogo interno (con datos de desinstalación). Nunca sale entero al
// panel: publicProgram() recorta a lo visible.
export async function listPrograms({
  platform = process.platform, execImpl = defaultExec, home = homedir(),
  existsImpl = existsSync, readdirImpl = readdirSync,
  readFileImpl = (p) => readFileSync(p, 'utf8'), timeoutMs = 20000,
} = {}) {
  if (platform === 'win32') {
    const r = await run(execImpl, 'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command',
        `${WIN_PROGRAMS_SCRIPT} | ConvertTo-Json -Compress -Depth 3`],
      { timeout: timeoutMs });
    if (!r.ok) return { ok: false, error: r.error, hint: elevationHint('win32', false) };
    let items;
    try { items = parseJsonItems(r.stdout); } catch {
      return { ok: false, error: 'Respuesta inesperada de PowerShell.' };
    }
    const seen = new Set();
    const programs = [];
    for (const raw of items) {
      const entry = {
        name: clip(raw.name, 200), version: clip(raw.version, 60),
        publisher: clip(raw.publisher, 120),
        installDate: clip(raw.installDate, 20),
        installLocation: clip(raw.installLocation, 500),
        displayIcon: clip(raw.displayIcon, 500),
        uninstallString: clip(raw.uninstallString, 1000),
        quietUninstallString: clip(raw.quietUninstallString, 1000),
        systemComponent: raw.systemComponent ?? null,
        noRemove: raw.noRemove ?? null,
        key: clip(raw.key, 200),
      };
      const dedupe = `${entry.name}|${entry.version || ''}|${entry.uninstallString || ''}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      entry.id = programId(entry);
      programs.push(entry);
    }
    programs.sort((a, b) => a.name.localeCompare(b.name));
    return { ok: true, platform, programs };
  }
  if (platform === 'darwin') {
    const programs = [];
    for (const dir of ['/Applications', posix.join(home, 'Applications')]) {
      let names = [];
      try { names = readdirImpl(dir); } catch { /* ausente */ }
      for (const name of names) {
        if (!name.endsWith('.app')) continue;
        const entry = { name: name.replace(/\.app$/, ''), version: null,
          publisher: null, path: posix.join(dir, name) };
        entry.id = programId(entry);
        programs.push(entry);
      }
    }
    programs.sort((a, b) => a.name.localeCompare(b.name));
    return { ok: true, platform, programs,
      note: 'Desinstalar mueve la app a la Papelera (recuperable).' };
  }
  // Linux: aplicaciones .desktop (abribles). Desinstalar solo flatpak;
  // paquetes del sistema (apt/dnf) no se tocan desde el panel.
  const dirs = ['/usr/share/applications', '/usr/local/share/applications',
    posix.join(home, '.local/share/applications'),
    '/var/lib/flatpak/exports/share/applications',
    posix.join(home, '.local/share/flatpak/exports/share/applications')];
  const programs = [];
  const seen = new Set();
  for (const dir of dirs) {
    let names = [];
    try { names = readdirImpl(dir); } catch { continue; }
    for (const name of names) {
      if (!name.endsWith('.desktop')) continue;
      const path = posix.join(dir, name);
      let entry = null;
      try { entry = parseDesktopEntry(readFileImpl(path), path); } catch { /* ilegible */ }
      if (!entry || seen.has(entry.name)) continue;
      seen.add(entry.name);
      entry.id = programId(entry);
      programs.push(entry);
    }
  }
  programs.sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, platform, programs,
    note: 'En Linux se abren las aplicaciones .desktop; desinstalar solo está disponible para Flatpak. Los paquetes del sistema (apt/dnf) se gestionan con tu gestor de paquetes.' };
}

// Ejecutable/acceso para abrir en Windows: DisplayIcon (.exe), .lnk del
// menú Inicio con el mismo nombre, o .exe en InstallLocation.
export function resolveWindowsOpenTarget(entry, {
  existsImpl = existsSync, readdirImpl = readdirSync, env = process.env,
} = {}) {
  const icon = String(entry?.displayIcon || '').trim().replace(/^"|"$/g, '');
  const iconExe = icon.replace(/,-?\d+$/, '').trim();
  if (/\.exe$/i.test(iconExe) && existsImpl(iconExe)) return iconExe;
  const startMenus = [
    env.ProgramData && win32.join(env.ProgramData, 'Microsoft\\Windows\\Start Menu\\Programs'),
    env.APPDATA && win32.join(env.APPDATA, 'Microsoft\\Windows\\Start Menu\\Programs'),
  ].filter(Boolean);
  const wanted = normName(entry?.name);
  const search = (dir, depth) => {
    let names = [];
    try { names = readdirImpl(dir, { withFileTypes: true }); } catch { return null; }
    for (const item of names) {
      const name = typeof item === 'string' ? item : item.name;
      const isDir = typeof item === 'string' ? false : item.isDirectory();
      const full = win32.join(dir, name);
      if (isDir && depth > 0) {
        const found = search(full, depth - 1);
        if (found) return found;
      } else if (/\.lnk$/i.test(name) && normName(name.replace(/\.lnk$/i, '')) === wanted) {
        return full;
      }
    }
    return null;
  };
  for (const dir of startMenus) {
    const found = search(dir, 3);
    if (found) return found;
  }
  const loc = String(entry?.installLocation || '').trim().replace(/^"|"$/g, '');
  if (loc && existsImpl(loc)) {
    let names = [];
    try { names = readdirImpl(loc); } catch { /* sin permiso */ }
    const exes = names.filter((n) => /\.exe$/i.test(n)
      && !/unins|setup|install|update/i.test(n));
    const match = exes.find((n) => normName(n) === wanted)
      || exes.find((n) => wanted.includes(normName(n)) || normName(n).includes(wanted.split(' ')[0]));
    if (match) return win32.join(loc, match);
    if (exes.length === 1) return win32.join(loc, exes[0]);
  }
  return null;
}

// Vista pública: sin UninstallString ni comandos.
export function publicProgram(entry, {
  platform = process.platform, existsImpl = existsSync,
  readdirImpl = readdirSync, env = process.env,
} = {}) {
  const protectedProgram = isProtectedProgram(entry, platform);
  let canOpen = false;
  let canUninstall = false;
  let silentAvailable = false;
  let uninstallNote = null;
  if (platform === 'win32') {
    canOpen = Boolean(resolveWindowsOpenTarget(entry,
      { existsImpl, readdirImpl, env }));
    const plan = planWindowsUninstall(entry);
    canUninstall = plan.ok && !protectedProgram;
    silentAvailable = canUninstall
      && Boolean(entry.quietUninstallString || plan.msi);
    if (!plan.ok) uninstallNote = plan.error;
  } else if (platform === 'darwin') {
    canOpen = Boolean(entry.path);
    canUninstall = !protectedProgram;
  } else {
    canOpen = Boolean(entry.execTokens?.length);
    canUninstall = Boolean(entry.flatpakId) && !protectedProgram;
    silentAvailable = canUninstall;
    if (!entry.flatpakId) {
      uninstallNote = 'Paquete del sistema: desinstalalo con tu gestor de paquetes (apt/dnf).';
    }
  }
  if (protectedProgram && platform !== 'linux') {
    uninstallNote = 'Programa del sistema protegido: no se desinstala desde Deck KNJ.';
  }
  return {
    id: entry.id, name: entry.name, version: entry.version ?? null,
    publisher: entry.publisher ?? null,
    installDate: entry.installDate ?? null,
    canOpen, canUninstall, silentAvailable,
    protected: protectedProgram,
    ...(uninstallNote ? { uninstallNote } : {}),
  };
}

function spawnDetached(spawnImpl, cmd, args) {
  const child = spawnImpl(cmd, args,
    { detached: true, stdio: 'ignore', windowsHide: true });
  child?.on?.('error', () => { /* no tumbar el agente */ });
  child?.unref?.();
  return child;
}

// Abrir un programa del catálogo. body { id, confirm:true }
export async function openProgram(body, opts = {}) {
  const { platform = process.platform, spawnImpl = spawn } = opts;
  if (body?.confirm !== true) {
    return denied(400, 'confirmacion-requerida',
      'Abrir un programa exige confirmación explícita en el panel.');
  }
  const catalog = await listPrograms(opts);
  if (!catalog.ok) return denied(502, 'sin-catalogo', catalog.error, catalog.hint);
  const entry = catalog.programs.find((p) => p.id === String(body?.id || ''));
  if (!entry) {
    return denied(404, 'programa-no-existe',
      'Ese programa ya no está en el catálogo. Actualizá la lista.');
  }
  try {
    if (platform === 'win32') {
      const target = resolveWindowsOpenTarget(entry, opts);
      if (!target) {
        return denied(404, 'sin-ejecutable',
          `No encontré el ejecutable ni un acceso directo de «${entry.name}» para abrirlo.`);
      }
      spawnDetached(spawnImpl, 'rundll32',
        ['url.dll,FileProtocolHandler', target]);
    } else if (platform === 'darwin') {
      spawnDetached(spawnImpl, 'open', [entry.path]);
    } else {
      if (!entry.execTokens?.length) {
        return denied(404, 'sin-ejecutable',
          `«${entry.name}» no declara comando de apertura (.desktop sin Exec).`);
      }
      const [cmd, ...args] = entry.execTokens;
      spawnDetached(spawnImpl, cmd, args);
    }
  } catch (e) {
    return denied(502, 'abrir-fallo',
      `No se pudo abrir «${entry.name}»: ${e.message}`);
  }
  return { ok: true, id: entry.id, name: entry.name,
    label: `Abriendo «${entry.name}» en la PC…` };
}

// Abrir archivo/carpeta con la app predeterminada. body { path, confirm,
// confirmName? } — ejecutables/scripts exigen tipear el nombre exacto.
const DANGEROUS_EXT = new Set(['.exe', '.bat', '.cmd', '.ps1', '.vbs',
  '.js', '.jse', '.wsf', '.wsh', '.scr', '.com', '.pif', '.hta', '.msi',
  '.sh', '.bash', '.zsh', '.app', '.lnk', '.url']);
export function openPathOnPc(body, {
  platform = process.platform, spawnImpl = spawn,
  existsImpl = existsSync, statImpl = statSync,
} = {}) {
  const path = String(body?.path || '');
  if (body?.confirm !== true) {
    return denied(400, 'confirmacion-requerida',
      'Abrir en la PC exige confirmación explícita en el panel.');
  }
  if (!path || /[\u0000-\u001f\u007f]/.test(path) || path.length > 4096) {
    return denied(400, 'ruta-invalida', 'Ruta inválida.');
  }
  const absolute = platform === 'win32'
    ? /^[a-zA-Z]:[\\/]/.test(path) || path.startsWith('\\\\')
    : path.startsWith('/');
  if (!absolute) return denied(400, 'ruta-invalida', 'La ruta debe ser absoluta.');
  if (!existsImpl(path)) return denied(404, 'no-existe', `No existe: ${path}`);
  let isDir = false;
  try { isDir = statImpl(path).isDirectory(); } catch { /* existe igual */ }
  const pp = pathFor(platform);
  const name = pp.basename(path.replace(/[\\/]+$/, '')) || path;
  if (!isDir && DANGEROUS_EXT.has(pp.extname(name).toLowerCase())
    && String(body?.confirmName || '') !== name) {
    return denied(400, 'confirmacion-nombre',
      `«${name}» es un ejecutable/script: escribí su nombre exacto para abrirlo.`);
  }
  try {
    if (platform === 'win32') {
      spawnDetached(spawnImpl, 'rundll32', ['url.dll,FileProtocolHandler', path]);
    } else if (platform === 'darwin') {
      spawnDetached(spawnImpl, 'open', [path]);
    } else {
      spawnDetached(spawnImpl, 'xdg-open', [path]);
    }
  } catch (e) {
    return denied(502, 'abrir-fallo', `No se pudo abrir ${name}: ${e.message}`);
  }
  return { ok: true, path, name, label: `Abriendo «${name}» en la PC…` };
}

// ------------------------------------------------------- desinstalación --

// Jobs de desinstalación con progreso consultable (el desinstalador
// puede tardar minutos y mostrar su propia ventana en la PC).
export class UninstallJobs {
  constructor({ execImpl = defaultExec, platform = process.platform,
    home = homedir(), existsImpl = existsSync, renameImpl = renameSync,
    now = () => Date.now() } = {}) {
    this.execImpl = execImpl;
    this.platform = platform;
    this.home = home;
    this.existsImpl = existsImpl;
    this.renameImpl = renameImpl;
    this.now = now;
    this.jobs = new Map();
  }

  get(id) {
    const job = this.jobs.get(String(id || ''));
    return job ? { ...job } : null;
  }

  // v0.28.0: la auto-actualización no interrumpe una desinstalación.
  hasRunning() {
    return [...this.jobs.values()].some((job) => job.status === 'running');
  }

  markAudited(id) {
    const job = this.jobs.get(String(id || ''));
    if (job) job.audited = true;
  }

  // body { id, confirmName, silent? } — confirmName exacto obligatorio.
  async start(body, catalogOpts = {}) {
    const silent = body?.silent === true;
    const catalog = await listPrograms({
      platform: this.platform, execImpl: this.execImpl, home: this.home,
      existsImpl: this.existsImpl, ...catalogOpts,
    });
    if (!catalog.ok) return denied(502, 'sin-catalogo', catalog.error, catalog.hint);
    const entry = catalog.programs.find((p) => p.id === String(body?.id || ''));
    if (!entry) {
      return denied(404, 'programa-no-existe',
        'Ese programa ya no está en el catálogo. Actualizá la lista.');
    }
    if (String(body?.confirmName || '') !== entry.name) {
      return denied(400, 'confirmacion-nombre',
        `Para desinstalar, escribí el nombre exacto: «${entry.name}».`);
    }
    if (isProtectedProgram(entry, this.platform)) {
      return denied(403, 'programa-protegido',
        this.platform === 'linux'
          ? 'En Linux solo se desinstalan apps Flatpak desde Deck KNJ; los paquetes del sistema van con tu gestor de paquetes.'
          : `«${entry.name}» es un programa del sistema protegido y no se desinstala desde Deck KNJ.`);
    }
    let plan = null;
    if (this.platform === 'win32') {
      plan = planWindowsUninstall(entry, { silent });
      if (!plan.ok) return denied(400, plan.code || 'sin-desinstalador', plan.error);
    } else if (this.platform !== 'darwin') {
      if (!/^[a-zA-Z0-9._-]+$/.test(entry.flatpakId || '')) {
        return denied(400, 'sin-desinstalador', 'Id de Flatpak inválido.');
      }
      plan = { ok: true, cmd: 'flatpak',
        args: ['uninstall', ...(silent ? ['--noninteractive'] : []),
          entry.flatpakId] };
    }
    const job = {
      id: randomBytes(6).toString('hex'),
      programId: entry.id, name: entry.name, silent,
      status: 'running', startedAt: new Date(this.now()).toISOString(),
      finishedAt: null, ok: null, error: null,
      label: `Desinstalando «${entry.name}»…`,
    };
    this.jobs.set(job.id, job);
    if (this.jobs.size > 50) {
      const oldest = [...this.jobs.keys()][0];
      this.jobs.delete(oldest);
    }
    const finish = (ok, error = null, label = null) => {
      job.status = ok ? 'done' : 'error';
      job.ok = ok;
      job.error = error;
      job.finishedAt = new Date(this.now()).toISOString();
      job.label = label || (ok
        ? `«${entry.name}» desinstalado.`
        : `No se pudo desinstalar «${entry.name}»: ${error}`);
    };
    if (this.platform === 'darwin') {
      // Mover a la Papelera: recuperable, sin sudo, sin borrar definitivo.
      try {
        const trash = posix.join(this.home, '.Trash');
        let dest = posix.join(trash, posix.basename(entry.path));
        if (this.existsImpl(dest)) {
          dest = posix.join(trash,
            `${posix.basename(entry.path, '.app')} ${new Date(this.now()).toISOString().replace(/[:.]/g, '-')}.app`);
        }
        this.renameImpl(entry.path, dest);
        finish(true, null, `«${entry.name}» movido a la Papelera.`);
      } catch (e) {
        const deniedByOs = e?.code === 'EACCES' || e?.code === 'EPERM';
        finish(false, deniedByOs
          ? `Sin permiso del sistema para mover «${entry.name}» a la Papelera. ${elevationHint('darwin', false)}`
          : e.message);
      }
      return { ok: job.ok, status: job.ok ? 200 : 502, job: { ...job },
        ...(job.ok ? {} : { error: job.error }) };
    }
    // Windows/Linux: corre en segundo plano; el panel consulta el job.
    run(this.execImpl, plan.cmd, plan.args, { timeout: 15 * 60 * 1000 })
      .then((r) => {
        if (r.ok) finish(true);
        else {
          const deniedByOs = /access is denied|acceso denegado|not permitted|permission/i
            .test(r.error || '');
          finish(false, deniedByOs
            ? `${r.error}. ${elevationHint(this.platform, false)}`
            : (r.error || 'El desinstalador devolvió error.'));
        }
      })
      .catch((e) => finish(false, e.message));
    return { ok: true, status: 202, job: { ...job } };
  }
}
