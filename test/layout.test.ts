import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, formatGuide, LayoutError, type FrameNode } from '../packs/figma/layout.ts';

const problems = (src: string) => { try { compile(src); return []; } catch (e) { assert.ok(e instanceof LayoutError); return e.problems.map((p) => `${p.line}: ${p.message}`); } };

test('the example shown to the model compiles', () => {
  const guide = formatGuide();
  const { root } = compile(guide.slice(guide.indexOf('Example:') + 9));
  assert.equal(root.name, 'card/Invite');
  assert.equal(root.w, 360);
  assert.deepEqual(root.children.map((c) => c.name), ['header/Heading', 'field/Email', 'button/Send invite']);
});
test('sizes follow the parent', () => {
  const { root } = compile('screen "Home"\n  row "Bar" w=fill justify=between\n    text "A"\n    text "B"\n  text "C"');
  const bar = root.children[0] as FrameNode;
  assert.equal(bar.w, 'fill');
  assert.equal((bar.children[0] as any).w, 'hug');
  assert.equal((root.children[1] as any).w, 'fill');
});
test('reads code fences, quotes and padding', () => {
  const { root } = compile('```\ncard "Say \\"hi\\"" pad=1,2,3,4\n  text "a = b" name="Formula"\n```');
  assert.equal(root.name, 'card/Say "hi"');
  assert.deepEqual(root.pad, [1, 2, 3, 4]);
  assert.equal(root.children[0].name, 'Formula');
});
for (const [name, src, want] of [
  ['empty', '', /empty/],
  ['wrong root', 'row "A"\n  text "x"', /first line must be/],
  ['two roots', 'card "A"\n  text "x"\ncard "B"\n  text "y"', /only one root/],
  ['unknown kind', 'card "A"\n  slider "x"', /2: unknown kind/],
  ['unknown color', 'card "A"\n  text "x" color=pink', /not a color token/],
  ['unknown icon', 'card "A"\n  icon "rocket"', /no icon/],
  ['unknown key', 'card "A"\n  text "x" shadow=2', /has no "shadow"/],
  ['default layer name', 'card "A"\n  row "Frame 12"\n    text "x"', /not a useful layer name/],
  ['missing name', 'card "A"\n  row\n    text "x"', /needs a name/],
  ['empty container', 'card "A"\n  col "Empty"', /is empty/],
  ['child of text', 'card "A"\n  text "x"\n    text "y"', /cannot contain/],
  ['bad number', 'card "A" gap=big\n  text "x"', /must be a number/],
  ['broken line', 'card "A"\n  text "x" !!', /cannot read/],
] as [string, string, RegExp][]) test(`rejects: ${name}`, () => assert.match(problems(src).join('\n'), want));
test('reports every problem at once, with line numbers', () => assert.equal(problems('card "A"\n  text "x" color=pink\n  icon "rocket"').length, 2));

test('an empty container with a fill is a plain shape, and one without a fill is still a mistake', () => {
  const bar = (compile('card "Player"\n  row "Track" w=fill fill=subtle radius=2\n    col "Filled" w=120 h=4 fill=primary radius=2').root.children[0] as any);
  assert.equal(bar.type, 'frame');
  assert.deepEqual(bar.children[0], { type: 'box', name: 'Filled', w: 120, h: 4, fill: 'primary', radius: 2 });
  assert.throws(() => compile('card "Player"\n  col "Filled" w=120 h=4'), /is empty\. Put items inside/);
});

test('a primary button on a primary panel turns white, and links on it stay readable', () => {
  const panel = compile('card "Plan"\n  col "Team" fill=primary pad=20\n    col "Actions"\n      button "Try Team"\n      button "Compare" variant=ghost').root.children[0] as any;
  const [a, b] = panel.children[0].children;
  assert.equal(a.fill, 'surface'); assert.equal(a.children[0].color, 'primary');
  assert.equal(b.fill, undefined); assert.equal(b.children[0].color, 'onPrimary');
});
test('four icon buttons in a row become tabs on a phone, not on a desktop', () => {
  const row = (first: string) => compile(`${first}\n  row "Menu" w=fill justify=between\n    button "Home" icon=home\n    button "Search" icon=search variant=ghost\n    button "Orders" icon=bag variant=ghost\n    button "Profile" icon=user variant=ghost`).root.children[0] as any;
  const phone = row('screen "App" w=390 pad=16').children;
  assert.deepEqual(phone.map((x: any) => [x.dir, x.w]), Array(4).fill(['col', 'fill']));
  assert.equal(phone[0].fill, 'primary'); assert.equal(phone[1].children[1].color, 'muted');
  assert.equal(row('section "Site" w=1440').children[0].dir, 'row');
});
test('side menu buttons line up on the left, and a pair of dialog buttons stays centered', () => {
  const col = (n: number) => (compile('card "Side"\n  col "Menu"\n' + ['Overview', 'Orders', 'Reports'].slice(0, n).map((x, i) => `    button "${x}" w=fill variant=${i ? 'ghost' : 'primary'}`).join('\n')).root.children[0] as any).children;
  assert.deepEqual(col(3).map((x: any) => x.justify), ['start', 'start', 'start']);
  assert.deepEqual(col(2).map((x: any) => x.justify), ['center', 'center']);
});
test('a card inside another part is a white panel', () => {
  const c = compile('section "Plans" w=1440\n  card "Free" w=fill pad=32\n    text "Free"').root.children[0] as any;
  assert.deepEqual([c.type, c.fill, c.radius, c.pad[0], c.w], ['frame', 'surface', 16, 32, 'fill']);
});

