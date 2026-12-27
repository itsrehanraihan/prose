// node src/site-cli.ts <page folder> [--out folder]             turns a page made by Dez into a website and tests it
// node src/site-cli.ts --from <site folder> --note "Book should lead to the prices"   the same page again, with other links
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { lookAt } from '../packs/code/look.ts';
import { runTests } from '../packs/code/tests.ts';
import { choose, readPage, wrongChoice, writeSite, type Choice } from './site.ts';
const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, from: { type: 'string' }, note: { type: 'string' } } });
const old = o.from && JSON.parse(readFileSync(join(o.from, 'receipt.json'), 'utf8')) as { page: string; choice: Choice } | undefined, page = positionals[0] ?? (old || undefined)?.page; if (old && !o.note?.trim()) { console.error('Say what should change with --note'); process.exit(1); }
if (!page) { console.error('Say which page, for example: npm run site -- .prose/pages/2026-12-26T08-19-29'); process.exit(1); }
const from = resolve(page), dir = resolve(o.out ?? join(import.meta.dirname, '../.prose/sites', new Date().toISOString().slice(0, 19).replaceAll(':', '-'))), p = readPage(from), t0 = performance.now();
mkdirSync(dir, { recursive: true }); const kept = join(dir, 'choice.json');
let c: Choice | undefined = existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : undefined; if (c && wrongChoice(c, p).length) c = undefined;
if (!c) { c = await choose(p, { ...(old && { note: o.note, before: old.choice }), onTry: (n, bad, s) => console.log(`Links, try ${n}: ${bad.length ? bad.join(' ; ') : 'ok'}, ${s.toFixed(0)} s`) }); writeFileSync(kept, JSON.stringify(c, null, 1)); }
for (const l of c.guessed ?? []) console.log(`Look at this: "${l}" leads to ${c.links[l]}, Prose chose that. Say where it should lead if that is wrong`);
const site = join(dir, 'site'); writeSite(p, c, site);
const tested = await runTests(site, ['test/site.test.js']); console.log(`Tests: ${tested.passed} pass, ${tested.failed.length} fail`); for (const f of tested.failed) console.log(`  - ${f.name}: ${f.why}`);
const picture = (s: string) => [`${s}-photos.png`, `${s}.png`].map((f) => join(from, f)).find((f) => existsSync(f));
const seen = await lookAt(site, [{ size: 'desktop', width: 1440, picture: picture('desktop') }, { size: 'tablet', width: 810, picture: picture('tablet') }, { size: 'phone', width: 360, picture: picture('phone') }, ...[320, 600, 1100, 1920].map((width) => ({ size: `${width} wide`, width }))], (n, png) => writeFileSync(join(dir, `${n}.png`), png));
for (const s of seen) { console.log(`${s.size}: ${s.same === undefined ? '' : `${s.same} percent the same as the design, ${s.height} px high, design ${s.design} px. `}${s.problems.length ? `${s.problems.length} problem(s)` : 'no problems'}`); for (const x of s.problems) console.log(`  - ${x}`); }
const bad = tested.failed.length + seen.reduce((n, s) => n + s.problems.length, 0);
writeFileSync(join(dir, 'receipt.json'), JSON.stringify({ request: o.note ?? `Website of ${p.plan.name}`, name: p.plan.name, status: bad ? 'open' : 'passed', page: from, choice: c, tests: { passed: tested.passed, failed: tested.failed }, seen, seconds: Math.round((performance.now() - t0) / 1000) }, null, 1));
console.log(`${bad ? `Not finished, ${bad} problem(s)` : 'Done'}: ${site}`); console.log(`Receipt: ${dir}`); process.exitCode = bad ? 2 : 0;
