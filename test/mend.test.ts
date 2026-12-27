import test from 'node:test';
import assert from 'node:assert/strict';
import { mend } from '../src/mend.ts';
import { compile } from '../packs/figma/layout.ts';
import { runLoop } from '../src/loop.ts';

const issue = (layer: string, message: string) => ({ level: 'error', check: 'spacing', layer, message }) as any;
const page = `section "Pricing" w=1440 pad=112,40\n  col "Header" w=fill gap=12\n    divider\n    row "Header row" w=fill gap=12\n      col "Title col" w=275\n        text "Classes" style=title\n      col "Content" w=fill pad=20,0,0,0\n        text "Three ways to start"`;
const line = issue('text/Classes', 'is only 12 px below the line, make it 24 to 40. The line already adds 12 px, so give the row or col right after the line pad=20,0,0,0');
test('the row after a line gets the space, not the text beside it', () => {
  const s = mend(page, [line])!; assert.match(s, /row "Header row" w=fill gap=12 pad=20,0,0,0/); assert.equal(s.split('\n').filter((l, i) => l !== page.split('\n')[i]).length, 1); compile(s);
  assert.equal(mend(s, [line]), undefined); // done once, never again and again
});
test('the named part gets the gap, and side padding stays', () => {
  assert.match(mend(page, [issue('image/A', 'is only 8 px below "Classes", make it 24 to 40. The part that holds both is "Header", so set its gap to 32')])!, /col "Header" w=fill gap=32/);
  assert.match(mend(page.replace('row "Header row" w=fill gap=12', 'row "Header row" pad=8,24'), [line])!, /pad=20,24,8,24/);
});
test('two parts with one name, or another problem, are left to the model', () => {
  assert.equal(mend(`${page}\n        text "Classes"`, [line]), undefined); assert.equal(mend(page, [issue('text/Classes', 'has weak contrast')]), undefined);
});
test('the loop mends without a second question to the model', async () => {
  let asked = 0, n = 0; const open: string[] = [];
  const state = (l: any) => { const row = l.root.children[0].children[1], y = 200 + 12 + row.pad[0]; const base = { visible: true, paint: 'none' }; return { ...base, id: 'r', type: 'FRAME', name: 'section/Pricing', x: 0, y: 0, w: 1440, h: 600, layout: 'VERTICAL', paint: 'solid', fill: '#FFFFFF', fillBound: true, children: [{ ...base, id: 'd', type: 'RECTANGLE', name: 'divider', x: 40, y: 199, w: 1360, h: 1, paint: 'solid', fill: '#DDDDDD' }, { ...base, id: 't', type: 'TEXT', name: 'text/Classes', x: 40, y, w: 300, h: 60, text: 'Classes', fontSize: 48, paint: 'solid', fill: '#111111', textStyled: true, fillBound: true }] }; };
  const figma = { call: async (cmd: string, a: any) => { if (cmd === 'build') { open.push(`t${++n}`); return { tx: `t${n}`, rootId: 'r', state: state(a.layout) }; } assert.equal(open.pop(), a.tx); return {}; } };
  const r = await runLoop({ request: 'x', figma, ask: async () => { asked++; return { text: page, inputTokens: 1, outputTokens: 1, seconds: 0 }; } });
  assert.equal(r.status, 'passed', JSON.stringify(r.rounds)); assert.equal(asked, 1); assert.equal(open.length, 1); assert.match(r.source, /pad=20,0,0,0\n      col "Title/);
});
