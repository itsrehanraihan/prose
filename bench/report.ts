// Turns saved results into bench/PERFORMANCE.md. Anything without a result says "Not measured".
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resultsDir } from './common.ts';

const load = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
const files = readdirSync(resultsDir).sort();
// Newest result for each task and run number, so a benchmark can be done in parts.
const latest = (tool: string): any[] => {
  const seen = new Map<string, any>();
  for (const d of files.filter((f) => f.startsWith(`figma-${tool}-`))) for (const r of load(join(resultsDir, d, 'rows.json'))?.rows ?? []) seen.set(`${r.task}-${r.run}`, r);
  return [...seen.values()];
};
const none = 'Not measured';
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const time = (rows: any[], kind: string) => { const v = rows.filter((r) => r.kind === kind && r.seconds).map((r) => r.seconds); return v.length ? `${Math.round(median(v))} s (${v.length} runs)` : none; };
const startup = load(join(resultsDir, 'startup.json'))?.rows ?? [];
const tok = (agent: string) => startup.find((r: any) => r.agent === agent && r.figma)?.tokens?.toLocaleString('en-US') ?? none;
const share = (rows: any[]) => (rows.length ? `${rows.filter((r) => r.pass).length} of ${rows.length} runs` : none);
const texts = (rows: any[]) => { const want = rows.reduce((a, r) => a + (r.textWanted ?? 0), 0); return want ? `${Math.round((100 * rows.reduce((a, r) => a + (r.textFound ?? 0), 0)) / want)}%` : none; };
const p = latest('prose'), o = latest('official');
let md = `# Performance\n\nMade by \`npm run bench:report\`. Same Mac, same local model, same Figma file.\n\n| Measure | Version 1 target | Prose | OpenCode, official Figma connection |\n|---|---|---|---|\n`;
for (const r of [
  ['Startup tokens', 'Under 1,500', tok('prose'), none],
  ['All code checks pass', '90%', share(p), share(o)],
  ['Requested text present', '100%', texts(p), texts(o)],
  ['Simple card, median', 'Under 45 s', time(p, 'card'), time(o, 'card')],
  ['Full mobile screen, median', 'Under 180 s', time(p, 'screen'), time(o, 'screen')],
  ['You prefer it in a blind A/B', '60%', none, none],
  ['Manual fixes per screen', '5 or fewer', none, none],
]) md += `| ${r.join(' | ')} |\n`;
const hard = files.filter((f) => f.startsWith('hard-figma-prose-'));
if (hard.length) {
  const runs = hard.map((f) => (load(join(resultsDir, f, 'rows.json'))?.rows ?? []) as any[]), names = [...new Set(runs.flat().map((r) => r.task))];
  md += `\n## Harder requests\n\nEvery run, oldest first. Prose was changed between runs using what these requests showed, so later runs are not a test on unseen work.\n\n| Request | ${runs.map((_, i) => `Run ${i + 1}`).join(' | ')} |\n|---|${'---|'.repeat(runs.length)}\n`;
  for (const t of names) md += `| ${t} | ${runs.map((rows) => { const r = rows.find((x) => x.task === t); return r ? `${r.pass ? 'Pass' : 'FAIL'}, ${Math.round(r.seconds)} s` : none; }).join(' | ')} |\n`;
}
const fresh = files.filter((f) => f.startsWith('new-figma-prose-')).slice(0, 1); // only the first run counts as unseen
if (fresh.length) {
  const rows: any[] = load(join(resultsDir, fresh[0], 'rows.json')).rows, eye = load(join(resultsDir, 'new-eye.json'))?.notes ?? {};
  md += `\n## New requests, never seen before\n\nFirst run only. Prose was not changed after the requests were written. Checks passed: ${share(rows)}. Clean by eye: ${rows.filter((r) => eye[`${r.task}-${r.run}`] === 'Clean').length} of ${rows.length}.\n\n| Request | Try | Checks | Time | By eye |\n|---|---|---|---|---|\n`;
  for (const r of rows) md += `| ${r.task} | ${r.run} | ${r.pass ? 'Pass' : 'FAIL'} | ${Math.round(r.seconds)} s | ${eye[`${r.task}-${r.run}`] ?? none} |\n`;
}
const models = files.filter((f) => f.startsWith('model-') && f.endsWith('.json'));
if (models.length) {
  md += `\n## Local model test (no Figma)\n\nHow well the model writes the Prose layout format.\n\n| Test | Valid layouts | Valid first time | All requested text | Card, median | Screen, median |\n|---|---|---|---|---|---|\n`;
  for (const f of models) {
    const r: any[] = load(join(resultsDir, f)).rows, n = r.length;
    md += `| ${f.slice(6, -5)} | ${r.filter((x) => x.valid).length} of ${n} | ${r.filter((x) => x.valid && x.attempts === 1).length} of ${n} | ${r.filter((x) => x.valid && !x.missing.length).length} of ${n} | ${time(r, 'card')} | ${time(r, 'screen')} |\n`;
  }
}
md += `\nHermes and Pi are not measured. Hermes installs its own packages for a clean test, and Pi is not on this Mac.\n`;
writeFileSync(join(import.meta.dirname, 'PERFORMANCE.md'), md);
console.log(md);
