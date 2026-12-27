import test from 'node:test';
import assert from 'node:assert/strict';
import { check, contrast, type State } from '../packs/figma/checks.ts';

const good = (): State => ({
  id: '1', type: 'FRAME', name: 'card/Login', x: 0, y: 0, w: 360, h: 200, visible: true, layout: 'VERTICAL', paint: 'solid', fill: '#FFFFFF', fillBound: true,
  children: [
    { id: '2', type: 'TEXT', name: 'text/Title', x: 24, y: 24, w: 312, h: 36, visible: true, text: 'Welcome back', fontSize: 28, bold: true, textStyled: true, resize: 'HEIGHT', paint: 'solid', fill: '#14171F', fillBound: true },
    { id: '3', type: 'FRAME', name: 'button/Sign in', x: 24, y: 80, w: 312, h: 48, visible: true, layout: 'HORIZONTAL', paint: 'solid', fill: '#1F5EFF', fillBound: true, children: [
      { id: '4', type: 'TEXT', name: 'text/Label', x: 150, y: 94, w: 50, h: 20, visible: true, text: 'Sign in', fontSize: 14, textStyled: true, resize: 'WIDTH_AND_HEIGHT', paint: 'solid', fill: '#FFFFFF', fillBound: true }] },
  ],
});
const expect = { texts: ['Welcome back', 'Sign in'], width: 360, mobile: true };

test('a good design passes with no warnings', () => assert.deepEqual(check(good(), expect), { pass: true, errors: 0, warnings: 0, issues: [], textFound: 2, textWanted: 2 }));
test('contrast matches known values', () => { assert.equal(contrast('#000000', '#FFFFFF').toFixed(1), '21.0'); assert.equal(contrast('#777777', '#FFFFFF').toFixed(2), '4.48'); });

const broken: [string, (s: State) => void][] = [
  ['missing-text', (s) => { s.children![0].text = 'Hello'; }],
  ['width', (s) => { s.w = 420; }],
  ['overflow', (s) => { s.children![0].w = 400; }],
  ['contrast', (s) => { s.children![1].children![0].fill = '#5B8CFF'; }],
  ['auto-layout', (s) => { s.layout = 'NONE'; }],
  ['name', (s) => { s.children![1].name = 'Frame 4'; }],
  ['overlap', (s) => { s.children![1].y = 40; }],
  ['small-text', (s) => { s.children![1].children![0].fontSize = 10; }],
  ['empty-text', (s) => { s.children![0].text = ' '; }],
  ['touch-target', (s) => { s.children![1].h = 36; }],
  ['tight', (s) => { s.children![1].children![0].x = 25; }],
  ['zero-size', (s) => { s.children![1].children![0].w = 0; }],
];
for (const [name, damage] of broken) test(`fails: ${name}`, () => {
  const s = good();
  damage(s);
  const r = check(s, expect);
  assert.equal(r.pass, false);
  assert.ok(r.issues.some((i) => i.check === name && i.level === 'error'), JSON.stringify(r.issues));
});
test('fails: an action that failed, even if the canvas looks fine', () => assert.equal(check(good(), { ...expect, failedActions: ['create button: no parent'] }).pass, false));
test('fails: nothing was built', () => assert.equal(check(null, expect).pass, false));
test('fails: requested text is hidden', () => { const s = good(); s.children![0].visible = false; assert.equal(check(s, expect).pass, false); });
test('warns: fixed colors, no text style, hand placed, cut-off risk', () => {
  const s = good(); const t = s.children![0];
  t.fillBound = false; t.textStyled = false; t.absolute = true; t.resize = 'NONE';
  const r = check(s, expect);
  assert.equal(r.pass, true);
  assert.deepEqual(r.issues.map((i) => i.check).sort(), ['absolute', 'color-token', 'fixed-text', 'text-style']);
});
test('fails: replaced text is still there', () => assert.equal(check(good(), { ...expect, absent: ['Sign in'] }).pass, false));

