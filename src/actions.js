import { execFile, spawn } from 'node:child_process';

// Ejecución de acciones: SOLO lo que el dueño puso en la allowlist de
// data/config.json. Nunca shell arbitrario desde el panel: todo va por
// execFile/spawn con argumentos separados, sin shell.

export function findAction(config, id) {
  return (config.actions || []).find((a) => a.id === id) || null;
}

function openUrl(url) {
  if (!/^https?:\/\//.test(url)) throw new Error('Solo URLs http(s)');
  const [cmd, args] = process.platform === 'win32'
    ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

export function runAction(action) {
  if (!action) return { ok: false, error: 'Acción no permitida (no está en la allowlist).' };
  try {
    if (action.type === 'url') {
      openUrl(action.url);
    } else if (action.type === 'app') {
      const args = Array.isArray(action.args) ? action.args.map(String) : [];
      spawn(action.command, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else {
      return { ok: false, error: `Tipo de acción desconocido: ${action.type}` };
    }
    return { ok: true, label: action.label };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// Media/volumen best-effort por SO. Comandos fijos, sin entrada del panel
// más allá del nombre del comando validado contra esta tabla.
const MEDIA = {
  linux: {
    'play-pause': ['playerctl', ['play-pause']],
    next: ['playerctl', ['next']],
    prev: ['playerctl', ['previous']],
    'vol-up': ['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '+5%']],
    'vol-down': ['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '-5%']],
    mute: ['pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']],
  },
  darwin: {
    'play-pause': ['osascript', ['-e', 'tell application "Music" to playpause']],
    next: ['osascript', ['-e', 'tell application "Music" to next track']],
    prev: ['osascript', ['-e', 'tell application "Music" to previous track']],
    'vol-up': ['osascript', ['-e', 'set volume output volume ((output volume of (get volume settings)) + 6)']],
    'vol-down': ['osascript', ['-e', 'set volume output volume ((output volume of (get volume settings)) - 6)']],
    mute: ['osascript', ['-e', 'set volume output muted not (output muted of (get volume settings))']],
  },
  win32: {
    // Teclas multimedia vía PowerShell + user32 keybd_event (códigos VK fijos).
    'play-pause': ['powershell', ['-NoProfile', '-Command', mediaKeyScript(0xb3)]],
    next: ['powershell', ['-NoProfile', '-Command', mediaKeyScript(0xb0)]],
    prev: ['powershell', ['-NoProfile', '-Command', mediaKeyScript(0xb1)]],
    'vol-up': ['powershell', ['-NoProfile', '-Command', mediaKeyScript(0xaf)]],
    'vol-down': ['powershell', ['-NoProfile', '-Command', mediaKeyScript(0xae)]],
    mute: ['powershell', ['-NoProfile', '-Command', mediaKeyScript(0xad)]],
  },
};
function mediaKeyScript(vk) {
  return `Add-Type -Namespace W -Name K -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte b, byte s, uint f, UIntPtr e);'; [W.K]::keybd_event(${vk},0,0,[UIntPtr]::Zero); [W.K]::keybd_event(${vk},0,2,[UIntPtr]::Zero)`;
}

export const MEDIA_COMMANDS = ['play-pause', 'next', 'prev', 'vol-up', 'vol-down', 'mute'];

export function runMedia(command, platform = process.platform) {
  if (!MEDIA_COMMANDS.includes(command)) return Promise.resolve({ ok: false, error: 'Comando media desconocido.' });
  const entry = MEDIA[platform]?.[command];
  if (!entry) return Promise.resolve({ ok: false, error: `Media no soportado en ${platform}.` });
  return new Promise((resolve) => {
    execFile(entry[0], entry[1], { timeout: 5000, windowsHide: true }, (err) =>
      resolve(err
        ? { ok: false, error: `No se pudo (${entry[0]}): ${err.message.split('\n')[0]}` }
        : { ok: true, command }));
  });
}
