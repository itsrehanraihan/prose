// The folder a job works on: a new one, one from this Mac, or a copy of a GitHub repository. Cod works on a copy. Files go back only when the person says so.
import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix, relative, resolve, sep } from 'node:path';
import { isTest, type Files } from '../packs/code/files.ts';

export type Project = { path: string; name: string; from: 'new' | 'folder' | 'github'; url?: string };
const run = (cmd: string, args: string[], ms = 120_000, cwd?: string) => new Promise<string>((ok, no) => execFile(cmd, args, { cwd, timeout: ms, maxBuffer: 8e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '/usr/bin/false', GIT_SSH_COMMAND: 'ssh -oBatchMode=yes' } }, (e, out, err) => (e ? no(new Error(String(err || e.message).trim().split('\n').at(-1))) : ok(out))));
export const place = join(homedir(), 'Prose');
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);

/** The window of macOS to choose a folder. Undefined when it was closed. */
export const pick = async (say: string): Promise<string | undefined> => (await run('osascript', ['-e', 'on run argv', '-e', 'tell me to activate', '-e', 'POSIX path of (choose folder with prompt (item 1 of argv))', '-e', 'end run', say], 600_000).catch((e) => { if (/-128/.test(e.message)) return ''; throw e; })).trim().replace(/(.)\/$/, '$1') || undefined;
export function create(name: string, home = place): Project {
  const s = slug(name); if (s.length < 2) throw new Error('Give the project a name'); const path = join(home, s);
  if (existsSync(path)) throw new Error(`There is a folder ${path} already. Open it, or take another name`);
  mkdirSync(path, { recursive: true }); return { path, name: name.trim().slice(0, 60), from: 'new' };
}
export function open(path: string): Project {
  const at = realpathSync(resolve(path)); if (!lstatSync(at).isDirectory()) throw new Error('This is not a folder');
  if (at === sep || at === realpathSync(homedir()) || at.split(sep).length < 4) throw new Error('This folder is too large. Choose the folder of one project');
  return { path: at, name: basename(at), from: 'folder' };
}
export const repoOf = (text: string): { owner: string; repo: string; ssh: boolean } | undefined => { const m = text.trim().match(/^(?:https:\/\/(?:www\.)?github\.com\/|(git@github\.com:))?([\w][\w-]{0,38})\/([\w.-]{1,100}?)(?:\.git)?\/?$/); return m && !/^\.+$/.test(m[3]) ? { ssh: !!m[1], owner: m[2], repo: m[3] } : undefined; };
/** Copies a repository with the git of this Mac, so a private one opens when git can open it already. */
export async function clone(text: string, home = place, from?: string): Promise<Project> {
  const r = repoOf(text); if (!r) throw new Error('Write it as owner/name, or paste the address from GitHub');
  const url = from ?? (r.ssh ? `git@github.com:${r.owner}/${r.repo}.git` : `https://github.com/${r.owner}/${r.repo}.git`), path = join(home, `${r.owner}-${r.repo}`), made: Project = { path, name: `${r.owner}/${r.repo}`, from: 'github', url: `https://github.com/${r.owner}/${r.repo}` };
  if (existsSync(join(path, '.git'))) return made; if (existsSync(path)) throw new Error(`There is a folder ${path} already`);
  mkdirSync(home, { recursive: true });
  try { await run('git', ['-c', 'core.hooksPath=/dev/null', 'clone', '--quiet', '--depth', '1', '--', url, path], 180_000); } catch (e) { throw new Error(/could not read|not found|denied|Authentication/i.test((e as Error).message) ? 'GitHub did not open this repository. Check the name. A private one opens only if git on this Mac may read it' : (e as Error).message); }
  return made;
}

