import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../packs/figma/layout.ts';
import { defaultStyle } from '../packs/figma/style.ts';
const marks = (label: string) => (compile(`section "A" w=800 pad=40\n  draw "Bills" w=fill h=300\n    shape "Before" points="25,100 25,15 45,15 45,100"\n    label "Before" at=${label}`, defaultStyle).root as any).children[0].marks;
test('a label just under a drawing makes the drawing smaller, so both fit', () => {
  const [bar, label] = marks('35,104'); assert.deepEqual(label.at, [35, 100]); assert.deepEqual(bar.points[0], [25, 96.2]); assert.deepEqual(bar.points[1], [25, 14.4]);
});
test('a drawing that fits stays the same, and a label far outside is still refused', () => {
  assert.deepEqual(marks('35,90')[0].points[0], [25, 100]); assert.throws(() => marks('35,140'), (e: any) => /percent of the drawing/.test(JSON.stringify(e.problems)));
});
test('the gap counts when one part takes the free space', () => {
  const root = (h: string) => compile(`board "P" w=600 h=800 pad=40 gap=24 justify=between\n  text "Jazz" style=display\n  draw "Sax" w=fill h=${h}\n    line "a" points="0,0 100,100"\n  text "Friday"`, defaultStyle).root as any;
  assert.equal(root('fill').justify, 'start'); assert.equal(root('200').justify, 'between');
});
test('an older plugin in Figma is noticed', async () => {
  const { oldPlugin, pluginBuild } = await import('../packs/figma/token.ts');
  assert.equal(oldPlugin({ build: pluginBuild() }), undefined); for (const w of [{}, { build: 'abc' }]) assert.match(oldPlugin(w)!, /npm run plugin/);
});
