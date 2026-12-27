// Runs other agents in a private folder with their own temporary settings. Your real settings are never read or changed.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

const mcpFile = join(import.meta.dirname, '../figma-mcp.ts');
export type AgentRun = { code: number | null; timedOut: boolean; seconds: number; output: string };
// Hermes is left out: with a fresh settings folder it installs its own Python packages first.
export const agents = ['opencode'] as const;
export type Agent = (typeof agents)[number];

export function runAgent(agent: Agent, prompt: string, { baseUrl, model, figma, timeoutMs }: { baseUrl: string; model: string; figma: boolean; timeoutMs: number }): Promise<AgentRun> {
  const home = mkdtempSync(join(tmpdir(), `prose-${agent}-`));
  const work = join(home, 'work');
  mkdirSync(work);
  const env: Record<string, string> = { PATH: process.env.PATH ?? '', HOME: home, TMPDIR: tmpdir(), TERM: 'dumb', LANG: 'en_US.UTF-8' };
  let command: string, args: string[];
  if (agent === 'opencode') {
    env.XDG_CONFIG_HOME = join(home, 'config'); env.XDG_DATA_HOME = join(home, 'data'); env.XDG_STATE_HOME = join(home, 'state'); env.XDG_CACHE_HOME = join(home, 'cache');
    mkdirSync(join(home, 'config/opencode'), { recursive: true });
    writeFileSync(join(home, 'config/opencode/opencode.json'), JSON.stringify({
      $schema: 'https://opencode.ai/config.json', autoupdate: false, share: 'disabled', model: `bench/${model}`, small_model: `bench/${model}`,
      provider: { bench: { npm: '@ai-sdk/openai-compatible', name: 'Bench', options: { baseURL: baseUrl, apiKey: 'local' }, models: { [model]: { name: model, tool_call: true, attachment: true, limit: { context: 65536, output: 8192 } } } } },
      permission: { bash: 'deny', edit: 'deny', webfetch: 'deny', external_directory: 'deny' },
      ...(figma ? { mcp: { figma: { type: 'local', command: [process.execPath, mcpFile], enabled: true } } } : {}),
    }));
    command = join(homedir(), '.opencode/bin/opencode');
    args = ['run', '--standalone', '--model', `bench/${model}`, prompt];
  } else throw new Error(`Unknown agent ${agent}`);
  const t = performance.now();
  return new Promise((done, fail) => {
    const p = spawn(command, args, { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let output = '', timedOut = false;
    const add = (d: Buffer) => { output = (output + d).slice(-20_000); };
    p.stdout.on('data', add); p.stderr.on('data', add);
    // The agent is its own process group, so its helpers stop with it and nothing else is touched.
    const stop = () => { try { process.kill(-p.pid!, 'SIGKILL'); } catch {} };
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    p.on('error', (e) => { clearTimeout(timer); fail(e); });
    p.on('exit', (code) => { clearTimeout(timer); stop(); rmSync(home, { recursive: true, force: true, maxRetries: 3 }); done({ code, timedOut, seconds: (performance.now() - t) / 1000, output }); });
  });
}

// OpenCode with Figma's official connection, in the saved profile that holds its Figma sign-in. The profile is kept.
export function runOfficial(prompt: string, timeoutMs: number): Promise<AgentRun> {
  const t = performance.now();
  return new Promise((done, fail) => {
    const p = spawn(join(import.meta.dirname, '../opencode-official.sh'), ['run', prompt], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let output = '', timedOut = false;
    const add = (d: Buffer) => { output = (output + d).slice(-20_000); };
    p.stdout.on('data', add); p.stderr.on('data', add);
    const stop = () => { try { process.kill(-p.pid!, 'SIGKILL'); } catch {} };
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    p.on('error', (e) => { clearTimeout(timer); fail(e); });
    p.on('exit', (code) => { clearTimeout(timer); stop(); done({ code, timedOut, seconds: (performance.now() - t) / 1000, output }); });
  });
}

/** OpenCode as a coder. It may edit files and use the terminal, but only in its own folder and with no internet, like Cod. It reaches the local model only. */
export async function runCoder(prompt: string, start: Record<string, string>, { baseUrl, model, timeoutMs }: { baseUrl: string; model: string; timeoutMs: number }): Promise<AgentRun & { files: Record<string, string> }> {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'prose-coder-'))), work = join(home, 'work'), node = dirname(dirname(realpathSync(process.execPath))), oc = join(homedir(), '.opencode');
  mkdirSync(work); mkdirSync(join(home, 'config/opencode'), { recursive: true }); mkdirSync(join(home, 'tmp'));
  for (const [f, t] of Object.entries(start)) { mkdirSync(dirname(join(work, f)), { recursive: true }); writeFileSync(join(work, f), t); }
  writeFileSync(join(home, 'config/opencode/opencode.json'), JSON.stringify({ $schema: 'https://opencode.ai/config.json', autoupdate: false, share: 'disabled', model: `bench/${model}`, small_model: `bench/${model}`,
    provider: { bench: { npm: '@ai-sdk/openai-compatible', name: 'Bench', options: { baseURL: baseUrl, apiKey: 'local' }, models: { [model]: { name: model, tool_call: true, attachment: true, limit: { context: 65536, output: 8192 } } } } }, permission: { '*': 'allow', webfetch: 'deny', external_directory: 'deny' } }));
  const q = JSON.stringify, up = (p: string) => { const out: string[] = []; for (let d = p; d !== '/'; d = dirname(d)) out.push(`(literal ${q(d)})`); return out.join(' '); };
  const rules = `(version 1)(allow default)(deny appleevent-send)(deny network-outbound)(allow network-outbound (remote ip "localhost:*") (remote unix-socket))
(deny file-read-data (subpath ${q(homedir())}) (subpath "/Volumes"))(allow file-read* (subpath ${q(home)}) (subpath ${q(oc)}) (subpath ${q(node)}) ${up(home)})
(deny file-write*)(allow file-write* (subpath ${q(home)}) (literal "/dev/null") (literal "/dev/tty") (regex #"^/dev/ttys") (literal "/dev/ptmx") (literal "/dev/dtracehelper"))`;
  const env = { PATH: `${node}/bin:/usr/bin:/bin:/usr/sbin:/sbin`, HOME: home, TMPDIR: join(home, 'tmp'), TERM: 'dumb', LANG: 'en_US.UTF-8', TZ: 'UTC', XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'), XDG_STATE_HOME: join(home, 'state'), XDG_CACHE_HOME: join(home, 'cache') };
  const t = performance.now(), r = await new Promise<AgentRun>((done, fail) => {
    const p = spawn('/usr/bin/sandbox-exec', ['-p', rules, join(oc, 'bin/opencode'), 'run', '--standalone', '--model', `bench/${model}`, prompt], { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }); let output = '', timedOut = false;
    const add = (d: Buffer) => { output = (output + d).slice(-60_000); }; p.stdout.on('data', add); p.stderr.on('data', add); const stop = () => { try { process.kill(-p.pid!, 'SIGKILL'); } catch {} }, timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    p.on('error', (e) => { clearTimeout(timer); fail(e); }); p.on('exit', (code) => { clearTimeout(timer); stop(); done({ code, timedOut, seconds: (performance.now() - t) / 1000, output }); });
  });
  const files: Record<string, string> = {}; for (const f of readdirSync(work, { recursive: true, withFileTypes: true })) { const p = join(f.parentPath, f.name), n = relative(work, p); if (f.isFile() && !/(^|\/)(node_modules|\.git|\.opencode)\//.test(n) && /\.(m?js|html|css|json|md|svg|txt)$/.test(n)) files[n] = readFileSync(p, 'utf8'); }
  rmSync(home, { recursive: true, force: true, maxRetries: 3 }); return { ...r, files };
}
