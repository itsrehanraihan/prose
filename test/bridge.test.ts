import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { Figma, startBridge } from '../packs/figma/bridge.ts';

const secret = 'test-secret';
const plugin = (port: number, answer: (m: any) => object | null) => new Promise<WebSocket>((ok) => {
  const ws = new WebSocket(`ws://localhost:${port}`);
  ws.on('open', () => ws.send(JSON.stringify({ hello: 'plugin', token: secret })));
  ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m.welcome) return ok(ws); const a = answer(m); if (a) ws.send(JSON.stringify({ id: m.id, ...a })); });
});
test('relays commands and errors', async () => {
  const b = await startBridge({ port: 0, secret });
  const f = await Figma.connect({ port: b.port, secret });
  await assert.rejects(f.call('ping'), /not open in Figma/);
  await plugin(b.port, (m) => (m.cmd === 'ping' ? { ok: true, result: { hi: 1 } } : { ok: false, error: 'nope' }));
  assert.deepEqual(await f.call('ping'), { hi: 1 });
  await assert.rejects(f.call('x'), /nope/);
  b.close();
});
test('refuses a wrong token', async () => {
  const b = await startBridge({ port: 0, secret });
  await assert.rejects(Figma.connect({ port: b.port, secret: 'wrong-secret' }), /refused the token/);
  b.close();
});
test('reports silence and a closed plugin', async () => {
  const b = await startBridge({ port: 0, secret, timeout: 80 });
  const ws = await plugin(b.port, () => null);
  const f = await Figma.connect({ port: b.port, secret });
  await assert.rejects(f.call('read'), /did not answer/);
  const pending = f.call('read');
  setTimeout(() => ws.close(), 10);
  await assert.rejects(pending, /was closed/);
  b.close();
});
test('a call is sent again when Figma says it is offline, and other errors are not', async () => {
  const f: any = Object.create(Figma.prototype); let n = 0;
  f.once = async () => { if (++n < 3) throw new Error('Unable to establish connection to Figma after 10 seconds'); return 'built'; };
  assert.equal(await f.call('build', {}, 1), 'built'); assert.equal(n, 3);
  n = 0; f.once = async () => { n++; throw new Error('Unknown command'); }; await assert.rejects(f.call('x', {}, 1), /Unknown/); assert.equal(n, 1);
});
