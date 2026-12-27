// Runs code an AI wrote. Always inside the macOS sandbox: no internet, no reading of the home folder,
// writing only in the work folder and a throwaway one, and no program but Node may start.
import { spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const q = (s: string) => JSON.stringify(s);
const NODE = realpathSync(process.execPath), NODE_HOME = dirname(dirname(NODE));
export const rules = (dir: string, temp: string) => `(version 1)
(allow default)
(deny network*)
(deny process-exec*)
(allow process-exec (literal ${q(NODE)}))
(deny appleevent-send)
(deny signal)
(allow signal (target same-sandbox))
(deny file-read-data (subpath ${q(realpathSync(homedir()))}) (subpath "/Volumes") (subpath "/private/tmp") (subpath "/private/var/folders"))
(allow file-read-data (subpath ${q(NODE_HOME)}) (subpath ${q(dir)}) (subpath ${q(temp)}))
(deny file-write*)
(allow file-write* (subpath ${q(dir)}) (subpath ${q(temp)}) (literal "/dev/null"))`;
export type Run = { code: number | null; out: string; late: boolean };
/** Runs Node with these arguments in `dir`. Nothing of this computer's settings or keys is passed on. */
export async function runNode(args: string[], dir: string, { seconds = 20, signal }: { seconds?: number; signal?: AbortSignal } = {}): Promise<Run> {
  if (process.platform !== 'darwin') throw new Error('Cod runs code only inside the macOS sandbox, which this computer does not have');
  const at = realpathSync(dir), temp = realpathSync(mkdtempSync(join(tmpdir(), 'prose-box-')));
  try {
    return await new Promise((ok, no) => {
      const p = spawn('/usr/bin/sandbox-exec', ['-p', rules(at, temp), NODE, '--max-old-space-size=512', ...args], { cwd: at, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: '/usr/bin:/bin', HOME: temp, TMPDIR: temp, TZ: 'UTC', LANG: 'en_US.UTF-8', NO_COLOR: '1' } });
      let out = '', late = false; const kill = () => { try { process.kill(-p.pid!, 'SIGKILL'); } catch {} };
      const clock = setTimeout(() => { late = true; kill(); }, seconds * 1000), stop = () => kill(); signal?.addEventListener('abort', stop);
      const take = (d: Buffer) => { if (out.length < 200_000) out += d; }; p.stdout.on('data', take); p.stderr.on('data', take);
      p.on('error', no); p.on('close', (code) => { clearTimeout(clock); signal?.removeEventListener('abort', stop); kill(); ok({ code, out, late }); });
    });
  } finally { rmSync(temp, { recursive: true, force: true }); }
}
