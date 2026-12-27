// The mistakes of the first fair test. Each one has to be caught, and the good version has to pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../packs/figma/layout.ts';
import { iconFor, icons } from '../packs/figma/icons.ts';
import { gaps } from '../packs/figma/spacing.ts';
import { iconNotes, requestRules } from '../src/request.ts';

test('uneven sides are refused with the exact fix, and a photo may still run to one edge', () => {
  assert.throws(() => compile('screen "Sign up" w=390 pad=24,40,24,24\n  text "Hi"'), /24 px on the left and 40 px on the right.*pad=24,24,24,24/);
  assert.throws(() => compile('screen "S" pad=20\n  col "Panel" fill=surface pad=16,12,16,32\n    text "Hi"'), /12 px on the right/);
  compile('screen "S" pad=24,20,40,20\n  text "Hi"'); compile('section "S" pad=80,0,80,64\n  text "Hi"'); compile('screen "S" pad=20\n  row "R" pad=0,8,0,16\n    text "Hi"');
});
test('icons answer to other names, and unknown ones are still refused', () => {
  for (const [a, b] of [['lotus', 'flower'], ['Credit Card', 'card'], ['leaves', undefined], ['stars', 'star'], ['checkmark', 'check'], ['constructor', undefined]] as const) assert.equal(iconFor(a), b, a);
  const l = compile('card "C"\n  icon "lotus"\n  button "Pay" icon=payment') as any;
  assert.equal(l.root.children[0].svg, icons.flower); assert.equal(l.root.children[1].children[1].svg, icons.card);
  assert.throws(() => compile('card "C"\n  icon "spaceship"'), /no icon "spaceship"/);
});
test('an icon the request names is reported when it is missing', () => {
  const l = compile('card "C"\n  icon "check"\n  text "Hi"');
  assert.deepEqual(iconNotes('a checkmark icon and a small lotus icon', l), ['The lotus icon was left out']);
  assert.deepEqual(iconNotes('a small icon, three icons and a unicorn icon', l), ['Prose has no unicorn icon, so check that spot']);
});
test('made-up business names are sent back, given ones and Logo are fine', () => {
  const l = (t: string) => compile(`screen "S"\n  row "Logo"\n    text "${t}"`);
  assert.match(requestRules('Logo at top for my pet app')(l('PawsStay'))[0], /made-up name/);
  assert.deepEqual(requestRules('Logo at top')(l('Logo')), []); assert.deepEqual(requestRules("for 'Paws & Stay' hotel")(l('Paws & Stay')), []);
});
test('before and after needs two pictures', () => {
  const r = requestRules('space for a before-and-after image'), one = '\n  image "Before" w=100 h=100', two = one + '\n  image "After" w=100 h=100';
  assert.equal(r(compile(`card "C"${one}`)).length, 1); assert.deepEqual(r(compile(`card "C"${two}`)), []); assert.deepEqual(requestRules('Eat before and after class')(compile(`card "C"${one}`)), []);
});
test('an empty photo is never the color of the page', () => {
  const l = compile('section "S"\n  image "Car" h=300 fill=surface\n  col "P" fill=subtle pad=20\n    image "Car" h=300 fill=surface') as any;
  assert.equal(l.root.children[0].fill, 'subtle'); assert.equal(l.root.children[1].children[0].fill, 'surface');
});
test('an icon between a photo and its label fills the gap, a real empty band is still found', () => {
  const n = (type: string, name: string, y: number, h: number, more = {}) => ({ id: name, type, name, x: 100, y, w: 200, h, visible: true, paint: 'none', ...more });
  const s = (...c: any[]) => ({ id: 's', type: 'FRAME', name: 'section/S', x: 0, y: 0, w: 1440, h: 900, visible: true, fill: '#ffffff', paint: 'solid', children: c }) as any;
  const photo = n('RECTANGLE', 'image/Lawn', 0, 480, { paint: 'solid', fill: '#eeeeee' }), label = n('TEXT', 'text/Mowing', 572, 18, { text: 'Mowing', fontSize: 14 });
  assert.equal(gaps(s(photo, label)).length, 1); assert.equal(gaps(s(photo, n('FRAME', 'icon/grass', 540, 24), label)).length, 0);
});

test('a grid has all its items', () => {
  const g = (...rows: number[]) => compile(`card "C"\n${rows.map((n, i) => `  row "Stamps ${'abc'[i]}"\n${'    icon "circle" size=36\n'.repeat(n)}`).join('')}`), r = requestRules('a 3x3 grid of empty circles');
  assert.match(r(g(3, 3, 2))[0], /has 9 equal items, this one has 8/); assert.deepEqual(r(g(3, 3, 3)), []); assert.deepEqual(requestRules('a grid of photos')(g(3, 2)), []);
});
test('buttons of cards side by side line up at the bottom', () => {
  const card = (n: string, items: number) => `    col "${n}" w=fill fill=surface pad=20 gap=16\n${'      text "Item"\n'.repeat(items)}      button "Start"\n`;
  const row = (compile(`section "S"\n  row "Plans" w=fill\n${card('Basic', 2)}${card('Pro', 4)}`).root as any).children[0];
  for (const c of row.children) { assert.equal(c.h, 'fill'); assert.equal(c.children.length, 2); assert.equal(c.justify, 'between'); assert.equal(c.children[0].h, 'hug'); assert.deepEqual(c.children[0].pad, [0, 0, 16, 0]); assert.equal(c.children[0].gap, 16); assert.match(c.children[1].name, /^button/); }
  assert.equal((compile(`section "S"\n  row "Plans" w=fill\n${card('Basic', 2)}`).root as any).children[0].children[0].children.length, 3);
});
