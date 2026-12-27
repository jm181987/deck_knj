// Cambio automático de página por app/ventana activa (v0.20.0).
// Comandos FIJOS por SO, sin shell ni entrada del panel. Best-effort
// honesto: Wayland sin xdotool, macOS sin permiso de Accesibilidad o
// Windows sin PowerShell devuelven error claro, no un invento.
import { defaultExec } from './control.js';

export function activeWindowCommands(platform) {
  if (platform === 'win32') {
    const script = [
      'Add-Type @"',
      'using System; using System.Runtime.InteropServices; using System.Text;',
      'public class DeckFg {',
      ' [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
      ' [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
      ' [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
      '}',
      '"@',
      '$h=[DeckFg]::GetForegroundWindow(); $sb=New-Object System.Text.StringBuilder 512;',
      '[void][DeckFg]::GetWindowText($h,$sb,512); $pidOut=0;',
      '[void][DeckFg]::GetWindowThreadProcessId($h,[ref]$pidOut);',
      '$p=Get-Process -Id $pidOut -ErrorAction SilentlyContinue;',
      '[pscustomobject]@{app=$p.ProcessName;title=$sb.ToString();pid=[int]$pidOut} | ConvertTo-Json -Compress',
    ].join('\n');
    return [['powershell.exe', ['-NoProfile', '-NonInteractive',
      '-ExecutionPolicy', 'Bypass', '-Command', script]]];
  }
  if (platform === 'linux') {
    // X11: xdotool. Wayland: no hay API estándar sin portal; se declara.
    return [['xdotool', ['getactivewindow', 'getwindowname', 'getwindowpid']]];
  }
  if (platform === 'darwin') {
    const script = 'tell application "System Events" to set frontApp to name of first application process whose frontmost is true\n'
      + 'set winTitle to ""\n'
      + 'try\n tell application "System Events" to tell process frontApp to set winTitle to name of front window\nend try\n'
      + 'return frontApp & "\\n" & winTitle';
    return [['osascript', ['-e', script]]];
  }
  return null;
}

export function parseActiveWindow(platform, stdout) {
  const text = String(stdout || '').trim();
  if (!text) return null;
  if (platform === 'win32') {
    try {
      const data = JSON.parse(text.slice(text.indexOf('{')));
      return { app: String(data.app || ''), title: String(data.title || ''),
        pid: Number(data.pid) || null };
    } catch { return null; }
  }
  const lines = text.split('\n').map((l) => l.trim());
  if (platform === 'linux') {
    // xdotool imprime título y pid en líneas separadas.
    const pid = Number(lines[lines.length - 1]);
    return { app: '', title: lines.slice(0, -1).join(' ') || lines[0] || '',
      pid: Number.isInteger(pid) ? pid : null };
  }
  return { app: lines[0] || '', title: lines.slice(1).join(' '), pid: null };
}

export async function activeWindow({ local = false, platform = process.platform,
  execImpl = defaultExec, env = process.env } = {}) {
  if (!local) {
    return { ok: false, local: false,
      error: 'La ventana activa es de tu PC: solo con el agente local.' };
  }
  if (platform === 'linux' && env.XDG_SESSION_TYPE === 'wayland'
      && !env.DISPLAY) {
    return { ok: false, local: true, platform,
      error: 'Wayland no expone la ventana activa sin portal del compositor. Funciona en X11 con xdotool.' };
  }
  const commands = activeWindowCommands(platform);
  if (!commands) return { ok: false, local: true, error: `Ventana activa no soportada en ${platform}.` };
  const [cmd, args] = commands[0];
  const r = await execImpl(cmd, args);
  if (!r.ok) {
    const hint = platform === 'linux'
      ? 'Instalá xdotool (X11) para detectar la ventana activa.'
      : platform === 'darwin'
        ? 'macOS necesita permiso de Accesibilidad para System Events.'
        : 'PowerShell no respondió.';
    return { ok: false, local: true, platform,
      error: `No pude leer la ventana activa (${cmd}): ${r.error || 'sin detalle'}. ${hint}` };
  }
  const win = parseActiveWindow(platform, r.stdout);
  if (!win || (!win.app && !win.title)) {
    return { ok: false, local: true, platform,
      error: 'No hay ventana activa legible ahora.' };
  }
  return { ok: true, local: true, platform, ...win, at: new Date().toISOString() };
}

// Reglas del dueño: [{match, page}] match = texto contenido en app o
// título (sin distinguir mayúsculas), page = nombre o índice de página.
export function sanitizeActivePageRules(raw) {
  const rules = [];
  for (const rule of Array.isArray(raw) ? raw : []) {
    const match = String(rule?.match || '').trim().slice(0, 120);
    const page = typeof rule?.page === 'number'
      ? Math.max(0, Math.min(50, Math.round(rule.page)))
      : String(rule?.page || '').trim().slice(0, 80);
    if (!match || page === '') continue;
    rules.push({ match, page });
    if (rules.length >= 30) break;
  }
  return rules;
}
export function sanitizeActivePage(raw) {
  return {
    enabled: raw?.enabled === true,
    rules: sanitizeActivePageRules(raw?.rules),
  };
}
export function matchActivePage(win, rules, pages = []) {
  if (!win) return null;
  const haystack = `${win.app || ''} ${win.title || ''}`.toLowerCase();
  for (const rule of sanitizeActivePageRules(rules)) {
    if (!haystack.includes(rule.match.toLowerCase())) continue;
    if (typeof rule.page === 'number') {
      return rule.page < pages.length
        ? { pageIndex: rule.page, pageName: pages[rule.page]?.name || null, match: rule.match }
        : null;
    }
    const idx = pages.findIndex((p) =>
      String(p.name || '').toLowerCase() === rule.page.toLowerCase());
    if (idx >= 0) return { pageIndex: idx, pageName: pages[idx].name, match: rule.match };
  }
  return null;
}
