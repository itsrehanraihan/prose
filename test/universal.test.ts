// Dez designs any kind of thing, and every agent has a config the person can change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, contrast, skipChecks, type State } from '../packs/figma/checks.ts';
import { compile, LayoutError } from '../packs/figma/layout.ts';
import { defaultStyle } from '../packs/figma/style.ts';
import { startApp } from '../src/app.ts';
import { approved, planFor, questionsFor, wrongText } from '../src/ask.ts';
import { canvasFrom, canvasGuide, canvasRules, expectOf, fitted, isWeb, leastOf, type Canvas } from '../src/canvas.ts';
import { change, changed, configOf, original, reset } from '../src/config.ts';
import { runLoop } from '../src/loop.ts';
import { taught } from '../src/memory.ts';
import { fakeFigma } from './fake-figma.ts';

const rows = original('dez').sizes!, of = (r: string) => { const c = canvasFrom(r, rows); return c && `${c.kind} ${c.w}x${c.h} ${c.use}${c.frames > 1 ? ` ${c.frames}` : ''}`; };
test('names many kinds of design with their usual size', () => {
  for (const [r, want] of [
    ['A2 poster for a jazz night in a small cellar bar', 'Poster 1191x1684 print'], ['A poster, A3 landscape, for a flea market', 'Poster 1191x842 print'], ['Logo for a bicycle repair shop called Spoke', 'Logo 1000x1000 mark'],
    ['Five slides that explain solar panels to home owners', 'Slides 1920x1080 display 5'], ['A title slide for a talk on bees', 'Slides 1920x1080 display'], ['Pitch deck with 12 slides for a ferry company', 'Slides 1920x1080 display 6'], ['Dinner menu for a seafood restaurant, A4', 'Menu 595x842 print'],
    ['Dashboard for a plant nursery with stock and orders', 'Dashboard 1440x1024 screen'], ['Business card for a tailor, 85 x 55 mm', 'Business card 241x156 print'], ['Instagram post about a new sourdough loaf', 'Social post 1080x1350 display'], ['Mobile app icon for a tide clock', 'App icon 1024x1024 mark'],
    ['Three phone screens for booking a ferry', 'Phone screens 390x844 screen 3'], ['Email that says an order is on its way', 'Email 600x0 screen'], ['A banner 2000 x 500 for a book fair', 'Banner 2000x500 display'], ['Watch face with the tide', 'Watch screen 198x242 screen'], ['Something for my window, 1200 x 800', 'Design 1200x800 display'],
    ['Wedding invitation for Ana and Luis', 'Invitation 360x504 print'], ['Label for a jar of honey', 'Label 400x500 print'], ['Poster with the logo of the club on top', 'Poster 1191x1684 print'],
  ]) assert.equal(of(r), want, r);
});
test('website sections, phone screens and cards keep their own way', () => {
  for (const r of ['Hero section for a poster shop', 'Pricing section with three plans for a bookkeeping app', 'Website section, 1440 wide, for my logo design studio', 'Mobile sign-up screen for my pet boarding app, 390 wide. Logo at top, then a headline', 'A booking card 360 wide for a night diving school', 'Loyalty card for my yoga studio, 360 wide', 'Quick Figma file for my freelance illustration portfolio mobile page, 390 wide', 'A login form with the logo at the top', 'Section with a chart of tides', 'The home screen of an app that reminds people to water their plants']) { assert.equal(of(r), undefined, r); assert.ok(isWeb(r, rows), r); }
  assert.equal(of('A board game box for six players'), undefined); assert.ok(!isWeb('A board game box for six players', rows)); // not in the list: the plan chooses a size
});
const says = (...r: object[]) => { const seen: any[] = []; return { seen, ask: async (m: any) => { seen.push(m); return { text: JSON.stringify(r[Math.min(seen.length, r.length) - 1]), inputTokens: 1, outputTokens: 1, seconds: 0 }; } }; };
test('a plan for anything: no button needed, a size of its own, and the person may change it', async () => {
  const d = { title: 'Game box', kind: 'Box lid', use: 'print', name: '', visitor: 'Families in a shop', action: '', width: 850, height: 850, frames: 1, parts: [{ name: 'Name', content: 'River Runners' }], samples: ['River Runners'] };
  const s = says({ ...d, width: 9 }, d), base = { agent: 'dez', job: 'design', request: 'A board game box for six players', ask: s.ask }, t = await planFor(base);
  assert.match(s.seen[1].at(-1).content, /whole numbers from 16 to 6000/); assert.match(t, /Kind: Box lid, to print\nSize: 850 x 850\nFor: Families/); assert.doesNotMatch(t, /^Name:|^Main action/m); assert.equal(wrongText(t, false), undefined);
  assert.deepEqual(canvasFrom(approved(t), rows), { kind: 'Box lid', use: 'print', w: 850, h: 850, frames: 1 }); assert.equal(canvasFrom(approved(t.replace('850 x 850', '600 x 900')), rows)!.h, 900); assert.match(wrongText(t.replace('850 x 850', 'big'), false)!, /Size line/); assert.match(wrongText(t.replace('850 x 850', '5 x 850'), false)!, /between 16/);
});
test('changing a plan keeps its size, or takes the new one', async () => {
  const d = { title: 'Fair', kind: 'Poster', use: 'print', name: '', visitor: 'Passers-by', action: '', width: 842, height: 1191, frames: 1, parts: [{ name: 'Date', content: 'Sunday' }], samples: [] }, s = says(d), o = { agent: 'dez', job: 'design', request: 'Something for the flea market', before: 'Fair\n\nKind: Poster, to print\nSize: 842 x 1191\n\nParts, in order:\n1. Date: Saturday', ask: s.ask };
  assert.match(await planFor({ ...o, note: 'It is on Sunday' }), /Size: 842 x 1191/); assert.match(s.seen[0][1].content, /also the kind, use, width/); assert.match(await planFor({ ...o, note: 'Make it an instagram post' }), /Kind: Social post, to look at\nSize: 1080 x 1350/);
});
test('slides: one part for each frame, and what did not fit is said', async () => {
  const part = (n: number) => ({ name: `Slide ${n}`, content: `Point ${n}` }), d = { title: 'Ferry', name: '', visitor: 'Investors', action: '', parts: [1, 2].map(part), samples: [] }, s = says(d, { ...d, parts: [1, 2, 3, 4, 5, 6].map(part) });
  const t = await planFor({ agent: 'dez', job: 'design', request: 'Pitch deck with 12 slides for a ferry company', ask: s.ask }); assert.match(s.seen[1].at(-1).content, /6 frames, so parts must have 6/); assert.match(t, /Size: 1920 x 1080, 6 frames/); assert.match(t, /\* only 6 of the 12/);
  assert.equal(canvasFrom(approved(t), rows)!.frames, 6); assert.equal(canvasFrom(approved(t.replace(/\n6\. .*/, '')), rows)!.frames, 5); // a part taken out is a slide less
});
test('type fits the canvas, for every kind in the list', () => {
  for (const r of rows) { const c: Canvas = { kind: r.name, use: r.use, w: r.w, h: r.h, frames: 1 }, s = fitted(defaultStyle, c), t = s.text; assert.ok(t.display.size > t.title.size && t.title.size > t.heading.size && t.heading.size > t.body.size && t.body.size >= t.caption.size, r.name); assert.ok(t.caption.size >= leastOf(c), r.name); assert.ok(t.display.size < Math.min(r.w, r.h || r.w) * 0.4, `${r.name} ${t.display.size}`); assert.notEqual(s.name, defaultStyle.name); }
});
const poster: Canvas = { kind: 'Poster', use: 'print', w: 1191, h: 1684, frames: 1 }, slides: Canvas = { kind: 'Slides', use: 'display', w: 1920, h: 1080, frames: 2 };
const POSTER = `board "Jazz night" w=1191 h=1684 pad=83 justify=between
  text "Jazz in the cellar" style=display
  draw "Moon over a roof" w=fill h=fill
    circle "Moon" at=70,35 size=40 color=primary
    circle "Ring" at=30,30 size=20 line=4 color=text
    circle "Slice" at=20,70 size=20 from=0 to=25 color=muted
    shape "Roof" points="0,100 50,60 100,100" color=text
  text "Friday 9 pm" style=title`;