const kid = (src: string) => compile(src).root.children[0] as any;
test('columns start at the top, a single text column stays centered beside an image', () => {
  assert.equal(kid('section "A" w=1440\n  row "Columns" w=fill\n    col "One"\n      text "a"\n    col "Two"\n      text "b"').align, 'start');
  assert.equal(kid('card "A"\n  row "Person"\n    image "Face" w=48 h=48\n    col "Name"\n      text "a"').align, 'center');
  assert.equal(kid('card "A"\n  row "Sign up" w=fill\n    input "Email"\n    button "Join"').align, 'end');
});
test('text follows the alignment of its column unless it says otherwise', () => {
  const c = kid('card "A"\n  col "Day" align=center\n    text "Wed"\n    text "6" align=left');
  assert.deepEqual(c.children.map((x: any) => x.align), ['center', 'left']);
});
test('a colored part gets space around its text, and so do the parts beside it', () => {
  const r = kid('screen "A"\n  row "Days" w=fill\n' + ['Mon', 'Tue', 'Wed', 'Thu'].map((d) => `    col "${d}" w=fill${d === 'Wed' ? ' fill=primary' : ''}\n      text "${d}"`).join('\n'));
  assert.deepEqual(r.children.map((x: any) => x.pad[0]), [8, 8, 8, 8]);
  assert.equal(kid('card "A"\n  row "Track" w=fill fill=subtle\n    col "Filled" w=40 h=4 fill=primary').pad[0], 0);
});
test('fill inside a hugging part works instead of failing', () => {
  const top = kid('section "Footer" w=1440\n  row "Top" w=fill\n    col "Links"\n      text "Shop"\n    col "News"\n      row "Sign up" w=fill\n        input "Email" w=fill\n        button "Join"');
  assert.deepEqual([top.children[0].w, top.children[1].w, top.children[1].children[0].children[0].w], ['hug', 'fill', 'fill']);
  const cards = kid('section "Plans" w=1440\n  row "Cards" w=fill h=fill\n    col "Free" w=fill fill=surface pad=20\n      text "a"\n    col "Team" w=fill fill=surface pad=20\n      text "b"');
  assert.equal(cards.h, 'hug'); assert.deepEqual(cards.children.map((x: any) => x.h), ['fill', 'fill']);
});

test('a spacer is empty space, and four radius values become the largest one', () => {
  const r = kid('card "A"\n  row "Bar" w=fill radius=0,0,4,4\n    text "a"\n    col "Spacer" w=fill\n    text "b"');
  assert.equal(r.radius, 4); assert.deepEqual([r.children[1].type, r.children[1].w, r.children[1].h, r.children[1].children.length], ['frame', 'fill', 1, 0]);
});

test('a photo can hold text, low by default, and buttons on a dark photo stay visible', () => {
  const r = kid('section "Hero"\n  image "Workbench" w=fill h=600 fill=primary\n    text "Hello" style=display color=onPrimary\n    button "Book"');
  assert.deepEqual([r.type, r.name, r.fill, r.justify, r.h, r.pad], ['frame', 'image/Workbench', 'primary', 'end', 600, [48, 48, 48, 48]]);
  assert.deepEqual([r.children[0].text, r.children[1].fill], ['Hello', 'surface']);
  assert.equal(kid('card "A"\n  image "Face" w=48 h=48').type, 'box');
});
test('draw makes lines, dots and labels in percent', () => {
  const r = kid('section "S"\n  draw "Route" w=fill h=200\n    line "Path" points="0,80 30,40 100,10" curve=yes color=primary size=2\n    line "Loose" points=0,50 100,50\n    dot "Stop" at=30,40\n    label "Here" at=30,60 color=muted');
  assert.deepEqual([r.type, r.name, r.w, r.h, r.marks.length], ['drawing', 'drawing/Route', 'fill', 200, 4]);
  assert.deepEqual(r.marks[0], { kind: 'line', name: 'line/Path', points: [[0, 80], [30, 40], [100, 10]], curve: true, size: 2, color: 'primary' });
  assert.deepEqual(r.marks[1].points, [[0, 50], [100, 50]]); assert.deepEqual([r.marks[2].at, r.marks[3].text], [[30, 40], 'Here']);
  assert.throws(() => compile('section "S"\n  draw "Route"'), /draw is empty/);
  assert.throws(() => compile('section "S"\n  draw "Route"\n    line "Path" points="0,50 130,50"'), /from 0 to 100/);
  assert.throws(() => compile('section "S"\n  draw "Route"\n    text "x"'), /draw can only hold/);
  assert.throws(() => compile('section "S"\n  dot "Stop" at=5,5'), /only for inside a draw/);
});
