// Reads the results of a comparison and prints the whole table: node bench/code/table.ts <folder> <task set>
import { existsSync, readFileSync } from 'node:fs';
const [dir, set] = process.argv.slice(2);
const { tasks } = await import(`./${set}.ts`);
const get = (tool: string, id: string) => { const f = `${dir}/${tool}/${id}/result.json`; return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8'))[0] : null; };
const sum: any = { cod: { p: 0, n: 0, full: 0, s: 0, false: 0, doubt: 0 }, opencode: { p: 0, n: 0, full: 0, s: 0, false: 0, doubt: 0 } };
for (const t of tasks) {
  const row = [t.id.padEnd(16)];
  for (const tool of ['cod', 'opencode']) {
    const r = get(tool, t.id); if (!r) { row.push('missing'.padEnd(34)); continue; }
    const n = r.hiddenPass + r.hiddenFail.length, ok = r.hiddenFail.length === 0 && r.hiddenPass > 0, s = sum[tool];
    s.p += r.hiddenPass; s.n += n; s.s += r.seconds; if (ok) s.full++; if (!ok && r.own === 'passed') s.false++; if (ok && r.own && r.own !== 'passed') s.doubt++;
    row.push(`${r.hiddenPass}/${n} ${Math.round(r.seconds)}s own:${r.own ?? '-'}`.padEnd(34));
  }
  console.log(row.join(' '));
}
console.log(JSON.stringify(sum, null, 1));
