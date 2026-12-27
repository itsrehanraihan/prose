// The craft of Cod: how the shared loop in core.ts writes files, runs their tests and puts the folder back.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { applyEdits, rejoin, editGuide, faults, isTest, parse, testNames, tidy, type Files } from '../packs/code/files.ts';
import { hasChrome } from '../packs/code/chrome.ts';
import { knowHow } from '../packs/code/know.ts';
import { readVisits, visit } from '../packs/code/page.ts';
import { unsafe } from '../packs/code/safe.ts';
import { differStories, stateful, storyGuide } from '../packs/code/stories.ts';
import { choose, differ, functionsOf, readCalls, sensible, twinGuide, type Call } from '../packs/code/twin.ts';
import { follow, given, lastCall, words } from '../packs/code/trace.ts';
import { mendTests, runTests, typos, type Tested } from '../packs/code/tests.ts';
import { oneByOne } from '../packs/code/rows.ts';
import { runNode } from '../packs/code/box.ts';
import { Invalid, work, type Result, type Round } from './core.ts';
import { chat, type Message, type Reply } from './models/openai.ts';

export const guide = `You write code for Node 24 and modern browsers that is ready for real use: plain JavaScript modules (import and export), HTML and CSS. No packages are installed, so use only node: modules and your own files.

First write a short plan, at most 12 lines: every rule of the request in a few words, and how the code does it. Say which facts have to be kept apart, and what happens at each limit. Then the files, and nothing after them. Each file starts with a line with === and its path, then the whole file:
=== src/price.js
export const withTax = (cents) => Math.round(cents * 1.2);

Rules:
- Use the exact file, function and field names from the request. Do what it says and add no other features.
- Read the request line by line. Cover every rule in it, and what happens at the edges: nothing given, one item, exactly on a limit, one past it.
- When the request lists faults, those words say what goes wrong today. Right is the opposite of the fault: when "a free ticket costs 5" is a fault, it must cost 0.
- An example in the request is always right. Work it through your code before you write it down.
- Make the good case work too, not only the refusals: when everything is right, the thing itself must really happen.
- Never change a list or object you are given, unless the request asks for it.
- 0, '' and false are values too. Ask whether something was given with === undefined, not with ! or ||.
- When text is cut into parts, decide what an empty part between two separators means. Unless the request allows it, it is a mistake in the text.
- Text from people comes with capitals, spaces, quotes and unsafe parts. Show it with textContent, or escape &, <, > and " before it becomes HTML.
- Pages: every field has a label, everything works with the keyboard, and the page fits a phone 360 px wide.
- Do not write tests. Somebody else writes them from the request. Tests that are already in the project stay.
- Never write TODO or leave a part out. Short comments only where the reason is not clear from the code.`;

export const testGuide = `You test code that somebody else wrote. You get the request and the names in the code, not how it works. Write tests that prove every rule of the request, so that code with a mistake cannot pass.

Answer with files only, no other words. Each file starts with a line with === and its path.

For functions, test/request.test.js. Keep it short: one test for each rule, with several cases in a list:
=== test/request.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { withTax } from '../src/price.js';
test('adds 20 percent and rounds', () => { for (const [cents, want] of [[100, 120], [101, 121], [0, 0]]) assert.equal(withTax(cents), want, String(cents)); });

For a page, test/page.json: what a visitor does and then sees. Every check starts on a fresh page:
=== test/page.json
[{"name": "a full order is sent", "do": [["fill", "Email", "ana@example.com"], ["press", "Order"], ["sent"]]},
 {"name": "an order without email is refused", "do": [["press", "Order"], ["not sent"], ["focus", "Email"]]}]
Steps, always written like this: ["fill", field, text], ["choose", field, option], ["press", button], ["key", "Enter"], ["reload"], ["see", text], ["hide", text] (it is not visible), ["sent"], ["not sent"], ["focus", field], ["value", field, text], ["count", css selector, number], also for a state, such as ["count", "button[aria-pressed=true]", 1] (only visible ones count, also when they are disabled). Name fields and buttons by their label or words, or by a css selector like #total. A button that cannot be pressed is still visible: check it with ["count", "#next[disabled]", 1], not with hide. Work out every total by hand from the request, with everything that belongs to it. ["focus", ...] also takes a button.

Rules:
- Work every expected value out by hand from the request. Check it again before you write it down.
- The first test holds the examples of the request, exactly as they are written there. Every other value you expect must follow the same pattern as those examples.
- When the request lists faults, those words say what goes wrong today. Right is the opposite of the fault: when "a free ticket costs 5" is a fault, it must cost 0.
- Use small numbers and short lists, at most 4 entries, so that nobody can count wrong. Make a longer list with Array.from.
- Test the good case, each limit exactly, one below and one above it, nothing given, and input with capitals or spaces when the request speaks of it.
- A page check never goes on where another one stopped. Do every step from the start of the page, also the ones that lead to the part you test.
- For text that somebody types, also test an empty part between two separators, and a separator at the start or the end.
- Few words: at most 8 tests, each with a list of cases, and no comments.
- Test only what the request says. When it leaves something open, such as the words of a message, do not test the exact words.
- Tests run without internet, in time zone UTC, and may not depend on today's date.`;

export type Report = { pass: boolean; errors: number; lines: string[]; hints: string[]; tested?: Tested; aside?: string[]; alone?: boolean }; // `aside`: tests that turned out to be wrong, with the reason. `alone`: a second version could not be compared
/** Code and test disagree and the request did not settle it: only the person who asked can. */
export type Question = { name: string; text: string; call?: Call; want: string; got: string; json?: string };
export type Outcome = Omit<Result<{ was: Files }, Report>, 'status'> & { status: Result<{ was: Files }, Report>['status'] | 'unsure'; questions: Question[]; files: Files; second?: { text: string; problem: string }[] }; // `second`: what came back for the second version
export const put = (dir: string, files: Files) => { for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); } };
const write = (files: Files) => Object.entries(files).map(([f, t]) => `=== ${f}\n${t}`).join('');

