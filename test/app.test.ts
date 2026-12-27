import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request as http } from 'node:http';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../src/app.ts';

const hand = { now: undefined as any };
const setup = async (code: string, more = (_: string) => {}) => {
  const data = mkdtempSync(join(tmpdir(), 'prose-app-')), dir = join(data, 'runs/2026-01-02T03-04-05'); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'receipt.json'), '{"request":"A card"}'); writeFileSync(join(dir, 'design.png'), 'png'); writeFileSync(join(data, 'bridge-token'), 'secret');
  more(data);
  const seen: string[][] = [], asked: any[] = [], brief = { questionsFor: async (o: any) => { asked.push(o); return /vague/.test(o.request) ? [{ question: 'For whom?', options: ['Locals', 'Tourists'] }] : []; }, planFor: async (o: any) => { asked.push(o); if (o.note === 'break it') throw new Error('no plan'); return `Plan ${asked.length}\n\nParts, in order:\n1. Hero: ${o.answers?.[0] ?? o.note ?? 'x'}\n\nMade up, change what is wrong:\n* x`; }, lessonsFrom: async (o: any) => (/one time/.test(o.words ?? '') ? [] : [o.edits ? 'Give headlines 64 px' : `Lesson: ${o.words}`]) } as any;
  const app = await startApp({ port: 0, data, brief, explain: async (o) => o.questions.map(() => undefined), layers: async () => [hand.now], free: async () => {}, status: async () => ({ model: 'ready', figma: 'ready: X' }), start: (a) => { seen.push(a); return spawn(process.execPath, ['-e', code], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); } });
  const at = `http://127.0.0.1:${app.port}`, post = (path: string, b: object, origin = at) => fetch(at + path, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(b) });
  const until = async (state: string) => { for (let i = 0; i < 200; i++) { const l: any = await (await fetch(`${at}/api/sessions`)).json(); for (const x of l) { const v: any = await (await fetch(`${at}/api/session?id=${x.id}`)).json(); if (v.turns.at(-1).state === state) return v; } await new Promise((ok) => setTimeout(ok, 25)); } throw new Error(`never ${state}`); };
  const view = async (id: string) => (await (await fetch(`${at}/api/session?id=${id}`)).json()) as any, last = async (id: string, state: string) => { for (let i = 0; i < 200; i++) { const t = (await view(id)).turns.at(-1); if (t.state === state) return t; await new Promise((ok) => setTimeout(ok, 10)); } throw new Error(`never ${state}`); };
  const make = async (b: any) => { const r: any = await (await post('/api/send', b)).json(); const t = await last(r.session, 'plan'); assert.equal((await post('/api/approve', { session: r.session, turn: t.id, text: t.plans.at(-1) })).status, 200); return r; };
  return { app, at, post, until, seen, asked, last, make };
};
const ask = { agent: 'dez', job: 'design', request: '--from a pricing card' };
const wait = 'setInterval(()=>{},1000);console.log("on")', ok = 'console.log("Round 1: passed");console.log("Receipt: /x/runs/2026-01-02T03-04-05")';
test('earlier work becomes a session, a message makes a version, and going back makes a branch', async () => {
  const s = await setup(ok);
  try {
    const [old]: any = await (await fetch(`${s.at}/api/sessions`)).json(); assert.equal(old.title, 'A card');
    const first: any = await s.make(ask); const settle = async () => { for (;;) { const v: any = await (await fetch(`${s.at}/api/session?id=${first.session}`)).json(); if (v.turns.every((t: any) => t.ended)) return v; await new Promise((r) => setTimeout(r, 20)); } };
    await settle(); assert.deepEqual(s.seen[0].slice(0, 2), ['src/cli.ts', '--']); assert.match(s.seen[0][2], /^Design this approved plan[\s\S]*1\. Hero: x$/);
    for (const request of ['Shorter headline', 'Another direction']) { assert.equal((await s.post('/api/send', { ...ask, session: first.session, parent: 1, request })).status, 200); await settle(); }
    const v = await settle(); assert.deepEqual(v.turns.map((t: any) => [t.id, t.parent]), [[1, undefined], [2, 1], [3, 1]]);
    assert.match(s.seen[1].join(' '), /--from \S*runs\/2026-01-02T03-04-05\/layout.txt -- Shorter headline$/); assert.equal(await (await fetch(s.at + v.turns[2].show.pictures[0].url)).text(), 'png');
  } finally { s.app.close(); }
});
test('changing a page works on a copy and needs a section', async () => {
  const s = await setup('', (data) => { const d = join(data, 'pages/2026-01-03T03-04-05'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'page.json'), '{"request":"Home"}'); writeFileSync(join(d, 'plan.json'), '{"name":"Tern","sections":[{"name":"Hero"},{"name":"Rooms"}]}'); writeFileSync(join(d, 'desktop.png'), 'x'); });
  try {
    const l: any = await (await fetch(`${s.at}/api/sessions`)).json(), page = l.find((x: any) => x.title === 'Tern'), b = { agent: 'dez', session: page.id, parent: 1, request: 'Larger photos' };
    assert.equal((await s.post('/api/send', { ...b, section: 3 })).status, 400); assert.equal((await s.post('/api/send', { ...b, section: 2 })).status, 200);
    const a = s.seen[0]; assert.doesNotMatch(a[2], /2026-01-03/); assert.deepEqual(a.slice(3), ['--redo', '2', '--note', '2: Larger photos']);
  } finally { s.app.close(); }
});
test('a page can be repaired and made simpler, not only changed', async () => {
  for (const [mode, words] of [['debug', /^2: Repair this fault .*The fault: The text is cut off$/], ['refactor', /^2: Make this version simpler .*The wish: The text is cut off$/], ['change', /^2: The text is cut off$/]] as [string, RegExp][]) {
    const s = await setup('', (data) => { const d = join(data, 'pages/2026-01-03T03-04-05'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'page.json'), '{"request":"Home"}'); writeFileSync(join(d, 'plan.json'), '{"name":"Tern","sections":[{"name":"Hero"},{"name":"Rooms"}]}'); writeFileSync(join(d, 'desktop.png'), 'x'); });
    try {
      const l: any = await (await fetch(`${s.at}/api/sessions`)).json(), page = l.find((x: any) => x.title === 'Tern');
      assert.equal((await s.post('/api/send', { agent: 'dez', session: page.id, parent: 1, request: 'The text is cut off', mode, section: 2 })).status, 200); assert.match(s.seen[0].at(-1)!, words);
    } finally { s.app.close(); }
  }
});
test('one job at a time, and stop ends it', async () => {
  const s = await setup(wait);
  try { await s.make(ask); assert.equal((await s.post('/api/send', ask)).status, 409); await s.post('/api/stop', {}); await s.until('stopped'); } finally { s.app.close(); }
});
test('other websites, other hosts, private files and unfinished agents are refused', async () => {
  const s = await setup('');
  try {
    assert.equal((await s.post('/api/send', ask, 'https://example.com')).status, 403); assert.equal((await s.post('/api/send', { ...ask, agent: 'bln' })).status, 400); assert.equal((await s.post('/api/send', { ...ask, session: '../bridge-token' })).status, 404); assert.equal(s.seen.length, 0);
    assert.equal(await new Promise((ok) => http({ port: s.app.port, host: '127.0.0.1', path: '/api/sessions', headers: { host: 'evil.example' } }, (r) => { r.resume(); ok(r.statusCode); }).end()), 403);
    for (const p of ['/work/runs/2026-01-02T03-04-05/receipt.json', '/work/runs/%2e%2e/bridge-token', '/bridge-token', '/api/session?id=../bridge-token']) assert.notEqual((await fetch(s.at + p)).status, 200);
  } finally { s.app.close(); }
});
test('questions, answers, a changed plan, an own edit, then yes: nothing is built before', async () => {
  const s = await setup(ok);
  try {
    const { session, turn }: any = await (await s.post('/api/send', { ...ask, request: 'something vague' })).json(), at = { session, turn };
    assert.equal((await s.last(session, 'questions')).questions[0].question, 'For whom?'); assert.equal((await s.post('/api/approve', { ...at, text: 'Parts, in order:\n1. A: b' })).status, 409);
    await s.post('/api/answer', { ...at, answers: ['Locals'] }); assert.match((await s.last(session, 'plan')).plans[0], /Hero: Locals/);
    await s.post('/api/note', { ...at, text: 'break it' }); let t = await s.last(session, 'plan'); assert.equal(t.plans.length, 1);
    for (let i = 0; i < 100 && !(t.lines.at(-1) ?? '').includes('not changed'); i++) { await new Promise((r) => setTimeout(r, 10)); t = await s.last(session, 'plan'); } assert.match(t.lines.at(-1), /not changed: no plan/);
    assert.equal((await s.post('/api/edit', { ...at, text: 'no parts' })).status, 400); const own = 'Mine\n\nParts, in order:\n1. Door: open'; assert.equal((await s.post('/api/edit', { ...at, text: own })).status, 200);
    assert.equal(s.seen.length, 0); await s.post('/api/approve', { ...at, text: own }); t = await s.last(session, 'done'); assert.equal(t.approved, 1); assert.match(s.seen[0][2], /1\. Door: open$/); assert.equal((await s.post('/api/approve', { ...at, text: own })).status, 409);
  } finally { s.app.close(); }
});
test('a waiting plan leaves the model free for another session, and can be dropped', async () => {
  const s = await setup(ok);
  try { const a: any = await (await s.post('/api/send', ask)).json(); await s.last(a.session, 'plan'); await s.make(ask); await s.until('done'); assert.equal((await s.post('/api/drop', { session: a.session, turn: a.turn })).status, 200); await s.last(a.session, 'stopped'); } finally { s.app.close(); }
});
test('a correction becomes a lesson to keep, "always" is kept at once, and kept lessons reach the next plan', async () => {
  const s = await setup(ok), mind = async () => (await (await fetch(`${s.at}/api/memory?agent=dez`)).json()) as any, has = async (n: number) => { for (let i = 0; i < 200; i++) { const m = await mind(); if (m.lessons.length === n) return m.lessons; await new Promise((r) => setTimeout(r, 10)); } throw new Error('no lesson'); };
  try {
    const { session }: any = await s.make(ask); await s.last(session, 'done'); assert.equal((await mind()).lessons.length, 0); // a first request teaches nothing
    await s.post('/api/send', { ...ask, session, parent: 1, request: 'Shorter headline' }); const [l] = await has(1); assert.equal(l.state, 'new'); assert.equal(l.source, `${session}/2`);
    await s.post('/api/send', { ...ask, session, parent: 1, request: 'Never use title case' }); assert.equal((await has(2))[1].state, 'on');
    await s.make(ask); assert.match(s.asked.at(-1).memory, /Never use title case/); assert.doesNotMatch(s.asked.at(-1).memory, /Shorter/);
    await s.post('/api/lesson', { agent: 'dez', id: l.id, do: 'on' }); await s.post('/api/lesson', { agent: 'dez', id: 2, do: 'delete' }); assert.deepEqual((await mind()).lessons.map((x: any) => x.state), ['on']);
    assert.equal((await s.post('/api/lesson', { agent: 'bln', do: 'add', text: 'hello there' })).status, 400); assert.equal((await s.post('/api/load', { agent: 'dez', file: 'SKILL.md', on: false })).status, 400); assert.equal((await s.post('/api/load', { agent: 'dez', file: '../../x', on: false })).status, 400);
  } finally { s.app.close(); }
});
test('edits by hand in Figma are found and can teach', async () => {
  const text = (fontSize: number) => ({ id: 'r', type: 'TEXT', name: 'text/Hi', x: 0, y: 0, w: 1440, h: 90, visible: true, text: 'Hi', fontSize });
  const s = await setup(ok, (d) => writeFileSync(join(d, 'runs/2026-01-02T03-04-05/state.json'), JSON.stringify({ design: text(48) })));
  try {
    const [x]: any = await (await fetch(`${s.at}/api/sessions`)).json(), at = { session: x.id, turn: 1 };
    hand.now = text(48); assert.deepEqual(await (await s.post('/api/edits', at)).json(), { edits: [], lessons: 0 });
    hand.now = text(64); const r: any = await (await s.post('/api/edits', at)).json(); assert.equal(r.lessons, 1); assert.match(r.edits[0], /from 48 to 64 px/);
    hand.now = undefined; assert.equal((await s.post('/api/edits', at)).status, 400);
  } finally { s.app.close(); }
});
test('Cod: a finished page becomes a website, which opens at an address of its own', async () => {
  const s = await setup('console.log("Receipt: /x/sites/2026-01-04T03-04-05")', (data) => {
    const d = join(data, 'pages/2026-01-03T03-04-05'), w = join(data, 'sites/2026-01-04T03-04-05'); mkdirSync(d, { recursive: true }); mkdirSync(join(w, 'site/src'), { recursive: true });
    writeFileSync(join(d, 'page.json'), '{"request":"Home","frames":{}}'); writeFileSync(join(d, 'plan.json'), '{"name":"Tern","sections":[{"name":"Hero"}]}'); writeFileSync(join(d, 'desktop.png'), 'x');
    writeFileSync(join(w, 'receipt.json'), '{"request":"Website of Tern","name":"Tern","status":"passed"}'); writeFileSync(join(w, 'desktop.png'), 'y'); writeFileSync(join(w, 'site/index.html'), 'the site'); writeFileSync(join(w, 'site/src/site.js'), 'js');
  });
  try {
    const l: any = await (await fetch(`${s.at}/api/sessions`)).json(), page = l.find((x: any) => x.title === 'Tern'), b = { agent: 'cod', job: 'site', session: page.id, parent: 1, request: 'Make the website' };
    assert.equal((await s.post('/api/send', { agent: 'cod', job: 'site', request: 'Make the website' })).status, 400); // only from a page
    assert.equal((await s.post('/api/send', b)).status, 200); const t = await s.last(page.id, 'done'); assert.equal(s.asked.length, 0); assert.equal(s.seen[0][0], 'src/site-cli.ts'); assert.match(s.seen[0][1], /pages\/2026-01-03T03-04-05$/);
    const url = t.show.site; assert.notEqual(new URL(url).port, String(s.app.port)); assert.equal(await (await fetch(url)).text(), 'the site'); assert.equal(await (await fetch(`${url}src/site.js`)).text(), 'js');
    for (const p of ['../receipt.json', '%2e%2e/receipt.json', 'src/', '..%2freceipt.json', '../../../bridge-token']) assert.equal((await fetch(url + p)).status, 404, p);
    assert.equal((await s.post('/api/send', { agent: 'cod', job: 'site', session: page.id, parent: t.id, request: 'Book leads to the prices' })).status, 200); assert.deepEqual([s.seen[1][1], s.seen[1][3], s.seen[1][4]], ['--from', '--note', 'Book leads to the prices']);
    assert.equal((await s.post('/api/send', b, new URL(url).origin)).status, 403); // the website itself may not start jobs
  } finally { s.app.close(); }
});
test('Cod: a small program is planned first, then its files are shown', async () => {
  const s = await setup('console.log("Receipt: /x/code/2026-01-04T03-04-05")', (data) => { const d = join(data, 'code/2026-01-04T03-04-05'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'receipt.json'), JSON.stringify({ request: 'hours', status: 'passed', changed: ['a.js'], files: { 'a.js': 'one', 'b.js': 'two' }, report: { tested: { passed: 3 }, lines: [] } })); });
  try { const r = await s.make({ agent: 'cod', job: 'program', request: 'say if it is open' }), t = await s.last(r.session, 'done'); assert.match(s.seen[0].join(' '), /^src\/code-cli.ts -- Build this approved plan/); assert.deepEqual([t.show.tests, t.show.files], [3, [{ name: 'a.js', text: 'one', changed: true }, { name: 'b.js', text: 'two', changed: false }]]); } finally { s.app.close(); }
});

