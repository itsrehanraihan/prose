// The format Cod writes in: a line with === and a path, then the whole file. And what is wrong with a set of files before it runs.
import { posix } from 'node:path';
export type Files = Record<string, string>;
const OK = /^(?!.*(^|\/)\.)[\w-][\w.\/-]*\.(js|mjs|html|css|json|md|svg|txt)$/;
export const isTest = (path: string) => /\.test\.m?js$/.test(path);
export const testNames = (code: string) => [...code.matchAll(/\b(?:test|it)(?:\.skip)?\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);

export function parse(source: string): { files: Files; problems: string[] } {
  const files: Files = {}, problems: string[] = [], parts = source.replaceAll('\r\n', '\n').split(/^===(?!=)[ \t]*(?:file:[ \t]*)?(.+?)[ \t]*(?:===)?[ \t]*$/m);
  for (let i = 1; i < parts.length; i += 2) {
    const path = parts[i].replace(/^[`'"]|[`'"]$/g, '').replace(/^\.\//, ''); let text = parts[i + 1].replace(/^\n+/, '').replace(/\s+$/, '');
    const fence = text.match(/^```[\w-]*\n([\s\S]*?)\n```(?:\n[\s\S]*)?$/); if (fence) text = fence[1];
    if (!/\.(md|txt)$/.test(path) && text.match(/^```/gm)?.length === 1) text = text.replace(/^```.*\n/, (m, at) => (at ? m : '')).replace(/\n```[\w-]*[ \t]*(?:\n[\s\S]*)?$/, '').replace(/\s+$/, ''); // a lone fence ends the file, whatever is said after it
    if (!OK.test(path) || path.includes('..') || path.includes('//')) problems.push(`"${path.slice(0, 60)}" is not an allowed file name. Use names like src/hours.js, ending in js, html, css, json, md, svg or txt`);
    else files[path] = `${text}\n`; // written twice: the last one is the corrected one
  }
  if (!Object.keys(files).length && !problems.length) problems.push('There are no files in the answer. Start each file with a line like: === src/hours.js');
  if (Object.keys(files).length > 20) problems.push('Too many files. Use at most 20');
  return { files, problems };
}

/** Faults that can be seen without running anything. `start`: the files that were there before. */
export function faults(files: Files, start: Files = {}): string[] {
  const p: string[] = [], code = Object.entries(files).filter(([f]) => /\.m?js$/.test(f));
  for (const [f, text] of Object.entries(files)) {
    if (/^\s*(\/\/|\/\*|#|<!--)?\s*(\.{3}|\u2026)\s*(the )?(rest|existing|same|other|remaining|unchanged)\b/im.test(text) || /\b(rest of (the )?(code|file)|unchanged code)\b/i.test(text)) p.push(`${f} leaves out a part. Write the whole file`);
    if (/\b(TODO|FIXME)\b/.test(text) && !/\b(TODO|FIXME)\b/.test(start[f] ?? '')) p.push(`${f} has an unfinished TODO. Finish it`);
  }
  for (const [f, text] of code) for (const m of text.matchAll(/(?:^[ \t]*import\b\s*|^[ \t]*(?:import|export)\b\s*[\w$*{}\s,]+?\s*\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/gm)) {
    const to = m[2]; if (to.startsWith('node:') || new RegExp(`['"]${to.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(start[f] ?? '')) continue; // a project may use packages already
    if (!to.startsWith('.')) p.push(`${f} imports "${to}". No packages are installed: use only node: modules and your own files`);
    else { const at = posix.normalize(posix.join(posix.dirname(f), to)); if (files[at] === undefined) p.push(`${f} imports "${to}", but there is no file ${at}. Write the file name with its ending`); }
  }
  const tests = code.filter(([f]) => isTest(f)); if (!tests.length) p.push('There is no test file. Add one that ends in .test.js and uses node:test');
  else if (!tests.some(([, t]) => testNames(t).length)) p.push('The test file has no tests. Write them with test("what it does", () => { ... })');
  const now = new Set(tests.flatMap(([, t]) => testNames(t)));
  for (const [f, t] of Object.entries(start)) if (isTest(f)) for (const name of testNames(t)) if (!now.has(name)) p.push(`The test "${name}" in ${f} is gone. Keep every test that was there`);
  return p;
}

/** Small slips that need no model: an import without its ending, a module loaded as an ordinary script, a page without a viewport. */
export function tidy(files: Files, start: Files = {}): { files: Files; done: string[] } {
  const all = { ...start, ...files }, out: Files = {}, done: string[] = [], has = (from: string, to: string) => all[posix.normalize(posix.join(posix.dirname(from), to))] !== undefined;
  for (const [f, text] of Object.entries(files)) {
    let t = text;
    if (/\.m?js$/.test(f)) t = t.replace(/(\b(?:from|import)\s*\(?\s*)(['"])(\.{1,2}\/[^'"\n]+)\2/g, (m, a, q, to) => { if (has(f, to)) return m; const right = [`${to}.js`, `${to}.mjs`, `${to}/index.js`].find((x) => has(f, x)); if (!right) return m; done.push(`${f}: ${to} became ${right}`); return `${a}${q}${right}${q}`; });
    if (/\.m?js$/.test(f) && !isTest(f)) for (const [m, start_, name] of text.matchAll(/^([ \t]*(?:const|let)\s+)([A-Za-z_$][\w$]*)\s*=\s*\{\};?[ \t]*$/gm)) { // a plain object already has names such as "constructor", so a lookup by any name goes wrong
      const id = name.replace(/\$/g, '\\$'), uses = [...t.matchAll(new RegExp(`(?<![\\w$.'"])${id}(?![\\w$])`, 'g'))].map((u) => [t.slice(Math.max(0, u.index - 16), u.index), t.slice(u.index + name.length)]).filter(([before]) => !/(?:const|let)\s+$/.test(before));
      if (uses.some(([, after]) => /^\[[A-Za-z_$]/.test(after)) && uses.every(([before, after]) => /^\[/.test(after) || /Object\.(?:keys|values|entries)\($/.test(before) || /\bin\s+$/.test(before)) && t.split(m).length === 2) { t = t.replace(m, () => `${start_}${name} = Object.create(null);`); done.push(`${f}: ${name} has no names of its own any more`); } }
    if (/\.html$/.test(f)) {
      t = t.replace(/<script\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)>/g, (m, a, q, to, b) => { const code = all[posix.normalize(posix.join(posix.dirname(f), to.replace(/^\//, '')))]; if (/\btype=/.test(a + b) || !code || !/^\s*(import\b|export\b)/m.test(code)) return m; done.push(`${f}: ${to} is a module`); return `<script type="module"${a.trimEnd()} src=${q}${to}${q}${b}>`; });
      if (/<head[^>]*>/i.test(t) && !/name=["']?viewport/i.test(t)) { t = t.replace(/<head[^>]*>/i, '$&\n  <meta name="viewport" content="width=device-width, initial-scale=1">'); done.push(`${f}: a viewport was added`); }
    }
    out[f] = t;
  }
  return { files: out, done };
}

const START = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/;
/** The statements of a file that stand at the left edge, each with the comments above it. Undefined when the file is built in another way. */
const blocks = (code: string): { name: string; text: string }[] => {
  const out: { name: string; text: string }[] = []; let above: string[] = [];
  for (const l of code.replace(/\n+$/, '').split('\n')) {
    const name = l.match(START)?.[1] ?? (/^import\b/.test(l) ? `import ${l}` : /^export\s*\{/.test(l) ? `export ${l}` : '');
    if (name) { out.push({ name, text: [...above, l].join('\n') }); above = []; }
    else if (/^(\/\/|\/\*|\s*$)/.test(l) || above.length) { above.push(l); if (!/^(\/\/|\/\*|\s*\*|\s*$)/.test(l) && out.length) { out.at(-1)!.text += `\n${above.join('\n')}`; above = []; } }
    else if (out.length) out.at(-1)!.text += `\n${l}`; else above.push(l);
  }
  if (above.some((l) => l.trim())) { if (out.length) out.at(-1)!.text += `\n${above.join('\n')}`; else out.push({ name: '', text: above.join('\n') }); }
  return out;
};
const exported = (code: string) => new Set([...code.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]));
/** A repair that holds only the function that changed, in place of the whole file: the rest comes from the file before it. */
export function rejoin(old: string, now: string): string {
  const has = exported(now), lost = [...exported(old)].filter((n) => !new RegExp(`\\b${n.replace(/\$/g, '\\$')}\\b\\s*(?:=|\\(|,|\\})`).test(now) || !(has.has(n) || new RegExp(`^export\\s*\\{[^}]*\\b${n}\\b`, 'm').test(now))); if (!lost.length || !has.size) return now;
  const a = blocks(old), b = blocks(now), names = new Set(a.map((x) => x.name)); if (![...has].some((n) => names.has(n)) && b.every((x) => !names.has(x.name))) return now;
  const by = new Map(b.map((x) => [x.name, x.text])), out = a.map((x) => by.get(x.name) ?? x.text), fresh = b.filter((x) => x.name && !names.has(x.name));
  return `${[...fresh.filter((x) => x.name.startsWith('import ')).map((x) => x.text), ...out, ...fresh.filter((x) => !x.name.startsWith('import ')).map((x) => x.text)].join('\n')}\n`;
}

export const editGuide = `For a small change, write only the lines that change. Copy the old lines exactly, enough of them to be found once:
=== src/price.js
<<<<<<< SEARCH
export const withTax = (cents) => Math.round(cents * 1.2);
=======
export const withTax = (cents) => Math.round(cents * 1.25);
>>>>>>> REPLACE
One file may have several of these. For a large change, or a new file, write the whole file as before.`;
/** Puts answers that hold only changed lines into the files they belong to. Lines are found exactly, or else without regard to the spaces around them. */
export function applyEdits(files: Files, base: Files): { files: Files; problems: string[] } {
  const out: Files = {}, problems: string[] = [];
  for (const [f, text] of Object.entries(files)) {
    if (!/^<{5,}|^={7}[ \t]*$|^>{5,}/m.test(text)) { out[f] = text; continue; }
    if (base[f] === undefined) { problems.push(`${f} is a new file. Write it whole`); continue; }
    let lines = base[f].split('\n'); const parts = [...text.matchAll(/^<{5,}.*\n([\s\S]*?)\n?^={7}[ \t]*\n([\s\S]*?)\n?^>{5,}.*$/gm)];
    if (!parts.length || parts.length !== [...text.matchAll(/^<{5,}/gm)].length) { problems.push(`${f}: each change needs <<<<<<< SEARCH, ======= and >>>>>>> REPLACE`); continue; }
    for (const [, was, now] of parts) {
      const old = was.replace(/^\n+|\s+$/g, '').split('\n'), places = (same: (a: string, b: string) => boolean) => lines.flatMap((_, i) => (i + old.length <= lines.length && old.every((l, k) => same(l, lines[i + k])) ? [i] : []));
      let at = places((a, b) => a === b), shift = ''; if (!at.length) { at = places((a, b) => a.trim() === b.trim()); if (at.length === 1) shift = (lines[at[0]].match(/^\s*/)![0]).slice((old[0].match(/^\s*/)![0]).length); }
      if (at.length !== 1 || !old.join('').trim()) { problems.push(`${f}: these lines are ${at.length ? `there ${at.length} times, so add more lines around them` : 'not in the file. Copy them exactly, or write the whole file'}: ${old.join(' ').trim().slice(0, 120)}`); continue; }
      lines = [...lines.slice(0, at[0]), ...(now ? now.split('\n').map((l) => (l.trim() ? shift + l : l)) : []), ...lines.slice(at[0] + old.length)];
    }
    out[f] = lines.join('\n');
  }
  return { files: out, problems };
}
