import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resized } from '../src/taste.ts';
import { loadedFor } from '../src/context.ts';
import { editsBetween, forGood, learn, lessonsFrom, measured, recall, store, taught, taughtSizes } from '../src/memory.ts';

const home = () => mkdtempSync(join(tmpdir(), 'prose-memory-'));
const t = (id: string, text: string, y: number, more = {}) => ({ id, type: 'TEXT', name: `text/${text}`, x: 0, y, w: 100, h: 20, visible: true, text, fontSize: 16, paint: 'solid', fill: '#111111', ...more }) as any;
const col = (...children: any[]) => ({ id: 'r', type: 'FRAME', name: 'section/Hero', x: 0, y: 0, w: 1440, h: 400, visible: true, layout: 'VERTICAL', paint: 'solid', fill: '#FFFFFF', children }) as any;
test('only kept lessons are used, each once, and nothing is proposed twice', () => {
  const h = home(); assert.equal(taught('dez', h), '');
  learn('dez', { text: 'Use sentence case', from: 'your words', state: 'new' }, h); assert.equal(taught('dez', h), '');
  assert.equal(learn('dez', { text: 'use Sentence case.', from: 'your words', state: 'on' }, h), undefined);
  const m = recall('dez', h); m.lessons[0].state = 'on'; store('dez', m, h); assert.match(taught('dez', h), /taught you[\s\S]*- Use sentence case$/); assert.equal(taught('cod', h), '');
  assert.throws(() => recall('../x', h)); assert.ok(forGood('Never use title case')); assert.ok(!forGood('Make the headline shorter'));
});
test('a change to one design can teach nothing, and prices never become a lesson', async () => {
  const says = (...r: string[]) => { let n = 0; return async () => ({ text: r[Math.min(n++, r.length - 1)], inputTokens: 1, outputTokens: 1, seconds: 0 }); };
  assert.deepEqual(await lessonsFrom({ request: 'x', words: 'The price is £10', ask: says('{"lessons":["Use £10"]}', '{"lessons":[]}') }), []);
  assert.deepEqual(await lessonsFrom({ request: 'x', words: 'Shorter', ask: says('ok {"lessons":["Headlines up to 6 words \u2014 no more"]}') }), ['Headlines up to 6 words, no more']);
});
test('edits made by hand are found, and a design nobody touched has none', () => {
  const was = col(t('a', 'Title', 40), t('b', 'Body', 72), t('c', 'Gone', 104)); assert.deepEqual(editsBetween(was, structuredClone(was)), []);
  const e = editsBetween(was, col(t('a', 'Big title', 40, { fontSize: 64 }), t('b', 'Body', 100, { fill: '#777777' }), t('d', 'New', 140)));
  for (const x of ['the text "Gone" was removed', 'the text "New" was added', 'the text "Title" now says "Big title"', 'went from 16 to 64 px', 'from #111111 to #777777', 'items in "Hero" went from 12 to 40 px']) assert.ok(e.some((l) => l.includes(x)), `${x} in ${e.join(' | ')}`);
  assert.match(editsBetween(col(t('a', 'A', 0), t('b', 'B', 32)), col(t('b', 'B', 0), t('a', 'A', 32)))[0], /"B" was moved up, before the text "A"/);
});
test('sizes and spaces changed by hand become exact lessons, and the size is set by code', () => {
  const was = col(t('a', 'Title', 40, { fontSize: 64, h: 66 }), t('b', 'Body', 126)), now = col(t('a', 'Title', 40, { fontSize: 88, h: 90 }), t('b', 'Body', 166)), m = measured(was, now);
  assert.deepEqual(m, [{ text: 'Leave 36 px of space under the main headline in wide designs' }, { text: 'Set the main headline at 88 px in wide designs', size: { style: 'display', px: 88 } }]); assert.deepEqual(measured(was, was), []);
  const h = home(); learn('dez', { ...m[1], from: 'your edit in Figma', state: 'new' }, h); assert.deepEqual(taughtSizes('dez', h), {}); const x = recall('dez', h); x.lessons[0].state = 'on'; store('dez', x, h); assert.deepEqual(taughtSizes('dez', h), { display: 88 });
  const s = { name: 'A', font: 'F', colors: {}, text: { display: { size: 64, line: 66, weight: 'Regular' } } } as any; assert.deepEqual([resized(s, { display: 88 }).text.display.size, resized(s, { display: 88 }).text.display.line, resized(s, { display: 88 }).name, resized(s, {}) === s], [88, 91, 'A display88', true]);
});
test('the list of what is loaded shows files that are off, and the lessons', () => {
  const h = home(); store('dez', { lessons: [], off: ['references/moves.md'] }, h); learn('dez', { text: 'Use sentence case', from: 'written by you', state: 'on' }, h);
  const l = loadedFor('dez', h, undefined); assert.ok(l.some((x) => x.id === 'brief' && x.tokens > 50)); assert.ok(l.some((x) => x.id === 'lessons'));
});
