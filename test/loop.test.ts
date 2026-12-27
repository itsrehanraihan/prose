import test from 'node:test';
import assert from 'node:assert/strict';
import { runLoop } from '../src/loop.ts';
import { expectFrom, lostTexts } from '../src/request.ts';
import { compile } from '../packs/figma/layout.ts';
import { check } from '../packs/figma/checks.ts';
import { tasks } from '../bench/common.ts';

// Figma that lays every item out in a simple stack, so checks see real words and sizes.
function desk() {
  const page: string[] = []; const log: string[] = []; let n = 0;
  const state = (node: any, x: number, y: number, w: number, bg: string): any => {
    const base = { id: String(++n), name: node.name, x, y, w, visible: true };
    if (node.type === 'text') return { ...base, type: 'TEXT', h: 20, text: node.text, fontSize: 16, paint: 'solid', fill: '#14171F', textStyled: true, fillBound: true };
    if (node.type !== 'frame') return { ...base, type: 'RECTANGLE', h: 20 };
    let at = y + 24; const width = typeof node.w === 'number' ? node.w : w;
    const children = node.children.map((c: any) => { const s = state(c, x + 24, at, width - 48, bg); at += s.h + 8; return s; });
    return { ...base, type: 'FRAME', w: width, h: Math.max(48, at - y + 24), layout: 'VERTICAL', paint: 'none', children };
  };
  return { page, log, call: async (cmd: string, a: any = {}) => {
    log.push(cmd);
    if (cmd === 'build') { const tx = `t${++n}`; page.push(tx); return { tx, rootId: `r-${tx}`, state: state(a.layout.root, 0, 0, a.layout.root.w, '') }; }
    if (cmd === 'undo') { assert.equal(page.at(-1), a.tx); page.pop(); return {}; }
    throw new Error(cmd);
  } };
}
const script = (...replies: (string | Error)[]) => { const seen: any[] = []; return { seen, ask: async (m: any, opt: any) => { seen.push({ m, ...opt }); const r = replies[Math.min(seen.length, replies.length) - 1]; if (r instanceof Error) throw r; return { text: r, inputTokens: 10, outputTokens: 5, seconds: 0 }; } }; };
const card = (...t: string[]) => `card "Test" w=360\n${t.map((x) => `  text "${x}"`).join('\n')}`;
const request = "A card 360 wide with 'Hello' and 'World'";

test('passes on the first try and leaves one design', async () => {
  const f = desk(), s = script(card('Hello', 'World')), r = await runLoop({ request, figma: f, ask: s.ask });
  assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 1); assert.equal(f.page.length, 1); assert.equal(r.undone, 0);
});
test('an invalid layout never reaches Figma, and the model gets the line number', async () => {
  const f = desk(), s = script('card "Test"\n  slider "x"', card('Hello', 'World')), r = await runLoop({ request, figma: f, ask: s.ask });
  assert.equal(r.status, 'passed'); assert.deepEqual(f.log, ['build']); assert.match(s.seen[1].m.at(-1).content, /line 2: unknown kind/);
});
test('a design that fails its checks is undone before the next try', async () => {
  const f = desk(), s = script(card('Hello'), card('Hello', 'World')), r = await runLoop({ request, figma: f, ask: s.ask });
  assert.deepEqual(f.log, ['build', 'undo', 'build']); assert.equal(r.status, 'passed'); assert.match(s.seen[1].m.at(-1).content, /"World" is missing/);
});
test('the conversation stays short: only the latest attempt is sent back', async () => {
  const f = desk(), s = script(card('A'), 'card "T"\n  nope "x"', card('Hello'), card('Hello', 'World'));
  await runLoop({ request, figma: f, ask: s.ask });
  assert.deepEqual(s.seen.map((x) => x.m.length), [2, 4, 4, 4]);
});
test('stuck: tries another way once, then stops with the best attempt', async () => {
  const f = desk(), s = script(card('Hello')), r = await runLoop({ request, figma: f, ask: s.ask, maxRounds: 9 });
  assert.equal(r.status, 'best-effort'); assert.equal(r.rounds.length, 3); assert.equal(f.page.length, 1); assert.match(r.reason, /kept coming back/);
  assert.deepEqual(s.seen.map((x) => x.temperature), [0.2, 0.2, 0.6]); assert.match(s.seen[2].m.at(-1).content, /Change the structure/);
});
test('keeps the best attempt, not the last one', async () => {
  const f = desk(), s = script(card('Hello'), card('Nothing')), r = await runLoop({ request, figma: f, ask: s.ask, maxRounds: 2 });
  assert.match(r.source, /Hello/); assert.equal(r.report!.errors, 1); assert.equal(f.page.length, 1);
});
test('model errors are reported and leave the page alone', async () => {
  const f = desk(), s = script(new Error('The model hit the limit')), r = await runLoop({ request, figma: f, ask: s.ask });
  assert.equal(r.status, 'nothing'); assert.equal(f.page.length, 0); assert.match(r.rounds[0].problems[0], /limit/);
});
test('stopping undoes unfinished work', async () => {
  const f = desk(), stop = new AbortController(), s = script(card('Hello', 'World'));
  const r = await runLoop({ request, figma: f, signal: stop.signal, ask: async (m, o) => { stop.abort(); return s.ask(m, o); } });
  assert.equal(r.status, 'nothing'); assert.equal(f.page.length, 0);
});
test('an edit that loses other words is sent back', async () => {
  const f = desk(), s = script(card('Join'), card('Join', 'World')), r = await runLoop({ request: "Change 'Hello' to 'Join'", start: card('Hello', 'World'), figma: f, ask: s.ask });
  assert.equal(r.status, 'passed'); assert.match(s.seen[1].m.at(-1).content, /disappeared: "Hello", "World"|disappeared.*"World"/);
});
test('reads the same facts from every benchmark request as its hand-written list', () => {
  for (const t of tasks.filter((t) => !t.start)) { const e = expectFrom(t.prompt); assert.deepEqual([...e.texts!].sort(), [...t.texts].sort(), t.id); assert.equal(e.width, t.width, t.id); assert.equal(e.mobile, t.mobile, t.id); }
});
test('reads quotes with apostrophes, replacements and removals', () => {
  assert.deepEqual(expectFrom("Title 'Don't panic' and it's \"Fine\"").texts, ["Don't panic", 'Fine']);
  assert.deepEqual(expectFrom("Change 'Old' to 'New'", true), { texts: ['New'], absent: ['Old'], width: undefined, mobile: false });
  assert.deepEqual(expectFrom("Remove the 'Skip' link", true).absent, ['Skip']);
  assert.deepEqual(expectFrom("A pass with 'DAC' to 'SIN'").texts, ['DAC', 'SIN']);
  assert.deepEqual(lostTexts(['A', 'B'], ['C', 'B'], "Change the title to 'C'"), []);
});

