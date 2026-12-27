// Relays commands from Prose (or a benchmark) to the Figma plugin. Local connections with the right token only.
import { createServer, type Server } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { PORT, token } from './token.ts';

const same = (a: unknown, b: string) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function startBridge({ port = PORT, secret = token(), timeout = 1_200_000 } = {}) { // long on purpose: macOS pauses Figma while its window is out of sight, and the work continues when it is seen again
  let plugin: WebSocket | null = null;
  let next = 0;
  const waiting = new Map<number, { client: WebSocket; id: unknown; timer: NodeJS.Timeout }>();
  const settle = (key: number, reply: object) => {
    const w = waiting.get(key);
    if (!w) return;
    clearTimeout(w.timer);
    waiting.delete(key);
    if (w.client.readyState === WebSocket.OPEN) w.client.send(JSON.stringify({ ...reply, id: w.id }));
  };
  const onConnection = (ws: WebSocket) => {
    let role = '';
    const late = setTimeout(() => ws.close(4001, 'no token'), 3000);
    ws.on('error', () => {});
    ws.on('message', (data) => {
      let msg: any;
      try { msg = JSON.parse(String(data)); } catch { return ws.close(1003, 'not JSON'); }
      if (!role) {
        clearTimeout(late);
        if (!same(msg.token, secret) || !['plugin', 'client'].includes(msg.hello)) return ws.close(4001, 'wrong token');
        role = msg.hello;
        if (role === 'plugin') { plugin?.close(4002, 'replaced'); plugin = ws; }
        return ws.send(JSON.stringify({ welcome: true }));
      }
      if (role === 'plugin') return settle(msg.id, { ok: msg.ok, result: msg.result, error: msg.error });
      if (!plugin) return ws.send(JSON.stringify({ id: msg.id, ok: false, error: 'The Prose plugin is not open in Figma' }));
      const key = ++next;
      waiting.set(key, { client: ws, id: msg.id, timer: setTimeout(() => settle(key, { ok: false, error: `Figma did not answer "${msg.cmd}" in ${timeout / 1000} s` }), timeout) });
      plugin.send(JSON.stringify({ id: key, cmd: msg.cmd, args: msg.args }));
    });
    ws.on('close', () => {
      clearTimeout(late);
      if (ws !== plugin) return;
      plugin = null;
      for (const key of [...waiting.keys()]) settle(key, { ok: false, error: 'The Prose plugin was closed' });
    });
  };
  // "localhost" can mean IPv4 or IPv6, so listen on both loopback addresses and nothing else.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 });
  const servers: Server[] = [];
  let actual = port;
  for (const host of ['127.0.0.1', '::1']) {
    const server = createServer((_, res) => { res.writeHead(404).end(); });
    server.on('upgrade', (req, socket, head) => wss.handleUpgrade(req, socket, head, onConnection));
    await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(actual, host, ok); });
    actual = (server.address() as any).port;
    servers.push(server);
  }
  return { port: actual, close: () => { for (const c of wss.clients) c.terminate(); servers.forEach((s) => s.close()); } };
}

export class Figma {
  private ws!: WebSocket;
  private n = 0;
  private calls = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void }>();
  static async connect({ port = PORT, secret = token() } = {}): Promise<Figma> {
    const f = new Figma();
    f.ws = new WebSocket(`ws://127.0.0.1:${port}`);
    await new Promise<void>((ok, fail) => {
      f.ws.on('open', () => f.ws.send(JSON.stringify({ hello: 'client', token: secret })));
      f.ws.on('error', () => fail(new Error('The bridge is not running. Start it with: npm run bridge')));
      f.ws.on('close', (code) => {
        const e = new Error(code === 4001 ? 'The bridge refused the token' : 'The bridge closed');
        fail(e);
        for (const c of f.calls.values()) c.fail(e);
        f.calls.clear();
      });
      f.ws.on('message', (d) => {
        const m = JSON.parse(String(d));
        if (m.welcome) return ok();
        const c = f.calls.get(m.id);
        f.calls.delete(m.id);
        if (m.ok) c?.ok(m.result); else c?.fail(new Error(m.error));
      });
    });
    return f;
  }
  /** Figma sometimes says it is offline while it fetches a font. A failed build cleans up after itself, so the same call is simply sent again. */
  async call(cmd: string, args: object = {}, pause = 5000): Promise<any> {
    for (let n = 1; ; n++) try { return await this.once(cmd, args); } catch (e) { if (n > 5 || !/establish connection/i.test(String(e))) throw e; await new Promise((ok) => setTimeout(ok, pause)); }
  }
  private once(cmd: string, args: object): Promise<any> {
    const id = ++this.n;
    return new Promise((ok, fail) => { this.calls.set(id, { ok, fail }); this.ws.send(JSON.stringify({ id, cmd, args })); });
  }
  close() { this.ws.close(); }
}

if (import.meta.main) {
  const b = await startBridge();
  console.log(`Bridge ready on localhost:${b.port}. Open the Prose plugin in Figma.`);
}