const SLIDES = `board "Ferry deck"
  col "01 Title" w=1920 h=1080 justify=between
    text "A ferry every hour" style=display
    text "Harbour line" style=body
  col "02 Numbers" w=1920 h=1080 justify=between
    text "900 people a day" style=display
    text "Counted in May" style=body`;
test('the layout format draws forms and holds several frames', () => {
  const l = compile(POSTER, fitted(defaultStyle, poster)); assert.equal(l.root.w, 1191); assert.equal(l.root.h, 1684); assert.deepEqual((l.root.children[1] as any).marks.map((m: any) => m.kind), ['circle', 'circle', 'circle', 'shape']); assert.deepEqual(canvasRules(poster)(l), []);
  const s = compile(SLIDES, fitted(defaultStyle, slides)); assert.equal(s.root.dir, 'row'); assert.equal(s.root.w, 'hug'); assert.deepEqual(s.root.children.map((c) => c.name), ['frame/01 Title', 'frame/02 Numbers']); assert.equal((s.root.children[0] as any).pad[0], 76);
  for (const [bad, why] of [['board "Poster"\n  text "Hi"', /needs w=/], ['board "Poster" w=500\n  draw "X" h=100\n    circle "A" at=50,50 size=140', /1 to 100/], ['board "Poster" w=500\n  draw "X" h=100\n    shape "A" points="0,0 10,10"', /shape needs/]] as const) assert.throws(() => compile(bad), (e) => e instanceof LayoutError && why.test(e.message));
  assert.match(canvasRules(poster)(compile('board "Poster" w=1191 h=1684\n  button "Buy"')).join(), /Nobody can press/); assert.match(canvasRules(poster)(compile('card "Poster"\n  text "Hi"')).join(), /first line must be board/);
});
test('Figma gets the forms, and undo leaves nothing', async () => {
  const f = fakeFigma(); for (const [src, c] of [[POSTER, poster], [SLIDES, slides]] as const) {
    const r = await f.send('build', { layout: compile(src, fitted(defaultStyle, c)) }); assert.equal(r.ok, true, r.error);
    if (c === poster) { const d = r.result.state.children[1].children; assert.deepEqual(d.map((x: any) => x.type), ['ELLIPSE', 'ELLIPSE', 'ELLIPSE', 'VECTOR']); assert.equal(d[1].paint, 'none'); assert.ok(d[1].line); assert.equal(d[3].paint, 'solid'); }
    assert.equal((await f.send('undo')).ok, true); assert.equal(f.nodes.size, 0);
  }
});
const box = (o: Partial<State>): State => ({ id: String(Math.random()), type: 'FRAME', name: 'Part', x: 0, y: 0, w: 100, h: 100, visible: true, layout: 'VERTICAL', paint: 'none', ...o }), words = (text: string, o: Partial<State>) => box({ type: 'TEXT', name: 'text/x', layout: undefined, text, fontSize: 40, paint: 'solid', fill: '#111111', textStyled: true, ...o });
test('a poster is not judged as a website, but its size, edges and empty half are', () => {
  const root = (kids: State[], o = {}) => box({ name: 'board/P', w: 1191, h: 1684, paint: 'solid', fill: '#EEEEEE', children: kids, ...o }), e = expectOf(poster), ids = (s: State) => check(s, e).issues.filter((i) => i.level === 'error').map((i) => i.check);
  assert.deepEqual(ids(root([words('Jazz', { x: 83, y: 83, w: 900, h: 150, fontSize: 165 }), words('Friday', { x: 83, y: 1500, w: 400, h: 90 })])), []); // 1250 px of air on purpose
  assert.deepEqual(ids(root([words('Jazz', { x: 83, y: 83, w: 900, h: 150 })])), ['empty']); assert.deepEqual(ids(root([words('Jazz', { x: 83, y: 1400, w: 900, h: 150 })], { h: 1700 })), ['width']); assert.ok(ids(root([words('Jazz', { x: 5, y: 1400, w: 900, h: 150 })])).includes('edge')); assert.ok(ids(root([words('tiny', { x: 83, y: 1400, w: 900, h: 20, fontSize: 9 })])).includes('small-text'));
  const deck = box({ name: 'board/D', layout: 'HORIZONTAL', w: 4080, h: 1240, paint: 'solid', fill: '#DDDDDD', children: [80, 2080].map((x) => box({ name: 'frame/1', x, y: 80, w: 1920, h: 1080, paint: 'solid', fill: '#EEEEEE', children: [words('One', { x: x + 90, y: 900, w: 500, h: 100 })] })) });
  assert.deepEqual(check(deck, expectOf(slides)).issues.map((i) => i.check), []); assert.ok(check(deck, expectOf({ ...slides, frames: 3 })).issues.some((i) => i.check === 'frames'));
  const drawn = (label: string) => box({ name: 'board/L', w: 1000, h: 1000, paint: 'solid', fill: '#EEEEEE', children: [box({ name: 'drawing/Mark', layout: 'NONE', w: 1000, h: 1000, children: [box({ type: 'ELLIPSE', name: 'circle/A', layout: undefined, x: 200, y: 200, w: 600, h: 600, paint: 'solid', fill: '#111111' }), words('Spoke', { x: 400, y: 450, w: 200, h: 60, fill: label })] })] }), logo = expectOf({ kind: 'Logo', use: 'mark', w: 1000, h: 1000, frames: 1 });
  assert.ok(contrast('#EEEEEE', '#111111') > 7); assert.equal(check(drawn('#EEEEEE'), logo).pass, true); assert.equal(check(drawn('#222222'), logo).pass, false); // light words on a dark form
});
test('the model is told what the canvas is, and only then', async () => {
  const seen: string[] = [], run = (extra: object) => runLoop({ request: 'x', maxRounds: 1, figma: { call: async (c: string) => (c === 'build' ? { tx: 't', rootId: '1', state: box({ name: 'board/P', w: 1191, h: 1684 }) } : {}) }, ask: async (m) => { seen.push(String(m[0].content)); return { text: POSTER, inputTokens: 1, outputTokens: 1, seconds: 0 }; }, style: fitted(defaultStyle, poster), ...extra });
  await run({}); await run({ guide: canvasGuide(poster, fitted(defaultStyle, poster)), expect: expectOf(poster) }); assert.doesNotMatch(seen[0], /not a website/); assert.match(seen[1], /not a website: Poster, 1191 x 1684/); assert.ok(seen[1].startsWith(seen[0])); assert.match(seen[1], /display 1\d\d/);
});

