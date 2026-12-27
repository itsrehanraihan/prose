// What makes an agent this agent, in one file each: agents/<id>/config.json and brief.md. What the person changes is kept apart in
// .prose/config/<id>.json, so the original is always there to go back to. Read again for every job.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What the person wants from an agent. `before`: words put in front of the request. `direct`: no questions and no plan. */
export type Mode = { id: string; name: string; job: string; hint: string; examples: string[]; before?: string; direct?: boolean };
/** How a design is used decides its type sizes: on a screen, printed (72 units an inch), looked at, or as a mark. */
export type Use = 'screen' | 'print' | 'display' | 'mark';
/** A kind of design Dez knows. `h` 0: as tall as its content. `frames`: usually this many side by side. */
export type SizeRow = { name: string; words: string; w: number; h: number; use: Use; frames?: number };
export type Config = { about: string; brief: string; rules: string; questions: boolean; rounds: number; checksOff: string[]; modes: Mode[]; sizes?: SizeRow[] };
export const USES: Use[] = ['screen', 'print', 'display', 'mark'], MOST_FRAMES = 6;
/** Checks that are a matter of taste. Broken layouts, lost words and wrong sizes are always caught. */
export const CHECKS: Record<string, [string, string][]> = { dez: [['contrast', 'Text is easy to read on its background'], ['small-text', 'No text is too small'], ['spacing', 'Space between parts is even'], ['edge', 'Text keeps away from the edge'], ['hierarchy', 'Titles are larger than what is below them'], ['columns', 'Columns start at the same height'], ['small-photos', 'Photos are large enough to see'], ['touch-target', 'Buttons on phones are large enough to tap'], ['empty', 'A fixed canvas is used, not left half empty']] };
const HOME = process.env.PROSE_CONFIG ?? join(process.env.PROSE_MEMORY ?? join(import.meta.dirname, '../.prose/memory'), '../config'), KEYS = ['about', 'brief', 'rules', 'questions', 'rounds', 'checksOff', 'modes', 'sizes'] as const;
const fileOf = (agent: string, home: string) => { if (!/^[a-z]+$/.test(agent)) throw new Error('No such agent'); return join(home, `${agent}.json`); };
export function original(agent: string): Config { const dir = join(import.meta.dirname, '../agents', agent), f = join(dir, 'config.json'); if (!/^[a-z]+$/.test(agent) || !existsSync(f)) throw new Error(`No config for ${agent}`); return { ...JSON.parse(readFileSync(f, 'utf8')), brief: readFileSync(join(dir, 'brief.md'), 'utf8').trim() }; }
const changesOf = (agent: string, home: string): Partial<Config> => { const f = fileOf(agent, home); if (!existsSync(f)) return {}; try { return JSON.parse(readFileSync(f, 'utf8')); } catch { throw new Error(`The config file of ${agent} cannot be read: ${f}`); } };
export const changed = (agent: string, home = HOME): string[] => Object.keys(changesOf(agent, home));
export function configOf(agent: string, home = HOME): Config {
  const base = original(agent), c = { ...base, ...changesOf(agent, home) }, p = wrongConfig(agent, c, base); // the file may have been edited by hand
  if (p.length) throw new Error(`The config of ${agent} has a mistake: ${p[0]}. Repair it, or go back to the original`);
  return c;
}

