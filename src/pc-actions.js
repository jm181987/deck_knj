import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultExec } from './control.js';

// Control de PC con botones (v0.14.0): catálogo INTEGRADO de acciones
// fijas por SO. El panel solo manda el id; acá se revalida contra esta
// tabla cerrada. Sin shell arbitrario ni entrada libre: cada acción es
// una lista de intentos [comando, args] con execFile (sin shell).
// SOLO agente local: en modo público (Coolify) todo responde 403,
// porque ese servidor no es la PC del dueño.
// Suspender/apagar/reiniciar exigen confirmación explícita (confirm:true)
// revalidada acá, además de la confirmación que pide el panel.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const mediaKeyScript = (vk) =>
  `Add-Type -Namespace W -Name K -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte b, byte s, uint f, UIntPtr e);'; [W.K]::keybd_event(${vk},0,0,[UIntPtr]::Zero); [W.K]::keybd_event(${vk},0,2,[UIntPtr]::Zero)`;
const psKey = (vk) => [['powershell.exe',
  ['-NoProfile', '-NonInteractive', '-Command', mediaKeyScript(vk)]]];
const osa = (script) => [['osascript', ['-e', script]]];

// Captura Windows: script fijo, la ruta la genera el agente (nunca el
// panel) y viaja como argumento separado a PowerShell.
const WIN_SCREENSHOT = [
  'Add-Type -AssemblyName System.Windows.Forms,System.Drawing;',
  '$b=[System.Windows.Forms.SystemInformation]::VirtualScreen;',
  '$bmp=New-Object System.Drawing.Bitmap($b.Width,$b.Height);',
  '$g=[System.Drawing.Graphics]::FromImage($bmp);',
  '$g.CopyFromScreen($b.Left,$b.Top,0,0,$bmp.Size);',
  '$dir=Split-Path -Parent $args[0];',
  'if(-not (Test-Path $dir)){New-Item -ItemType Directory -Force $dir|Out-Null};',
  '$bmp.Save($args[0],[System.Drawing.Imaging.ImageFormat]::Png);',
  '$g.Dispose();$bmp.Dispose()',
].join(' ');

export function screenshotPath({ home = homedir(), now = new Date() } = {}) {
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`
    + `-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return join(home, 'Pictures', `DeckKNJ-captura-${stamp}.png`);
}

