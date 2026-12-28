// What every model call cost: time, tokens, speed, failures. Only numbers and short error texts are kept, never the words of a request or a
// reply, and never a key. The log is a file in .prose/logs, hidden in the window until the person opens it, and it can be turned off or cleared.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { redact } from './provider.ts';

export type Row = { t: string; provider: string; model: string; job: string; ok: boolean; inTok: number; outTok: number; sec: number; tps: number; used?: number; saved?: number; error?: string };
const dir = () => process.env.PROSE_LOG_DIR ?? join(import.meta.dirname, '../../.prose/logs'), file = () => join(dir(), 'usage.jsonl'), MAX = 5_000_000;

/** `PROSE_LOG=off` or `logging: false` in the saved choice: nothing is written. Never breaks the job it belongs to. */
export function note(c: { provider?: string; model: string; apiKey?: string; logging?: boolean }, r: { ok: boolean; inTok?: number; outTok?: number; sec: number; used?: number; saved?: number; error?: string }) {
  if (process.env.PROSE_LOG === 'off' || c.logging === false) return;
  try {
    mkdirSync(dir(), { recursive: true, mode: 0o700 }); const f = file(); if (existsSync(f) && statSync(f).size > MAX) renameSync(f, join(dir(), 'usage.old.jsonl'));
    const row: Row = { t: new Date().toISOString(), provider: c.provider ?? 'local', model: c.model, job: basename(process.argv[1] ?? 'prose').replace(/\.ts$/, ''), ok: r.ok, inTok: r.inTok ?? 0, outTok: r.outTok ?? 0, sec: Math.round(r.sec * 100) / 100, tps: r.sec > 0 && r.outTok ? Math.round((r.outTok / r.sec) * 10) / 10 : 0, ...(r.used !== undefined ? { used: r.used } : {}), ...(r.saved ? { saved: r.saved } : {}), ...(r.error ? { error: redact(r.error, c.apiKey).slice(0, 200) } : {}) };
    appendFileSync(f, JSON.stringify(row) + '\n', { mode: 0o600 });
  } catch { /* a full disk must not stop a design */ }
}
export function rows(max = 5000, f = file()): Row[] {
  try { return readFileSync(f, 'utf8').trim().split('\n').slice(-max).flatMap((l) => { try { const r = JSON.parse(l); return typeof r?.model === 'string' ? [r as Row] : []; } catch { return []; } }); } catch { return []; }
}
const pct = (a: number[], q: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
/** One line per provider and model. `since`: only calls after this time. */
export function summary(list = rows(), since = 0) {
  const by = new Map<string, Row[]>(); for (const r of list) if (Date.parse(r.t) >= since) { const k = `${r.provider}\n${r.model}`; by.set(k, [...(by.get(k) ?? []), r]); }
  return [...by].map(([k, a]) => { const [provider, model] = k.split('\n'), good = a.filter((r) => r.ok), secs = good.map((r) => r.sec), speed = good.filter((r) => r.tps > 0).map((r) => r.tps);
    return { provider, model, calls: a.length, failed: a.length - good.length, inTok: a.reduce((s, r) => s + r.inTok, 0), outTok: a.reduce((s, r) => s + r.outTok, 0), secAvg: round(secs.reduce((s, x) => s + x, 0) / (secs.length || 1)), secSlow: round(pct(secs, 0.95)), tps: round(speed.reduce((s, x) => s + x, 0) / (speed.length || 1)), compacted: a.filter((r) => r.saved).length, windowMax: Math.max(0, ...a.map((r) => r.used ?? 0)) }; });
}
export const clearLog = () => { for (const n of ['usage.jsonl', 'usage.old.jsonl']) rmSync(join(dir(), n), { force: true }); };
