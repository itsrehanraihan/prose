// Follows one failing call like a debugger: what went in, and at which line the answer came out. No model is needed.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { runNode } from './box.ts';
import { isTest, type Files } from './files.ts';
import { functionsOf, type Call } from './twin.ts';

const FOLLOW = `import { Session } from 'node:inspector/promises'; import { readFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const { call: [name, args], file } = JSON.parse(readFileSync('job.json', 'utf8')), url = pathToFileURL(file).href, text = readFileSync(file, 'utf8'), s = new Session(); s.connect(); await s.post('Profiler.enable'); await s.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
const m = await import(url); await s.post('Profiler.takePreciseCoverage'); let threw = false; try { await m[name](...args); } catch { threw = true; }
const fns = (await s.post('Profiler.takePreciseCoverage')).result.find((r) => r.url === url)?.functions ?? [], f = fns.find((x) => x.functionName === name && x.ranges[0].count > 0); if (threw || !f) { console.log('@@null'); process.exit(0); }
const inside = (r, at) => r.startOffset <= at && at < r.endOffset, small = (l, at) => l.filter((r) => inside(r, at)).sort((a, b) => (a.endOffset - a.startOffset) - (b.endOffset - b.startOffset))[0], others = fns.filter((x) => x !== f && x.ranges[0].startOffset > f.ranges[0].startOffset && x.ranges[0].endOffset <= f.ranges[0].endOffset), out = [];
for (const r of text.matchAll(/\\breturn\\b/g)) { const at = r.index, from = text.lastIndexOf('\\n', at) + 1; if (!inside(f.ranges[0], at) || others.some((x) => inside(x.ranges[0], at)) || /\\/\\/|^\\s*\\*/.test(text.slice(from, at)) || !(small(f.ranges, at)?.count > 0)) continue; const to = text.indexOf('\\n', at); out.push([text.slice(0, at).split('\\n').length, text.slice(from, to < 0 ? undefined : to).trim()]); }
console.log('@@' + JSON.stringify(out.length === 1 ? out[0] : null)); process.exit(0);`;

const read = (out: string) => { const at = out.lastIndexOf('@@'); try { return at < 0 ? null : JSON.parse(out.slice(at + 2).split('\n')[0]); } catch { return null; } };
const inBox = async <T>(files: Files, use: (dir: string) => Promise<T>): Promise<T | undefined> => { const dir = mkdtempSync(join(tmpdir(), 'prose-trace-')); try { for (const [f, t] of Object.entries({ 'package.json': '{"type":"module"}', ...files })) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); } return await use(dir); } catch { return undefined; } finally { rmSync(dir, { recursive: true, force: true }); } };
export const words = ([name, args]: Call) => `${name}(${args.map((a) => JSON.stringify(a)).join(', ')})`;

/** "The answer of isOpen(…) comes from src/hours.js line 6: if (!entry) return false;" */
export async function follow(files: Files, call: Call): Promise<string> {
  const file = functionsOf(files)[call[0]]; if (!file) return '';
  const r = await inBox({ ...files, 'follow.mjs': FOLLOW, 'job.json': JSON.stringify({ call, file }) }, async (d) => read((await runNode(['follow.mjs'], d, { seconds: 6 })).out)) as [number, string] | null | undefined;
  return r ? `The answer of ${words(call).slice(0, 300)} comes from ${file} line ${r[0]}: ${r[1].slice(0, 160)}` : '';
}
/** What a call gives, as JSON. Empty when it throws or gives something JSON cannot hold. */
export async function given(files: Files, call: Call): Promise<string> {
  const file = functionsOf(files)[call[0]]; if (!file) return '';
  const code = `import { readFileSync } from 'node:fs'; import { isDeepStrictEqual as same } from 'node:util'; const { call: [n, a], file } = JSON.parse(readFileSync('job.json', 'utf8')), m = await import('./' + file); let v; try { v = await m[n](...a); } catch { process.exit(0); } const j = JSON.stringify(v); console.log('@@' + JSON.stringify(j !== undefined && same(JSON.parse(j), v) ? j : null)); process.exit(0);`;
  return (await inBox({ ...files, 'given.mjs': code, 'job.json': JSON.stringify({ call, file }) }, async (d) => read((await runNode(['given.mjs'], d, { seconds: 6 })).out))) ?? '';
}
/** The last call a failing test made before it failed. */
export async function lastCall(files: Files, test: string, name: string): Promise<Call | undefined> {
  const where = functionsOf(files), copy: Files = { ...files };
  for (const f of new Set(Object.values(where))) { const own = `${f.replace(/\.m?js$/, '')}.own.mjs`, names = Object.keys(where).filter((n) => where[n] === f); copy[own] = files[f];
    copy[f] = `import * as m from './${basename(own)}';\nexport * from './${basename(own)}';\nimport { writeFileSync } from 'node:fs';\nconst w = (n) => (...a) => { const top = !globalThis.__in; if (top) { globalThis.__in = true; try { writeFileSync(process.env.TMPDIR + '/last.json', JSON.stringify([n, a])); console.log('@@' + JSON.stringify([n, a])); } catch {} } try { return m[n](...a); } finally { if (top) globalThis.__in = false; } };\n${names.map((n) => `export const ${n} = w('${n}');`).join('\n')}\n`; }
  const c = await inBox(copy, async (d) => { const r = await runNode(['--test-reporter=tap', `--test-name-pattern=^${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`, test], d, { seconds: 8 }), l = [...r.out.matchAll(/@@(\[.*\])/g)].at(-1)?.[1]; return l ? JSON.parse(l) : undefined; });
  return Array.isArray(c) && isTest(test) ? (c as Call) : undefined;
}