// id -> { name, icon, confirm?, commands(platform, ctx) -> intentos|null }
// ctx: { home, screenshot } rutas generadas por el agente.
export const PC_ACTIONS = [
  { id: 'pc-lock', name: 'Bloquear pantalla', icon: '🔒', commands: (platform) => ({
    win32: [['rundll32.exe', ['user32.dll,LockWorkStation']]],
    linux: [['loginctl', ['lock-session']],
      ['gnome-screensaver-command', ['-l']],
      ['xdg-screensaver', ['lock']]],
    darwin: [['pmset', ['displaysleepnow']]],
  }[platform] || null) },
  { id: 'pc-suspend', name: 'Suspender', icon: '🌙', confirm: true, commands: (platform) => ({
    win32: [['rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']]],
    linux: [['systemctl', ['suspend']]],
    darwin: [['pmset', ['sleepnow']]],
  }[platform] || null) },
  { id: 'pc-shutdown', name: 'Apagar PC', icon: '⏻', confirm: true, commands: (platform) => ({
    win32: [['shutdown.exe', ['/s', '/t', '0']]],
    linux: [['systemctl', ['poweroff']]],
    darwin: osa('tell application "System Events" to shut down'),
  }[platform] || null) },
  { id: 'pc-restart', name: 'Reiniciar PC', icon: '↻', confirm: true, commands: (platform) => ({
    win32: [['shutdown.exe', ['/r', '/t', '0']]],
    linux: [['systemctl', ['reboot']]],
    darwin: osa('tell application "System Events" to restart'),
  }[platform] || null) },
  { id: 'pc-screenshot', name: 'Captura de pantalla', icon: '📷',
    commands: (platform, ctx) => ({
      win32: [['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        WIN_SCREENSHOT, ctx.screenshot]]],
      linux: [['gnome-screenshot', ['-f', ctx.screenshot]],
        ['scrot', [ctx.screenshot]],
        ['grim', [ctx.screenshot]],
        ['import', ['-window', 'root', ctx.screenshot]]],
      darwin: [['screencapture', [ctx.screenshot]]],
    }[platform] || null) },
  { id: 'pc-files', name: 'Abrir archivos', icon: '📁', commands: (platform, ctx) => ({
    win32: [['explorer.exe', []]],
    linux: [['xdg-open', [ctx.home]]],
    darwin: [['open', [ctx.home]]],
  }[platform] || null) },
  { id: 'pc-notes', name: 'Bloc de notas', icon: '📝', commands: (platform) => ({
    win32: [['notepad.exe', []]],
    linux: [['gnome-text-editor', []], ['gedit', []], ['kate', []], ['mousepad', []]],
    darwin: [['open', ['-a', 'TextEdit']]],
  }[platform] || null) },
  { id: 'pc-calculator', name: 'Calculadora', icon: '🧮', commands: (platform) => ({
    win32: [['calc.exe', []]],
    linux: [['gnome-calculator', []], ['kcalc', []], ['galculator', []]],
    darwin: [['open', ['-a', 'Calculator']]],
  }[platform] || null) },
  { id: 'pc-settings', name: 'Configuración', icon: '⚙', commands: (platform) => ({
    win32: [['explorer.exe', ['ms-settings:']]],
    linux: [['gnome-control-center', []], ['systemsettings', []],
      ['xfce4-settings-manager', []]],
    darwin: [['open', ['-a', 'System Settings']],
      ['open', ['-a', 'System Preferences']]],
  }[platform] || null) },
  { id: 'pc-task-manager', name: 'Administrador de tareas', icon: '📊',
    commands: (platform) => ({
      win32: [['taskmgr.exe', []]],
      linux: [['gnome-system-monitor', []], ['plasma-systemmonitor', []],
        ['xfce4-taskmanager', []]],
      darwin: [['open', ['-a', 'Activity Monitor']]],
    }[platform] || null) },
  { id: 'pc-show-desktop', name: 'Mostrar escritorio', icon: '🖥', commands: (platform) => ({
    win32: [['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '(New-Object -ComObject Shell.Application).ToggleDesktop()']]],
    linux: [['wmctrl', ['-k', 'on']], ['xdotool', ['key', 'super+d']]],
    darwin: osa('tell application "System Events" to key code 103'),
  }[platform] || null) },
  { id: 'pc-play-pause', name: 'Play / pausa', icon: '⏯', commands: (platform) => ({
    win32: psKey(0xb3),
    linux: [['playerctl', ['play-pause']]],
    darwin: osa('tell application "Music" to playpause'),
  }[platform] || null) },
  { id: 'pc-next', name: 'Siguiente tema', icon: '⏭', commands: (platform) => ({
    win32: psKey(0xb0),
    linux: [['playerctl', ['next']]],
    darwin: osa('tell application "Music" to next track'),
  }[platform] || null) },
  { id: 'pc-prev', name: 'Tema anterior', icon: '⏮', commands: (platform) => ({
    win32: psKey(0xb1),
    linux: [['playerctl', ['previous']]],
    darwin: osa('tell application "Music" to previous track'),
  }[platform] || null) },
  { id: 'pc-vol-up', name: 'Volumen +', icon: '🔊', commands: (platform) => ({
    win32: psKey(0xaf),
    linux: [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '+5%']],
      ['wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', '5%+']],
      ['amixer', ['set', 'Master', '5%+']]],
    darwin: osa('set volume output volume (min of {100, ((output volume of (get volume settings)) + 6)})'),
  }[platform] || null) },
  { id: 'pc-vol-down', name: 'Volumen −', icon: '🔉', commands: (platform) => ({
    win32: psKey(0xae),
    linux: [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '-5%']],
      ['wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', '5%-']],
      ['amixer', ['set', 'Master', '5%-']]],
    darwin: osa('set volume output volume (max of {0, ((output volume of (get volume settings)) - 6)})'),
  }[platform] || null) },
  { id: 'pc-mute', name: 'Silenciar salida', icon: '🔇', commands: (platform) => ({
    win32: psKey(0xad),
    linux: [['pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']],
      ['wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle']],
      ['amixer', ['set', 'Master', 'toggle']]],
    darwin: osa('set volume output muted not (output muted of (get volume settings))'),
  }[platform] || null) },
  { id: 'pc-mic-mute', name: 'Silenciar micrófono', icon: '🎙', commands: (platform) => ({
    // Windows: el mismo WASAPI del widget de audio (v0.13.0).
    win32: [['powershell.exe', ['-NoProfile', '-NonInteractive',
      '-ExecutionPolicy', 'Bypass', '-File',
      join(ROOT, 'scripts', 'audio-windows.ps1'), 'mic-mute-toggle']]],
    linux: [['pactl', ['set-source-mute', '@DEFAULT_SOURCE@', 'toggle']]],
    darwin: osa('if (input volume of (get volume settings)) > 0 then\nset volume input volume 0\nelse\nset volume input volume 75\nend if'),
  }[platform] || null) },
];