test('columns must start at the same height, two uneven parts may be centered', () => {
  const col = (i: number, y: number): State => ({ id: `c${i}`, type: 'FRAME', name: `Column ${'ABC'[i]}`, x: 24 + i * 100, y, w: 90, h: 60, visible: true, layout: 'VERTICAL', paint: 'none', children: [0, 1].map((k) => ({ id: `t${i}${k}`, type: 'TEXT', name: 'text/Item', x: 24 + i * 100, y: y + k * 30, w: 80, h: 20, visible: true, text: 'Item', fontSize: 14, textStyled: true, paint: 'solid', fill: '#14171F', fillBound: true } as State)) });
  const row = (ys: number[]) => { const s = good(); s.children = [{ id: 'r', type: 'FRAME', name: 'Columns', x: 24, y: 24, w: 312, h: 120, visible: true, layout: 'HORIZONTAL', paint: 'none', children: ys.map((y, i) => col(i, y)) }]; return check(s).issues.map((i) => i.check); };
  assert.deepEqual(row([24, 24, 60]), ['columns']); assert.deepEqual(row([24, 24, 24]), []); assert.deepEqual(row([24, 60]), []);
});

test('a field hint larger than the label above it is not a heading problem', () => {
  const t = (id: string, text: string, size: number, y: number): State => ({ id, type: 'TEXT', name: `text/${text}`, x: 24, y, w: 200, h: 20, visible: true, text, fontSize: size, textStyled: true, paint: 'solid', fill: '#14171F', fillBound: true });
  const part = (name: string, id: string, x: number): State => ({ id, type: 'FRAME', name, x, y: 60, w: 100, h: 48, visible: true, layout: 'HORIZONTAL', paint: 'none', children: [{ ...t(id + 't', 'Email', 18, 70), x: x + 10, w: 80 }] });
  const make = (name: string) => { const s = good(); s.children = [t('h', 'Newsletter', 14, 24), { id: 'r', type: 'FRAME', name: 'Sign up', x: 24, y: 60, w: 312, h: 48, visible: true, layout: 'HORIZONTAL', paint: 'none', children: [part(name, 'a', 24), part(name, 'b', 140)] }]; return check(s).issues.map((i) => i.check); };
  assert.deepEqual(make('field/Email'), []); assert.deepEqual(make('Card'), ['hierarchy']);
});

test('a drawing may place things freely and hold flat lines, but not invisible ones', () => {
  const make = (line: string) => { const s = good(); s.children = [{ id: 'd', type: 'FRAME', name: 'drawing/Route', x: 24, y: 24, w: 312, h: 100, visible: true, layout: 'NONE', paint: 'none', children: [
    { id: 'l', type: 'VECTOR', name: 'line/Path', x: 24, y: 60, w: 312, h: 0, visible: true, paint: 'none', line }, { id: 'e', type: 'ELLIPSE', name: 'dot/Stop', x: 60, y: 56, w: 8, h: 8, visible: true, paint: 'solid', fill: '#14171F', fillBound: true }] }]; return check(s).issues.map((i) => i.check); };
  assert.deepEqual(make('#14171F'), []); assert.deepEqual(make('#FDFDFD'), ['faint']);
});

