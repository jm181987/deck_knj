import { execFile, spawn } from 'node:child_process';
import { openUrlOnPc, SOLO_AGENTE_LOCAL } from './open-url.js';

// Ejecución de acciones: SOLO lo que el dueño puso en la allowlist de
// data/config.json. Nunca shell arbitrario desde el panel: todo va por
// execFile/spawn con argumentos separados, sin shell.

export function findAction(config, id) {
  return (config.actions || []).find((a) => a.id === id) || null;
}

// Acción personalizada de la allowlist. Tipo url (v0.26.0): abre en el
// navegador de la PC vía open-url.js, solo con agente local; en
// público/demo no abre en el servidor ni devuelve la URL al teléfono.
export function runAction(action, { local = true, platform = process.platform,
  spawnImpl = null } = {}) {
  if (!action) return { ok: false, error: 'Acción no permitida (no está en la allowlist).' };
  try {
    if (action.type === 'url') {
      if (!local) return { ok: false, code: 'solo-agente-local', error: SOLO_AGENTE_LOCAL };
      const opened = openUrlOnPc(action.url,
        { platform, ...(spawnImpl ? { spawnImpl } : {}) });
      if (!opened.ok) return opened;
      return { ok: true, label: action.label || opened.label, openedOnPc: true, host: opened.host };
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
    'play-pause': [['playerctl', ['play-pause']]],
    next: [['playerctl', ['next']]],
    prev: [['playerctl', ['previous']]],
    'vol-up': [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '+5%']],
      ['wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', '5%+']],
      ['amixer', ['set', 'Master', '5%+']]],
    'vol-down': [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '-5%']],
      ['wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', '5%-']],
      ['amixer', ['set', 'Master', '5%-']]],
    mute: [['pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']],
      ['wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle']],
      ['amixer', ['set', 'Master', 'toggle']]],
  },
  darwin: {
    'play-pause': ['osascript', ['-e', 'tell application "Music" to playpause']],
    next: ['osascript', ['-e', 'tell application "Music" to next track']],
    prev: ['osascript', ['-e', 'tell application "Music" to previous track']],
    'vol-up': ['osascript', ['-e', 'set volume output volume (min of {100, ((output volume of (get volume settings)) + 6)})']],
    'vol-down': ['osascript', ['-e', 'set volume output volume (max of {0, ((output volume of (get volume settings)) - 6)})']],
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
  // Linux trae alternativas (pactl -> wpctl -> amixer); el resto, un comando.
  const attempts = Array.isArray(entry[0]) ? entry : [entry];
  return new Promise((resolve) => {
    const tryAt = (i) => {
      const [cmd, args] = attempts[i];
      execFile(cmd, args, { timeout: 5000, windowsHide: true }, (err) => {
        if (!err) return resolve({ ok: true, command });
        if (i + 1 < attempts.length) return tryAt(i + 1);
        resolve({ ok: false, error: `No se pudo (${attempts.map((a) => a[0]).join('/')}): ${err.message.split('\n')[0]}` });
      });
    };
    tryAt(0);
  });
}