test('a config keeps only what was changed, refuses mistakes, and goes back', () => {
  const home = mkdtempSync(join(tmpdir(), 'prose-conf-')); for (const a of ['dez', 'cod', 'bln']) assert.deepEqual(changed(a, home), []);
  change('dez', { rules: 'Prices in euros', rounds: 4 }, home); assert.deepEqual(changed('dez', home), ['rules']); assert.equal(configOf('dez', home).rules, 'Prices in euros'); assert.equal(configOf('cod', home).rules, '');
  assert.match(taught('dez', join(home, '../none', 'memory')) + 'x', /x/); assert.throws(() => change('dez', { rounds: 99 }, home), /1 to 8/); assert.throws(() => change('dez', { checksOff: ['overflow'] }, home), /cannot be turned off/); assert.throws(() => change('cod', { modes: [] }, home), /1 to 12 tasks/); assert.throws(() => change('dez', { sizes: [{ name: 'Mug', words: ' , ', w: 500, h: 300, use: 'print' }] }, home), /at least one word/);
  change('dez', { sizes: [...rows, { name: 'Mug', words: 'mug', w: 600, h: 260, use: 'print' }] }, home); assert.equal(canvasFrom('A mug for my running club', configOf('dez', home).sizes)!.w, 600);
  reset('dez', home); assert.deepEqual(changed('dez', home), []); assert.ok(existsSync(join(home, 'dez.before.json'))); writeFileSync(join(home, 'cod.json'), '{"rounds": "many"}'); assert.throws(() => configOf('cod', home), /has a mistake: The number of tries/);
});
test('questions can be off, checks can be off, and rules reach the agent', async () => {
  const s = says({ questions: [{ question: 'What do you sell?', options: [] }] }), o = { agent: 'cod', job: 'program', request: 'x', ask: s.ask }; assert.deepEqual(await questionsFor({ ...o, config: { ...original('cod'), questions: false } }), []); assert.equal(s.seen.length, 0); assert.equal((await questionsFor(o)).length, 1);
  await questionsFor({ ...o, config: { ...original('cod'), brief: 'You are Codette.' } }); assert.match(s.seen.at(-1)[0].content, /^You are Codette/);
  const data = mkdtempSync(join(tmpdir(), 'prose-rules-')); change('dez', { rules: 'Never use red' }, join(data, 'config')); assert.match(taught('dez', join(data, 'memory')), /Never use red/); assert.doesNotMatch(taught('cod', join(data, 'memory')), /red/);
  const bad = box({ name: 'card/A', w: 360, h: 200, paint: 'solid', fill: '#FFFFFF', children: [words('Hi', { x: 40, y: 40, w: 50, h: 20, fontSize: 9 })] }); assert.equal(check(bad).pass, false); try { skipChecks(['small-text']); assert.equal(check(bad).pass, true); } finally { skipChecks([]); }
});
test('the window: read, change, refuse and reset a config', async () => {
  const data = mkdtempSync(join(tmpdir(), 'prose-win-')), app = await startApp({ port: 0, data, free: async () => {}, status: async () => ({ model: 'ready', figma: '' }) }), at = `http://127.0.0.1:${app.port}`, post = async (b: object, origin = at) => { const r = await fetch(`${at}/api/config`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(b) }); return { status: r.status, d: (await r.json().catch(() => ({}))) as any }; }, get = async (p: string) => (await fetch(at + p)).json() as any;
  try {
    const c = await get('/api/config?agent=dez'); assert.equal(c.config.modes[0].name, 'Design'); assert.ok(c.config.sizes.length > 30); assert.deepEqual(c.changed, []);
    const modes = [...c.config.modes, { id: 'own-1', name: 'Tickets', job: 'design', hint: '', examples: [], before: 'A ticket: ' }]; assert.deepEqual((await post({ agent: 'dez', config: { modes } })).d.changed, ['modes']); assert.ok((await get('/api/agents')).agents[0].modes.some((m: any) => m.name === 'Tickets'));
    assert.match((await post({ agent: 'dez', config: { brief: '' } })).d.error, /brief/); assert.notEqual((await post({ agent: 'dez', config: { rules: 'x' } }, 'https://evil.example')).status, 200); assert.equal((await post({ agent: '../x', do: 'reset' })).status, 400);
    mkdirSync(join(data, 'config'), { recursive: true }); writeFileSync(join(data, 'config/cod.json'), 'not json'); const l = (await get('/api/agents')).agents; assert.equal(l[0].ready, true); assert.equal(l[1].ready, false); assert.match((await get('/api/config?agent=cod')).mistake, /cannot be read/); await post({ agent: 'cod', do: 'reset' }); assert.equal((await get('/api/agents')).agents[1].ready, true); assert.equal(readFileSync(join(data, 'config/cod.before.json'), 'utf8'), 'not json');
  } finally { app.close(); }
});