test('a picture in the color of its panel is reported, a photo that holds text is not', () => {
  const pic = (fill: string, children?: State[]): State => ({ id: 'p', type: children ? 'FRAME' : 'RECTANGLE', name: 'image/Bench', x: 34, y: 34, w: 280, h: 90, visible: true, layout: children ? 'VERTICAL' : undefined, paint: 'solid', fill, fillBound: true, children });
  const make = (p: State) => { const s = good(); s.children = [{ id: 'c', type: 'FRAME', name: 'Plate', x: 24, y: 24, w: 312, h: 120, visible: true, layout: 'VERTICAL', paint: 'solid', fill: '#14171F', fillBound: true, children: [p] }]; return check(s).issues.map((i) => i.check); };
  assert.deepEqual(make(pic('#14171F')), ['hidden-image']); assert.deepEqual(make(pic('#EEF0F3')), []);
  assert.deepEqual(make(pic('#14171F', [{ id: 't', type: 'TEXT', name: 'text/Hi', x: 50, y: 60, w: 40, h: 20, visible: true, text: 'Hi', fontSize: 16, textStyled: true, paint: 'solid', fill: '#FFFFFF', fillBound: true }])), []);
});
const node = (name: string, x: number, y: number, w: number, h: number, more: Partial<State> = {}): State => ({ id: name + y, type: 'FRAME', name, x, y, w, h, visible: true, layout: 'VERTICAL', ...more });
const kinds = (s: State) => check(s).issues.filter((i) => i.level === 'error').map((i) => i.check);
test('stamps of photos and words floating in a wide column are found', () => {
  const words = (x: number, y: number) => ['Gull', 'Sea view'].map((t, i) => node(`text/${t}`, x, y + i * 40, 100, 24, { type: 'TEXT', text: t, fontSize: 16, fill: '#101416' }));
  const page = (x: number, w: number, h: number) => node('section/Rooms', 0, 0, 1440, 900, { paint: 'solid', fill: '#F1F4F5', children: [0, 1, 2].map((i) => node(`Room ${i}x`, 48, 100 + i * 240, 1344, 200, { layout: 'HORIZONTAL', children: [node('Words', 48, 100 + i * 240, 900, 100, { children: words(x, 100 + i * 240) }), node('image/Room', 1392 - w, 100 + i * 240, w, h)] })) });
  const bad = kinds(page(448, 80, 56)); assert.ok(bad.includes('floating') && bad.includes('small-photos'));
  const ok = kinds(page(48, 400, 180)); assert.ok(!ok.includes('floating') && !ok.includes('small-photos'));
});
test('a line right under a photo and a menu far down a photo are found', () => {
  const s = node('section/Close', 0, 0, 1440, 900, { children: [node('image/Beach', 48, 112, 1344, 480), node('divider', 48, 592, 1344, 1)] });
  assert.match(check(s).issues.map((i) => i.message).join(), /only 0 px below/);
  const link = (i: number, y: number) => node(`button/L${i}`, 500 + i * 100, y, 80, 48);
  const hero = (y: number) => node('section/Hero', 0, 0, 1440, 728, { children: [node('image/House', 4, 4, 1432, 720, { children: [node('header/Site menu', 48, y, 1344, 48, { layout: 'HORIZONTAL', children: [0, 1, 2].map((i) => link(i, y)) })] })] });
  assert.match(check(hero(172)).issues.map((i) => i.message).join(), /very top/); assert.doesNotMatch(check(hero(28)).issues.map((i) => i.message).join(), /very top/);
});
test('cards in a grid keep apart, and the message names the part to change', () => {
  const t = (s: string, x: number, y: number, w: number) => node(`text/${s}`, x, y, w, 24, { type: 'TEXT', text: s, fontSize: 16, fill: '#101416' });
  const card = (i: number, x: number, y: number) => node(`Card ${i}`, x, y, 440, 360, { children: [node('image/Room', x, y, 440, 300), node(`Line ${i}`, x, y + 312, 440, 24, { layout: 'HORIZONTAL', children: [t(`Room ${i}`, x, y + 312, 80), t('£140', x + 400, y + 312, 40)] })] });
  const page = (gap: number, down: number) => node('section/Rooms', 0, 0, 1440, 1000, { children: [node('Grid', 48, 100, 1344, 800, { children: [0, 1].map((r) => node(`Row ${r}`, 48, 100 + r * (336 + down), 1344, 336, { layout: 'HORIZONTAL', children: [card(r * 2, 48, 100 + r * (336 + down)), card(r * 2 + 1, 488 + gap, 100 + r * (336 + down))] })) })] });
  const bad = check(page(12, 12)).issues.map((i) => i.message).join(); assert.match(bad, /Set gap=24 on "Row 0"/); assert.match(bad, /holds both is "Grid"/);
  assert.doesNotMatch(check(page(24, 40)).issues.map((i) => i.message).join(), /gap/);
});
test('a table row that leaves its columns is found', () => {
  const row = (name: string, y: number, rights: number[]) => node(name, 48, y, 1300, 40, { layout: 'HORIZONTAL', children: rights.map((r, i) => node(`text/${name}${i}`, r - 140, y, 140, 24, { type: 'TEXT', text: `${name}${i}`, fontSize: 16, fill: '#101416' })) });
  const page = (gull: number[]) => node('section/Prices', 0, 0, 1440, 600, { children: [node('Table', 48, 100, 1300, 300, { children: [row('Room', 100, [200, 600, 1000, 1340]), row('Gull', 160, gull), row('Skua', 220, [200, 600, 1000, 1340])] })] });
  assert.ok(kinds(page([200, 560, 860, 1200, 1340])).includes('table')); assert.ok(!kinds(page([200, 600, 1000, 1340])).includes('table'));
});
