import test from 'node:test';
import assert from 'node:assert/strict';
import { plainFor, wrongPlain } from '../src/plain.ts';
const CALL = 'isOpen({"sat":["20:00","03:00"]}, "sun", "00:00")', q = { text: `${CALL}: should this give true or false? The test says true, the code gives false.`, test: 'true', code: 'false' };
const good = { ask: 'The bar is open on Saturday from 20:00 to 03:00. Is it open on Sunday at midnight?', a: 'Open', b: 'Closed' };
test('code is not a question for a person', () => {
  assert.deepEqual(wrongPlain(good, CALL), []);
  for (const d of [{ ...good, ask: `${CALL}?` }, { ...good, ask: 'What should isOpen give?' }, { ...good, ask: 'What should the code give at midnight?' }, { ...good, a: 'true' }, { ...good, b: 'open' }, { ...good, ask: 'Open at midnight' }, { ...good, ask: 'x'.repeat(230) + '?' }, {}]) assert.ok(wrongPlain(d, CALL).length, JSON.stringify(d));
});
test('a second try repairs it, and a point that stays code is left out', async () => {
  const said: string[] = [], ask = (...l: string[]) => async (m: any) => { said.push(m.at(-1).content); return { text: l[Math.min(said.length - 1, l.length - 1)], inputTokens: 0, outputTokens: 0, seconds: 0 } as any; };
  assert.deepEqual(await plainFor({ request: 'say if the bar is open', questions: [q], ask: ask(JSON.stringify({ ...good, a: 'true' }), `Here: ${JSON.stringify(good)}`) }), [{ ask: good.ask, test: 'Open', code: 'Closed' }]);
  assert.match(said[0], /say if the bar is open[\s\S]*isOpen\([\s\S]*Result a: true\nResult b: false/); assert.match(said[1], /must say what the answer means/);
  said.length = 0; assert.deepEqual(await plainFor({ request: 'x', questions: [q], ask: ask('no json') }), [undefined]); assert.equal(said.length, 2);
});