export const findPcAction = (id) =>
  PC_ACTIONS.find((a) => a.id === id) || null;

// Catálogo para editor/panel: integradas + allowlist del dueño.
export function pcActionCatalog({ platform = process.platform, local = false,
  config = null } = {}) {
  const ctx = { home: homedir(), screenshot: screenshotPath() };
  const builtin = PC_ACTIONS.map((a) => ({
    id: a.id, name: a.name, icon: a.icon, source: 'builtin',
    requiresConfirmacion: Boolean(a.confirm),
    disponible: Boolean(local && a.commands(platform, ctx)),
  }));
  const custom = (config?.actions || []).map((a) => ({
    id: a.id, name: a.label, icon: '▶', source: 'allowlist',
    requiresConfirmacion: false, disponible: true,
  }));
  return { ok: true, local, platform, actions: [...builtin, ...custom] };
}

// Ejecuta una acción integrada por id. Devuelve { ok, status?, label?, error? }.
export async function runPcAction(id, { local = false, confirm = false,
  platform = process.platform, execImpl = defaultExec, home = homedir(),
  now = new Date() } = {}) {
  const action = findPcAction(id);
  if (!action) {
    return { ok: false, status: 400,
      error: `Acción de PC desconocida: ${String(id || '(vacía)')}` };
  }
  if (!local) {
    return { ok: false, status: 403,
      error: 'El control de PC solo funciona con el agente local, no en el servidor.' };
  }
  if (action.confirm && confirm !== true) {
    return { ok: false, status: 400, requiresConfirmacion: true,
      error: `«${action.name}» necesita confirmación.` };
  }
  const shot = screenshotPath({ home, now });
  const attempts = action.commands(platform, { home, screenshot: shot });
  if (!attempts?.length) {
    return { ok: false, status: 400,
      error: `«${action.name}» no tiene comando fijo en ${platform}.` };
  }
  // Abrir apps GUI: no esperar a que cierren (notepad/calc quedan
  // abiertos y execFile daría timeout aunque abrieron bien).
  const detached = ['pc-files', 'pc-notes', 'pc-calculator', 'pc-settings',
    'pc-task-manager'].includes(action.id);
  let lastError = null;
  for (const [cmd, args] of attempts) {
    const r = detached && execImpl === defaultExec
      ? await new Promise((resolve) => {
        const child = spawn(cmd, args, { detached: true, stdio: 'ignore',
          windowsHide: false });
        child.once('error', (e) => resolve({ ok: false, error: e.message }));
        child.once('spawn', () => { child.unref(); resolve({ ok: true }); });
      })
      : await execImpl(cmd, args);
    if (r.ok) {
      return { ok: true, id: action.id,
        label: action.id === 'pc-screenshot'
          ? `Captura guardada en ${shot}` : `${action.name}: hecho.`,
        ...(action.id === 'pc-screenshot' ? { path: shot } : {}) };
    }
    lastError = r.error || cmd;
  }
  return { ok: false, status: 400,
    error: `No se pudo «${action.name}» (${attempts.map((a) => a[0]).join('/')}): ${lastError}` };
}