// The flaws found by eye in the first benchmark.
const frame = (name: string, x: number, y: number, w: number, h: number, children: any[]): any => ({ id: name, type: 'FRAME', name, x, y, w, h, visible: true, layout: 'VERTICAL', paint: 'none', children });
const text = (t: string, x: number, y: number, fontSize: number): any => ({ id: t, type: 'TEXT', name: t, x, y, w: 100, h: 30, visible: true, text: t, fontSize, textStyled: true });
test('fails: content touches the side', () => assert.deepEqual(check(frame('screen/A', 0, 0, 390, 200, [text('Hi', 0, 20, 28), text('Yo', 0, 60, 16)])).issues.filter((i) => i.level === 'error').map((i) => [i.check, i.message]), [['edge', 'touches the side of the design, and so do 1 more. Leave at least 12 px']]));
test('fails: section heading smaller than card titles, but large prices are fine', () => {
  const section = (title: string) => frame('section/A', 0, 0, 1440, 400, [text('All in one', 80, 20, 20), frame('Cards', 80, 60, 1200, 200, [frame('A', 80, 60, 300, 100, [text(title, 100, 70, 28)]), frame('B', 400, 60, 300, 100, [text('$9', 420, 70, 48)])])]);
  assert.deepEqual(check(section('Fast')).issues.filter((i) => i.level === 'error').map((i) => i.check), ['hierarchy']);
  assert.equal(check(section('$12')).pass, true);
});
test('links line up, and side padding is added only when nothing fills the width', () => {
  const root = (s: string) => compile(s).root;
  assert.deepEqual((root('card "A"\n  button "Forgot?" variant=ghost').children[0] as any).pad, [0, 0, 0, 0]);
  assert.deepEqual(root('screen "A"\n  text "x"').pad, [20, 20, 20, 20]);
  assert.deepEqual(root('section "A"\n  text "x"').pad, [64, 80, 64, 80]);
  assert.deepEqual(root('screen "A"\n  col "Main" pad=20\n    text "x"').pad, [0, 0, 0, 0]);
  assert.deepEqual(root('screen "A" pad=0\n  text "x"').pad, [0, 0, 0, 0]);
});
test('rows keep their distance from divider lines', () => {
  const list = (gap: number) => (compile(`card "A"\n  col "List" gap=${gap}\n    text "x"\n    divider\n    text "y"`).root.children[0] as any).gap;
  assert.deepEqual([list(0), list(20)], [12, 20]);
});
