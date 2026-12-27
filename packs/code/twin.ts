// Finds slips by comparing. A second version, written without seeing the first, gets the same calls. Where the two disagree, one of them is wrong.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runNode } from './box.ts';
import { isTest, type Files } from './files.ts';

export type Call = [name: string, args: unknown[]];
export type Difference = { call: string; mine: string; other: string; kind?: string; args?: Call };
export const functionsOf = (files: Files): Record<string, string> => Object.fromEntries(Object.entries(files).filter(([f]) => /\.m?js$/.test(f) && !isTest(f)).flatMap(([f, t]) => [...t.matchAll(/^export\s+(?:async\s+)?(?:function\s+(\w+)|const\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)/gm)].map((m) => [m[1] ?? m[2], f])));

export const twinGuide = `You write a second, separate version of a small program. It is compared with the first one to find mistakes, so work from the request alone and read every word of it.

First write a short plan, at most 8 lines: every rule of the request, and how you do it. When the request lists faults, those words say what goes wrong today. Right is the opposite of the fault: when "a free ticket costs 5" is a fault, it must cost 0. An example in the request is always right. Then only files. Each file starts with a line with === and its path:
- the files with the listed functions, the same names and paths, whole. Leave out everything that needs a page.
- calls.json: 16 calls for these functions, with short values, as a list of [name, [arguments]], in JSON, without results. Choose the calls where a mistake would show: each limit exactly, one below and one above, every kind of wrong input the request speaks of in a separate call, two rules at once, first and last of a row, nothing given. Only values of the kind the request describes: no null, no undefined, no number where text belongs.

=== src/price.js
export const withTax = (cents) => Math.round(cents * 1.2);
=== calls.json
[["withTax", [101]], ["withTax", [0]]]`;

/** The calls in an answer. One that is not correct JSON is left out, the others stay. */
export function readCalls(text: string): Call[] {
  const ok = (c: unknown): c is Call => Array.isArray(c) && c.length === 2 && typeof c[0] === 'string' && Array.isArray(c[1]); try { const all = JSON.parse(text); if (Array.isArray(all)) return all.filter(ok); } catch {}
  const out: Call[] = []; let depth = 0, from = 0, quoted = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue; } if (c === '"') quoted = true; else if (c === '[' || c === '{') { if (++depth === 2) from = i; } else if (c === ']' || c === '}') { if (depth-- === 2) { try { const v = JSON.parse(text.slice(from, i + 1)); if (ok(v)) out.push(v); } catch {} } } }
  return out;
}
const sort = (v: unknown) => (Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v);
/** Leaves out calls with another kind of value than most calls have in that place. The request says nothing about those. */
export function sensible(calls: Call[]): Call[] {
  const most = new Map<string, string>(), seen = new Map<string, Map<string, number>>(); for (const [n, a] of calls) a.forEach((v, i) => { const m = seen.get(`${n} ${i}`) ?? new Map(); m.set(sort(v), (m.get(sort(v)) ?? 0) + 1); seen.set(`${n} ${i}`, m); });
  for (const [k, m] of seen) most.set(k, [...m].sort((a, b) => b[1] - a[1])[0][0]); return calls.filter(([n, a]) => a.every((v, i) => most.get(`${n} ${i}`) === sort(v)));
}
/** The calls in the answer, plus the same values put together in new ways. */
export function spread(calls: Call[], limit = 600): Call[] {
  const out = new Map<string, Call>(), add = (c: Call) => { const k = JSON.stringify(c); if (out.size < limit) out.set(k, c); }; calls.forEach(add);
  for (const name of new Set(calls.map((c) => c[0]))) {
    const mine = calls.filter((c) => c[0] === name), width = Math.max(...mine.map((c) => c[1].length)); if (width < 2 && !mine.some((c) => c[1][0] && typeof c[1][0] === 'object' && !Array.isArray(c[1][0]))) continue;
    const pools = Array.from({ length: width }, (_, i) => [...new Map(mine.filter((c) => c[1].length > i).map((c) => [JSON.stringify(c[1][i]), c[1][i]])).values()]);
    for (const c of mine) for (let i = 0; i < width; i++) for (const v of pools[i]) if (c[1].length > i) add([name, c[1].map((x, k) => (k === i ? v : x))]); // one value changed at a time
    if (width === 1) for (const c of mine) for (const d of pools[0] as Record<string, unknown>[]) for (const k of Object.keys(d ?? {})) if (c[1][0] && typeof c[1][0] === 'object') add([name, [{ ...(c[1][0] as object), [k]: d[k] }]]);
  }
  // Lists: the same entries put together in new ways, always the same ones for the same calls. A slip often shows only when two special entries meet.
  let seed = 7; const pick = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (const name of new Set(calls.map((c) => c[0]))) {
    const mine = calls.filter((c) => c[0] === name), width = Math.max(...mine.map((c) => c[1].length));
    for (let i = 0; i < width; i++) { const base = mine.filter((c) => Array.isArray(c[1][i])), pool = [...new Map(base.flatMap((c) => c[1][i] as unknown[]).map((v) => [JSON.stringify(v), v])).values()]; if (pool.length < 2) continue;
      for (let k = 0; k < 80; k++) { const c = base[pick(base.length)], left = [...pool], list: unknown[] = []; for (let n = Math.min(pool.length, 2 + (k % 4)); n > 0; n--) list.push(left.splice(pick(left.length), 1)[0]); add([name, c[1].map((x, j) => (j === i ? list : x))]); } }
  }
  return [...out.values()];
}