const SKIP = /^(node_modules|dist|build|out|coverage|vendor|target|venv|__pycache__)$/, CAN = /^(?!.*(^|\/)\.)[\w-][\w.\/-]*\.(js|mjs|html|css|json|md|svg|txt)$/, NOT = /(^|\/)(package-lock|npm-shrinkwrap)\.json$|\.min\.(js|css)$|(secret|credential|service-account)/i;
export type Read = { files: Files; left: number; other: string[] }; // left: files Cod could change that did not fit. other: kinds Cod cannot write yet
/** A test that needs packages is left out, because it cannot run here. */
/** The files that matter for a request, up to `room` characters. Files they import come along. */
export function read(path: string, request: string, room = 60_000, learn = false): Read {
  const all: Files = {}, other = new Map<string, number>(); let seen = 0;
  const walk = (dir: string, deep: number) => { for (const f of readdirSync(dir, { withFileTypes: true })) { if (++seen > 6000) return; const p = join(dir, f.name), rel = relative(path, p).split(sep).join('/');
    if (f.isDirectory()) { if (deep < 9 && !f.name.startsWith('.') && !SKIP.test(f.name)) walk(p, deep + 1); continue; } if (!f.isFile()) continue;
    const kind = f.name.match(/\.(tsx?|jsx|vue|svelte|py|rb|go|rs|java|php|swift|kt|c|cpp|cs)$/)?.[1]; if (kind) other.set(kind, (other.get(kind) ?? 0) + 1);
    if (!(CAN.test(rel) || (learn && kind)) || NOT.test(rel) || lstatSync(p).size > 40_000) continue; const text = readFileSync(p, 'utf8'); if (!text.includes('\0') && !(!learn && isTest(rel) && /(?:from|import)\s*\(?\s*['"](?!node:|\.)/.test(text))) all[rel] = text; } };
  walk(path, 0);
  const words = [...new Set(request.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? [])].filter((w) => !/^(the|and|for|with|that|this|from|when|what|does|how|should|code|file|files|make|add)$/.test(w));
  const score = (f: string) => { const t = all[f].toLowerCase(), n = f.toLowerCase(); return words.reduce((s, w) => s + (n.includes(w) ? 6 : 0) + (t.includes(w) ? 2 : 0), 0) + (/(^|\/)(index|main|app)\.(js|mjs|html)$/.test(f) ? 3 : 0) + (/\.(js|mjs|html)$/.test(f) ? 2 : 0) - f.split('/').length / 4; };
  const files: Files = {}; let used = 0; const take = (f: string): void => { if (files[f] !== undefined || all[f] === undefined || used + all[f].length > room || Object.keys(files).length >= 40) return; files[f] = all[f]; used += all[f].length;
    for (const m of all[f].matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"\n]+)['"]/g)) take(posix.normalize(posix.join(posix.dirname(f), m[1]))); };
  for (const f of Object.keys(all).sort((a, b) => score(b) - score(a) || a.localeCompare(b))) take(f);
  return { files, left: Object.keys(all).length - Object.keys(files).length, other: [...other].sort((a, b) => b[1] - a[1]).map(([k]) => k) };
}
/** Puts the changed files into the folder. A file the person changed in the meantime is never written over: then nothing is written. `known`: every text Cod has seen or written for a file. */
export function put(path: string, start: Files, now: Files, known: Files[]): string[] {
  const root = realpathSync(path), todo: [string, string][] = [], clash: string[] = [];
  for (const [f, text] of Object.entries(now)) {
    if (text === start[f]) continue; if (!CAN.test(f) || f.includes('..')) throw new Error(`${f} is not an allowed file name`);
    const p = join(root, f); let up = dirname(p); while (!existsSync(up)) up = dirname(up); const real = realpathSync(up); if (real !== root && !real.startsWith(root + sep)) throw new Error(`${f} leads out of the folder`);
    const there = existsSync(p) ? (lstatSync(p).isFile() ? readFileSync(p, 'utf8') : '\0') : undefined; if (there === text) continue;
    if (there !== start[f] && !(there !== undefined && known.some((k) => k[f] === there))) clash.push(f); else todo.push([p, text]);
  }
  if (clash.length) throw new Error(`Nothing was written, because you changed ${clash.slice(0, 3).join(', ')} since Cod read it. Start again from the folder as it is now`);
  for (const [p, text] of todo) { mkdirSync(dirname(p), { recursive: true }); writeFileSync(`${p}.prose-new`, text); renameSync(`${p}.prose-new`, p); }
  return todo.map(([p]) => relative(root, p));
}
