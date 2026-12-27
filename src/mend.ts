// Simple gaps Prose can close by itself, without asking the model again. Works on the line format only.
import type { Issue } from '../packs/figma/checks.ts';

const indent = (l: string) => l.match(/^ */)![0].length;
const label = (l: string) => l.match(/^\s*\w+\s+"((?:[^"\\]|\\.)*)"/)?.[1];
const put = (l: string, key: string, value: string) => (new RegExp(`\\s${key}=\\S+`).test(l) ? l.replace(new RegExp(`(\\s${key}=)\\S+`), `$1${value}`) : `${l.trimEnd()} ${key}=${value}`);
const pads = (l: string): number[] => { const p = (l.match(/\spad=(\S+)/)?.[1] ?? '0').split(',').map(Number); return p.length === 1 ? [p[0], p[0], p[0], p[0]] : p.length === 2 ? [p[0], p[1], p[0], p[1]] : p; };

/** The same layout with the simple gaps closed, or undefined when there is nothing it can safely do. */
export function mend(source: string, issues: Issue[]): string | undefined {
  const lines = source.split('\n'); let changed = false;
  const only = (test: (l: string) => boolean) => { const hit = lines.flatMap((l, i) => (test(l) ? [i] : [])); return hit.length === 1 ? hit[0] : -1; }; // two parts with one name: leave it to the model
  for (const x of issues) {
    if (x.level !== 'error') continue;
    const part = x.message.match(/The part that holds both is "([^"]+)", so set its gap to (\d+)/);
    if (part) {
      const i = only((l) => /^\s*(col|section|card|screen|board)\b/.test(l) && label(l) === part[1]);
      if (i >= 0) { lines[i] = put(lines[i], 'gap', part[2]); changed = true; }
      continue;
    }
    if (!/below the line, make it/.test(x.message)) continue;
    const name = x.layer.replace(/^[^/]+\//, ''), at = only((l) => label(l) === name);
    // Go up from the named part to the row or col that comes right after a line.
    for (let i = at; i > 0; ) {
      let above = i - 1; while (above > 0 && indent(lines[above]) > indent(lines[i])) above--;
      if (indent(lines[above]) === indent(lines[i]) && /^\s*divider\b/.test(lines[above])) {
        const p = pads(lines[i]);
        if (/^\s*(row|col)\b/.test(lines[i]) && p.length === 4 && p[0] < 20) { lines[i] = put(lines[i], 'pad', [20, p[1], p[2], p[3]].join(',')); changed = true; }
        break;
      }
      while (above >= 0 && indent(lines[above]) >= indent(lines[i])) above--;
      i = above;
    }
  }
  return changed ? lines.join('\n') : undefined;
}