test('Cod asks when it is not sure, and the answer goes to the right question once', async () => {
  const s = await setup('console.log("Receipt: /x/code/2026-01-04T03-04-05")', (data) => { const d = join(data, 'code/2026-01-04T03-04-05'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'receipt.json'), JSON.stringify({ request: 'hours', status: 'unsure', changed: ['a.js'], files: { 'a.js': 'one' }, questions: [{ name: 'late', text: 'open("sat"): should this give false or true?', want: 'false', got: 'true' }], report: { tested: { passed: 3 }, lines: [] } })); });
  try { const r = await s.make({ agent: 'cod', job: 'program', request: 'say if it is open' }), t = await s.last(r.session, 'done'); assert.equal(t.show.passed, false); assert.deepEqual(t.show.questions, [{ text: 'open("sat"): should this give false or true?', test: 'false', code: 'true' }]);
    const ask = (question: number) => s.post('/api/send', { session: r.session, parent: t.id, agent: 'cod', job: 'program', request: 'My answer: false', question, right: 'test' });
    assert.equal((await ask(2)).status, 409); assert.equal((await ask(1)).status, 200); await s.last(r.session, 'done'); assert.match(s.seen.at(-1)!.join(' '), /code-cli\.ts --in .*2026-01-04T03-04-05 --question 1 --right test$/); } finally { s.app.close(); }
});
test('the list of projects says what waits, a stopped repair leaves the question open, and only results have a folder', async () => {
  const shown: string[] = [], data = mkdtempSync(join(tmpdir(), 'prose-list-')), id = '2026-01-04T03-04-05', d = join(data, 'code', id); mkdirSync(join(d, 'work'), { recursive: true }); mkdirSync(join(data, 'sessions'), { recursive: true });
  writeFileSync(join(d, 'receipt.json'), JSON.stringify({ request: 'hours', status: 'best-effort', changed: ['a.js'], files: { 'a.js': 'one' }, questions: [{ name: 'late', text: 'open("sat"): should this give false or true?', want: 'false', got: 'true' }], report: { tested: { passed: 1, out: 'ok 1 - opens\nok 2 - later # SKIP' }, lines: ['late failed'] } }));
  const turn = (n: number, more: object) => ({ id: n, agent: 'cod', job: 'program', request: 'x', lines: [], started: 1, ended: 2, ...more }), save = (...turns: object[]) => writeFileSync(join(data, 'sessions/2026-01-05T00-00-00-000.json'), JSON.stringify({ id: '2026-01-05T00-00-00-000', title: 'Hours', turns }));
  const first = turn(1, { state: 'open', result: `code/${id}` }); save(first, turn(2, { parent: 1, state: 'stopped' }));
  const app = await startApp({ port: 0, data, free: async () => {}, status: async () => ({ model: 'ready', figma: '' }), reveal: (x) => { shown.push(x); } }), at = `http://127.0.0.1:${app.port}`, one = async () => ((await (await fetch(`${at}/api/sessions`)).json()) as any[]).find((x) => x.title === 'Hours'), folder = async (n: number) => (await fetch(`${at}/api/folder`, { method: 'POST', headers: { 'content-type': 'application/json', origin: at }, body: JSON.stringify({ session: '2026-01-05T00-00-00-000', turn: n }) })).status;
  try {
    const x = await one(); assert.deepEqual(x.needs, [{ turn: 1, text: 'Cod has a question' }]); assert.equal(x.last, 'some checks open'); assert.equal(x.code, 'one');
    const v: any = await (await fetch(`${at}/api/session?id=${x.id}`)).json(); assert.deepEqual(v.turns[0].show.checks, [{ name: 'opens', ok: true }, { name: 'late failed', ok: false }]);
    assert.equal(await folder(1), 200); assert.equal(await folder(2), 404); assert.deepEqual(shown, [join(d, 'work')]);
  } finally { app.close(); }
});
test('a question is asked once: not again after the answer, and one time for two versions', async () => {
  const data = mkdtempSync(join(tmpdir(), 'prose-once-')), q = 'open("sat"): should this give false or true?', S = '2026-01-05T00-00-00-000'; mkdirSync(join(data, 'sessions'), { recursive: true });
  const receipt = (id: string, ...texts: string[]) => { mkdirSync(join(data, 'code', id), { recursive: true }); writeFileSync(join(data, 'code', id, 'receipt.json'), JSON.stringify({ request: 'hours', status: 'unsure', changed: ['a.js'], files: { 'a.js': 'one' }, questions: texts.map((text) => ({ name: 'late', text, want: 'false', got: 'true' })), report: { tested: { passed: 1 }, lines: [] } })); };
  receipt('2026-01-04T03-04-05', q); receipt('2026-01-04T03-04-06', q, 'open("sun"): should this give false or true?');
  const turn = (id: number, more: object) => ({ id, agent: 'cod', job: 'program', request: 'x', lines: [], started: 1, ended: 2, state: 'open', result: 'code/2026-01-04T03-04-05', ...more }), save = (...turns: object[]) => writeFileSync(join(data, `sessions/${S}.json`), JSON.stringify({ id: S, title: 'Hours', turns }));
  save(turn(1, {})); const app = await startApp({ port: 0, data, free: async () => {}, status: async () => ({ model: 'ready', figma: '' }) }), at = `http://127.0.0.1:${app.port}`, get = async (p: string): Promise<any> => (await fetch(at + p)).json(), needs = async () => (await get('/api/sessions'))[0].needs;
  try {
    save(turn(1, {}), turn(2, {})); assert.deepEqual(await needs(), [{ turn: 2, text: 'Cod has a question' }]);
    save(turn(1, {}), turn(2, { parent: 1, request: `${q} My answer: false` }), turn(3, { parent: 2, request: 'fix all' })); assert.deepEqual(await needs(), []);
    const v = (await get(`/api/session?id=${S}`)).turns; assert.equal(v[0].show.questions[0].answered, undefined); for (const i of [1, 2]) { assert.equal(v[i].show.questions[0].answered, true); assert.match(v[i].show.note, /^You answered this, but Cod could not make it work: open\("sat"\)/); assert.equal(v[i].show.passed, false); }
    save(turn(1, {}), turn(2, { parent: 1, request: `${q} My answer: false`, result: 'code/2026-01-04T03-04-06' })); assert.deepEqual(await needs(), [{ turn: 2, text: 'Cod has a question' }]);
  } finally { app.close(); }
});
test('a page Cod made can be looked at, and nothing beside its folder', async () => {
  const data = mkdtempSync(join(tmpdir(), 'prose-look-')), id = '2026-01-04T03-04-05', d = join(data, 'code', id), S = '2026-01-05T00-00-00-000'; mkdirSync(join(d, 'work/src'), { recursive: true }); mkdirSync(join(data, 'sessions'), { recursive: true });
  const files = { 'src/form.js': 'js', 'index.html': '<p>Log in</p>', 'about.html': 'x', 'test/page.test.js': 't' }; for (const [n, t] of Object.entries(files)) { mkdirSync(join(d, 'work', n, '..'), { recursive: true }); writeFileSync(join(d, 'work', n), t); }
  writeFileSync(join(d, 'receipt.json'), JSON.stringify({ request: 'login', status: 'passed', changed: Object.keys(files), files, report: { tested: { passed: 1 }, lines: [] } }));
  writeFileSync(join(data, `sessions/${S}.json`), JSON.stringify({ id: S, title: 'Login', turns: [{ id: 1, agent: 'cod', job: 'program', request: 'login', state: 'done', lines: [], started: 1, ended: 2, result: `code/${id}` }] }));
  const app = await startApp({ port: 0, data, free: async () => {}, status: async () => ({ model: 'ready', figma: '' }) });
  try {
    const v: any = await (await fetch(`http://127.0.0.1:${app.port}/api/session?id=${S}`)).json(), url: string = v.turns[0].show.site; assert.match(url, /\/code\/2026-01-04T03-04-05\/index\.html$/); assert.notEqual(new URL(url).port, String(app.port));
    const r = await fetch(url), csp = r.headers.get('content-security-policy') ?? ''; assert.equal(await r.text(), '<p>Log in</p>'); assert.match(csp, /default-src 'self'/); assert.match(csp, /connect-src 'self';/); assert.match(csp, /form-action 'self'/); assert.ok(csp.includes(`frame-ancestors http://127.0.0.1:${app.port} `)); assert.doesNotMatch(csp, /https:|\*/);
    assert.match(await (await fetch(`http://127.0.0.1:${app.port}/`)).text(), /sandbox: 'allow-scripts allow-same-origin allow-forms allow-modals'/); assert.equal(await (await fetch(new URL('src/form.js', url))).text(), 'js');
    for (const p of ['../receipt.json', '%2e%2e/receipt.json', '..%2freceipt.json', '.env']) assert.equal((await fetch(url.replace('index.html', p))).status, 404, p);
  } finally { app.close(); }
});
test('what Cod asks is kept in plain words, and the list shows them', async () => {
  const data = mkdtempSync(join(tmpdir(), 'prose-plain-')), id = '2026-01-04T03-04-05', d = join(data, 'code', id), q = 'open("sat"): should this give false or true?', asked: any[] = []; mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'receipt.json'), JSON.stringify({ request: 'hours', status: 'unsure', changed: ['a.js'], files: { 'a.js': 'one' }, questions: [{ name: 'late', text: q, want: 'false', got: 'true' }], report: { tested: { passed: 1 }, lines: [] } }));
  const app = await startApp({ port: 0, data, free: async () => {}, status: async () => ({ model: 'ready', figma: '' }), start: () => spawn('sh', ['-c', `echo "Receipt: /x/code/${id}"; exit 2`], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }), brief: { questionsFor: async () => [], planFor: async () => 'Hours\n\nParts, in order:\n1. Hours: say if it is open' }, explain: async (o) => { asked.push(o); return [{ ask: 'Is the shop open on Saturday?', test: 'Closed', code: 'Open' }]; } }), at = `http://127.0.0.1:${app.port}`;
  const get = async (p: string): Promise<any> => (await fetch(at + p)).json(), post = async (p: string, b: object): Promise<any> => (await fetch(at + p, { method: 'POST', headers: { 'content-type': 'application/json', origin: at }, body: JSON.stringify(b) })).json(), until = async (f: () => Promise<any>) => { for (let i = 0; i < 100; i++) { const x = await f(); if (x) return x; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error('late'); };
  try {
    const s = await post('/api/send', { agent: 'cod', mode: 'build', job: 'program', request: 'say if it is open' }); await until(async () => (await get(`/api/session?id=${s.session}`)).turns[0].state === 'plan'); await post('/api/approve', { session: s.session, turn: 1, text: (await get(`/api/session?id=${s.session}`)).turns[0].plans[0] });
    const t = await until(async () => { const x = (await get(`/api/session?id=${s.session}`)).turns[0]; return x.plain && x; }); assert.deepEqual(t.plain, [{ ask: 'Is the shop open on Saturday?', test: 'Closed', code: 'Open' }]);
    assert.equal(asked[0].request, 'say if it is open'); assert.deepEqual((await get('/api/sessions'))[0].needs, [{ turn: 1, text: 'Is the shop open on Saturday?' }]);
  } finally { app.close(); }
});
test('finished pages keep their address after a restart, and a taken port is no problem', async () => {
  const { createServer } = await import('node:http'), { listenOn } = await import('../src/app.ts'), a = createServer(), b = createServer(), c = createServer();
  const port = await listenOn(a, 0); assert.notEqual(await listenOn(b, port), port); await new Promise((ok) => a.close(ok)); assert.equal(await listenOn(c, port), port); b.close(); c.close();
});
