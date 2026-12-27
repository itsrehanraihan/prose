import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../packs/figma/layout.ts';
import { fakeFigma } from './fake-figma.ts';

const layout = compile('card "Login" gap=20\n  text "Welcome" style=title\n  input "Email"\n  row "Actions" w=fill justify=between\n    icon "bell" size=20\n    button "Sign in" icon=check\n  divider\n  image "Avatar" w=48');

test('builds, reads back, and undo restores the starting state 20 times', async () => {
  const f = fakeFigma();
  const start = (await f.send('fingerprint')).result.print;
  for (let i = 0; i < 20; i++) {
    const b = await f.send('build', { layout });
    assert.equal(b.ok, true, b.error);
    assert.equal(b.result.state.name, 'card/Login');
    assert.equal(b.result.state.children[0].text, 'Welcome');
    assert.equal(b.result.state.children[0].fillBound, true);
    assert.notEqual((await f.send('fingerprint')).result.print, start);
    assert.equal((await f.send('undo')).ok, true);
    assert.equal((await f.send('fingerprint')).result.print, start);
  }
  assert.equal(f.nodes.size + f.vars.size + f.cols.size + f.styles.size, 0);
});
test('a failed build leaves nothing behind', async () => {
  const f = fakeFigma();
  const bad = structuredClone(layout);
  (bad.root.children[2] as any).children[0].svg = 'oops';
  const r = await f.send('build', { layout: bad });
  assert.equal(r.ok, false);
  assert.equal(f.page.children.length + f.vars.size + f.cols.size + f.styles.size, 0);
});
test('undo refuses to delete your edits', async () => {
  const f = fakeFigma();
  const b = await f.send('build', { layout });
  f.nodes.get(b.result.rootId).children[0].characters = 'My edit';
  const u = await f.send('undo');
  assert.equal(u.ok, false);
  assert.match(u.error, /edited after/);
  assert.equal(f.page.children.length, 1);
  assert.equal((await f.send('undo', { force: true })).ok, true);
});
test('undo keeps existing layers, and a second build reuses variables', async () => {
  const f = fakeFigma();
  const mine = f.figma.createRectangle(); mine.name = 'Mine';
  await f.send('build', { layout });
  const vars = f.vars.size;
  const two = await f.send('build', { layout });
  assert.equal(f.vars.size, vars);
  assert.equal((await f.send('undo', { tx: 'wrong' })).ok, false);
  assert.equal((await f.send('undo', { tx: two.result.tx })).ok, true);
  assert.equal((await f.send('undo')).ok, true);
  assert.deepEqual(f.page.children.map((c: any) => c.name), ['Mine']);
});
test('a style with the same name but other colors is refused', async () => {
  const f = fakeFigma();
  await f.send('build', { layout });
  const other = structuredClone(layout); other.style.colors.primary = '#FF0000';
  assert.match((await f.send('build', { layout: other })).error, /another value/);
});
test('free-form code runs only on the bench page', async () => {
  const f = fakeFigma();
  assert.match((await f.send('run', { code: 'return 1' })).error, /Prose Bench/);
  f.page.name = 'Prose Bench';
  const r = await f.send('run', { code: 'const x = figma.createFrame(); x.name = "A"; return x.id' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.result.created.length, 1);
  await f.send('undo');
  assert.equal(f.page.children.length, 0);
});
test('unknown commands are refused', async () => { const f = fakeFigma(); assert.equal((await f.send('constructor')).ok, false); });
test('a layer that fails before it is placed is removed too', async () => {
  const f = fakeFigma();
  const mine = f.figma.createRectangle(); mine.name = 'Mine';
  const bad = structuredClone(layout);
  (bad.root.children[0] as any).style = 'missing';
  assert.equal((await f.send('build', { layout: bad })).ok, false);
  assert.deepEqual(f.page.children.map((c: any) => c.name), ['Mine']);
  assert.equal(f.nodes.size, 1);
});
test('work added another way can be undone, and older layers stay', async () => {
  const f = fakeFigma();
  assert.match((await f.send('mark')).error, /Prose Bench/);
  f.page.name = 'Prose Bench';
  f.figma.createRectangle().name = 'Mine';
  await f.send('mark');
  f.figma.createFrame(); f.figma.createTextStyle();
  assert.equal((await f.send('adopt')).result.created.length, 1);
  assert.equal((await f.send('undo', { force: true })).ok, true);
  assert.deepEqual(f.page.children.map((c: any) => c.name), ['Mine']);
  assert.equal(f.styles.size, 0);
});
test('cleanup still works after the plugin was reopened', async () => {
  const f = fakeFigma();
  f.page.name = 'Prose Bench';
  const since = (await f.send('mark')).result;
  f.figma.createFrame();
  await f.send('mark'); // a reopened plugin has lost the first mark
  assert.equal((await f.send('adopt', { since })).result.created.length, 1);
  await f.send('undo', { force: true });
  assert.equal(f.page.children.length, 0);
});
