// Compares two versions of code that keeps something: caches, queues, helpers with several methods. Single calls cannot show that, short stories can.
// A story says what somebody does and what comes back. Nobody has to work the results out: the two versions show them.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runNode } from './box.ts';
import { isTest, type Files } from './files.ts';
import { functionsOf, type Difference } from './twin.ts';

/** Does a function give back something with methods of its own? */
export const stateful = (files: Files): boolean => Object.entries(files).some(([f, t]) => /\.m?js$/.test(f) && !isTest(f) && t.split(/^(?=export\s)/m).some((x) => /^export\s+class\b/.test(x) || (/^export\b/.test(x) && /(?:\breturn|=>)\s*\(?\s*\{(?:[\s\S]*?(?:^|[{,]))??\s*(?:async\s+)?(?!if\b|for\b|while\b|switch\b|catch\b|function\b)(?:\w+\s*\([^()]*\)\s*\{|\w+\s*:\s*(?:async\s*)?(?:\([^()]*\)|\w+)\s*=>)/m.test(x))));

export const storyGuide = `You write a second, separate version of a small program. It is compared with the first one to find mistakes, so work from the request alone and read every word of it.

First write a short plan, at most 8 lines: every rule of the request, and how you do it. When the request lists faults, those words say what goes wrong today. Right is the opposite of the fault: when "a free ticket costs 5" is a fault, it must cost 0. An example in the request is always right. Then only files. Each file starts with a line with === and its path:
- the files with the listed functions, the same names and paths, whole.
- stories.js: 8 to 10 short stories, one for each rule and one for two rules at once. Each one uses the code like somebody would and returns a list of everything that came back, without saying what is right. Choose stories where a mistake would show: each limit exactly, the same thing twice, taking something back twice, changing something in the middle.

=== src/counter.js
export function createCounter() { let n = 0; return { add() { return ++n; }, get: () => n }; }
=== stories.js
export const stories = {
  'adding twice': ({ createCounter }) => { const c = createCounter(), seen = []; seen.push(c.add()); seen.push(c.add()); seen.push(c.get()); return seen; },
};`;

const RUNNER = `import { readFileSync } from 'node:fs'; import { stories } from './stories.js';
const { where } = JSON.parse(readFileSync('job.json', 'utf8')), api = {}; for (const side of ['mine', 'other']) { api[side] = {}; for (const f of where) Object.assign(api[side], await import('./' + side + '/' + f)); }
const show = (v) => JSON.stringify(v, (_, x) => (x === undefined ? '(nothing)' : typeof x === 'function' ? '(a function)' : x instanceof Error ? 'error: ' + x.message : x instanceof Map || x instanceof Set ? [...x] : typeof x === 'bigint' ? String(x) : Object.is(x, -0) ? '-0' : x)) ?? '(nothing)';
const run = async (side, f) => { let clock; try { return show(await Promise.race([f(api[side]), new Promise((_, no) => { clock = setTimeout(() => no(new Error('it never ends')), 1000); })])); } catch (e) { return 'an error: ' + (e?.message ?? e); } finally { clearTimeout(clock); } };
const out = []; for (const [name, f] of Object.entries(stories).slice(0, 14)) { if (typeof f !== 'function') continue; const [a, b] = await Promise.all([run('mine', f), run('other', f)]); if (a === b || a !== await run('mine', f)) continue; out.push({ call: '"' + name + '": ' + String(f).slice(0, 900), mine: a.slice(0, 400), other: b.slice(0, 400), kind: name }); }
console.log('@@' + JSON.stringify(out)); process.exit(0);`;

/** Undefined: the stories could not be played. A story that gives something else each time is left out. */
export async function differStories(mine: Files, other: Files, stories: string, signal?: AbortSignal): Promise<Difference[] | undefined> {
  const names = [...new Set([...Object.values(functionsOf(other)), ...Object.keys(other).filter((f) => /\.m?js$/.test(f) && /^export\s+class\b/m.test(other[f]))])].filter((f) => mine[f] !== undefined); if (!names.length) return undefined; const dir = mkdtempSync(join(tmpdir(), 'prose-story-'));
  try {
    for (const [side, files] of [['mine', mine], ['other', { ...mine, ...other }]] as const) for (const [f, t] of Object.entries(files)) if (/\.(m?js|json)$/.test(f) && !isTest(f)) { mkdirSync(dirname(join(dir, side, f)), { recursive: true }); writeFileSync(join(dir, side, f), t); }
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); writeFileSync(join(dir, 'run.mjs'), RUNNER); writeFileSync(join(dir, 'stories.js'), stories); writeFileSync(join(dir, 'job.json'), JSON.stringify({ where: names }));
    const r = await runNode(['run.mjs'], dir, { seconds: 15, signal }), at = r.out.lastIndexOf('@@'); return at < 0 ? undefined : JSON.parse(r.out.slice(at + 2).split('\n')[0]);
  } catch { return undefined; } finally { rmSync(dir, { recursive: true, force: true }); }
}
