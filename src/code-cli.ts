// node src/code-cli.ts "A function that ..." [--in folder of an earlier result] [--no-memory]
// node src/code-cli.ts --in <folder> --right test|code [--question 1]   your answer to a question Cod asked
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import type { Files } from '../packs/code/files.ts';
import { runTests } from '../packs/code/tests.ts';
import { earlier, put, runCode, settle, type Outcome } from './code.ts';
import { configOf } from './config.ts';
import { taught } from './memory.ts';
const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { in: { type: 'string' }, right: { type: 'string' }, question: { type: 'string', default: '1' }, 'no-memory': { type: 'boolean' } } });
let request = positionals.join(' ').trim(); if (!request && !(o.right && o.in)) { console.error('Say what to build, for example: npm run code -- "A function that says if a shop is open"'); process.exit(1); }
const from = o.in && join(o.in, 'work'); if (from && !existsSync(from)) { console.error(`No earlier work in ${o.in}`); process.exit(1); }
let start: Files = from ? Object.fromEntries((readdirSync(from, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => { const p = join(f.parentPath, f.name); return [relative(from, p), readFileSync(p, 'utf8')]; })) : {};
const dir = join(import.meta.dirname, '../.prose/code', new Date().toISOString().slice(0, 19).replaceAll(':', '-')); mkdirSync(dir, { recursive: true });
const stop = new AbortController(); process.once('SIGINT', () => { console.log('\nStopping. Unfinished work will be undone.'); stop.abort(); });
type Receipt = Outcome & { request: string; settled?: string[] };
const old: Receipt | undefined = o.right && o.in ? JSON.parse(readFileSync(join(o.in, 'receipt.json'), 'utf8')) : undefined, q = old?.questions?.[Number(o.question) - 1];
if (o.right && (!q || !['test', 'code'].includes(o.right))) { console.error('There is no such question, or the answer is not "test" or "code"'); process.exit(1); }
const settled = [...(old?.settled ?? []), ...(q ? [`${q.text} You said: ${o.right === 'test' ? q.want || 'the test is right' : q.got || 'the code is right'}`] : [])], rest = (old?.questions ?? []).filter((x) => x !== q);
if (old && q && o.right === 'code') { // nothing has to be written, the answer becomes a test
  const files = settle(start, q, 'code'), work = join(dir, 'work'); mkdirSync(work, { recursive: true }); put(work, files);
  const t = await runTests(work, Object.keys(files).filter((f) => f.endsWith('.test.js'))), good = !t.failed.length && !t.late, status = !good ? 'best-effort' : rest.length ? 'unsure' : 'passed';
  writeFileSync(join(dir, 'receipt.json'), JSON.stringify({ ...old, files, status, questions: rest, settled, changed: Object.keys(files).filter((f) => files[f] !== start[f]), report: { ...old.report, tested: t } }, null, 1));
  console.log(`${good ? 'Your answer is kept as a test' : 'The tests do not pass'}. ${t.passed} test(s) pass.`); for (const x of rest) console.log(`  Your answer is needed: ${x.text}`); console.log(`Receipt: ${dir}`); process.exit(status === 'passed' ? 0 : 2);
}
if (old && q) { start = settle(start, q, 'test'); request = `${q.call ? `Settled by the person who asked: ${q.text.split(': should this give')[0]} must give ${q.want}.` : `Settled by the person who asked: the test "${q.name}" is right.`} The code does not do that yet. Repair it and keep everything else. The code was written for this request, which still counts:\n${old.request}`; }
start = earlier(start);
const r = await runCode({ request, dir: join(dir, 'work'), start, maxRounds: configOf('cod').rounds, memory: o['no-memory'] ? '' : taught('cod'), signal: stop.signal, onRound: (x) => { console.log(`Round ${x.n}: ${x.result}, ${x.seconds.toFixed(0)} s`); for (const p of x.problems) console.log(`  - ${p}`); } });
r.questions.push(...rest); if (r.status === 'passed' && r.questions.length) { r.status = 'unsure'; r.reason = 'a point needs your answer'; }
writeFileSync(join(dir, 'receipt.json'), JSON.stringify({ request: old?.request ?? request, settled, changed: Object.keys(r.files).filter((f) => r.files[f] !== start[f]), ...r }, null, 1));
console.log(`${{ passed: 'Done', unsure: 'Not sure yet', 'best-effort': 'Unfinished, best attempt kept', nothing: 'Nothing was added' }[r.status]}: ${r.reason}. ${r.report?.tested?.passed ?? 0} test(s) pass, ${r.rounds.length} round(s), ${r.seconds.toFixed(0)} s, ${r.inputTokens + r.outputTokens} tokens.`);
for (const x of r.questions) console.log(`  Your answer is needed: ${x.text}`);
if (r.report?.alone) console.log('  Not compared with a second version, so look at the edges yourself.');
for (const a of r.report?.aside ?? []) console.log(`  Set aside, please look: test "${a}"`);
for (const f of Object.keys(r.files)) if (r.files[f] !== start[f]) console.log(`  ${start[f] === undefined ? 'new' : 'changed'} ${f}`);
if (r.status !== 'nothing') console.log(`Receipt: ${dir}`); process.exitCode = r.status === 'passed' ? 0 : 2;