const text = (x: unknown, max: number, empty = false): x is string => typeof x === 'string' && x.length <= max && (empty || !!x.trim()), whole = (x: unknown, a: number, b: number) => Number.isInteger(x) && (x as number) >= a && (x as number) <= b;
export function wrongConfig(agent: string, c: Config, base = original(agent)): string[] {
  const p: string[] = [];
  if (!text(c.about, 300)) p.push('The short description must have 1 to 300 characters');
  if (!text(c.brief, 6000)) p.push('The brief must have 1 to 6000 characters');
  if (!text(c.rules, 2000, true)) p.push('The rules may have at most 2000 characters');
  if (typeof c.questions !== 'boolean') p.push('"questions" must be true or false');
  if (!whole(c.rounds, 1, 8)) p.push('The number of tries must be 1 to 8');
  if (!Array.isArray(c.checksOff) || c.checksOff.some((x) => !(CHECKS[agent] ?? []).some(([id]) => id === x))) p.push('One of the checks cannot be turned off');
  const jobs = new Set(base.modes.map((m) => m.job));
  if (!Array.isArray(c.modes) || c.modes.length > 12 || (base.modes.length && !c.modes.length)) p.push('There must be 1 to 12 tasks');
  else {
    c.modes.forEach((m, i) => { const n = `Task ${i + 1}`; if (!m || !/^[a-z0-9-]{1,40}$/.test(m.id ?? '')) return p.push(`${n} needs an id of small letters`); if (!text(m.name, 30)) p.push(`${n} needs a name of at most 30 characters`); if (!jobs.has(m.job)) p.push(`${n} has a kind of work this agent cannot do`); if (!text(m.hint, 300, true)) p.push(`${n}: the hint is too long`); if (m.before !== undefined && !text(m.before, 600, true)) p.push(`${n}: the words before the request are too long`); if (!Array.isArray(m.examples) || m.examples.length > 8 || m.examples.some((x) => !text(x, 300))) p.push(`${n} may have at most 8 examples`); });
    if (new Set(c.modes.map((m) => m?.id)).size < c.modes.length) p.push('Two tasks have the same id');
  }
  if (base.sizes) {
    if (!Array.isArray(c.sizes) || c.sizes.length > 80) p.push('There may be at most 80 sizes');
    else c.sizes.forEach((s, i) => { const n = s?.name ? `"${s.name}"` : `Size ${i + 1}`; if (!text(s?.name, 40) || /[,\n]/.test(s.name)) return p.push(`${n} needs a name of at most 40 characters, without a comma`); if (!text(s.words, 400) || !wordsIn(s).length) p.push(`${n} needs at least one word to recognise it by`); if (!whole(s.w, 16, 6000)) p.push(`${n}: the width must be 16 to 6000`); if (s.h !== 0 && !whole(s.h, 16, 6000)) p.push(`${n}: the height must be 16 to 6000, or 0 to grow with the content`); if (!USES.includes(s.use)) p.push(`${n}: choose how it is used`); if (s.frames !== undefined && !whole(s.frames, 1, MOST_FRAMES)) p.push(`${n}: 1 to ${MOST_FRAMES} frames`); });
  }
  return p;
}
export const wordsIn = (s: SizeRow): string[] => s.words.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
/** Keeps what the person changed. What is the same as the original is not written down, so later improvements still arrive. */
export function change(agent: string, patch: Partial<Config>, home = HOME): Config {
  const base = original(agent), next = { ...base, ...changesOf(agent, home) } as Config;
  for (const k of KEYS) if (patch[k] !== undefined) (next as any)[k] = patch[k];
  const p = wrongConfig(agent, next, base); if (p.length) throw new Error(p[0]);
  const own = Object.fromEntries(KEYS.filter((k) => next[k] !== undefined && JSON.stringify(next[k]) !== JSON.stringify(base[k])).map((k) => [k, next[k]])), f = fileOf(agent, home);
  if (!Object.keys(own).length) { rmSync(f, { force: true }); return next; }
  mkdirSync(home, { recursive: true }); writeFileSync(`${f}.new`, JSON.stringify(own, null, 1)); renameSync(`${f}.new`, f); return next;
}
/** Back to the original. The changed version stays next to it as <id>.before.json. */
export function reset(agent: string, home = HOME): void { const f = fileOf(agent, home); if (existsSync(f)) renameSync(f, join(home, `${agent}.before.json`)); }
export const rulesText = (agent: string, home = HOME): string => { const r = configOf(agent, home).rules.trim(); return r ? `\n\n=== Rules this person set for you\nFollow them in every job. Only the request itself wins over them.\n${r}` : ''; };
