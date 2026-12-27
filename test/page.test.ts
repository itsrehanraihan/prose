import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { hasChrome, withPage } from '../packs/code/chrome.ts';
import { readVisits, visit } from '../packs/code/page.ts';

const html = (body: string, script = '', head = '') => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>T</title>${head}</head><body>${body}<script type="module">${script}</script></body></html>`;
const run = async (files: Record<string, string>) => { const d = mkdtempSync(join(tmpdir(), 'prose-page-')); try { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), t); } return await visit(d, files); } finally { rmSync(d, { recursive: true, force: true }); } };
const FORM = '<form id="f" novalidate><label for="m">Email</label><input id="m" name="email" type="email"><p id="e"></p><button>Send</button></form>', skip = !hasChrome() && 'Chrome is not here';
const check = "const f = document.getElementById('f'); f.addEventListener('submit', (ev) => { const ok = f.elements.email.value.includes('@'); document.getElementById('e').textContent = ok ? '' : 'Enter your email'; if (!ok) { ev.preventDefault(); f.elements.email.focus(); }";

test('steps for a page are checked before they run', () => {
  assert.match(readVisits('[').problems[0], /not correct JSON/); assert.match(readVisits('[{"name":"a","do":[["dance"]]}]').problems[0], /unknown step/); assert.match(readVisits('[{"name":"a","do":[["fill","x"]]}]').problems[0], /unknown step/); assert.equal(readVisits('[{"name":"a","do":[["fill","x","y"],["sent"]]}]').visits.length, 1);
});
test('a form that works passes, and its steps are followed', { skip }, async () => {
  const r = await run({ 'index.html': html(FORM, `${check} });`), 'test/page.json': JSON.stringify([{ name: 'good', do: [['fill', 'Email', 'a@b.co'], ['press', 'Send'], ['sent']] }, { name: 'bad', do: [['press', 'Send'], ['not sent'], ['see', 'Enter your email'], ['focus', 'Email']] }, { name: 'wrong on purpose', do: [['press', 'Send'], ['sent']] }]) });
  assert.deepEqual(r.problems, ['Page check "wrong on purpose" failed: nothing was sent (step ["sent"])']); assert.equal(r.done, 2);
});
test('a form that never sends is found without any instructions', { skip }, async () => { const r = await run({ 'index.html': html(FORM, `${check} ev.preventDefault(); });`) }); assert.equal(r.problems.length, 1, r.problems.join()); assert.match(r.problems[0], /does nothing when the form #f is filled in correctly/); });
test('a dead button, an error, a missing file, a field without a label and a page too wide are found', { skip }, async () => {
  const p = (await run({ 'index.html': html('<button>Dead</button><button id="b">Alive</button><input name="q"><div style="width:700px">wide</div>', "document.getElementById('b').onclick = () => {}; nothere();", '<link rel="stylesheet" href="gone.css">') })).problems.join('\n');
  for (const x of [/not connected to anything: "Dead"/, /nothere is not defined/, /gone\.css/, /field without a label/, /too wide at 360/]) assert.match(p, x); assert.doesNotMatch(p, /Alive/);
});
test('a list page: typing, counting, reloading, and a listener on a parent counts', { skip }, async () => {
  const script = "const l = document.getElementById('l'), all = JSON.parse(localStorage.getItem('x') || '[]'), draw = () => { l.replaceChildren(...all.map((t) => { const i = document.createElement('li'), b = document.createElement('button'); b.textContent = 'Remove ' + t; i.append(t, b); return i; })); localStorage.setItem('x', JSON.stringify(all)); }; document.getElementById('n').onsubmit = (e) => { e.preventDefault(); all.push(e.target.elements.t.value); e.target.reset(); draw(); }; l.addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') { all.splice([...l.children].indexOf(e.target.parentNode), 1); draw(); } }); draw();";
  const r = await run({ 'index.html': html('<form id="n"><label>Task <input name="t"></label><button>Add</button></form><ul id="l"></ul>', script), 'test/page.json': JSON.stringify([{ name: 'keeps', do: [['fill', 'Task', 'Milk'], ['key', 'Enter'], ['see', 'milk'], ['value', 'Task', ''], ['fill', 'Task', 'Tea'], ['press', 'Add'], ['count', '#l li', 2], ['reload'], ['count', '#l li', 2], ['press', 'Remove Milk'], ['hide', 'Milk'], ['count', '#l li', 1]] }, { name: 'starts empty', do: [['count', '#l li', 0]] }]) });
  assert.deepEqual(r.problems, []); assert.equal(r.done, 2);
});
test('a page cannot reach other programs on this computer, or the internet', { skip }, async () => {
  let hits = 0; const s = createServer((_, r) => { hits++; r.writeHead(200, { 'access-control-allow-origin': '*' }).end('x'); }); await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); const port = (s.address() as any).port, d = mkdtempSync(join(tmpdir(), 'prose-page-')); writeFileSync(join(d, 'index.html'), html('x'));
  try { assert.deepEqual(await withPage(d, async (p) => { await p.open(); return p.run(`Promise.all(['http://127.0.0.1:${port}/', 'http://localhost:${port}/', 'http://example.com/'].map((u) => fetch(u).then((r) => r.ok && r.status === 200 ? 'reached' : 'blocked', () => 'blocked')))`); }), ['blocked', 'blocked', 'blocked']); assert.equal(hits, 0); } finally { s.closeAllConnections(); s.close(); rmSync(d, { recursive: true, force: true }); }
});

test('a first part that is only the menu joins the opening section', async () => {
  const { pageParts, planPage } = await import('../src/page.ts'), of = (...n: string[]) => pageParts(`Design this approved plan. Use its facts and add no others.\nShop\n\nParts, in order:\n${n.map((x, i) => `${i + 1}. ${x}: words`).join('\n')}\n\nMade up:\n* a`);
  assert.deepEqual(of('Header and navigation', 'Hero', 'Prices', 'Footer'), ['Hero', 'Prices', 'Footer']); assert.deepEqual(of('Navigation bar', 'Hero', 'Footer'), ['Hero', 'Footer']);
  for (const first of ['Hero', 'Header photo', 'Menu for tonight', 'Hero with navigation']) assert.equal(of(first, 'Prices', 'Footer')[0], first);
  let asked = ''; await planPage({ request: `Design this approved plan. Use its facts and add no others.\nShop\n\nParts, in order:\n1. Header: a\n2. Hero: b\n3. Prices: c\n4. Footer: d`, skill: '', look: {} as any, ask: async (m: any) => { asked = String(m[1].content); throw new Error('stop'); } }).catch(() => undefined);
  assert.match(asked, /in this order: Hero, Prices, Footer\./); assert.match(asked, /its menu goes into Hero/);
});

test('the main action is not a menu link as well', async () => {
  const { withoutAction } = await import('../src/page.ts');
  assert.deepEqual(withoutAction(['Services', 'Hours', 'Book a Repair'], 'Book a repair'), ['Services', 'Hours']); assert.deepEqual(withoutAction(['Rooms', 'Book'], 'Book'), ['Rooms', 'Book']);
});
test('a label that a line crosses on a phone moves to a free place, the others stay', async () => {
  const { clearLabels, crossed } = await import('../src/page.ts'), { compile } = await import('../packs/figma/layout.ts'), { defaultStyle: s } = await import('../packs/figma/style.ts');
  const draw = `section "Steps" w=360 pad=24\n  draw "Path" w=fill h=180\n    line "Way" points="5,50 35,50 35,90 65,90 65,50 95,50" curve=no color=text size=1\n    label "Choose your service" at=5,28 color=text\n    label "Pick a time that suits you" at=50,50 color=text`;
  assert.equal(crossed(compile(draw, s) as any, 312).length, 1); const now = clearLabels(draw, s, 312); assert.equal(crossed(compile(now, s) as any, 312).length, 0); assert.match(now, /"Choose your service" at=5,28/); assert.equal(clearLabels(now, s, 312), now);
});
test('the menu may not touch the top edge of the page', async () => {
  const { pageRules } = await import('../src/page.ts'), { compile } = await import('../packs/figma/layout.ts'), { defaultStyle: s } = await import('../packs/figma/style.ts');
  const plan = { name: 'Rye', action: 'Order', menu: ['Bread', 'Visit'], sections: [{ name: 'Hero' }] } as any, of = (top: number, pad: string) => pageRules(plan, 0)(compile(`section "Hero" w=1440 pad=${top},48,112,48\n  row "Site menu" as=header w=fill justify=between${pad}\n    text "Rye"\n    row "Links" gap=20\n      button "Bread" variant=ghost\n      button "Visit" variant=ghost\n    button "Order" variant=primary\n  text "Bread by hand" style=display`, s) as any).filter((x) => /top edge/.test(x)).length;
  assert.equal(of(0, ''), 1); assert.equal(of(0, ' pad=16,0'), 0); assert.equal(of(24, ''), 0);
});
test('a choice in a group is really chosen, by value, by label or by the heading of the group', { skip }, async () => {
  const body = '<form id="f"><fieldset><legend>Pick a car</legend><label><input type="radio" name="car" value="small"><span>Small — £35/day</span></label><label><input type="radio" name="car" value="van"><span>Van — £80/day</span></label><label><input type="radio" name="car" value="bus" disabled>Bus</label></fieldset><label>Name <input name="who"></label></form><p id="o">none</p>', script = "document.getElementById('f').onchange = () => { document.getElementById('o').textContent = 'You took ' + document.querySelector('[name=car]:checked').value; };";
  const did = (name: string, ...steps: unknown[][]) => ({ name, do: steps }), took = (field: string, v: string, car: string) => did(`${field} ${v}`, ['choose', field, v], ['see', `You took ${car}`]);
  const r = await run({ 'index.html': html(body, script), 'test/page.json': JSON.stringify([took('car', 'van', 'van'), took('car', 'Van', 'van'), took('car', 'Van — £80/day', 'van'), took('Pick a car', 'Van', 'van'), took('Van', 'yes', 'van'), took('small', 'true', 'small'),
    did('value', ['choose', 'car', 'van'], ['value', 'car', 'van'], ['value', 'car', 'Van']), did('wrong value', ['choose', 'car', 'van'], ['value', 'car', 'small']), did('unknown', ['choose', 'car', 'truck']), did('off', ['choose', 'car', 'bus'])]) });
  assert.equal(r.done, 7, r.problems.join('\n')); assert.equal(r.problems.length, 3, r.problems.join('\n')); assert.match(r.problems.join('\n'), /has no choice "truck"/); assert.match(r.problems.join('\n'), /disabled/);
});
