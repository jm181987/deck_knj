import { defaultExec } from './control.js';

// Audio de la PC (v0.10.0): volumen de salida y mute de micrófono con
// comandos FIJOS por SO, sin shell. Solo agente local: en modo público
// responde honesto «solo agente local» (el servidor no es tu PC).
// Best-effort honesto: si la herramienta del SO no está, se dice cuál
// falta en vez de inventar un nivel.

export const AUDIO_ACTIONS = [
  'vol-up', 'vol-down', 'vol-set', 'mute-toggle', 'mic-mute-toggle',
];

const clampPct = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

// Comandos por SO. Volumen como porcentaje 0-100.
export function audioCommands(platform, action, value = null) {
  const pct = clampPct(value);
  if (platform === 'linux') {
    // PipeWire/PulseAudio vía pactl (wpctl como alternativa en status).
    switch (action) {
      case 'vol-up': return [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '+5%']]];
      case 'vol-down': return [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '-5%']]];
      case 'vol-set': return [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${pct}%`]]];
      case 'mute-toggle': return [['pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']]];
      case 'mic-mute-toggle': return [['pactl', ['set-source-mute', '@DEFAULT_SOURCE@', 'toggle']]];
      default: return null;
    }
  }
  if (platform === 'darwin') {
    const osa = (script) => [['osascript', ['-e', script]]];
    switch (action) {
      case 'vol-up': return osa('set volume output volume (output volume of (get volume settings) + 5)');
      case 'vol-down': return osa('set volume output volume (output volume of (get volume settings) - 5)');
      case 'vol-set': return osa(`set volume output volume ${pct}`);
      case 'mute-toggle': return osa('set volume output muted not (output muted of (get volume settings))');
      case 'mic-mute-toggle':
        // macOS no expone mute de micrófono global por AppleScript de
        // forma confiable: bajar el input volume a 0 / restaurarlo.
        return osa('if (input volume of (get volume settings)) > 0 then\nset volume input volume 0\nelse\nset volume input volume 75\nend if');
      default: return null;
    }
  }
  if (platform === 'win32') {
    // PowerShell con SendKeys de volumen (fijo) y, para nivel exacto,
    // la API de audio vía COM no es estable sin módulos: vol-set se
    // aproxima con pasos de 2% desde mute no; se declara best-effort.
    const ps = (script) => [['powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script]]];
    const key = (code) => ps(`(New-Object -ComObject WScript.Shell).SendKeys([char]${code})`);
    switch (action) {
      case 'vol-up': return key(175);
      case 'vol-down': return key(174);
      case 'mute-toggle': return key(173);
      case 'vol-set': return null; // sin nivel exacto confiable en Windows
      case 'mic-mute-toggle': return null; // sin comando fijo confiable
      default: return null;
    }
  }
  return null;
}

export async function audioStatus({ local = false, platform = process.platform,
  execImpl = defaultExec } = {}) {
  if (!local) {
    return { ok: false, local: false,
      error: 'El audio es de tu PC: solo funciona con el agente local, no en el servidor.' };
  }
  try {
    if (platform === 'linux') {
      const vol = await execImpl('pactl', ['get-sink-volume', '@DEFAULT_SINK@']);
      const mute = await execImpl('pactl', ['get-sink-mute', '@DEFAULT_SINK@']);
      const mic = await execImpl('pactl', ['get-source-mute', '@DEFAULT_SOURCE@']);
      if (!vol.ok) {
        return { ok: false, local: true,
          error: 'No pude leer el audio: falta pactl (PipeWire/PulseAudio) en esta PC.' };
      }
      const m = vol.stdout.match(/(\d+)%/);
      return { ok: true, local: true, platform,
        volume: m ? clampPct(m[1]) : null,
        muted: /yes/i.test(mute.stdout || ''),
        micMuted: mic.ok ? /yes/i.test(mic.stdout || '') : null,
        canSetVolume: true, canMicMute: mic.ok };
    }
    if (platform === 'darwin') {
      const r = await execImpl('osascript', ['-e',
        'set s to get volume settings\nreturn (output volume of s as string) & "," & (output muted of s as string) & "," & (input volume of s as string)']);
      if (!r.ok) return { ok: false, local: true, error: 'No pude leer el audio de macOS.' };
      const [vol, muted, input] = r.stdout.trim().split(',');
      return { ok: true, local: true, platform,
        volume: clampPct(vol), muted: muted === 'true',
        micMuted: clampPct(input) === 0, canSetVolume: true, canMicMute: true };
    }
    if (platform === 'win32') {
      return { ok: true, local: true, platform, volume: null, muted: null,
        micMuted: null, canSetVolume: false, canMicMute: false,
        note: 'En Windows el nivel exacto y el mute de micrófono no se leen con comandos fijos: quedan subir/bajar/silenciar salida.' };
    }
    return { ok: false, local: true, error: `Audio no soportado en ${platform}.` };
  } catch (e) {
    return { ok: false, local: true, error: `No pude leer el audio: ${e.message}` };
  }
}

export async function audioAction(body = {}, { local = false,
  platform = process.platform, execImpl = defaultExec } = {}) {
  if (!local) {
    return { ok: false, status: 403,
      error: 'El audio es de tu PC: solo funciona con el agente local.' };
  }
  const action = String(body.action || '');
  if (!AUDIO_ACTIONS.includes(action)) {
    return { ok: false, status: 400, error: `Acción de audio no permitida: ${action || '(vacía)'}` };
  }
  const commands = audioCommands(platform, action, body.value);
  if (!commands) {
    return { ok: false, status: 400,
      error: platform === 'win32'
        ? 'Esa acción de audio no tiene comando fijo confiable en Windows.'
        : `Audio no soportado en ${platform}.` };
  }
  for (const [cmd, args] of commands) {
    const r = await execImpl(cmd, args);
    if (!r.ok) {
      return { ok: false, status: 400,
        error: `No se pudo (${cmd}): ${r.error || 'sin detalle'}` };
    }
  }
  const status = await audioStatus({ local, platform, execImpl });
  return { ok: true, label: 'Audio actualizado.', audio: status };
}
