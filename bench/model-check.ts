// Can this model write valid layouts, and how fast? Needs no Figma.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { draft, flag, pickTasks, resultsDir } from './common.ts';
import { localModel } from '../src/models/openai.ts';
import type { LayoutNode } from '../packs/figma/layout.ts';

const words = (n: LayoutNode): string[] => (n.type === 'text' ? [n.text.toLowerCase()] : n.type === 'frame' ? n.children.flatMap(words) : []);
const repeat = Number(flag('repeat', '1')), rows: object[] = [];
const out = join(resultsDir, `model-${flag('label', 'local')}.json`);
for (const task of pickTasks()) for (let i = 0; i < repeat; i++) {
  let row: any;
  try {
    const d = await draft(task);
    const have = d.layout ? words(d.layout.root) : [];
    const missing = task.texts.filter((t) => !have.some((w) => w.includes(t.toLowerCase())));
    row = { task: task.id, kind: task.kind, valid: !!d.layout, attempts: d.attempts, missing, widthOk: d.layout?.root.w === task.width, seconds: +d.seconds.toFixed(1), inputTokens: d.inputTokens, outputTokens: d.outputTokens, error: d.error, source: d.source };
  } catch (e) { row = { task: task.id, kind: task.kind, valid: false, error: String(e) }; }
  rows.push(row);
  writeFileSync(out, JSON.stringify({ model: localModel.model, date: new Date().toISOString(), rows }, null, 1));
  console.log(`${row.valid ? 'valid  ' : 'INVALID'} ${task.id.padEnd(16)} ${row.seconds ?? '-'}s  try ${row.attempts ?? '-'}  out ${row.outputTokens ?? '-'}  missing: ${row.missing?.join(', ') || 'none'}${row.widthOk === false ? '  WRONG WIDTH' : ''}${row.valid ? '' : '  ' + String(row.error).slice(0, 200)}`);
}