const RUNNER = `import { readFileSync } from 'node:fs';
const { calls, where, words } = JSON.parse(readFileSync('job.json', 'utf8')), mods = {}, load = async (side, f) => (mods[side + f] ??= await import('./' + side + '/' + f));
const one = async (side, [name, args]) => { const a = structuredClone(args), before = JSON.stringify(a); let r; try { r = { gives: await (await load(side, where[name]))[name](...a) }; } catch (e) { r = { throws: String(e?.message ?? e) }; } if (JSON.stringify(a) !== before) r.changed = true; return r; };
const odd = (v) => typeof v === 'function' || typeof v === 'symbol' || (v && typeof v === 'object' && (v instanceof Map || v instanceof Set || Object.values(v).some(odd)));
const free = (a, b, input) => [a, b].every((s) => typeof s === 'string' && /\\S \\S/.test(s) && !words.includes(s) && !input.includes(s)); // the words of a message were left open
const same = (a, b, input, deep) => { if (Object.is(a, b) || (a === 0 && b === 0)) return true; if (deep && free(a, b, input)) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false; if (a instanceof Date) return +a === +b; const k = (o) => Object.keys(o).filter((x) => o[x] !== undefined); const x = k(a), y = k(b); return x.length === y.length && x.every((n) => same(a[n], b[n], input, true)); };
const show = (r) => (r.throws !== undefined ? 'an error: ' + r.throws : JSON.stringify(r.gives) ?? 'undefined') + (r.changed ? ', and it changes what it was given' : '');
const kind = (a, b) => { if (a.throws !== undefined || b.throws !== undefined || !!a.changed !== !!b.changed) return 'error ' + (a.throws === undefined) + (b.throws === undefined) + !!a.changed + !!b.changed; const x = a.gives, y = b.gives; if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x)) return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => !same(x[k], y[k], '', true)).sort().join() + ' ' + (Object.keys(x).length > Object.keys(y).length); return JSON.stringify([x, y]).slice(0, 60); };
const out = []; for (const c of calls) { const [a, b] = [await one('mine', c), await one('other', c)]; if (odd(a.gives) || odd(b.gives)) continue; const input = JSON.stringify(c[1]); if ((a.throws === undefined) !== (b.throws === undefined) || !!a.changed !== !!b.changed || (a.throws === undefined && !same(a.gives, b.gives, input, false)) || (a.throws !== undefined && a.throws !== b.throws && [a.throws, b.throws].some((s) => words.includes(s)))) out.push({ call: c[0] + '(' + c[1].map((x) => JSON.stringify(x)).join(', ') + ')', mine: show(a).slice(0, 400), other: show(b).slice(0, 400), kind: kind(a, b), args: c }); }
console.log('@@' + JSON.stringify(out)); process.exit(0);`;

/** Runs both versions in the closed box. Undefined: they could not be compared. */
export async function differ(mine: Files, other: Files, calls: Call[], request: string, signal?: AbortSignal): Promise<Difference[] | undefined> {
  const where = functionsOf(mine), use = calls.filter((c) => where[c[0]] && functionsOf(other)[c[0]]); if (!use.length) return undefined; const dir = mkdtempSync(join(tmpdir(), 'prose-twin-'));
  try {
    for (const [side, files] of [['mine', mine], ['other', { ...mine, ...other }]] as const) for (const [f, t] of Object.entries(files)) if (/\.(m?js|json)$/.test(f) && !isTest(f)) { mkdirSync(dirname(join(dir, side, f)), { recursive: true }); writeFileSync(join(dir, side, f), t); }
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); writeFileSync(join(dir, 'run.mjs'), RUNNER); writeFileSync(join(dir, 'job.json'), JSON.stringify({ calls: spread(use), where, words: request }));
    const r = await runNode(['run.mjs'], dir, { seconds: 10, signal }), at = r.out.lastIndexOf('@@'); if (at < 0) return undefined; return JSON.parse(r.out.slice(at + 2).split('\n')[0]);
  } catch { return undefined; } finally { rmSync(dir, { recursive: true, force: true }); }
}
/** A few differences that are as unlike each other as possible, short ones first. */
export function choose(all: Difference[], n = 4): Difference[] {
  const kinds = new Map<string, Difference[]>(); for (const d of [...all].sort((a, b) => a.call.length - b.call.length)) { const k = `${d.call.split('(')[0]}|${d.kind ?? `${d.mine.slice(0, 40)}|${d.other.slice(0, 40)}`}`; kinds.set(k, [...(kinds.get(k) ?? []), d]); }
  const out: Difference[] = []; for (let i = 0; out.length < n && [...kinds.values()].some((l) => l[i]); i++) for (const l of kinds.values()) if (l[i] && out.length < n) out.push(l[i]); return out;
}
