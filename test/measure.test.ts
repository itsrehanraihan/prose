import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure, worstStretch } from '../bench/measure.ts';
const n = (type: string, name: string, x: number, y: number, w: number, h: number, more = {}): any => ({ id: name, type, name, x, y, w, h, visible: true, ...more });
test('counts words on a photo', () => {
  const m = measure(n('FRAME', 's', 0, 0, 1440, 900, { fill: '#F2EFEB', paint: 'solid', children: [n('FRAME', 'image/Bench', 0, 100, 1440, 800, { children: [n('TEXT', 't', 48, 700, 400, 60)] })] }));
  assert.equal(m.left, 48); assert.equal(m.plate, true);
});
test('measures to the edge of a panel, not to the words in it', () => {
  const m = measure(n('FRAME', 's', 0, 0, 1440, 600, { fill: '#F2EFEB', paint: 'solid', children: [n('TEXT', 'a', 48, 112, 100, 20), n('FRAME', 'p', 48, 300, 900, 188, { paint: 'solid', fill: '#14110D', children: [n('TEXT', 'b', 80, 332, 100, 124)] })] }));
  assert.deepEqual([m.top, m.bottom, m.plate], [112, 112, false]);
});
test('one bright patch behind the words is enough to fail', () => {
  const at = (x: number) => (x > 300 && x < 360 ? '#AAAAAA' : '#111111');
  assert.ok(worstStretch(at, { x: 0, y: 0, w: 1000, h: 5 }, '#FFFFFF', 40) < 4.5);
  assert.ok(worstStretch(() => '#111111', { x: 0, y: 0, w: 1000, h: 5 }, '#FFFFFF', 40) > 10);
});
import { check } from '../packs/figma/checks.ts';
import { gaps as found, spacing, weakOnPhoto } from '../packs/figma/spacing.ts';
const gaps = (s: any) => found(s).map((g) => g.message);
const page = (...children: any[]) => n('FRAME', 's', 0, 0, 1440, 900, { fill: '#F2EFEB', paint: 'solid', children });
const title = (y: number) => n('TEXT', 't', 48, y, 200, 50, { fontSize: 48, text: 'The workshop' });
test('finds a title squeezed against a picture and a sentence far away', () => {
  assert.match(gaps(page(n('FRAME', 'image/Hammer', 48, 100, 80, 80), title(196)))[0], /only 16 px/);
  assert.match(gaps(page(title(100), n('TEXT', 'b', 48, 300, 200, 30, { fontSize: 28, text: 'Tell us' })))[0], /150 px of empty space/);
});
test('leaves captions, picture grids and good gaps alone', () => {
  assert.deepEqual(gaps(page(n('FRAME', 'image/A', 48, 100, 300, 300), n('FRAME', 'image/B', 48, 412, 300, 100), n('TEXT', 'c', 48, 524, 200, 16, { fontSize: 12, text: 'Bench' }))), []);
  assert.deepEqual(gaps(page(n('FRAME', 'image/A', 48, 100, 80, 80), title(208))), []);
  const words = n('TEXT', 'b', 48, 100, 200, 20, { fontSize: 16, text: 'Six weeks' }); assert.deepEqual(gaps(page(words, title(220))), []); assert.match(gaps(page(words, title(260)))[0], /140 px of empty space.*At most 96/); // a new part may stand further away
});
test('grey words on a photo are named', () => {
  const s = page(n('FRAME', 'image/A', 0, 0, 1440, 800, { children: [n('TEXT', 'x', 48, 700, 9, 9, { text: 'Grey', fill: '#9C948A' }), n('TEXT', 'y', 48, 720, 9, 9, { text: 'Light', fill: '#E8E4DE' })] }));
  assert.equal(weakOnPhoto(s, ['#E8E4DE']).length, 1);
});
import { heroBands } from '../bench/measure.ts';
test('empty bands above the menu and below the hero photo are named', () => {
  const hero = (y: number, h: number) => n('FRAME', 's', 0, 0, 1440, h, { fill: '#F2EFEB', paint: 'solid', children: [n('FRAME', 'header/Header', 4, y, 1432, 92), n('FRAME', 'image/A', 4, y + 104, 1432, 676)] });
  assert.equal(heroBands(hero(112, 1004)).length, 2); assert.deepEqual(heroBands(hero(0, 784)), []);
});

