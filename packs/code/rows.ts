// One test with a list of cases becomes one test for each case. So one wrong value no longer throws the right ones away.
import { testNames } from './files.ts';

/** The entries of a list that is written out, or undefined when it cannot be read safely. */
export function entries(list: string): string[] | undefined {
  const out: string[] = []; let depth = 0, quote = '', from = 1;
  if (list[0] !== '[' || /\/[/*]/.test(list.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, ''))) return undefined;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('[{('.includes(c)) depth++;
    else if (']})'.includes(c)) { depth--; if (!depth) { const last = list.slice(from, i).trim(); if (last) out.push(last); return i === list.length - 1 ? out : undefined; } }
    else if (c === ',' && depth === 1) { out.push(list.slice(from, i).trim()); from = i + 1; }
  }
  return undefined;
}
/** Where the bracket that opens at `at` is closed. */
const close = (t: string, at: number): number => { let depth = 0, quote = ''; for (let i = at; i < t.length; i++) { const c = t[i]; if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; } if (c === '"' || c === "'" || c === '`') quote = c; else if ('[{('.includes(c)) depth++; else if (']})'.includes(c) && !--depth) return i; } return -1; };

export function oneByOne(code: string, most = 80): string {
  const names = new Set(testNames(code)); let total = names.size;
  return code.split(/^(?=(?:test|it)\()/m).map((part) => {
    const head = part.match(/^((?:test|it)\(\s*)(['"`])((?:\\.|(?!\2).)*)\2(\s*,\s*(?:async\s*)?\(\s*\)\s*=>\s*\{\s*)(for\s*\(\s*const\s+(\[[^\]=]*\]|\w+)\s+of\s+)(?=\[)/); if (!head) return part;
    const at = head[0].length, end = close(part, at), rows = end < 0 ? undefined : entries(part.slice(at, end + 1)); if (!rows || rows.length < 2 || total + rows.length > most || rows.some((r) => !r || r.startsWith('...'))) return part;
    const open = part.indexOf('{', head[1].length + head[3].length + 2), shut = close(part, open), loop = part.slice(end + 1, shut), after = loop.match(/^\s*\)\s*/); if (shut < 0 || !after) return part;
    const body = loop.slice(after[0].length).trim(), whole = body.startsWith('{') ? close(body, 0) === body.length - 1 : (body.match(/;/g)?.length ?? 0) <= 1 && !/\n\s*(?:for|assert|const|let)\b/.test(body); if (!whole) return part; // something else follows the loop
    total += rows.length; const tail = part.slice(shut);
    return rows.map((row) => { const base = `${head[3]}: ${row.replace(/['"`\\]/g, '').replace(/\s+/g, ' ').slice(0, 70)}`; let name = base; for (let n = 2; names.has(name); n++) name = `${base} (${n})`; names.add(name); return `${head[1]}${head[2]}${name}${head[2]}${head[4]}${head[5]}[${row}]) ${body} ${tail.trimEnd()}\n`; }).join('') + '\n';
  }).join('');
}
