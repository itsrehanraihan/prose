import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'prose-model-'));
process.env.PROSE_MODEL_FILE = join(dir, 'model.json'); process.env.PROSE_LOG_DIR = join(dir, 'logs'); delete process.env.PROSE_LOG;
const { PROVIDERS, checked, saveChoice, savedChoice, redact, checkModel } = await import('../src/models/provider.ts');
const { chat, localModel, switchTo } = await import('../src/models/openai.ts');
const { rows, summary, clearLog } = await import('../src/models/usage.ts');
const { startApp } = await import('../src/app.ts');

// A fake provider that wants a key and answers like an OpenAI server.
const seen: string[] = [];
const fake = createServer((q, r) => {
  seen.push(String(q.headers.authorization)); const ok = q.headers.authorization === 'Bearer sk-test-123456789';
  if (!ok) { r.writeHead(401, { 'content-type': 'application/json' }); return r.end('{"error":{"message":"Incorrect API key provided: sk-test-WRONGKEY0000"}}'); }
  if (q.url === '/v1/models') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end('{"data":[{"id":"fast-one"},{"id":"big-one"}]}'); }
  r.writeHead(200, { 'content-type': 'text/event-stream' });
  r.write('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n'); r.write('data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":34}}\n\n'); r.end('data: [DONE]\n\n');
});
await new Promise<void>((ok) => fake.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${(fake.address() as any).port}/v1`;
test.after(() => { fake.close(); });

test('a choice is checked: provider, https for remote addresses, key needed, key kept only for the same address', () => {
  assert.throws(() => checked({ provider: 'nope', model: 'x' }), /Choose one/);
  assert.throws(() => checked({ provider: 'custom', baseUrl: 'http://example.com/v1', model: 'x' }), /https/);
  assert.throws(() => checked({ provider: 'custom', baseUrl: 'https://user:pw@example.com/v1', model: 'x' }), /plain/);
  assert.throws(() => checked({ provider: 'openai', model: 'gpt-x' }), /needs your API key/);
  assert.throws(() => checked({ provider: 'openai', model: 'gpt x', apiKey: 'k' }), /name of the model/);
  assert.throws(() => checked({ provider: 'openai', model: 'm', apiKey: 'a b' }), /looks wrong/);
  const a = checked({ provider: 'openai', model: 'm', apiKey: 'sk-aaaa' });
  assert.equal(checked({ provider: 'openai', model: 'm2' }, a).apiKey, 'sk-aaaa', 'same address keeps the key');
  assert.equal(checked({ provider: 'custom', baseUrl: 'https://other.example.com/v1', model: 'm' }, a).apiKey, undefined, 'another address never gets it');
  assert.equal(PROVIDERS[0].id, 'local');
});

test('the saved file is private, and keys are cut out of any text', () => {
  saveChoice({ provider: 'custom', baseUrl: base, model: 'fast-one', apiKey: 'sk-test-123456789' });
  assert.equal(statSync(process.env.PROSE_MODEL_FILE!).mode & 0o077, 0, 'only the owner can read it');
  assert.equal(savedChoice()!.model, 'fast-one');
  assert.equal(redact('Incorrect API key provided: sk-live-abcdefgh1234 and Bearer abc.def', 'plainkey'), 'Incorrect API key provided: [key] and Bearer [key]');
  assert.equal(redact('the key plainkey is here', 'plainkey'), 'the key [key] is here');
});

test('a provider is asked with the key, a wrong key and a dead address are told apart', async () => {
  assert.deepEqual(await checkModel({ baseUrl: base, apiKey: 'sk-test-123456789' }), { ok: true, models: ['fast-one', 'big-one'] });
  const bad: any = await checkModel({ baseUrl: base, apiKey: 'wrong' }); assert.equal(bad.why, 'refused');
  const dead: any = await checkModel({ baseUrl: 'http://127.0.0.1:9/v1' }, 1500); assert.equal(dead.why, 'unreachable');
});

test('every call is counted without its words or key, failures too, and the log can be cleared', async () => {
  clearLog(); const cfg = { baseUrl: base, model: 'fast-one', apiKey: 'sk-test-123456789', provider: 'custom' };
  const r = await chat([{ role: 'user', content: 'a secret request' }], { config: cfg });
  assert.equal(r.text, 'Hello'); assert.equal(r.outputTokens, 34);
  await assert.rejects(chat([{ role: 'user', content: 'again' }], { config: { ...cfg, apiKey: 'sk-test-WRONGKEY0000' } }));
  const l = rows(); assert.equal(l.length, 2); assert.equal(l[0].ok, true); assert.equal(l[0].inTok, 12); assert.equal(l[1].ok, false);
  const raw = readFileSync(join(dir, 'logs/usage.jsonl'), 'utf8');
  assert.ok(!/secret request|again|sk-test/.test(raw), 'no words, no key in the log');
  const s = summary(l); assert.equal(s.length, 1); assert.equal(s[0].calls, 2); assert.equal(s[0].failed, 1); assert.equal(s[0].outTok, 34);
  assert.equal(statSync(join(dir, 'logs/usage.jsonl')).mode & 0o077, 0);
  await chat([{ role: 'user', content: 'x' }], { config: { ...cfg, logging: false } }); assert.equal(rows().length, 2, 'logging off writes nothing');
  clearLog(); assert.equal(rows().length, 0);
});

test('the window: choose a provider, the key never comes back, a bad key or a busy job is refused, reset goes local', async () => {
  const data = mkdtempSync(join(tmpdir(), 'prose-app-')); writeFileSync(join(data, 'bridge-token'), 's');
  const app = await startApp({ port: 0, data, status: async () => ({ model: 'ready', figma: 'ready' }) } as any), at = `http://127.0.0.1:${app.port}`;
  const post = (b: object) => fetch(`${at}/api/model`, { method: 'POST', headers: { 'content-type': 'application/json', origin: at }, body: JSON.stringify(b) });
  try {
    const g: any = await (await fetch(`${at}/api/model`)).json(); assert.ok(g.providers.length >= 5); assert.equal(JSON.stringify(g).includes('sk-test'), false);
    assert.equal((await post({ do: 'save', provider: 'custom', baseUrl: base, model: 'fast-one', apiKey: 'wrong' })).status, 400, 'a wrong key is not saved');
    const l: any = await (await post({ do: 'list', provider: 'custom', baseUrl: base, model: 'x', apiKey: 'sk-test-123456789' })).json(); assert.deepEqual(l.models, ['fast-one', 'big-one']);
    assert.equal((await post({ do: 'save', provider: 'custom', baseUrl: base, model: 'unknown', apiKey: 'sk-test-123456789' })).status, 400, 'a model the provider does not have');
    const ok = await post({ do: 'save', provider: 'custom', baseUrl: base, model: 'fast-one', apiKey: 'sk-test-123456789' }), t = await ok.text();
    assert.equal(ok.status, 200); assert.ok(!t.includes('sk-test-123456789'), 'the key is never sent back'); assert.equal(JSON.parse(t).current.hasKey, true);
    assert.equal(localModel.model, 'fast-one'); assert.equal(savedChoice()!.apiKey, 'sk-test-123456789');
    assert.equal((await fetch(`${at}/api/model`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.example' }, body: '{"do":"reset"}' })).status, 403, 'other websites cannot change it');
    const st: any = await (await fetch(`${at}/api/status`)).json(); assert.equal(st.where, '', 'a server on this Mac is still local');
    assert.equal((await post({ do: 'reset' })).status, 200); assert.equal(existsSync(process.env.PROSE_MODEL_FILE!), false); assert.equal(localModel.apiKey, undefined);
  } finally { await app.close?.(); switchTo({ baseUrl: 'http://127.0.0.1:9/v1', model: 'x' }); }
});