test('a sidebar, touching bands, card lists and prices are fine', () => {
  const card = (name: string, x: number, y: number, w: number, h: number) => n('FRAME', name, x, y, w, h, { paint: 'solid', fill: '#FFFFFF' });
  assert.deepEqual(gaps(page(n('TEXT', 'a', 24, 24, 100, 20, { text: 'Menu', fontSize: 14 }), n('TEXT', 'b', 24, 800, 100, 20, { text: 'Account', fontSize: 14 }), card('Main', 240, 24, 1100, 800))), []);
  assert.deepEqual(gaps(page(card('A', 48, 100, 600, 90), card('B', 48, 206, 600, 90), card('C', 48, 296, 600, 90))), []);
  assert.deepEqual(gaps(page(n('TEXT', 'p', 48, 100, 200, 50, { text: '\u00a349', fontSize: 48 }), n('RECTANGLE', 'divider', 48, 162, 200, 1))), []);
});
test('small designs may be tighter', () => {
  const small = (gap: number) => ({ ...page(title(24), n('FRAME', 'image/A', 48, 74 + gap, 200, 100)), w: 360, h: 400 });
  assert.deepEqual(gaps(small(12)), []); assert.match(gaps(small(4))[0], /only 4 px/);
});
test('a page names the section with another margin, and space above the menu', () => {
  const part = (i: number, x: number) => n('FRAME', 'section/' + i, 0, i * 300, 1440, 300, { fill: '#F2EFEB', paint: 'solid', children: [n('TEXT', 't', x, i * 300 + 100, 200, 20, { text: 'Hi', fontSize: 16 })] });
  const all = spacing(n('FRAME', 'Home', 0, 0, 1440, 900, { children: [part(0, 48), part(1, 24), part(2, 48)] }));
  assert.equal(all.length, 1); assert.equal(all[0].node.name, 'section/1');
  const menu = (y: number) => page(n('FRAME', 'header/Menu', 0, y, 1440, 60, { children: [1, 2, 3].map((i) => n('FRAME', 'button/' + i, i * 100, y + 10, 80, 40)) }));
  assert.equal(spacing(menu(112)).length, 1); assert.deepEqual(spacing(menu(16)), []);
});
test('the full check fails on a spacing problem', () => assert.ok(check(page(n('FRAME', 'image/Hammer', 48, 100, 80, 80), title(190))).issues.some((i) => i.check === 'spacing' && i.level === 'error')));

test('a hero may stand clear of the menu, and a small heading may sit close to its cards', () => {
  const menu = n('FRAME', 'header/Menu', 0, 0, 1440, 72, { children: [1, 2, 3].map((i) => n('TEXT', 'text/' + i, 48 + i * 100, 24, 80, 24, { text: 'Product', fontSize: 16 })) });
  assert.deepEqual(gaps(page(menu, title(180))), []); assert.equal(gaps(page(menu, title(300))).length, 1);
  const board = (gap: number) => gaps(page(n('TEXT', 'h', 48, 100, 200, 28, { text: 'To do', fontSize: 20 }), n('FRAME', 'Task card', 48, 128 + gap, 300, 120, { paint: 'solid', fill: '#FFFFFF' })));
  assert.deepEqual(board(16), []); assert.equal(board(6).length, 1);
});
test('grey words on a solid card that lies on a photo are left alone', () => {
  const card = (paint: 'solid' | 'none') => page(n('FRAME', 'image/A', 0, 0, 1440, 800, { children: [n('FRAME', 'Ticket', 40, 600, 300, 150, { paint, fill: paint === 'solid' ? '#F2F4EF' : undefined, children: [n('TEXT', 'x', 60, 620, 90, 20, { text: 'Bike', fill: '#5C6158' })] })] }));
  assert.equal(weakOnPhoto(card('solid'), ['#0B0F0A']).length, 0); assert.equal(weakOnPhoto(card('none'), ['#0B0F0A']).length, 1);
});
