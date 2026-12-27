// node bench/code/run.ts [--prove] [--tasks hours,form] [--out folder]   --prove: the hidden tests against the reference answers, no model needed
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { runCode } from '../../src/code.ts';
import type { Files } from '../../packs/code/files.ts';
import { runTests } from '../../packs/code/tests.ts';
import { visit, type Visit } from '../../packs/code/page.ts';
import { tasks as old, type Task } from './tasks.ts';
import { runCoder } from '../adapters/agents.ts';
import { localModel } from '../../src/models/openai.ts';
const { values: o } = parseArgs({ options: { prove: { type: 'boolean' }, tasks: { type: 'string' }, set: { type: 'string', default: 'tasks' }, tool: { type: 'string', default: 'cod' }, out: { type: 'string' } } });
const tasks: Task[] = o.set === 'tasks' ? old : (await import(`./${o.set}.ts`)).tasks; // --set final: tasks neither tool has seen
const out = o.out ?? join(import.meta.dirname, '../../.prose/code-bench', `${o.tool === 'opencode' ? 'opencode-' : ''}${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}`), chosen = tasks.filter((t) => !o.tasks || o.tasks.split(',').includes(t.id));
const put = (dir: string, files: Files) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); } };
/** The hidden test runs on a copy, so nothing of it is left where the model's work is. */
const judge = async (id: string, files: Files, hidden: string, page?: Visit[]) => {
  const dir = join(out, `${id}-judge`), all: Files = { ...files, 'test/hidden.test.js': hidden, ...(page ? { 'test/page.json': JSON.stringify(page) } : {}) }; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); put(dir, all);
  const t = await runTests(dir, ['test/hidden.test.js']); if (!page) return { ...t, other: [] as string[] };
  if (!files['index.html']) return { ...t, failed: [...t.failed, ...page.map((v) => ({ name: v.name, why: 'there is no index.html' }))], other: [] as string[] };
  const v = await visit(dir, all), bad = v.problems.filter((p) => p.startsWith('Page check "')); // other faults are reported for both tools, but do not count as hidden checks
  return { ...t, passed: t.passed + v.done, failed: [...t.failed, ...bad.map((p) => ({ name: p.match(/"(.*?)"/)![1], why: p }))], other: v.problems.filter((p) => !bad.includes(p)) };
};
const rows: object[] = [];
for (const t of chosen) {
  if (o.prove) { const good = await judge(t.id, { ...t.start, ...t.answer }, t.hidden, t.page), bad = await judge(t.id, { ...t.start }, t.hidden, t.page); for (const p of good.other) console.log('   also:', p); console.log(`${t.id}: reference ${good.passed} pass, ${good.failed.length} fail; without an answer ${bad.failed.length ? 'fails, as it should' : 'PASSES, so the test is worthless'}`); for (const f of good.failed) console.log('  ', f.name, f.why); continue; }
  if (o.tool === 'opencode') { // the same words, the same model, the same hidden tests
    const r = await runCoder(`${t.request}\nUse plain JavaScript modules for Node 24, no packages. Write tests with node:test in files that end in .test.js, run them and repair what fails. Then stop.`, t.start ?? {}, { ...localModel, timeoutMs: 900_000 }), h = await judge(t.id, r.files, t.hidden, t.page);
    put(join(out, t.id), r.files); const row = { id: t.id, tool: 'opencode', own: r.timedOut ? 'stopped after 900 s' : `ended ${r.code}`, hiddenPass: h.passed, hiddenFail: h.failed, seconds: Math.round(r.seconds) }; rows.push(row);
    writeFileSync(join(out, `${t.id}.json`), JSON.stringify({ request: t.request, ...r, hidden: h }, null, 1)); writeFileSync(join(out, `${t.id}.log`), r.output); writeFileSync(join(out, 'result.json'), JSON.stringify(rows, null, 1));
    console.log(`opencode ${t.id}: ${row.own}, hidden ${h.passed} of ${h.passed + h.failed.length}, ${row.seconds} s, files ${Object.keys(r.files).join(' ')}`); for (const p of h.other) console.log(`    also: ${p.slice(0, 200)}`); for (const f of h.failed) console.log(`    hidden "${f.name}": ${f.why.slice(0, 200)}`); continue;
  }
  const r = await runCode({ request: t.request, dir: join(out, t.id), start: t.start, onRound: (x) => { console.log(`  ${t.id} round ${x.n}: ${x.result}, ${x.seconds.toFixed(0)} s`); for (const p of x.problems) console.log(`    - ${p.slice(0, 300)}`); } });
  const h = await judge(t.id, r.files, t.hidden, t.page), row = { id: t.id, own: r.status, ownTests: r.report?.tested?.passed ?? 0, aside: r.report?.aside ?? [], asks: r.questions.map((q) => q.text), hiddenPass: h.passed, hiddenFail: h.failed, rounds: r.rounds.length, seconds: Math.round(r.seconds), tokens: r.inputTokens + r.outputTokens };
  rows.push(row); mkdirSync(out, { recursive: true }); writeFileSync(join(out, `${t.id}.json`), JSON.stringify({ request: t.request, ...r, hidden: h }, null, 1)); writeFileSync(join(out, 'result.json'), JSON.stringify(rows, null, 1));
  console.log(`${t.id}: own checks ${r.status}, hidden ${h.passed} of ${h.passed + h.failed.length}, ${r.rounds.length} round(s), ${row.seconds} s, ${row.tokens} tokens`); for (const q of r.questions) console.log(`    asks: ${q.text.slice(0, 300)}`); if (r.report?.alone) console.log('    no second version to compare with'); for (const a of row.aside) console.log(`    set aside: ${a.slice(0, 260)}`); for (const p of h.other) console.log(`    also: ${p.slice(0, 200)}`); for (const f of h.failed) console.log(`    hidden "${f.name}": ${f.why.slice(0, 300)}`);
}
if (!o.prove) console.log(`Saved in ${out}`);