export const refereeGuide = `A program and a test disagree. Somebody wrote the program from a request, somebody else wrote the test from the same request. You decide from the request alone who is right. An example in the request is always right, so check your reading of a rule against it. When the request lists faults, those words say what goes wrong today. Right is the opposite of the fault: when "a free ticket costs 5" is a fault, it must cost 0. Neither side is right more often than the other. For a page you also see what it shows at the moment the test stopped: a test that forgot a step, such as pressing a button that is still there, is wrong. So is one that counts disabled buttons as gone.

For each numbered case write exactly two lines:
1 why: the name of the case, the words of the request that settle it, the value worked out from them, and whether the test expects that value, in at most 50 words
1 verdict: code is wrong, or test is wrong (it expects something the request does not say)
2 why: the same for the second case, and so on
2 verdict: ...
Write nothing else.`;
/** Judges a test without a word about what the code gave. Measured on 55 real cases: a referee who sees the result threw out 4 of 27 right tests, this one none. */
export const blindGuide = `You check tests that somebody wrote from a request. For each numbered test, work out from the request alone what must happen, step by step, and compare it with what the test expects. An example in the request is always right. When the request lists faults, those words say what goes wrong today. Right is the opposite of the fault: when "a free ticket costs 5" is a fault, it must cost 0. About as many tests are right as wrong.

For each numbered test write exactly two lines:
1 why: the words of the request that settle it, and the value worked out from them step by step, in at most 50 words
1 verdict: test is right, or test is wrong
2 why: the same for the second test, and so on
2 verdict: ...
Write nothing else.`;
export const compareGuide = `Two programs were written from the same request and give different results. Decide from the request alone which result is right. An example in the request is always right, so check your reading of a rule against it. When the request lists faults, those words say what goes wrong today. Right is the opposite of the fault: when "a free ticket costs 5" is a fault, it must cost 0. Neither one is right more often than the other.

For each numbered case write exactly two lines:
1 why: the words of the request that settle it, and the result worked out from them step by step, in at most 50 words
1 verdict: A, B, or open (the request does not say)
2 why: the same for the second case, and so on
2 verdict: ...
Write nothing else.`;
/** The verdicts, by the number of the case. */
export const verdicts = (text: string): Map<number, { who: 'code' | 'test' | 'A' | 'B' | 'open'; why: string }> => {
  const out = new Map<number, { who: 'code' | 'test' | 'A' | 'B' | 'open'; why: string }>(), lines = text.replace(/[*#]/g, '').split('\n');
  const head = (l: string) => l.match(/^\s*(?:case|test)\s*(\d+)\b/i)?.[1], verdict = (l: string) => l.match(/^\s*(?:(\d+)[.):]?\s*)?verdict:\s*(?:the\s+)?(code|program|test|A|B|open)\b(?:\s*(?:is\s+)?(wrong|right)\b)?/i);
  const own = lines.map(verdict).filter((v) => !!v).map((v) => v![1]), headed = lines.some(head), numbered = !headed && own.every(Boolean) && new Set(own).size === own.length; // a small model may write "1" at every case
  let at = headed ? 0 : 1, why = '';
  for (const l of lines) { const h = head(l), w = l.match(/\bwhy:\s*(.+)$/i), v = verdict(l); if (h) { at = Number(h); why = ''; } if (w) why = w[1].trim();
    if (v) { const n = numbered ? Number(v[1]) : at; if (!n || out.has(n)) { out.clear(); return out; } out.set(n, { who: v[3]?.toLowerCase() === 'right' && /^(code|program|test)$/i.test(v[2]) ? (v[2].toLowerCase() === 'test' ? 'code' : 'test') : ({ test: 'test', a: 'A', b: 'B', open: 'open' } as const)[v[2].toLowerCase()] ?? 'code', why }); if (!headed && !numbered) at++; why = ''; } } // unclear which case is meant: no verdict at all
  return out;
};
/** The names somebody needs to test code without seeing how it works: what each file exports, and the pages. */
export function outside(files: Files): string {
  const out: string[] = [];
  for (const [f, t] of Object.entries(files)) {
    if (/\.html$/.test(f)) out.push(`=== ${f}\n${t.replace(/<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>|<!--[\s\S]*?-->/g, '').slice(0, 7000)}`);
    else if (/\.m?js$/.test(f) && !isTest(f)) { const l = [...t.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?\s*\w*\s*\([^)]*\)|class\s+\w+|(?:const|let)\s+\w+(?:\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)?|\{[^}]*\})/gm)].map((m) => m[0]); out.push(`=== ${f}\n${l.length ? l.join('\n') : '(exports nothing)'}`); }
  }
  return out.join('\n');
}
const TESTS = ['test/request.test.js', 'test/page.json'];
const flip = (t: string, name: string, skip: boolean) => t.replace(/\b(test|it)(?:\.skip)?(\s*\(\s*(['"`])((?:\\.|(?!\3).)*)\3)/g, (m, a, b, _q, n) => (n === name ? `${a}${skip ? '.skip' : ''}${b}` : m));
const plainValue = (t: string) => (/^(true|false|null|-?\d+(\.\d+)?)$/.test(t) ? t : /^'[^'\\\n]*'$/.test(t) ? JSON.stringify(t.slice(1, -1)) : '');
/** An answer to a question becomes a test of that one point, which nobody can set aside. A value that cannot be written down counts the whole test instead. */
export function settle(files: Files, q: Question, right: 'test' | 'code'): Files {
  const point = right === 'test' ? plainValue(q.want) : q.json;
  if (right === 'test' && !(q.call && point)) return Object.fromEntries(Object.entries(files).map(([f, t]) => [f, isTest(f) ? flip(t, q.name, false) : t]));
  const file = q.call && functionsOf(files)[q.call[0]], at = 'test/settled.test.js'; if (!file || !point) return files;
  const n = [...(files[at] ?? '').matchAll(/^test\(/gm)].length + 1, head = "import test from 'node:test';\nimport assert from 'node:assert/strict';\n";
  return { ...files, [at]: `${files[at] ?? head}import { ${q.call![0]} as f${n} } from '../${file}';\ntest(${JSON.stringify(`settled ${n}: ${words(q.call!).slice(0, 120)}`)}, async () => assert.deepEqual(await f${n}(...${JSON.stringify(q.call![1])}), ${point}));\n` };
}
/** Tests from earlier work keep their own file, so the tests for a change do not replace them. */
export function earlier(files: Files): Files {
  const { [TESTS[0]]: t, ...rest } = files; if (t === undefined) return files;
  let n = 1; while (rest[`test/earlier-${n}.test.js`] !== undefined) n++; return { ...rest, [`test/earlier-${n}.test.js`]: t };
}

/** Which file must export which name, where the request says so: "src/page.js exports each(bill)", "Write src/slug.js with a function slug(text)". */
export function promised(request: string): [file: string, name: string][] {
  const out: [string, string][] = [], id = '([A-Za-z_$][\\w$]*)\\(';
  for (const m of request.matchAll(new RegExp(`\\b([\\w./-]+\\.m?js)\\s+(?:also\\s+)?(?:exports?|with\\s+(?:a|the|one)\\s+function)\\s+(?:a\\s+|the\\s+)?(?:function\\s+)?${id}`, 'g'))) out.push([m[1], m[2]]);
  for (const m of request.matchAll(new RegExp(`\\b(?:[Ww]rite|[Aa]dd|[Cc]hange)\\s+${id}[^)]*\\)\\s+(?:in|to)\\s+([\\w./-]+\\.m?js)\\b`, 'g'))) out.push([m[2], m[1]]);
  return out;
}
/** Loads each file that must export something, the way somebody else's code would. */
const loads = async (request: string, dir: string, files: Files, signal?: AbortSignal): Promise<string[]> => (await Promise.all([...new Set(promised(request).map(([f]) => f))].filter((f) => files[f] !== undefined).map(async (f) => {
  const r = await runNode(['--input-type=module', '-e', `import(${JSON.stringify(`./${f}`)}).then(() => process.exit(0), (e) => { console.log('LOAD ' + e); process.exit(1); });`], dir, { seconds: 8, signal }), why = r.out.match(/^LOAD (.*)$/m)?.[1]; if (!why) return '';
  return `${f} cannot be imported in Node: ${why.slice(0, 200)}.${/\b(document|window|localStorage|location|navigator)\b/.test(why) ? ' Keep the part that needs the page inside: if (typeof document !== \'undefined\') { ... }' : ''}`;
}))).filter(Boolean);
const missing = (request: string, files: Files): string[] => promised(request).filter(([f, n]) => files[f] !== undefined && !/^export\s+\*/m.test(files[f]) && !new RegExp(`^export\\b[^;=(]*\\b${n.replace(/\$/g, '\\$&')}\\b`, 'm').test(files[f])).map(([f, n]) => `${f} must export ${n}, the request says so. When it lives in another file, pass it on from there: export { ${n} } from './other.js'`);
/** Adds new tests to a test file. A name that is imported already is not imported again. */
export function addTests(old: string, more: string): string {
  const has = new Set([...old.matchAll(/^import\s+([^'"]+?)\s+from\b/gm)].flatMap((m) => m[1].replace(/[{}]/g, ',').split(',').map((x) => x.trim().split(/\s+as\s+/).at(-1)!)).filter(Boolean));
  const body = more.replace(/^import\s+(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*(['"][^'"]+['"]);?[ \t]*\n?/gm, (_, whole, parts, from) => { const w = whole && !has.has(whole) ? whole : '', p = (parts ?? '').split(',').map((x: string) => x.trim()).filter((x: string) => x && !has.has(x.split(/\s+as\s+/).at(-1)!)); return w || p.length ? `import ${[w, p.length ? `{ ${p.join(', ')} }` : ''].filter(Boolean).join(', ')} from ${from};\n` : ''; });
  return `${old.trimEnd()}\n\n${body.trim()}\n`;
}

/** The text of a test, so that a repair can see what was tried. */
export const testText = (code: string, name: string): string => code.split(/^(?=(?:test|it)(?:\.skip)?\()/m).find((x) => testNames(x)[0] === name)?.trim() ?? '';
const plainCode = (files: Files) => JSON.stringify(Object.entries(files).filter(([f]) => !isTest(f) && f !== TESTS[1]).map(([f, t]) => [f, t.replace(/\s+/g, ' ').trim()]).sort());

export async function runCode(o: { request: string; dir: string; start?: Files; memory?: string; maxRounds?: number; signal?: AbortSignal; onRound?: (r: Round) => void; ask?: (m: Message[], x: { temperature: number; maxTokens?: number }) => Promise<Reply>; test?: typeof runTests; visit?: typeof visit; twin?: boolean }): Promise<Outcome> {
  const begun = Date.now(); // by the clock, so the last look at open points counts too
  const start = o.start ?? {}; mkdirSync(o.dir, { recursive: true }); put(o.dir, start); let last: Files = start, tests: Files = {}, broken: string[] = []; const aside: string[] = [], unsure = new Set<string>(), extra = { inputTokens: 0, outputTokens: 0 };
  const once = (m: Message[], x: { temperature: number; maxTokens?: number }) => chat(m, { maxTokens: 7000, ...x, timeoutMs: 600_000, signal: o.signal });
  const model = o.ask ?? ((m: Message[], x: { temperature: number; maxTokens?: number }) => once(m, x).catch((e) => { if (o.signal?.aborted || !/repeated itself|broke off|fetch failed|token limit/.test(String((e as Error).message))) throw e; return once(m, { ...x, temperature: x.temperature + 0.4 }); })); // caught in a loop: at once again, with fresh wording
  const all = (source: string): Files => ({ ...start, ...parse(source).files });
  const testFaults = (t: Files, code: Files): string[] => { const js = t[TESTS[0]], page = t[TESTS[1]]; return [...(js || page ? [] : ['There are no tests. Write test/request.test.js or test/page.json']), ...faults({ ...code, ...t, ...(js ? {} : { 'x.test.js': "test('x', () => {})" }) }, start).filter((p) => p.startsWith('test/') || p.startsWith('The test file')), ...(page ? readVisits(page).problems : [])]; };
  /** Somebody else writes the tests: a new conversation that sees the request and the names, never the code. */
  const makeTests = async (code: Files): Promise<Reply> => {
    const m: Message[] = [{ role: 'system', content: testGuide }, { role: 'user', content: `The request:\n${o.request}\n\nThe names in the code:\n${outside(code)}${promised(o.request).length ? `\nThe request also promises: ${promised(o.request).map(([f, n]) => `${n} in ${f}`).join(', ')}` : ''}${Object.keys(start).length ? `\n\nThe project as it was before the change. Look here how data is written:\n${write(start)}\nTest what the request changes or adds.` : ''}${Object.keys(code).some((f) => f.endsWith('.html')) ? '\n\nThere is a page, so test/page.json is needed.' : ''}${Object.keys(code).some((f) => f.endsWith('.html')) && Object.keys(functionsOf(code)).some((n) => new RegExp(`\\b${n}\\(`).test(o.request)) ? ' The request also names a function, so write test/request.test.js for it too.' : ''}` }], sum = { text: '', inputTokens: 0, outputTokens: 0, seconds: 0 };
    for (let n = 0; n < 3 && !o.signal?.aborted; n++) {
      const a = await model(m, { temperature: 0.2 + n * 0.2, maxTokens: 3500 }); sum.inputTokens += a.inputTokens; sum.outputTokens += a.outputTokens; sum.seconds += a.seconds;
      const { files } = parse(a.text); if (files[TESTS[0]]) files[TESTS[0]] = oneByOne(mendTests(files[TESTS[0]])); if (n && files[TESTS[1]]) { const v = readVisits(files[TESTS[1]]); if (v.problems.length && (v.good?.length ?? 0) > 1) files[TESTS[1]] = `${JSON.stringify(v.good, null, 1)}\n`; } const t = Object.fromEntries(TESTS.filter((f) => files[f] && (f !== TESTS[1] || Object.keys(code).some((c) => c.endsWith('.html')))).map((f) => [f, files[f]])), p = [...testFaults(t, code), ...await typos(t)];
      if (!p.length) { tests = t; break; }
      m.push({ role: 'assistant', content: a.text }, { role: 'user', content: `This is wrong. Write the test files again, whole:\n${p.join('\n')}` });
    }
    return sum;
  };
  /** A test that was set aside proves nothing, so its rule is tested again, this time without the mistake. */
  let renewed = false; const renew = async (files: Files, gone: string[]): Promise<boolean> => {
    if (renewed || !gone.length || o.signal?.aborted) return false; renewed = true;
    const a = await model([{ role: 'system', content: testGuide }, { role: 'user', content: `The request:\n${o.request}\n\nThe names in the code:\n${outside(files)}\n\nThese tests exist already:\n${TESTS.filter((f) => files[f]).map((f) => `=== ${f}\n${files[f]}`).join('')}\nThe ones that are skipped were wrong themselves:\n${gone.map((g) => `- ${g}`).join('\n')}\n\nWrite new, correct tests for the rules that no test proves now, with new names. Combine rules that belong together: at most ${Math.min(5, gone.length + 1)} tests. Only the new ones, in the same files.` }], { temperature: 0.2, maxTokens: 2500 }).catch(() => undefined); spend(a);
    const { files: n } = parse(a?.text ?? ''); if (n[TESTS[0]]) n[TESTS[0]] = oneByOne(mendTests(n[TESTS[0]])); const next: Files = {}, names = new Set([...testNames(files[TESTS[0]] ?? ''), ...(files[TESTS[1]] ? readVisits(files[TESTS[1]]).visits.map((v) => v.name) : [])]);
    if (n[TESTS[1]] && files[TESTS[1]]) { const more = (readVisits(n[TESTS[1]]).good ?? []).filter((v) => !v.skip && !names.has(v.name)); if (more.length) next[TESTS[1]] = `${JSON.stringify([...readVisits(files[TESTS[1]]).visits, ...more], null, 1)}\n`; }
    if (n[TESTS[0]] && testNames(n[TESTS[0]]).some((x) => !names.has(x))) { const t = files[TESTS[0]] ? addTests(files[TESTS[0]], n[TESTS[0]]) : n[TESTS[0]], all = { ...files, [TESTS[0]]: t }; if (new Set(testNames(t)).size === testNames(t).length && !testFaults({ [TESTS[0]]: t }, files).length && !(await typos({ [TESTS[0]]: t })).length) next[TESTS[0]] = all[TESTS[0]]; }
    if (!Object.keys(next).length) return false; Object.assign(files, next); tests = Object.fromEntries(TESTS.filter((f) => files[f]).map((f) => [f, files[f]])); put(o.dir, tests); return true;
  };
  let twin: { files: Files; calls: Call[]; stories?: string } | undefined, tried = false, said = ''; const tries: Files[] = []; const seconds: { text: string; problem: string }[] = []; const known = new Map<string, { args?: Call; mine: string; wrong: boolean; want: string; why: string }>(), refuted = new Map<string, Set<string>>(); // answers the request was found to speak against, kept to the end
  const spend = (a?: Reply) => { extra.inputTokens += a?.inputTokens ?? 0; extra.outputTokens += a?.outputTokens ?? 0; }, swapped = new Map<string, Files>(); // an answer whose code was replaced by the second version
  /** The second version, written once and without a look at the first. */
  const second = async (files: Files) => {
    const names = functionsOf(files), living = stateful(files); if (!(o.twin ?? !o.ask) || !Object.keys(names).length) return undefined;
    if (!tried) { tried = true;
      const ask: Message[] = [{ role: 'system', content: living ? storyGuide : twinGuide }, { role: 'user', content: `The request:\n${o.request}\n\nThe functions:\n${outside(Object.fromEntries(Object.entries(files).filter(([f]) => Object.values(names).includes(f))))}${Object.keys(start).length ? `\n\nThe project before the change:\n${write(start)}` : ''}` }];
      for (let n = 0; n < 2 && !twin && !o.signal?.aborted; n++) {
        let failed = ''; const a = await model(ask, { temperature: n ? 0.3 : 0.5, maxTokens: 3500 }).catch((e) => { failed = String((e as Error).message ?? e); return undefined; }); spend(a);
        const p = parse(a?.text ?? '').files, calls = sensible(readCalls(p['calls.json'] ?? '')), stories = p['stories.js'] ?? ''; delete p['calls.json']; delete p['stories.js'];
        const own = tidy(Object.fromEntries(Object.entries(p).filter(([f]) => /\.m?js$/.test(f) && !isTest(f))), start).files, wrong = failed ? [failed] : [...(living ? (stories ? await typos({ 'stories.js': stories }) : ['stories.js is missing']) : calls.length ? [] : ['calls.json is missing or has no correct calls']), ...(Object.keys(own).some((f) => Object.values(names).includes(f)) ? await typos(own) : ['The file with the functions is missing'])];
        seconds.push({ text: a?.text ?? '', problem: wrong.join('. ') }); if (!wrong.length) twin = { files: own, calls, stories }; else if (a?.text) ask.push({ role: 'assistant', content: a.text }, { role: 'user', content: `This is wrong. Write all files again, whole:\n${wrong.join('\n')}` });
      }
    }
    return twin;
  };
  /** Compares both versions. Only what the request settles against this code comes back. */
  const compare = async (files: Files): Promise<string[]> => {
    if (!(await second(files)) || !twin) return [];
    const got = twin.stories ? await differStories(files, twin.files, twin.stories, o.signal) : await differ(files, twin.files, twin.calls, o.request, o.signal); if (!got) { twin = undefined; return []; }
    const all = got, now = new Map(all.map((d) => [d.call, d])), again = [...known].filter(([call, k]) => k.wrong && now.get(call)?.mine === k.mine).map(([call]) => call), fresh = choose(all.filter((d) => known.get(d.call)?.mine !== d.mine));
    if (fresh.length && !o.signal?.aborted) {
      const turned = fresh[0].call.length % 2 === 1, j = await model([{ role: 'system', content: compareGuide }, { role: 'user', content: `The request:\n${o.request}\n\nThe cases:\n${fresh.map((d, i) => `${i + 1}. ${d.call}\n   A gives ${turned ? d.other : d.mine}\n   B gives ${turned ? d.mine : d.other}`).join('\n')}` }], { temperature: 0.2, maxTokens: 1200 }).catch(() => undefined); spend(j);
      const v = verdicts(j?.text ?? ''); fresh.forEach((d, i) => { const who = v.get(i + 1), wrong = who?.who === (turned ? 'A' : 'B'); known.set(d.call, { args: d.args, mine: d.mine, wrong, want: d.other, why: who?.why ?? '' }); if (wrong) { again.push(d.call); refuted.set(d.call, (refuted.get(d.call) ?? new Set()).add(d.mine)); } });
    }
    return Promise.all(again.map(async (c) => { const k = known.get(c)!, at = k.args ? await follow(files, k.args) : ''; return `${c} gives ${k.mine}, but the request asks for ${k.want}. ${k.why}${at ? ` ${at}` : ''}`; }));
  };
  const r = await work<Files, { was: Files }, Report>({
    base: [{ role: 'system', content: guide + knowHow(o.request, start) + (o.memory ?? '') }, { role: 'user', content: Object.keys(start).length ? `The project now:\n${write(start)}\nChange request: ${o.request}\nFiles you do not write stay as they are. ${editGuide}` : o.request }],
    again: 'This went wrong. The tests were written from the request by somebody else, and a third person compared them with it. Repair the code, the tests stay as they are. Output only the files that change. ' + editGuide + '\nWhat went wrong',
    ask: async (m, x) => { // a repair holds only the files that changed, so the others come from the answer before it
      const was = m.at(-2)?.role === 'assistant' ? swapped.get(String(m.at(-2)!.content)) : undefined; if (was) m = [...m.slice(0, -2), { role: 'assistant', content: write(was) }, m.at(-1)!];
      let a = await model(m, x); const old = m.at(-2)?.role === 'assistant' ? parse(String(m.at(-2)!.content)).files : {}, base = { ...start, ...old }; broken = [];
      const take = (text: string) => { const now = parse(text); for (const f of Object.keys(now.files)) if (base[f] === undefined && f === 'src/price.js' && /\bwithTax\b/.test(now.files[f]) && !/price\.js|withTax/.test(o.request)) delete now.files[f]; for (const f of Object.keys(now.files)) if (base[f] !== undefined && /\.m?js$/.test(f) && !isTest(f) && !/^<{7} SEARCH/m.test(now.files[f])) now.files[f] = rejoin(base[f], now.files[f]); return { now, edits: applyEdits(Object.fromEntries(Object.entries(now.files).filter(([f]) => !TESTS.includes(f))), base) }; }; // the example of the guide is no part of the work
      const more1 = async (ask: Message[], temperature: number) => { const b = await model(ask, { ...x, temperature }).catch(() => undefined); if (!b) return; a = { ...b, inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens, seconds: a.seconds + b.seconds }; got = take(b.text); };
      let got = take(a.text);
      if (!got.now.problems.length && got.edits.problems.length && !o.signal?.aborted) await more1([...m, { role: 'assistant', content: a.text }, { role: 'user', content: `The changed lines do not fit:\n${got.edits.problems.join('\n')}\nWrite those files whole, with the repair in them.` }], x.temperature);
      if (Object.keys(old).length && !got.now.problems.length && !got.edits.problems.length && plainCode({ ...base, ...got.edits.files }) === plainCode(base) && !o.signal?.aborted) // the same code again: a new start, without the old code in sight
        await more1([m[0], { role: 'user', content: `${String(m[1].content)}\n\nAn earlier try failed like this. Do it in another way, and write the files whole:\n${String(m.at(-1)!.content).split('What went wrong').at(-1)!.replace(/^:\s*/, '')}` }], 0.6);
      const { now, edits } = got; if (now.problems.length) return a;
      if (edits.problems.length) { broken = edits.problems; return { ...a, text: Object.keys(old).length ? write(old) : a.text }; } now.files = edits.files; // the next repair starts from the whole files
      const code = Object.fromEntries(Object.entries(tidy({ ...old, ...now.files }, start).files).filter(([f]) => start[f] !== undefined || (!TESTS.includes(f) && !isTest(f)))); let more = { inputTokens: 0, outputTokens: 0 };
      broken = await typos(code); if (!broken.length) broken = missing(o.request, { ...start, ...code }); // seen before anybody writes tests for half of the work
      if (!broken.length && !Object.keys(tests).length && !faults({ ...start, ...code, 'x.test.js': "test('x', () => {})" }, start).length) more = await makeTests({ ...start, ...code });
      said = write({ ...code, ...tests }); return { ...a, text: said, inputTokens: a.inputTokens + more.inputTokens, outputTokens: a.outputTokens + more.outputTokens };
    },
    read: (source) => { const { problems } = parse(source); if (problems.length) throw new Invalid(problems); if (broken.length) throw new Invalid(broken); const files = all(source);
      const lost = missing(o.request, files); if (lost.length) throw new Invalid(lost);
      const p = faults(files[TESTS[1]] && !Object.keys(files).some(isTest) ? { ...files, 'x.test.js': "test('x', () => {})" } : files, start); if (p.length) throw new Invalid(p); return files; },
    build: async (files) => { put(o.dir, files); last = files; tries.push(Object.fromEntries(Object.entries(files).filter(([f]) => !TESTS.includes(f)))); return { was: files }; },
    undo: async (b) => { for (const f of Object.keys(b.was)) if (start[f] === undefined) rmSync(join(o.dir, f), { force: true }); put(o.dir, start); last = start; },
    judge: async function look(files): Promise<Report> {
      const own = Object.keys(files).filter(isTest), browser = Object.keys(files).some((f) => f.endsWith('.html')) && (o.visit || hasChrome());
      const check = () => Promise.all([own.length ? (o.test ?? runTests)(o.dir, own, o.signal) : { passed: 0, failed: [], late: false, out: '' }, browser ? (o.visit ?? visit)(o.dir, files, true) : { problems: [] as string[], done: 0 }] as const); let [t, page] = await check();
      const mine = new Set(testNames(files[TESTS[0]] ?? '')), cases = [...t.failed.filter((x) => mine.has(x.name)).map((x) => ({ name: x.name, page: false, line: `Test "${x.name}" failed: ${x.why}` })), ...page.problems.filter((p) => p.startsWith('Page check "')).map((p) => ({ name: p.match(/"(.*?)" failed: /)?.[1] ?? '', page: true, line: p }))].slice(0, 12);
      const wrong = new Set<string>(); let hints: string[] = [];
      const set = (c: { name: string; page: boolean; line: string }, why?: string) => { wrong.add(c.line); if (why === undefined) unsure.add(c.name); else aside.push(`${c.name}: ${why}`);
        if (c.page) files[TESTS[1]] = `${JSON.stringify(readVisits(files[TESTS[1]]).visits.map((x) => (x.name === c.name ? { ...x, skip: why || 'set aside' } : x)), null, 1)}\n`;
        else files[TESTS[0]] = flip(files[TESTS[0]], c.name, true); };
      if (cases.length && !o.signal?.aborted) { // code and test disagree: a third look at the request decides
        const about = async (some: typeof cases, blind: boolean) => { if (!some.length) return; const j = await model([{ role: 'system', content: blind ? blindGuide : refereeGuide }, { role: 'user', content: blind ? `The request:\n${o.request}\n\nThe tests:\n${some.map((c, i) => `${i + 1}. ${testText(files[TESTS[0]], c.name)}`).join('\n')}` : `The request:\n${o.request}\n\nThe cases:\n${some.map((c, i) => `${i + 1}. ${c.line}`).join('\n')}${files[TESTS[0]] ? `\n\nThe tests, to look up what goes in:\n${files[TESTS[0]]}` : ''}${files[TESTS[1]] ? `\n\nThe steps on the page:\n${files[TESTS[1]]}` : ''}` }], { temperature: 0.2, maxTokens: 1600 }).catch(() => undefined); spend(j); const w = verdicts(j?.text ?? ''); some.forEach((c, i) => { const d = w.get(i + 1); if (d) v.set(cases.indexOf(c) + 1, d); }); };
        const v = new Map<number, { who: string; why: string }>(), seen = cases.filter((c) => !c.page && testText(files[TESTS[0]], c.name)); await about(seen, true); await about(cases.filter((c) => !seen.includes(c)), false);
        const doubted: { c: (typeof cases)[number]; why: string }[] = [], left = cases.filter((c, i) => { const d = v.get(i + 1); if (d?.who === 'test') { if (c.page) set(c, d.why); else doubted.push({ c, why: d.why }); return false; } if (d?.why) hints.push(`"${c.name}": ${d.why}`); return true; });
        // The second version may settle the rest: it passes where this one fails. When both fail in the same way nobody here can know who is right: one model wrote both, so the person decides.
        const other = left.length || doubted.length ? await second(files) : undefined;
        if (other && !o.signal?.aborted) {
          const mine = Object.fromEntries(Object.keys(other.files).filter((f) => files[f] !== undefined).map((f) => [f, files[f]])), before = { t, page }, fine = (c: (typeof cases)[number]) => !t2.failed.some((x) => x.name === c.name), bad = (x: typeof before) => x.t.failed.length + x.page.problems.length + (x.t.late ? 5 : 0);
          Object.assign(files, other.files); put(o.dir, files); const [t2, page2] = await check(), ran = t2.passed > 0 && !t2.late, own2 = new Set(Object.keys(functionsOf(other.files))), about = new Map(await Promise.all(left.filter((c) => !c.page).map(async (c) => [c.name, (await lastCall(files, TESTS[0], c.name))?.[0]] as const))), same = left.filter((c) => !c.page && / got /.test(c.line) && own2.has(about.get(c.name) ?? '') && t2.failed.some((x) => x.name === c.name && x.why === before.t.failed.find((y) => y.name === c.name)?.why));
          const lost = [...t2.failed.filter((x) => !before.t.failed.some((y) => y.name === x.name)), ...page2.problems.filter((x) => !before.page.problems.includes(x))].length, better = !lost && bad({ t: t2, page: page2 }) < bad(before) && unsafe(files, start).length <= unsafe({ ...files, ...mine }, start).length && Object.keys(functionsOf(mine)).every((n) => functionsOf(files)[n]);
          for (const d of doubted) if (ran && fine(d.c)) { left.push(d.c); hints.push(`"${d.c.name}": a second version, written by somebody else, passes this test`); } else set(d.c, d.why);
          if (better) { t = t2; page = page2; hints = []; twin = { files: mine, calls: other.calls, stories: other.stories }; known.clear(); swapped.set(said, files); } else { for (const f of Object.keys(other.files)) if (mine[f] === undefined) { delete files[f]; rmSync(join(o.dir, f), { force: true }); } Object.assign(files, mine); put(o.dir, files); }
          for (const c of same) { set(c); hints = hints.filter((h) => !h.startsWith(`"${c.name}"`)); }
        }
        else for (const d of doubted) set(d.c, d.why);
        for (const c of left.filter((c) => !c.page && !wrong.has(c.line) && t.failed.some((x) => x.name === c.name)).slice(0, 3)) { // step through what is still wrong and name the line
          const call = await lastCall(files, TESTS[0], c.name), at = call ? await follow(files, call) : ''; if (at) hints.unshift(`"${c.name}": ${at}. Look at that line first, and at everything before it`); }
        if (wrong.size) { tests = Object.fromEntries(TESTS.filter((f) => files[f]).map((f) => [f, files[f]])); put(o.dir, tests); }
      }
      for (const x of t.failed.filter((x) => !mine.has(x.name)).slice(0, 2)) { const f = own.find((f) => testNames(files[f]).includes(x.name)), call = f ? await lastCall(files, f, x.name) : undefined, at = call ? await follow(files, call) : ''; if (at) hints.unshift(`"${x.name}": ${at}. Look at that line first, and at everything before it`); }
      const shown = t.failed.filter((x) => mine.has(x.name) && !wrong.has(`Test "${x.name}" failed: ${x.why}`)).slice(0, 3).map((x) => testText(files[TESTS[0]], x.name)).filter((x) => x && x.length < 1800); if (shown.length) hints.push(`Follow these tests line by line through the code, and find the first line that goes wrong:\n${shown.join('\n')}`);
      const lines = [...t.failed.map((x) => `Test "${x.name}" failed: ${x.why}`), ...page.problems].filter((l) => !wrong.has(l)), risks = unsafe(files, start); lines.push(...await loads(o.request, o.dir, files, o.signal));
      if (t.late) lines.push('The tests did not finish in 20 seconds. Something never ends'); else if (!lines.length && !(t.passed + page.done) && !unsure.size) { lines.push(wrong.size && !unsure.size ? 'No test is left that proves anything' : `The tests did not run: ${t.out.trim().slice(-300)}`); if (wrong.size) tests = {}; }
      lines.push(...risks);
      if (!lines.length && aside.length && await renew(files, aside)) return look(files);
      if (!lines.length && !o.signal?.aborted) lines.push(...await compare(files));
      return { pass: !lines.length, errors: lines.length + 2 * risks.length, lines: lines.slice(0, 8), hints, tested: { ...t, passed: t.passed + page.done }, aside: [...aside], alone: !!Object.keys(functionsOf(files)).length && tried && !twin };
    },
    describe: ({ lines, hints }) => ({ lines, hints: hints.map((h) => h.replace(/\.$/, '')) }),
  }, o);
  /** One point, asked twice with the sides swapped. Only the same answer both times counts. */
  const settledBy = async (q: Question): Promise<{ who: 'test' | 'code'; why: string } | undefined> => {
    if (!q.call || !q.want || !q.got || o.signal?.aborted) return undefined; let last: { who: 'test' | 'code'; why: string } | undefined;
    for (const turned of [false, true]) {
      const j = await model([{ role: 'system', content: compareGuide }, { role: 'user', content: `The request:\n${o.request}\n\nThe cases:\n1. ${words(q.call)}\n   A gives ${turned ? q.got : q.want}\n   B gives ${turned ? q.want : q.got}` }], { temperature: 0.2, maxTokens: 500 }).catch(() => undefined); spend(j);
      const v = verdicts(j?.text ?? '').get(1); if (v?.who !== 'A' && v?.who !== 'B') return undefined;
      const now = { who: ((v.who === 'A') !== turned ? 'test' : 'code') as 'test' | 'code', why: v.why }; if (last && last.who !== now.who) return undefined; last = now;
    }
    return last;
  };
  // Wrong tests may have driven the code away from a good version. So when something stayed open, a third version is written without a look at the others, and all versions vote:
  // a test counts as much as the share of separate versions that pass it, and the version that fails least stays. The same model wrote them all, so this makes a slip rarer, not impossible. A version that fails everything is broken and has no vote.
  const open0 = r.status === 'best-effort' || (r.status === 'passed' && unsure.size > 0);
  if (open0 && tries.length && (last[TESTS[0]] || last[TESTS[1]]) && !o.signal?.aborted) {
    const code = (f: Files) => Object.fromEntries(Object.entries(f).filter(([x]) => !TESTS.includes(x))), held = Object.fromEntries(TESTS.filter((f) => last[f]).map((f) => [f, last[f]])), full = held[TESTS[0]] ? { ...held, [TESTS[0]]: testNames(held[TESTS[0]]).reduce((t, n) => flip(t, n, false), held[TESTS[0]]) } : held, now = code(last), apart: Files[] = [tries[0]], page = !!held[TESTS[1]];
    if (twin && !page) { apart.push({ ...tries[0], ...twin.files });
      const a = await model([{ role: 'system', content: guide + knowHow(o.request, start) + (o.memory ?? '') }, { role: 'user', content: Object.keys(start).length ? `The project now:\n${write(start)}\nChange request: ${o.request}\nWrite every file that changes whole.` : o.request }], { temperature: 0.7 }).catch(() => undefined); spend(a);
      const p = parse(a?.text ?? ''), e = p.problems.length ? undefined : applyEdits(p.files, start), f = e && !e.problems.length ? code({ ...start, ...tidy(Object.fromEntries(Object.entries(e.files).filter(([x]) => start[x] !== undefined || !isTest(x))), start).files }) : undefined;
      if (f && !missing(o.request, f).length && !(await typos(f)).length && !faults({ ...f, 'x.test.js': "test('x', () => {})" }, start).length) apart.push(f); }
    const all = [...new Map([...(r.status === 'passed' ? [now] : []), ...tries, ...apart].map((f) => [plainCode(f), f])).values()], fails = new Map<string, Set<string>>(), box = mkdtempSync(join(tmpdir(), 'prose-vote-'));
    try {
      for (const [i, f] of all.entries()) { const d = join(box, String(i)), files = { ...f, ...full }; put(d, files); const own = Object.keys(files).filter(isTest), t = own.length ? await (o.test ?? runTests)(d, own, o.signal) : undefined, v = page && (o.visit || hasChrome()) ? await (o.visit ?? visit)(d, files, true) : undefined; fails.set(plainCode(f), new Set([...(t?.late ? testNames(files[TESTS[0]] ?? '') : t?.failed.map((x) => x.name) ?? []), ...(v?.problems.map((x) => x.match(/^Page check "(.*?)" failed/)?.[1] ?? x) ?? [])])); }
    } finally { rmSync(box, { recursive: true, force: true }); }
    const count = testNames(held[TESTS[0]] ?? '').length, sound = apart.filter((f) => !count || fails.get(plainCode(f))!.size < count), voters = sound.length > 2 ? sound : [], worth = (n: string) => (voters.length ? voters.filter((f) => !fails.get(plainCode(f))!.has(n)).length / voters.length : 1), score = (f: Files) => [...fails.get(plainCode(f))!].reduce((s, n) => s + worth(n), 0) + 2 * unsafe(f, start).length + missing(o.request, f).length;
    // A version that gives an answer already found wrong, where the finished one does not, cannot come back.
    const back = new Set<string>(); if (r.status === 'passed' && twin && refuted.size) for (const f of all) if (plainCode(f) !== plainCode(now)) { const d = twin.stories ? await differStories(f, now, twin.stories, o.signal) : await differ(f, now, twin.calls, o.request, o.signal); if (d?.some((x) => refuted.get(x.call)?.has(x.mine))) back.add(plainCode(f)); }
    let ranked = all.filter((f) => !back.has(plainCode(f))).map((f, i) => ({ f, i, n: score(f), raw: fails.get(plainCode(f))!.size, apart: 0 })).filter((x) => r.status !== 'passed' || !testNames(held[TESTS[0]] ?? '').some((n) => fails.get(plainCode(x.f))!.has(n) && !unsure.has(n) && !aside.some((y) => y.startsWith(`${n}: `)))); const least = Math.min(...ranked.map((x) => x.n)); ranked = ranked.filter((x) => x.n < least + 1e-9);
    if (ranked.length > 1 && twin && voters.length) for (const x of ranked) for (const v of voters) x.apart += (twin.stories ? await differStories(x.f, v, twin.stories, o.signal) : await differ(x.f, v, twin.calls, o.request, o.signal))?.length ?? 0;
    const best = ranked.sort((a, b) => a.apart - b.apart || a.raw - b.raw || a.i - b.i)[0]?.f;
    if (best && plainCode(best) !== plainCode(now)) { for (const f of Object.keys(now)) if (best[f] === undefined) rmSync(join(o.dir, f), { force: true }); last = { ...best, ...held }; put(o.dir, last); }
  }
  // Every open point is looked at once more with the final code. What still disagrees becomes a question.
  const questions: Question[] = [];
  if (r.status !== 'nothing' && last[TESTS[0]]) for (const name of unsure) {
    const f = { ...last, [TESTS[0]]: flip(last[TESTS[0]], name, false) }; put(o.dir, f); const t = await (o.test ?? runTests)(o.dir, [TESTS[0]], o.signal), x = t.failed.find((x) => x.name === name);
    if (!x) { last = f; continue; } put(o.dir, last);
    const call = await lastCall(f, TESTS[0], name), m = x.why.match(/[\s\S]*\bExpected ([\s\S]*), got ([\s\S]*?)(?: \([^()]* line \d+\))?$/), want = m?.[1] ?? '', got = m?.[2] ?? '';
    const q: Question = { name, call, want, got, json: call ? await given(last, call) : undefined, text: call && m ? `${words(call)}: should this give ${want} or ${got}? The test says ${want}, the code gives ${got}.` : `Is the test "${name}" right? ${x.why}` }, s = await settledBy(q);
    if (s?.who === 'code') { aside.push(`${name}: ${s.why}`); if (r.report) r.report.aside = [...aside]; continue; }
    if (s && !o.signal?.aborted) { // the request answers it, against the code: repair it and ask nobody
      const code = Object.fromEntries(Object.entries(last).filter(([x]) => !TESTS.includes(x) && !isTest(x))), a = await model([{ role: 'system', content: guide + knowHow(o.request, start) + (o.memory ?? '') }, { role: 'user', content: `The project now:\n${write(code)}\nIt was written for this request:\n${o.request}\n\nOne point is still wrong. ${q.call ? words(q.call) : name} must give ${want}, but it gives ${got}. ${s.why}\nThis test shows it:\n${testText(f[TESTS[0]], name)}\n\nRepair the code, not only for this one value. Output only the files that change. ${editGuide}` }], { temperature: 0.2 }).catch(() => undefined); spend(a);
      const p = parse(a?.text ?? ''), e = p.problems.length ? undefined : applyEdits(Object.fromEntries(Object.entries(p.files).filter(([x]) => last[x] !== undefined && !isTest(x) && !TESTS.includes(x))), last);
      if (e && !e.problems.length && Object.keys(e.files).length && !(await typos(e.files)).length) { const next = { ...f, ...e.files }; put(o.dir, next); const own = Object.keys(next).filter(isTest), t = await (o.test ?? runTests)(o.dir, own, o.signal); if (!t.failed.length && !t.late && t.passed && !missing(o.request, next).length && unsafe(next, start).length <= unsafe(last, start).length) { last = next; continue; } put(o.dir, last); }
      q.text += ` Prose thinks ${want} is right: ${s.why}`;
    }
    questions.push(q);
  }
  const open = r.status === 'passed' && questions.length > 0;
  return { ...r, status: open ? 'unsure' : r.status, reason: open ? `${questions.length === 1 ? 'one point needs' : `${questions.length} points need`} your answer` : r.status === 'passed' && r.report?.aside?.length ? `${r.report.tested?.passed ?? 0} check(s) passed, ${r.report.aside.length} set aside as mistaken, so look at those yourself` : r.reason, questions, files: last, second: seconds, seconds: (Date.now() - begun) / 1000, inputTokens: r.inputTokens + extra.inputTokens, outputTokens: r.outputTokens + extra.outputTokens };
}
