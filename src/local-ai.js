import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Sesiones locales de IA (v0.10.0): detecta sesiones de Claude Code y
// Codex en la PC del agente local leyendo SOLO metadatos del sistema
// de archivos (cantidad de archivos de sesión y fecha de modificación).
// Nunca lee el contenido de las conversaciones ni claves, y nada sale
// de la PC salvo conteos y antigüedad.
//
// Rutas estándar documentadas:
// - Claude Code: ~/.claude/projects/<proyecto>/<sesión>.jsonl
//   (CLAUDE_CONFIG_DIR puede mover ~/.claude).
// - Codex: $CODEX_HOME/sessions/AAAA/MM/DD/rollout-*.jsonl
//   (CODEX_HOME default ~/.codex).
// Overrides del dueño: DECK_CLAUDE_DIR / DECK_CODEX_DIR.

export function localAiDirs(env = {}, home = homedir(), dirs = {}) {
  return [
    { id: 'claude-code', name: 'Claude Code',
      dir: env.DECK_CLAUDE_DIR || dirs.claude
        || join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects') },
    { id: 'codex', name: 'Codex',
      dir: env.DECK_CODEX_DIR || dirs.codex
        || join(env.CODEX_HOME || join(home, '.codex'), 'sessions') },
    // v0.20.0: OpenCode guarda sesiones en su data dir; Cursor en
    // ~/.cursor/projects (transcripts) — solo metadatos, como el resto.
    { id: 'opencode', name: 'OpenCode',
      dir: env.DECK_OPENCODE_DIR || dirs.opencode
        || join(env.XDG_DATA_HOME || join(home, '.local', 'share'),
          'opencode', 'storage', 'session'),
      extensions: ['.json', '.jsonl'] },
    { id: 'cursor', name: 'Cursor',
      dir: env.DECK_CURSOR_DIR || dirs.cursor || join(home, '.cursor', 'projects'),
      extensions: ['.jsonl', '.json', '.txt'] },
  ];
}

function scanSessions(dir, { maxDepth = 5, maxFiles = 5000, extensions = ['.jsonl'] } = {}) {
  let count = 0;
  let lastAt = 0;
  let active = 0;
  const now = Date.now();
  const walk = (path, depth) => {
    if (depth > maxDepth || count > maxFiles) return;
    let entries;
    try { entries = readdirSync(path, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
        count += 1;
        try {
          const mtime = statSync(full).mtimeMs;
          if (mtime > lastAt) lastAt = mtime;
          if (now - mtime < 10 * 60_000) active += 1;
        } catch { /* archivo que desapareció: se ignora */ }
      }
    }
  };
  walk(dir, 0);
  return { count, lastAt: lastAt || null, active };
}

export function localAiSessions({ env = {}, home = homedir(), local = true, dirs = {} } = {}) {
  if (!local) {
    return { ok: false, local: false,
      error: 'Las sesiones locales de IA son de tu PC: solo con el agente local.' };
  }
  const tools = localAiDirs(env, home, dirs).map(({ id, name, dir, extensions }) => {
    const found = existsSync(dir);
    const scan = found ? scanSessions(dir, { extensions }) : { count: 0, lastAt: null, active: 0 };
    return { id, name, found, ...scan,
      lastAtIso: scan.lastAt ? new Date(scan.lastAt).toISOString() : null };
  });
  return { ok: true, local: true, tools,
    anyFound: tools.some((t) => t.found && t.count > 0) };
}
export const LOCAL_AI_ENV_VARS = [
  ['DECK_CLAUDE_DIR', 'Carpeta de sesiones de Claude Code si no es ~/.claude/projects.'],
  ['DECK_CODEX_DIR', 'Carpeta de sesiones de Codex si no es ~/.codex/sessions.'],
  ['DECK_OPENCODE_DIR', 'Carpeta de sesiones de OpenCode si no es ~/.local/share/opencode/storage/session.'],
  ['DECK_CURSOR_DIR', 'Carpeta de proyectos de Cursor si no es ~/.cursor/projects.'],
];
