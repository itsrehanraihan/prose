// An own, empty Chrome for checking pages. It can reach the page's own address and nothing else: no internet, no other program on this computer.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import WebSocket from 'ws';

const CHROME = process.env.PROSE_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
export const hasChrome = () => existsSync(CHROME);
export type Page = { url: string; on: (method: string, params?: object) => Promise<any>; run: (expression: string) => Promise<any>; open: (path?: string) => Promise<void>; events: (f: (m: { method: string; params: any }) => void) => void };

/** The browser has no internet. `fonts` opens only Google Fonts, for websites whose code Prose wrote itself, so they are checked in their real letters. */
export async function withPage<T>(dir: string, use: (page: Page) => Promise<T>, fonts = false): Promise<T> {
  if (!hasChrome()) throw new Error('Google Chrome is needed for the check in a browser. Set PROSE_CHROME to its path');
  const root = realpathSync(dir);
  const server = createServer((q, r) => {
    if (q.method !== 'GET' && q.method !== 'HEAD') { q.resume(); r.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}'); return; } // a form that is sent gets an answer
    let f = ''; try { f = normalize(join(root, decodeURIComponent(new URL(q.url!, 'http://x').pathname).replace(/\/$/, '/index.html'))); } catch {}
    if (!f.startsWith(root + sep) || !existsSync(f) || !realpathSync(f).startsWith(root + sep) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const port = (server.address() as { port: number }).port, url = `http://127.0.0.1:${port}`, profile = mkdtempSync(join(tmpdir(), 'prose-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--proxy-server=http://127.0.0.1:9', `--proxy-bypass-list=<-loopback>;127.0.0.1:${port}${fonts ? ';https://fonts.googleapis.com;https://fonts.gstatic.com' : ''}`, '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-device-scale-factor=1', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--mute-audio', '--use-mock-keychain', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let ws: WebSocket | undefined;
  try {
    const at = await new Promise<string>((ok, no) => { let s = ''; const t = setTimeout(() => no(new Error('Chrome did not start')), 20_000); chrome.stderr!.on('data', (d) => { s += d; const m = s.match(/DevTools listening on (ws:\S+)/); if (m) { clearTimeout(t); ok(m[1]); } }); chrome.on('error', no); });
    ws = new WebSocket(at, { maxPayload: 1 << 28 }); await new Promise((ok, no) => { ws!.once('open', ok); ws!.once('error', no); });
    let n = 0; const wait = new Map<number, [(v: any) => void, (e: Error) => void]>(), hear: ((m: any) => void)[] = [];
    ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (m.error) w?.[1](new Error(m.error.message)); else w?.[0](m.result); } else for (const f of hear) f(m); });
    const send = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((ok, no) => { const id = ++n, t = setTimeout(() => { wait.delete(id); no(new Error(`Chrome did not answer: ${method}`)); }, 45_000); wait.set(id, [(v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); }]); ws!.send(JSON.stringify({ id, method, params, sessionId })); });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), on = (m: string, p: object = {}) => send(m, p, sessionId);
    await on('Runtime.enable'); await on('Page.enable');
    const run = async (expression: string) => { const r = await on('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'The check failed in the page'); return r.result.value; };
    const open = async (path = '/') => { await on('Page.navigate', { url: url + path }); for (let i = 0; i < 100; i++) { if (await run(`location.port === '${port}' && document.readyState === 'complete'`).catch(() => false)) return; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error('The page did not finish loading'); };
    return await use({ url, on, run, open, events: (f) => { hear.push(f); } });
  } finally { ws?.terminate(); const gone = new Promise((ok) => chrome.once('exit', ok)); chrome.kill(); const hard = setTimeout(() => chrome.kill('SIGKILL'), 1000); await Promise.race([gone, new Promise((ok) => setTimeout(ok, 4000).unref())]); clearTimeout(hard); chrome.stderr?.destroy(); chrome.unref(); server.close(); server.closeAllConnections(); rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
export const errorOf = (m: { method: string; params: any }) => (m.method === 'Runtime.exceptionThrown' ? String(m.params.exceptionDetails.exception?.description?.split('\n')[0] ?? m.params.exceptionDetails.text) : '');
