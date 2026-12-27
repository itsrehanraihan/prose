import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connections, reads } from '../src/apps.ts';
import { startApp } from '../src/app.ts';
import { clone, create, open, put, read, repoOf } from '../src/projects.ts';
import { install, skillText, skills, turnOn } from '../src/skills.ts';
import { faults } from '../packs/code/files.ts';

const dir = (n: string) => realpathSync(mkdtempSync(join(tmpdir(), `prose-${n}-`))), file = (d: string, f: string, t: string) => { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), t); };
test('a folder is read by what the request is about, without secrets, packages or other languages', () => {
  const d = dir('read'); file(d, 'src/basket.js', "import { tax } from './tax.js';\nexport const total = 1;"); file(d, 'src/tax.js', 'export const tax = 2;'); file(d, 'src/other.js', 'x'.repeat(300)); file(d, 'node_modules/a/index.js', 'no'); file(d, '.env', 'KEY=1'); file(d, 'secrets.json', '{}'); file(d, 'app.tsx', 'x'); file(d, 'a.test.js', "import x from 'vitest'"); symlinkSync('/etc/hosts', join(d, 'hosts.txt'));
  const r = read(d, 'the basket total is wrong', 200); assert.deepEqual(Object.keys(r.files).sort(), ['src/basket.js', 'src/tax.js']); assert.equal(r.left, 1); assert.deepEqual(r.other, ['tsx']); assert.ok(read(d, 'x', 9999, true).files['app.tsx']);
});
test('files go back only where the person changed nothing', () => {
  const d = dir('put'), was = { 'a.js': 'one', 'b.js': 'b' }; for (const [f, t] of Object.entries(was)) file(d, f, t);
  assert.deepEqual(put(d, was, { ...was, 'a.js': 'two', 'new/c.js': 'c' }, []).sort(), ['a.js', 'new/c.js']); assert.equal(readFileSync(join(d, 'a.js'), 'utf8'), 'two');
  assert.deepEqual(put(d, was, { ...was, 'a.js': 'three' }, [{ 'a.js': 'two' }]), ['a.js']); file(d, 'a.js', 'mine');
  assert.throws(() => put(d, was, { ...was, 'a.js': 'four', 'z.js': 'z' }, [{ 'a.js': 'three' }]), /you changed a.js/); assert.ok(!existsSync(join(d, 'z.js'))); assert.throws(() => put(d, {}, { '../x.js': 'x' }, []), /not an allowed/);
  symlinkSync(tmpdir(), join(d, 'away')); assert.throws(() => put(d, {}, { 'away/x.js': 'x' }, []), /leads out/);
});
test('new folders, GitHub addresses and copies', async () => {
  const h = dir('home'); assert.ok(existsSync(create('My Shop', h).path)); assert.throws(() => create('my shop', h), /already/); assert.throws(() => open('/'), /too large/);
  assert.deepEqual(repoOf('https://github.com/a/b.git'), { owner: 'a', repo: 'b', ssh: false }); assert.equal(repoOf('git@github.com:a/b')?.ssh, true); for (const bad of ['--upload-pack=x/y', 'https://evil.com/a/b', 'a/..', 'a']) assert.equal(repoOf(bad), undefined, bad);
  const src = dir('repo'); file(src, 'index.js', 'x'); const g = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: src }); g('init', '-q'); g('add', '.'); g('commit', '-qm', 'x');
  const p = await clone('a/b', h, `file://${src}`); assert.equal(p.name, 'a/b'); assert.ok(existsSync(join(p.path, 'index.js')));
});
test('packages a project uses already are no fault, new ones are', () => {
  const start = { 'a.js': "import x from 'left-pad';" }, p = (t: string) => faults({ 'a.js': t, 'a.test.js': "test('x', () => {})" }, start).filter((x) => x.includes('packages')); assert.equal(p("import x from 'left-pad';\n1").length, 0); assert.equal(p("import x from 'lodash';").length, 1);
});
test('skills are off at first, belong to one agent and have a limit', () => {
  const h = dir('skills'), s = dir('src'); file(s, 'one/SKILL.md', '---\nname: One Two\ndescription: >\n  Says\n  things\n---\nDo it well'); file(s, 'long/SKILL.md', 'x'.repeat(15_000));
  assert.deepEqual(install(s, h).sort(), ['long', 'one-two']); assert.equal(skillText('dez', h), ''); turnOn('one-two', 'dez', true, h); assert.match(skillText('dez', h), /Do it well/); assert.equal(skillText('cod', h), ''); assert.equal(skills(h).find((x) => x.id === 'one-two')!.about, 'Says things'); assert.throws(() => turnOn('long', 'cod', true, h), /too long/);
});
test('an app: sign in, only tools that read, a new token when the old one ends', async () => {
  assert.equal(reads({ name: 'notion-search' }), true); for (const n of ['create_page', 'search_and_delete', 'agent_run']) assert.equal(reads({ name: n }), false, n);
  let good = 'T1', at = ''; const seen: any[] = [];
  const srv = createServer(async (q, r) => { let s = ''; for await (const c of q) s += c; const j = (o: object, c = 200, h = {}) => r.writeHead(c, { 'content-type': 'application/json', ...h }).end(JSON.stringify(o)), u = q.url!;
    if (u === '/meta') return j({ resource: `${at}/mcp`, authorization_servers: [at] }); if (u.startsWith('/.well-known/oauth-authorization-server')) return j({ authorization_endpoint: `${at}/auth`, token_endpoint: `${at}/token`, registration_endpoint: `${at}/reg`, code_challenge_methods_supported: ['S256'] }); if (u === '/reg') return j({ client_id: 'C' }, 201);
    if (u === '/token') { const p = new URLSearchParams(s); seen.push(Object.fromEntries(p)); if (p.get('grant_type') === 'refresh_token') good = 'T2'; return j({ access_token: good, refresh_token: 'R' }); }
    if (q.headers.authorization !== `Bearer ${good}`) return j({}, 401, { 'www-authenticate': `Bearer resource_metadata="${at}/meta"` });
    const m = JSON.parse(s); if (m.method.startsWith('notif')) return r.writeHead(202).end(); if (m.method === 'tools/list') return j({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'search', inputSchema: { properties: { q: { type: 'string' } }, required: ['q'] } }, { name: 'delete_page' }] } });
    if (m.method === 'tools/call') { seen.push(m.params); return r.writeHead(200, { 'content-type': 'text/event-stream' }).end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'Opens at 7' }] } })}\n\n`); } j({ jsonrpc: '2.0', id: m.id, result: {} }); });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); at = `http://127.0.0.1:${(srv.address() as any).port}`;
  try {
    const f = join(dir('apps'), 'apps.json'), c = connections(f), { go } = await c.connect({ url: `${at}/mcp`, agent: 'dez', back: 'http://127.0.0.1:1/oauth' }), u = new URL(go!); assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
    await assert.rejects(c.back(new URLSearchParams({ state: 'x', code: 'c' })), /too old/); await c.back(new URLSearchParams({ state: u.searchParams.get('state')!, code: 'c' })); assert.ok(seen[0].code_verifier); assert.equal(statSync(f).mode & 0o777, 0o600);
    const id = c.list().find((x) => x.own)!.id; assert.equal(c.list().find((x) => x.own)!.tools, 1); good = 'gone';
    const say = (tool: string) => async () => ({ text: JSON.stringify({ calls: [{ tool: `${id}.${tool}`, args: { q: 'hours' } }] }), inputTokens: 0, outputTokens: 0, seconds: 0 });
    assert.deepEqual((await c.lookUp({ agent: 'dez', request: 'x', ask: say('search') })).map((x) => [x.asked, x.text]), [['hours', 'Opens at 7']]); assert.deepEqual(await c.lookUp({ agent: 'dez', request: 'x', ask: say('delete_page') }), []); assert.deepEqual(await c.lookUp({ agent: 'cod', request: 'x', ask: say('search') }), []);
    await assert.rejects(c.connect({ url: 'http://example.com/mcp', agent: 'dez', back: '' }), /https/); await assert.rejects(c.connect({ id: 'asana', agent: 'dez', back: '' }), /registered/);
  } finally { srv.close(); srv.closeAllConnections(); }
});
test('the window: a folder, a repair of it, the files put back, a question, and a chat that is not kept', async () => {
  const data = dir('data'), proj = dir('proj'), code = 'code/2026-01-04T03-04-05', args: string[][] = [], asks: any[] = []; file(proj, 'src/basket.js', 'old'); file(data, `${code}/receipt.json`, JSON.stringify({ request: 'x', status: 'passed', changed: ['src/basket.js'], files: { 'src/basket.js': 'new' }, report: { tested: { passed: 1 } } }));
  const app = await startApp({ port: 0, data, free: async () => {}, pick: async () => proj, home: dir('h'), status: async () => ({ model: 'ready', figma: '' }), answer: async (o) => { asks.push(o); return 'Because.'; }, start: (a) => { args.push(a); return spawn(process.execPath, ['-e', `console.log("Receipt: /x/${code}")`], { stdio: ['ignore', 'pipe', 'pipe'] }); } }), at = `http://127.0.0.1:${app.port}`;
  const post = async (p: string, b: object) => { const r = await fetch(`${at}/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: at }, body: JSON.stringify(b) }); return { code: r.status, ...(await r.json() as any) }; }, view = async (id: string, n: number) => { for (let i = 0; i < 200; i++) { const v: any = await (await fetch(`${at}/api/session?id=${id}`)).json(), t = v.turns.find((x: any) => x.id === n); if (t.ended) return t; await new Promise((ok) => setTimeout(ok, 15)); } throw new Error('never'); };
  try {
    assert.equal((await post('send', { agent: 'cod', mode: 'debug', job: 'program', request: 'the total is wrong' })).code, 400);
    const { project } = await post('project', { do: 'open' }); assert.equal(project.path, proj); const s = await post('send', { agent: 'cod', mode: 'debug', job: 'program', request: 'the basket total is wrong', project: proj }); assert.equal(s.code, 200, s.error); await view(s.session, 1);
    assert.equal(args[0][1], '--in'); assert.equal(readFileSync(join(args[0][2], 'work/src/basket.js'), 'utf8'), 'old'); assert.match(args[0][4], /^Find the cause.*the basket total is wrong/); assert.equal(readFileSync(join(proj, 'src/basket.js'), 'utf8'), 'old', 'nothing is written before yes');
    assert.deepEqual((await post('put', { session: s.session, turn: 1 })).files, ['src/basket.js']); assert.equal(readFileSync(join(proj, 'src/basket.js'), 'utf8'), 'new');
    const q = await post('send', { session: s.session, parent: 1, agent: 'cod', job: 'ask', request: 'why was that?' }); assert.equal((await view(s.session, q.turn)).text, 'Because.'); assert.deepEqual(asks[0].files, { 'src/basket.js': 'new' });
    const t = await post('send', { agent: 'dez', job: 'ask', request: 'how large?', temp: true }); assert.equal((await view(t.session, 1)).text, 'Because.'); const l: any = await (await fetch(`${at}/api/sessions`)).json(); assert.deepEqual(l.map((x: any) => x.id), [s.session]); assert.ok(!existsSync(join(data, 'sessions', `${t.session}.json`)));
  } finally { app.close(); }
});
