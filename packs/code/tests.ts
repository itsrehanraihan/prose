// Runs the tests of a work folder and says in plain lines what failed.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Script } from 'node:vm';
import { runNode, type Run } from './box.ts';
import type { Files } from './files.ts';
export type Tested = { passed: number; failed: { name: string; why: string }[]; late: boolean; out: string };
const strip = (s: string) => s.trim().replace(/^(['"])([\s\S]*)\1$/, '$2');
// A file that does not load prints its error as comment lines, not in the test result.
const loading = (l: string[], file: string) => { const c = l.filter((x) => /^#/.test(x)).map((x) => x.replace(/^# ?/, '')), i = c.findIndex((x) => /^\w*Error\b.*:/.test(x.trim())); if (i < 0) return ''; const at = c.slice(0, i + 6).map((x) => x.match(/([\w-]+\/[\w.\/-]+\.m?js|[\w.-]+\.m?js):(\d+)/)).find(Boolean); return `${file} does not load: ${c[i].trim().slice(0, 260)}${at ? ` (${at[1].split('/').slice(-2).join('/')} line ${at[2]})` : ''}`; };
export function readTap(run: Run): Tested {
  const l = run.out.split('\n'), failed: Tested['failed'] = []; let passed = 0;
  l.forEach((line, i) => {
    const m = line.match(/^(\s*)(not )?ok \d+ - (.*?)(?: # .*)?$/); if (!m) return;
    const end = l.findIndex((x, j) => j > i && x.trim() === '...'), block = l[i + 1]?.trim() === '---' ? l.slice(i + 2, end < 0 ? i + 40 : end) : [];
    if (block.some((x) => /failureType: 'subtestsFailed'/.test(x)) || (!m[2] && block.some((x) => /type: 'suite'/.test(x)))) return; // a group, its parts are counted
    if (/# SKIP\b/.test(line)) return; // a test that was set aside proves nothing
    if (!m[2]) { passed++; return; }
    const field = (k: string) => { const at = block.findIndex((x) => x.trim().startsWith(`${k}:`)); if (at < 0) return ''; const own = block[at].trim().slice(k.length + 1).trim(); if (own && !/^[|>]-?$/.test(own)) return strip(own); const pad = block[at].search(/\S/), more: string[] = []; for (const x of block.slice(at + 1)) { if (x.trim() && x.search(/\S/) <= pad) break; more.push(x.trim()); } return more.filter(Boolean).join(' '); };
    const broken = /\.test\.m?js$/.test(m[3].trim()) && loading(l, m[3].trim().split('/').at(-1)!); if (broken) { failed.push({ name: m[3].trim().split('/').at(-1)!, why: broken }); return; }
    const e = field('expected'), a = field('actual'), where = field('location').match(/([\w.-]+\.m?js):(\d+)/) ?? field('stack').match(/([\w.-]+\.m?js):(\d+)/);
    failed.push({ name: m[3].trim(), why: `${field('error').slice(0, 260)}${e || a ? `. Expected ${e.slice(0, 160) || 'nothing'}, got ${a.slice(0, 160) || 'nothing'}` : ''}${where ? ` (${where[1]} line ${where[2]})` : ''}` });
  });
  return { passed, failed, late: run.late, out: run.out };
}
export async function runTests(dir: string, tests: string[], signal?: AbortSignal, seconds = 20): Promise<Tested> {
  return readTap(await runNode(['--test', '--test-reporter=tap', '--test-timeout=8000', ...tests], dir, { seconds, signal }));
}

/** Typing mistakes, found in a moment and before anybody writes tests for code that cannot run. Shows the line itself, so it can be repaired. */
export async function typos(files: Files): Promise<string[]> {
  const js = Object.entries(files).filter(([f]) => /\.m?js$/.test(f)); if (!js.length) return []; const dir = mkdtempSync(join(tmpdir(), 'prose-check-'));
  try {
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); for (const [f, t] of js) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); }
    const all = await Promise.all(js.map(async ([f, t]) => { const r = await runNode(['--check', f], dir, { seconds: 8 }); if (r.code === 0) return ''; const line = Number(r.out.match(/:(\d+)\n/)?.[1] ?? 0), why = r.out.match(/^\w*Error: .*$/m)?.[0] ?? 'does not load'; return `${f} has a typing mistake${line ? ` in line ${line}` : ''}: ${why}${line ? `. The line is: ${(t.split('\n')[line - 1] ?? '').trim().slice(0, 160)}` : ''}`; }));
    return all.filter(Boolean);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const reads = (code: string) => { try { new Script(`(async () => {${code}\n})`); return true; } catch { return false; } }; // only read, never run
/** A test with a forgotten bracket at its end gets it back. One that cannot be read at all is left out when most of the others are fine. */
export function mendTests(text: string): string {
  const parts = text.split(/^(?=(?:test|it)(?:\.skip)?\()/m); if (parts.length < 2) return text; let lost = 0;
  const all = parts.slice(1).map((t) => { if (reads(t)) return t; for (const end of ['});', '})', '}', '} });', ')});', ']});', ');', '}});', ');});', ');}});']) if (reads(t.trimEnd() + end)) return `${t.trimEnd()}${end}\n`; lost++; return ''; });
  return lost > (parts.length - 1) / 3 ? text : parts[0] + all.join('');
}
