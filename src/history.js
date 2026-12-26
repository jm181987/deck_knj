import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Histórico de stats (v0.9.0): muestras de la última hora para el widget
// history-chart. Se muestrea cada ~15 s y al pedir /api/stats (con un
// mínimo entre muestras para no inundar si el panel pollea rápido).
// Persiste en data/stats-history.json con escritura acotada: como mucho
// una escritura por minuto, el archivo nunca pasa de ~240 muestras.

const numOrNull = (v) => {
  const n = Number(v);
  return v === null || v === undefined || !Number.isFinite(n) ? null : n;
};
const rateOrNull = (v) => {
  const n = numOrNull(v);
  return n === null ? null : Math.max(0, Math.round(n));
};

export function sampleFromStats(stats, at = Date.now()) {
  return {
    at: new Date(at).toISOString(),
    cpu: numOrNull(stats?.cpu?.percent),
    ram: numOrNull(stats?.ram?.usedPercent),
    rx: rateOrNull(stats?.network?.rxRate),
    tx: rateOrNull(stats?.network?.txRate),
    battery: numOrNull(stats?.pcBattery?.percent),
  };
}

export class StatsHistory {
  constructor(dataDir, {
    retentionMs = 60 * 60_000,
    minGapMs = 10_000,
    writeIntervalMs = 60_000,
    maxSamples = 300,
  } = {}) {
    this.path = join(dataDir, 'stats-history.json');
    this.retentionMs = retentionMs;
    this.minGapMs = minGapMs;
    this.writeIntervalMs = writeIntervalMs;
    this.maxSamples = maxSamples;
    this.samples = [];
    this.lastWriteAt = 0;
    this.timer = null;
    mkdirSync(dirname(this.path), { recursive: true });
    if (existsSync(this.path)) {
      try {
        const raw = JSON.parse(readFileSync(this.path, 'utf8'));
        if (Array.isArray(raw?.samples)) {
          this.samples = raw.samples.filter((s) => s && !Number.isNaN(Date.parse(s.at)))
            .map((s) => ({
              at: new Date(s.at).toISOString(),
              cpu: numOrNull(s.cpu), ram: numOrNull(s.ram),
              rx: rateOrNull(s.rx), tx: rateOrNull(s.tx),
              battery: numOrNull(s.battery),
            }));
        }
      } catch { this.samples = []; /* archivo corrupto: se empieza de cero */ }
    }
    this.prune(Date.now());
  }
  prune(now = Date.now()) {
    const cutoff = now - this.retentionMs;
    this.samples = this.samples
      .filter((s) => Date.parse(s.at) >= cutoff)
      .slice(-this.maxSamples);
  }
  // Registra una muestra si pasó el mínimo desde la anterior.
  // Devuelve la muestra guardada o null si se salteó por cercanía.
  record(stats, at = Date.now()) {
    const last = this.samples[this.samples.length - 1];
    if (last && at - Date.parse(last.at) < this.minGapMs) return null;
    const sample = sampleFromStats(stats, at);
    this.samples.push(sample);
    this.prune(at);
    this.persist(at);
    return sample;
  }
  persist(now = Date.now(), { force = false } = {}) {
    if (!force && now - this.lastWriteAt < this.writeIntervalMs) return false;
    this.lastWriteAt = now;
    try {
      writeFileSync(this.path, JSON.stringify({ samples: this.samples }) + '\n');
      return true;
    } catch { return false; /* el histórico nunca rompe el agente */ }
  }
  flush() { return this.persist(Date.now(), { force: true }); }
  view(now = Date.now()) {
    this.prune(now);
    return { samples: this.samples.map((s) => ({ ...s })) };
  }
  start(collect, intervalMs = 15_000) {
    if (this.timer || typeof collect !== 'function') return;
    this.timer = setInterval(() => {
      Promise.resolve()
        .then(collect)
        .then((stats) => { if (stats) this.record(stats); })
        .catch(() => { /* best-effort */ });
    }, intervalMs);
    this.timer.unref?.();
  }
  stop() { clearInterval(this.timer); this.timer = null; }
}
