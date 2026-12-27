import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultExec } from './control.js';

// Audio de la PC (v0.10.0; Windows por aplicación v0.13.0): volumen de
// salida, mute de micrófono y volumen/mute por aplicación con comandos
// FIJOS por SO, sin shell. Solo agente local: en modo público responde
// honesto «solo agente local» (el servidor no es tu PC).
// Best-effort honesto: si la herramienta del SO no está, se dice cuál
// falta en vez de inventar un nivel.

export const AUDIO_ACTIONS = [
  'vol-up', 'vol-down', 'vol-set', 'mute-toggle', 'mic-mute-toggle',
  'app-vol-set', 'app-mute-toggle',
];

// Script WASAPI de Windows: vive en scripts/ junto a src/ tanto en el
// repo como en la instalación ({app}\scripts\audio-windows.ps1).
export const WINDOWS_AUDIO_SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'audio-windows.ps1');

const validPid = (pid) => Number.isInteger(Number(pid)) && Number(pid) > 0
  && Number(pid) <= 4294967295;

const clampPct = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

// Comandos por SO. Volumen como porcentaje 0-100.
export function audioCommands(platform, action, value = null, pid = null) {
  const pct = clampPct(value);
  if (platform === 'linux') {
    // PipeWire/PulseAudio vía pactl (wpctl como alternativa en status).
    switch (action) {
      case 'vol-up': return [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '+5%']]];
      case 'vol-down': return [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '-5%']]];
      case 'vol-set': return [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${pct}%`]]];
      case 'mute-toggle': return [['pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']]];
      case 'mic-mute-toggle': return [['pactl', ['set-source-mute', '@DEFAULT_SOURCE@', 'toggle']]];
      // v0.20.0 audio por aplicación Linux: sink-input por índice
      // (el campo pid lleva el índice del sink-input, validado entero).
      case 'app-vol-set':
        return validPid(pid) ? [['pactl', ['set-sink-input-volume', String(Number(pid)), `${pct}%`]]] : null;
      case 'app-mute-toggle':
        return validPid(pid) ? [['pactl', ['set-sink-input-mute', String(Number(pid)), 'toggle']]] : null;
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
    // WASAPI vía scripts/audio-windows.ps1 (interop C#, sin módulos):
    // nivel exacto, mute, micrófono y volumen/mute por aplicación.
    const ps = (args) => [['powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', WINDOWS_AUDIO_SCRIPT, ...args]]];
    switch (action) {
      case 'status': return ps(['status']);
      case 'vol-up': return null; // se resuelve leyendo status y vol-set
      case 'vol-down': return null;
      case 'vol-set': return ps(['vol-set', String(pct)]);
      case 'mute-toggle': return ps(['mute-toggle']);
      case 'mic-mute-toggle': return ps(['mic-mute-toggle']);
      case 'app-vol-set':
        return validPid(pid) ? ps(['app-vol-set', String(Number(pid)), String(pct)]) : null;
      case 'app-mute-toggle':
        return validPid(pid) ? ps(['app-mute-toggle', String(Number(pid))]) : null;
      default: return null;
    }
  }
  return null;
}

// Parsea la línea JSON del script WASAPI (tolera ruido previo en stdout).
export function parseWindowsAudio(stdout) {
  const text = String(stdout || '');
  const start = text.indexOf('{');
  if (start < 0) return null;
  try { return JSON.parse(text.slice(start).trim().split('\n')[0]); }
  catch { return null; }
}

function windowsAudioStatus(parsed, platform) {
  const apps = Array.isArray(parsed.apps) ? parsed.apps
    .filter((a) => a && validPid(a.pid))
    .map((a) => ({ pid: Number(a.pid), name: String(a.name || `PID ${a.pid}`),
      volume: clampPct(a.volume), muted: a.muted === true })) : [];
  return { ok: true, local: true, platform,
    volume: parsed.volume == null ? null : clampPct(parsed.volume),
    muted: parsed.muted === true,
    micMuted: parsed.micMuted == null ? null : parsed.micMuted === true,
    canSetVolume: true, canMicMute: parsed.micMuted != null,
    canAppVolume: true, apps };
}

// Parsea `pactl list sink-inputs`: índice, volumen, mute y nombre app.
export function parsePactlSinkInputs(stdout) {
  const apps = [];
  let current = null;
  for (const line of String(stdout || '').split('\n')) {
    const head = line.match(/^Sink Input #(\d+)/);
    if (head) {
      if (current) apps.push(current);
      current = { pid: Number(head[1]), name: `Sink ${head[1]}`,
        volume: null, muted: false };
      continue;
    }
    if (!current) continue;
    const vol = line.match(/Volume:.*?\/\s*(\d+)%/);
    if (vol && current.volume == null) current.volume = clampPct(vol[1]);
    if (/^\s*Mute: yes/.test(line)) current.muted = true;
    const appName = line.match(/application\.name = "([^"]+)"/);
    if (appName) current.name = appName[1];
    const binary = line.match(/application\.process\.binary = "([^"]+)"/);
    if (binary && current.name.startsWith('Sink ')) current.name = binary[1];
  }
  if (current) apps.push(current);
  return apps.filter((a) => validPid(a.pid))
    .map((a) => ({ ...a, volume: a.volume ?? 0 }));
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
      const inputs = await execImpl('pactl', ['list', 'sink-inputs']);
      const apps = inputs.ok ? parsePactlSinkInputs(inputs.stdout) : [];
      return { ok: true, local: true, platform,
        volume: m ? clampPct(m[1]) : null,
        muted: /yes/i.test(mute.stdout || ''),
        micMuted: mic.ok ? /yes/i.test(mic.stdout || '') : null,
        canSetVolume: true, canMicMute: mic.ok,
        canAppVolume: true, apps };
    }
    if (platform === 'darwin') {
      const r = await execImpl('osascript', ['-e',
        'set s to get volume settings\nreturn (output volume of s as string) & "," & (output muted of s as string) & "," & (input volume of s as string)']);
      if (!r.ok) return { ok: false, local: true, error: 'No pude leer el audio de macOS.' };
      const [vol, muted, input] = r.stdout.trim().split(',');
      return { ok: true, local: true, platform,
        volume: clampPct(vol), muted: muted === 'true',
        micMuted: clampPct(input) === 0, canSetVolume: true, canMicMute: true,
        canAppVolume: false, apps: [],
        appVolumeNote: 'macOS no expone volumen por aplicación sin herramientas extra.' };
    }
    if (platform === 'win32') {
      const [[cmd, args]] = audioCommands('win32', 'status');
      const r = await execImpl(cmd, args);
      const parsed = parseWindowsAudio(r.stdout);
      if (!r.ok || !parsed || parsed.ok !== true) {
        return { ok: false, local: true, platform,
          error: `No pude leer el audio de Windows (WASAPI): ${(parsed && parsed.error) || r.error || 'sin detalle'}` };
      }
      return windowsAudioStatus(parsed, platform);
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
  if ((action === 'app-vol-set' || action === 'app-mute-toggle')
    && platform === 'darwin') {
    return { ok: false, status: 400,
      error: 'macOS no expone volumen por aplicación sin herramientas extra; el volumen general sí funciona.' };
  }
  if (action.startsWith('app-') && !validPid(body.pid)) {
    return { ok: false, status: 400, error: 'PID de aplicación inválido.' };
  }
  if ((action === 'vol-set' || action === 'app-vol-set')
    && (body.value == null || !Number.isFinite(Number(body.value)))) {
    return { ok: false, status: 400, error: 'Volumen inválido: debe ser 0-100.' };
  }
  // Windows vol-up/vol-down: leer nivel exacto y fijar ±5 con WASAPI.
  if (platform === 'win32' && (action === 'vol-up' || action === 'vol-down')) {
    const current = await audioStatus({ local, platform, execImpl });
    if (!current.ok || current.volume == null) {
      return { ok: false, status: 400,
        error: current.error || 'No pude leer el volumen de Windows.' };
    }
    const target = clampPct(current.volume + (action === 'vol-up' ? 5 : -5));
    return audioAction({ action: 'vol-set', value: target },
      { local, platform, execImpl });
  }
  const commands = audioCommands(platform, action, body.value, body.pid);
  if (!commands) {
    return { ok: false, status: 400,
      error: `Audio no soportado en ${platform}.` };
  }
  let scriptStatus = null;
  for (const [cmd, args] of commands) {
    const r = await execImpl(cmd, args);
    const parsed = platform === 'win32' ? parseWindowsAudio(r.stdout) : null;
    if (!r.ok || (parsed && parsed.ok !== true)) {
      return { ok: false, status: 400,
        error: `No se pudo (${cmd}): ${(parsed && parsed.error) || r.error || 'sin detalle'}` };
    }
    if (parsed && parsed.ok === true) scriptStatus = parsed;
  }
  const status = scriptStatus
    ? windowsAudioStatus(scriptStatus, platform)
    : await audioStatus({ local, platform, execImpl });
  return { ok: true, label: 'Audio actualizado.', audio: status };
}
