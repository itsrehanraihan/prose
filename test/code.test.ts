import { runTests } from '../packs/code/tests.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { runNode } from '../packs/code/box.ts';
import { knowHow, pick } from '../packs/code/know.ts';
import { tidy as neat, rejoin, applyEdits, faults, parse, tidy } from '../packs/code/files.ts';
import { choose, differ, readCalls, sensible, spread } from '../packs/code/twin.ts';
import { follow, lastCall } from '../packs/code/trace.ts';
import { unsafe } from '../packs/code/safe.ts';
import { differStories, stateful } from '../packs/code/stories.ts';
import { runCode, verdicts, earlier, put, settle, promised, addTests } from '../src/code.ts';
import { readVisits, visit } from '../packs/code/page.ts';
import { mendTests, typos } from '../packs/code/tests.ts';
import { hasChrome } from '../packs/code/chrome.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'prose-code-')), T = "import test from 'node:test';\nimport assert from 'node:assert/strict';\n";
const says = (...r: string[]) => { let n = 0; const seen: any[] = []; return { seen, ask: async (m: any) => { seen.push(m); return { text: r[Math.min(n++, r.length - 1)], inputTokens: 1, outputTokens: 1, seconds: 0 }; } }; };
const sum = (body: string) => `=== src/sum.js\nexport const sum = (a, b) => ${body};\n`, adds = `=== test/request.test.js\n${T}import { sum } from '../src/sum.js';\ntest('adds', () => { assert.equal(sum(1, 2), 3); });`;

test('the box keeps code away from the internet, the home folder and other programs', async () => {
  const d = folder(), secret = join(import.meta.dirname, '../package.json'), t = async (code: string) => { writeFileSync(join(d, 'x.mjs'), code); return runNode(['x.mjs'], d, { seconds: 8 }); };
  assert.match((await t("import {writeFileSync} from 'node:fs'; writeFileSync('ok.txt','1'); console.log('fine')")).out, /fine/); assert.ok(existsSync(join(d, 'ok.txt')));
  for (const code of [`import {readFileSync} from 'node:fs'; readFileSync(${JSON.stringify(secret)}); console.log('BAD')`, `import {readdirSync} from 'node:fs'; readdirSync(${JSON.stringify(homedir())}); console.log('BAD')`, `import {writeFileSync} from 'node:fs'; writeFileSync(${JSON.stringify(join(homedir(), 'prose-bad.txt'))},'1'); console.log('BAD')`,
    "await fetch('http://127.0.0.1:8080/v1/models'); console.log('BAD')", "import net from 'node:net'; await new Promise((ok,no)=>net.connect(443,'1.1.1.1',ok).on('error',no)); console.log('BAD')",
    "import {execFileSync} from 'node:child_process'; execFileSync('/usr/bin/open',['-a','Calculator']); console.log('BAD')", "import {execSync} from 'node:child_process'; execSync('ls'); console.log('BAD')"]) { const r = await t(code); assert.notEqual(r.code, 0, code); assert.doesNotMatch(r.out, /^BAD/m, code); }
  assert.ok(!existsSync(join(homedir(), 'prose-bad.txt'))); assert.doesNotMatch((await t('console.log(JSON.stringify(process.env))')).out, /API|TOKEN|SSH|rehan/i);
});
test('code that never ends is stopped', async () => { const d = folder(); writeFileSync(join(d, 'x.mjs'), 'for(;;);'); const r = await runNode(['x.mjs'], d, { seconds: 1 }); assert.ok(r.late); });
test('files are read from the answer, and unsafe names are refused', () => {
  assert.deepEqual(parse('Sure!\n=== a.js\n```js\nlet a = 1;\n```\n=== b/c.css\nx{}').files, { 'a.js': 'let a = 1;\n', 'b/c.css': 'x{}\n' });
  for (const f of ['../a.js', '/etc/a.js', '.git/a.js', 'a/../../b.js', 'x.sh', 'a/.env.js']) assert.equal(parse(`=== ${f}\nx`).problems.length, 1, f); assert.match(parse('no files').problems[0], /no files/);
});
test('missing files, packages, lazy gaps and lost tests are found before running', () => {
  const p = (files: any, start = {}) => faults(files, start).join('|'), t = "test('a', () => {})";
  assert.match(p({ 'a.js': "import x from 'lodash';\n", 'a.test.js': t }), /No packages/); assert.match(p({ 'a.js': "import { x } from './b';\n", 'a.test.js': t }), /no file b\./); assert.match(p({ 'a.js': '// ... rest of the code\n', 'a.test.js': t }), /leaves out/);
  assert.match(p({ 'a.js': '' }), /no test file/); assert.match(p({ 'a.test.js': t }, { 'a.test.js': "test('old one', () => {})" }), /"old one"/); assert.equal(p({ 'a.js': "import fs from 'node:fs';\nconst s = 'from me';\n", 'a.test.js': t }), '');
});
test('ordinary code is not taken for an import, and every kind of import is seen', () => {
  const t = "test('a', () => {})", p = (code: string) => faults({ 'a.js': code, 'a.test.js': t }).join('|');
  for (const c of ["export function f(x) {\n  return x.split(':');\n}\n", "export const a = 'b';\n", "export default { from: 'x' };\n", "export const from = (x) => x + 'y';\n", "const s = \"import x\" + 'y';\n"]) assert.equal(p(c), '', c);
  for (const c of ["import 'zod';", "import a, { b as c } from 'zod';", "import {\n  a,\n} from 'zod';", "export * from 'zod';", "export { a } from 'zod';", "const a = await import('zod');", "const a = require('zod');", "import*as a from 'zod';", "import{a}from'zod';"]) assert.match(p(c), /"zod"/, c);
});
test('the reference answers of the five tasks pass the file checks', async () => { const { tasks } = await import('../bench/code/tasks.ts'); for (const k of tasks) assert.deepEqual(faults({ ...k.start, ...k.answer, 'x.test.js': "test('x', () => {})" }, k.start), [], k.id); });
test('a repair may hold only the file that changed, and the tests cannot be changed by the one who writes the code', async () => {
  const d = folder(), two = '=== a.js\nimport { g } from \'./b.js\';\nexport const f = () => g();\n', b = (n: number) => `=== b.js\nexport const g = () => ${n};\n`, t = (n: number) => `=== test/request.test.js\n${T}import { f } from '../a.js';\ntest('f', () => assert.equal(f(), ${n}));\n`, s = says(two + b(2), t(1), '1 verdict: code', b(3) + t(3), '1 verdict: code', b(1));
  const r = await runCode({ request: 'f gives 1', dir: d, ask: s.ask }); assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 3); assert.deepEqual(Object.keys(r.files).sort(), ['a.js', 'b.js', 'test/request.test.js']); assert.match(r.files['test/request.test.js'], /f\(\), 1\)/);
});
test('the tests are written by somebody who never sees how the code works', async () => {
  const s = says(`${sum('a + b /* secret way */')}=== test/mine.test.js\n${T}test('mine', () => {});`, adds), r = await runCode({ request: 'add two numbers', dir: folder(), ask: s.ask }), asked = JSON.stringify(s.seen[1]);
  assert.equal(r.status, 'passed'); assert.deepEqual(Object.keys(r.files).sort(), ['src/sum.js', 'test/request.test.js']); assert.match(asked, /add two numbers/); assert.match(asked, /export const sum = \(a, b\) =>/); assert.doesNotMatch(asked, /secret way/);
});
test('no tests means not finished', async () => { const r = await runCode({ request: 'x', dir: folder(), maxRounds: 1, ask: says(sum('a + b'), 'sorry').ask }); assert.notEqual(r.status, 'passed'); assert.match(r.rounds[0].problems.join(), /no test file/); });
test('safety mistakes are named, and safe code is left alone', () => {
  const u = (code: string) => unsafe({ 'a.js': code }).length;
  for (const c of ["if (url.startsWith('javascript:')) return words;", 'const h = `<a href="${url}">x</a>`;', "el.innerHTML = '<b>' + name;", 'el.innerHTML = `<li>${name}</li>`;', 'eval(text);']) assert.ok(u(c) > 0, c);
  for (const c of ["if (url.trim().toLowerCase().startsWith('javascript:')) return words;", 'const h = `<a href="${url.replaceAll(\'"\', \'&quot;\')}">x</a>`;', "el.innerHTML = '';", 'el.textContent = `Hello ${name}`;', "const e = (s) => s.replaceAll('<', '&lt;'); el.innerHTML = `<b>${e(name)}</b>`;", '// never use eval(x)\nconst evaluate = (x) => x;']) assert.equal(u(c), 0, c);
});
test('a failing test goes back to the model with what was expected, and the repair is kept', async () => {
  const d = folder(), s = says(sum('a - b'), adds, '1 why: add 1 and 2\n1 verdict: code', sum('a + b')), r = await runCode({ request: 'add', dir: d, ask: s.ask });
  assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 2); assert.match(r.rounds[0].problems[0], /Test "adds" failed.*Expected 3, got -1.*request\.test\.js/); assert.match(s.seen[3].at(-1).content, /Expected 3, got -1/); assert.match(s.seen[3].at(-1).content, /add 1 and 2/); assert.match(readFileSync(join(d, 'src/sum.js'), 'utf8'), /a \+ b/);
});
test('a failed attempt is undone: files that were there come back, new ones go', async () => {
  const d = folder(), start = { 'src/sum.js': 'export const sum = (a, b) => a + b;\n' }, r = await runCode({ request: 'x', dir: d, start, maxRounds: 1, ask: async () => { throw new Error('model gone'); } });
  assert.equal(r.status, 'nothing'); assert.equal(readFileSync(join(d, 'src/sum.js'), 'utf8'), start['src/sum.js']);
  const stop = new AbortController(), q = await runCode({ request: 'x', dir: d, start, signal: stop.signal, ask: says(sum('0'), adds).ask, onRound: () => stop.abort() }); assert.equal(q.status, 'nothing'); assert.ok(!existsSync(join(d, 'test/request.test.js'))); assert.equal(readFileSync(join(d, 'src/sum.js'), 'utf8'), start['src/sum.js']);
});
test('a typing mistake is shown with its line, and no tests are written for it', async () => { const s = says(sum('a +')), r = await runCode({ request: 'x', dir: folder(), maxRounds: 1, ask: s.ask }); assert.equal(r.status, 'nothing'); assert.equal(s.seen.length, 1); assert.match(r.rounds[0].problems[0], /src\/sum\.js has a typing mistake in line 1: SyntaxError: Unexpected token ';'\. The line is: export const sum/); });

test('small slips are repaired without the model, and right code is not touched', () => {
  const a = tidy({ 'src/a.js': "import { b } from './b';\nimport c from './c.js';\nimport fs from 'node:fs';\n", 'src/b.js': 'export const b = 1;\n', 'src/c.js': 'export default 1;\n', 'index.html': '<head><title>x</title></head><script defer src="src/a.js"></script><script src="plain.js"></script>', 'plain.js': 'let a = 1;\n' });
  assert.match(a.files['src/a.js'], /from '\.\/b\.js'/); assert.match(a.files['index.html'], /<script type="module" defer src="src\/a\.js"><\/script><script src="plain\.js">/); assert.match(a.files['index.html'], /viewport/); assert.equal(a.done.length, 3);
  const fine = { 'a.js': "import { b } from './b.js';\n", 'b.js': 'export const b = 1;\n', 'x.html': '<head><meta name="viewport" content="width=device-width"></head><script type="module" src="a.js"></script>' }; assert.deepEqual(tidy(fine), { files: fine, done: [] });
});
test('only the know-how that fits the request is given, at most four cards', () => {
  const ids = (t: string) => pick(t).map((c) => c.id); assert.ok(ids('Build a contact form page').includes('form')); assert.ok(ids('Read a CSV file').includes('text')); assert.ok(!ids('Write a function that turns a csv into objects').includes('form')); assert.equal(knowHow('Add two numbers'), '');
  assert.ok(pick('A page with a form, a list, a menu, prices, dates, saved data, csv and a server').length <= 4);
});

test('when code and test disagree a third look decides, and right tests cannot be bent', async () => {
  const wrong = adds.replace('3)', '4)'), s = says(sum('a - b'), adds, '1 why: 1 and 2 is 3\n1 verdict: code', `${sum('a - b')}${adds.replace('3)', '-1)')}`, '1 verdict: code', sum('a + b')), r = await runCode({ request: 'add', dir: folder(), ask: s.ask });
  assert.equal(r.status, 'passed'); assert.match(r.files['test/request.test.js'], /, 3\)/); assert.match(r.files['src/sum.js'], /a \+ b/);
  const s2 = says(sum('a + b'), wrong + "\ntest('adds zero', () => { assert.equal(sum(1, 0), 1); });", '1 why: 1 and 2 is 3, not 4\n1 verdict: test'), d2 = folder(), r2 = await runCode({ request: 'add', dir: d2, ask: s2.ask }); assert.equal(r2.status, 'passed'); assert.equal(r2.rounds.length, 1); assert.equal(s2.seen.length, 4); assert.deepEqual(r2.report?.aside, ['adds: 1 and 2 is 3, not 4']); assert.equal(r2.report?.tested?.passed, 1); assert.match(readFileSync(join(d2, 'test/request.test.js'), 'utf8'), /test\.skip\('adds'/);
  const s3 = says(sum('a + b'), wrong, '1 verdict: test', sum('a + b'), adds), r3 = await runCode({ request: 'add', dir: folder(), ask: s3.ask }); assert.equal(r3.rounds[0].result, 'issues'); assert.equal(r3.status, 'passed'); assert.equal(r3.rounds.length, 2); // no proof left: new tests are written
  assert.deepEqual([...verdicts('**1 why:** x\n**1 verdict:** the code\n2) verdict: Test')].map(([n, v]) => [n, v.who]), [[1, 'code'], [2, 'test']]);
  assert.deepEqual([...verdicts('**Case 1**\nwhy: "5 pence" is said.\nverdict: test\n\n**Case 2 — x**\n\nwhy: y\n\nverdict: code')].map(([n, v]) => [n, v.who, v.why]), [[1, 'test', '"5 pence" is said.'], [2, 'code', 'y']]);
});

test('verdicts stay with their case, whatever way they are numbered', () => {
  const v = (t: string) => [...verdicts(t)].map(([n, d]) => `${n}${d.who}`).join(' ');
  assert.equal(v('Case 1: x\n1 why: a\n1 verdict: A\n**Case 2:** y\n1 why: b\n1 verdict: B\nCase 3\n1 verdict: open'), '1A 2B 3open'); assert.equal(v('1 why: a\n1 verdict: test\n1 why: b\n1 verdict: code'), '1test 2code'); assert.equal(v('2 verdict: code\n1 verdict: test'), '2code 1test'); assert.equal(v('why: a\nverdict: A\nwhy: b\nverdict: B'), '1A 2B');
  assert.equal(v('Case 1\nverdict: A\nverdict: B'), '', 'two verdicts for one case are not trusted'); assert.equal(v('verdict: B\nCase 1\nverdict: A'), '');
});
test('two versions are compared on many calls, and open wording is no difference', async () => {
  const f = (b: string) => ({ 'src/a.js': `export const f = (x, n) => ${b};\n` });
  const d = await differ(f("x === 'fri' && n >= 2"), f("x === 'fri' && n > 2"), [['f', ['fri', 3]], ['f', ['mon', 2]]], 'r'); assert.deepEqual(d!.map((x) => [x.call, x.mine, x.other]), [['f("fri", 2)', 'true', 'false']]); // found by mixing the values of two calls
  assert.deepEqual(await differ(f("({ name: 'Enter your name' })"), f("({ name: 'Name is missing' })"), [['f', ['a', 1]]], 'r'), []); assert.equal((await differ(f("({ name: 'Enter your name' })"), f('({})'), [['f', ['a', 1]]], 'r'))!.length, 1);
  assert.equal((await differ(f('x.push(1) && 1'), f('1'), [['f', [[], 1]]], 'r'))!.length, 1); assert.deepEqual(await differ(f('Promise.resolve({ b: 1, a: undefined })'), f('({ b: 1 })'), [['f', ['a', 1]]], 'r'), []); assert.equal(await differ(f('1'), {}, [['f', []]], 'r'), undefined);
  assert.ok(spread(Array.from({ length: 60 }, (_, i) => ['f', [i, `${i}`]])).length <= 600); assert.equal(choose([1, 2, 3].map((n) => ({ call: `f(${n})`, mine: 'true', other: 'false' })), 2).length, 2);
});
test('a slip that no test sees is found by the second version and repaired', async () => {
  const code = (b: string) => `=== src/sum.js\nexport const sum = (a, b) => ${b};\n`, s = says(code('a > 5 ? 0 : a + b'), adds, `${code('a + b')}=== calls.json\n[["sum", [1, 2]], ["sum", [9, 1]]]`, '1 why: 9 and 1 is 10\n1 verdict: A\n2 why: 9 and 2 is 11\n2 verdict: A', code('a + b')), r = await runCode({ request: 'add', dir: folder(), ask: s.ask, twin: true });
  assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 2); assert.match(r.rounds[0].problems.join(), /sum\(9, 1\) gives 0, but the request asks for 10\. 9 and 1 is 10/); assert.equal(s.seen.length, 5); assert.doesNotMatch(JSON.stringify(s.seen[2]), /a > 5/);
  const q = says(code('a + b'), adds, `${code('a > 5 ? 0 : a + b')}=== calls.json\n[["sum", [9, 1]]]`, '1 verdict: B'), k = await runCode({ request: 'add', dir: folder(), ask: q.ask, twin: true }); assert.equal(k.status, 'passed'); assert.equal(k.rounds.length, 1); // the second version was wrong, so nothing changes
});

test('one broken call does not throw away the others, and nonsense values are left out', () => {
  assert.deepEqual(readCalls('[["f", [{"a": ["1"]}, "x]"]],\n ["f", [undefined, "y"]],\n ["f", [{"a": []}, "z"]]]'), [['f', [{ a: ['1'] }, 'x]']], ['f', [{ a: [] }, 'z']]]); assert.deepEqual(readCalls('sorry'), []);
  assert.deepEqual(sensible([['f', ['a']], ['f', ['b']], ['f', [null]], ['f', [3]]]), [['f', ['a']], ['f', ['b']]]);
});
test('it is said when no second version could be compared', async () => { const r = await runCode({ request: 'add', dir: folder(), ask: says(sum('a + b'), adds, 'sorry').ask, twin: true }); assert.equal(r.status, 'passed'); assert.equal(r.report?.alone, true); });

test('an answer may hold only the lines that change', async () => {
  const base = { 'a.js': 'function f() {\n  one();\n  two();\n  one();\n}\n' }, e = (was: string, now: string) => applyEdits({ 'a.js': `<<<<<<< SEARCH\n${was}\n=======\n${now}\n>>>>>>> REPLACE\n` }, base);
  assert.equal(e('  two();', '  three();\n  four();').files['a.js'], 'function f() {\n  one();\n  three();\n  four();\n  one();\n}\n'); assert.equal(e('two();', 'three();').files['a.js'], 'function f() {\n  one();\n  three();\n  one();\n}\n', 'spaces in front are kept');
  assert.equal(e('  two();\n', '').files['a.js'], 'function f() {\n  one();\n  one();\n}\n'); assert.match(e('  one();', 'x').problems[0], /2 times/); assert.match(e('nope', 'x').problems[0], /not in the file/); assert.match(applyEdits({ 'b.js': '<<<<<<< SEARCH\na\n=======\nb\n>>>>>>> REPLACE' }, base).problems[0], /new file/); assert.match(applyEdits({ 'a.js': '<<<<<<< SEARCH\na' }, base).problems[0], /needs <<</);
  assert.deepEqual(applyEdits({ 'a.js': 'whole\n' }, base).files, { 'a.js': 'whole\n' }); assert.equal(applyEdits({ 'a.js': '<<<<<<< SEARCH\n  two();\n=======\n  $& $1;\n>>>>>>> REPLACE\n<<<<<<< SEARCH\n}\n=======\n}\n// end\n>>>>>>> REPLACE\n' }, base).files['a.js'], 'function f() {\n  one();\n  $& $1;\n  one();\n}\n// end\n');
  const s = says(sum('a - b'), adds, '1 verdict: code', '=== src/sum.js\n<<<<<<< SEARCH\nnot there\n=======\nx\n>>>>>>> REPLACE', '=== src/sum.js\n<<<<<<< SEARCH\nexport const sum = (a, b) => a - b;\n=======\nexport const sum = (a, b) => a + b;\n>>>>>>> REPLACE'), r = await runCode({ request: 'add', dir: folder(), ask: s.ask });
  assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 2); assert.match(s.seen[4].at(-1).content, /not in the file/); // asked again at once, no round is lost
  assert.equal(r.files['src/sum.js'], 'export const sum = (a, b) => a + b;\n');
});

test('the second version takes over when it passes what the first one fails, and later repairs start from it', async () => {
  const two = (a: string, b: string) => `=== src/sum.js\nexport const sum = (a, b) => ${a};\nexport const inc = (a) => ${b};\n`, tests = `=== test/request.test.js\n${T}import { inc, sum } from '../src/sum.js';\ntest('adds', () => assert.equal(sum(1, 2), 3));\ntest('one more', () => assert.equal(inc(1), 2));\n`, calls = '=== calls.json\n[["sum", [1, 2]]]';
  const s = says(two('a - b', 'a + 1'), tests, '1 why: 3\n1 verdict: code', two('a + b', 'a + 1') + calls, '1 verdict: B'), r = await runCode({ request: 'add', dir: folder(), ask: s.ask, twin: true }); assert.equal(r.status, 'passed', JSON.stringify(r.rounds.map((x) => [x.result, x.problems]))); assert.equal(r.rounds.length, 1); assert.match(r.files['src/sum.js'], /a \+ b/);
  const q = says(two('a - b', 'a'), tests, '1 verdict: code\n2 verdict: code', two('a + b', 'a + 2') + calls, '=== src/sum.js\n<<<<<<< SEARCH\nexport const inc = (a) => a + 2;\n=======\nexport const inc = (a) => a + 1;\n>>>>>>> REPLACE', '1 verdict: open'), k = await runCode({ request: 'add', dir: folder(), ask: q.ask, twin: true }); assert.equal(k.status, 'passed', JSON.stringify(k.rounds.map((x) => [x.result, x.problems]))); assert.equal(k.rounds.length, 2); assert.equal(k.files['src/sum.js'], 'export const sum = (a, b) => a + b;\nexport const inc = (a) => a + 1;\n');
});
test('when both versions disagree with a test Cod asks, and a worse second version is not taken', async () => {
  const wrong = adds.replace('3)', '4)') + "\ntest('zero', () => { assert.equal(sum(1, 0), 1); });", calls = '=== calls.json\n[["sum", [1, 2]]]', r = await runCode({ request: 'add', dir: folder(), ask: says(sum('a + b'), wrong, '1 verdict: code', sum('b + a') + calls).ask, twin: true });
  assert.equal(r.status, 'unsure'); assert.equal(r.rounds.length, 1); assert.equal(r.questions.length, 1); assert.match(r.questions[0].text, /^sum\(1, 2\): should this give 4 or 3\?/); assert.deepEqual(r.report!.aside, []); assert.match(r.files['src/sum.js'], /a \+ b/); assert.match(r.files['test/request.test.js'], /test\.skip\('adds'/);
  const kept = settle(r.files, r.questions[0], 'code'), e = folder(); put(e, kept); const t = await runTests(e, ['test/request.test.js', 'test/settled.test.js']); assert.equal(t.failed.length, 0); assert.equal(t.passed, 2); put(e, { 'src/sum.js': 'export const sum = (a, b) => a - b;' }); assert.ok((await runTests(e, ['test/settled.test.js'])).failed.length, 'the answer guards the code');
  const start = earlier(settle(r.files, r.questions[0], 'test')); assert.ok(!start['test/request.test.js']); const again = says(sum('a + b'), adds.replace('adds', 'more').replace('sum(1, 2), 3', 'sum(1, 0), 1'), sum('b ? 4 : a')), z = await runCode({ request: 'sum(1, 2) must give 4', dir: folder(), start, ask: again.ask }); assert.equal(z.status, 'passed'); assert.equal(z.rounds.length, 2, 'the settled test cannot be set aside'); assert.match(z.rounds[0].problems[0], /"settled 1: sum\(1, 2\)" failed/); assert.match(z.files['test/earlier-1.test.js'], /test\.skip\('adds'/, 'only the point that was asked is locked');
  const d = folder(), k = await runCode({ request: 'add', dir: d, maxRounds: 1, ask: says(sum('a - b'), adds, '1 verdict: code', sum('nothere') + '=== src/more.js\nexport const x = 1;\n' + calls).ask, twin: true }); assert.equal(k.status, 'best-effort'); assert.match(k.files['src/sum.js'], /a - b/); assert.ok(!existsSync(join(d, 'src/more.js')));
});

test('a failing call is followed to the line its answer comes from', async () => {
  const f = { 'src/a.js': "import { low } from './b.js';\nexport function open(list, day) {\n  const e = list[day];\n  // return early\n  if (!e) return false;\n  const all = [1].map((x) => { return x; });\n  for (const x of all) { if (low(day) === 'sun') { return 'late'; } }\n  return e;\n}\n", 'src/b.js': 'export const low = (s) => s.toLowerCase();\n', 'test/request.test.js': `${T}import { open } from '../src/a.js';\ntest('works (a+b)', () => { assert.equal(open({ mon: 1 }, 'mon'), 1); assert.equal(open({ mon: 1 }, 'tue'), 1); });\n` };
  assert.deepEqual(await lastCall(f, 'test/request.test.js', 'works (a+b)'), ['open', [{ mon: 1 }, 'tue']]);
  assert.match(await follow(f, ['open', [{ mon: 1 }, 'tue']]), /line 5: if \(!e\) return false;$/); assert.match(await follow(f, ['open', [{ sun: 1 }, 'sun']]), /line 7:/); assert.match(await follow(f, ['open', [{ mon: 1 }, 'mon']]), /line 8: return e;$/);
  assert.equal(await follow(f, ['open', [null, 'x']]), '', 'an error says its own line'); assert.equal(await follow(f, ['none', []]), '');
  const s = says("=== src/sum.js\nexport const sum = (a, b) => {\n  if (b > 1) return 0;\n  return a + b;\n};\n", adds, '1 verdict: code', sum('a + b')), r = await runCode({ request: 'add', dir: folder(), ask: s.ask }); assert.equal(r.status, 'passed'); assert.match(s.seen[3].at(-1).content, /comes from src\/sum\.js line 2: if \(b > 1\) return 0;/);
});

test('talk and fences after the code are no part of a file', () => {
  const js = 'export const a = 1;', f = (t: string, p = 'src/a.js') => parse(`=== ${p}\n${t}`).files[p];
  assert.equal(f(`${js}\n\`\`\`\n\nThe function gives 1:\n1. **one**`), `${js}\n`); assert.equal(f(`${js}\n\`\`\``), `${js}\n`); assert.equal(f(`\`\`\`js\n${js}`), `${js}\n`); assert.equal(f(`\`\`\`js\n${js}\n\`\`\`\nDone.`), `${js}\n`);
  const two = 'export const t = `\n```\ncode\n```\n`;'; assert.equal(f(two), `${two}\n`); assert.equal(f('Text\n```\ncode', 'README.md'), 'Text\n```\ncode\n');
});
test('tests with a typing mistake are written again before the code is judged by them', async () => {
  const s = says(sum('a + b'), `${adds}\n});`, adds), r = await runCode({ request: 'add', dir: folder(), ask: s.ask }); assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 1); assert.match(s.seen[2].at(-1).content, /typing mistake/);
});
test('a question is judged twice with the sides swapped, and only asked when that does not settle it', async () => {
  const wrong = adds.replace('3)', '4)') + "\ntest('zero', () => { assert.equal(sum(1, 0), 1); });", go = (...v: string[]) => runCode({ request: 'add', dir: folder(), ask: says(sum('a + b'), wrong, '1 verdict: code', `${sum('b + a')}=== calls.json\n[["sum", [1, 2]]]`, sum('b + a'), ...v).ask, twin: true });
  const a = await go('1 why: 1 + 2 is 3\n1 verdict: B', '1 why: 1 + 2 is 3\n1 verdict: A'); assert.equal(a.status, 'passed'); assert.deepEqual(a.questions, []); assert.match(a.report!.aside![0], /adds: 1 \+ 2 is 3/);
  const b = await go('1 verdict: A', '1 verdict: A'); assert.equal(b.status, 'unsure', 'always the first side is no judgement'); assert.doesNotMatch(b.questions[0].text, /Prose thinks/);
  const c = await go('1 why: x\n1 verdict: A', '1 why: x\n1 verdict: B'); assert.equal(c.status, 'unsure'); assert.match(c.questions[0].text, /Prose thinks 4 is right/);
});
test('the file the request names must really export the name', () => {
  assert.deepEqual(promised('src/page.js exports each(bill, tip), and importing it must not fail'), [['src/page.js', 'each']]); assert.deepEqual(promised('Write src/slug.js with a function slug(text) for titles. Then add credit(invoice) to src/invoice.js.'), [['src/slug.js', 'slug'], ['src/invoice.js', 'credit']]); assert.deepEqual(promised('Build a page. src/page.js is loaded as a module.'), []);
});
test('an answer without a promised export goes back, and passing it on is enough', async () => {
  const s = says(sum('a + b'), sum('a + b') + "=== src/main.js\nexport { sum } from './sum.js';\n", adds), r = await runCode({ request: 'src/main.js exports sum(a, b)', dir: folder(), start: { 'src/main.js': 'export const x = 1;\n' }, ask: s.ask });
  assert.match(r.rounds[0].problems[0], /src\/main\.js must export sum/); assert.equal(r.status, 'passed');
});
test('step names written in words are understood, and one bad check does not spoil the others', () => {
  const v = readVisits('[{"name":"a","do":[["see text","Hi"],["hide text","No"],["count css-selector","li",2],["not_sent"]]}]'); assert.deepEqual(v.problems, []); assert.deepEqual(v.visits[0].do.map((s) => s[0]), ['see', 'hide', 'count', 'not sent']);
  const w = readVisits('[{"name":"a","do":[["see","Hi"]]},{"name":"b","do":[["dance"]]}]'); assert.equal(w.problems.length, 1); assert.equal(w.visits.length, 0); assert.deepEqual(w.good!.map((x) => x.name), ['a']);
});
test('new tests join a file without importing a name twice', async () => {
  const t = addTests("import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { a } from '../src/a.js';\ntest('one', () => {});\n", "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { a, b } from '../src/a.js';\ntest('two', () => { assert.ok(b(a)); });\n");
  assert.deepEqual(await typos({ 'test/x.test.js': t }), []); assert.match(t, /import \{ b \} from/); assert.equal(t.match(/node:assert/g)!.length, 1);
});
test('a rule whose test was wrong is tested again, and the slip behind it is found', async () => {
  const twice = adds.replace("test('adds'", "test('fine', () => { assert.equal(sum(0, 0), 0); });\ntest('adds'").replace('sum(1, 2), 3', 'sum(1, 2), 4'), right = adds.replace("'adds'", "'really adds'").replace('sum(1, 2), 3', 'sum(2, 2), 4');
  const s = says(sum('a === 1 ? 3 : 0'), twice, '1 why: 1 and 2 is 3\n1 verdict: test', right, '1 why: 2 and 2 is 4\n1 verdict: code', sum('a + b')), r = await runCode({ request: 'add', dir: folder(), ask: s.ask });
  assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 2); assert.match(r.rounds[0].problems[0], /really adds/); assert.equal(r.report!.tested!.passed, 2); assert.equal(r.report!.aside!.length, 1); assert.match(r.reason, /^2 check\(s\) passed, 1 set aside/);
});
test('a forgotten bracket in a test comes back without the model', async () => {
  const h = "import test from 'node:test';\nimport assert from 'node:assert/strict';\n", a = "test('a', () => { for (const x of [1]) assert.equal(x, 1); });\n", b = "test('b', () => { assert.equal(1, 1);\n";
  const m = mendTests(h + b + a); assert.deepEqual(await typos({ 'x.test.js': m }), []); assert.match(m, /test\('b'/); assert.equal(mendTests(h + a), h + a); const bad = "test('c', () => { const = ; });\n"; assert.ok(!mendTests(h + a + a.replace("'a'", "'d'") + bad).includes("'c'")); assert.ok(mendTests(h + a + bad).includes("'c'"));
});
test('a file that must export something has to load without a page', async () => {
  const s = says("=== src/page.js\nexport const sum = (a, b) => a + b;\ndocument.title = 'x';\n", adds.replace('../src/sum.js', '../src/page.js'), "=== src/page.js\nexport const sum = (a, b) => a + b;\nif (typeof document !== 'undefined') document.title = 'x';\n"), r = await runCode({ request: 'src/page.js exports sum(a, b)', dir: folder(), ask: s.ask });
  assert.ok(r.rounds[0].problems.some((p) => /src\/page\.js cannot be imported in Node: .*document is not defined.*typeof document/.test(p)), r.rounds[0].problems.join('\n')); assert.equal(r.status, 'passed');
});
test('a check that goes on where the one before stopped is understood for own tests only, and the state of a button can be read', { skip: !hasChrome() }, async () => {
  const f = { 'index.html': '<!doctype html><html lang="en"><head><title>x</title></head><body><button id="a" type="button">One</button><script>const b = (id, t, f) => { const e = document.createElement("button"); e.type = "button"; e.textContent = t; e.onclick = f; document.body.append(e); }; a.onclick = () => { a.setAttribute("aria-pressed", "true"); if (!document.querySelector("button + script + button")) b("b", "Two", () => document.body.append("done")); };</script></body></html>', 'test/page.json': '[{"name":"first","do":[["press","One"],["value","One","true"],["see","Two"]]},{"name":"second","do":[["press","Two"],["see","done"]]}]' }, d = folder(); put(d, f);
  assert.deepEqual((await visit(d, f, true)).problems, []); assert.match((await visit(d, f)).problems.join(), /"second" failed: the button "Two" is not on the page/);
  const g = { ...f, 'test/page.json': '[{"name":"x","do":[["press","One"],["see","done"]]}]' }; assert.match((await visit(d, g, true)).problems.join(), /"done" is not visible .*The page shows: "One ?Two"\. Buttons: One, Two/); assert.doesNotMatch((await visit(d, g)).problems.join(), /The page shows/);
});

test('the example of the guide never lands in a project', async () => {
  const s = says(sum('a + b') + '=== src/price.js\n<<<<<<< SEARCH\nexport const withTax = (cents) => Math.round(cents * 1.2);\n=======\nexport const withTax = (cents) => Math.round(cents * 1.25);\n>>>>>>> REPLACE\n', adds), r = await runCode({ request: 'add', dir: folder(), ask: s.ask });
  assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 1); assert.equal(r.files['src/price.js'], undefined);
});
test('a repair sees the test that failed, and the same code again means a new start without it', async () => {
  const s = says(sum('a - b'), adds, '1 verdict: code', sum('a  -  b'), sum('a + b')), r = await runCode({ request: 'add', dir: folder(), ask: s.ask });
  assert.equal(r.status, 'passed'); assert.match(s.seen[3].at(-1).content, /assert\.equal\(sum\(1, 2\), 3\)/); assert.equal(s.seen[4].length, 2); assert.match(s.seen[4][1].content, /An earlier try failed[\s\S]*adds/); assert.doesNotMatch(s.seen[4][1].content, /a - b/);
});
test('when nothing passes, the earliest of the best versions stays', async () => {
  const two = `${adds}\ntest('two', () => { assert.equal(sum(2, 2), 5); });\ntest('three', () => { assert.equal(sum(3, 0), 3); });`, s = says(sum('a + b'), two, '1 verdict: code', sum('a + b + (b === 2 ? 1 : 0)'), '1 verdict: code\n2 verdict: code', sum('a * 9'), '1 verdict: code\n2 verdict: code\n3 verdict: code'), r = await runCode({ request: 'add', dir: folder(), maxRounds: 3, ask: s.ask });
  assert.equal(r.status, 'best-effort'); assert.equal(r.files['src/sum.js'], 'export const sum = (a, b) => a + b;\n');
});
test('a test the second version passes is not set aside', async () => {
  const calls = '=== calls.json\n[["sum", [1, 2]]]', r = await runCode({ request: 'add', dir: folder(), ask: says(sum('a - b'), adds, '1 why: no\n1 verdict: test', sum('a + b') + calls, '1 verdict: open').ask, twin: true });
  assert.equal(r.status, 'passed'); assert.deepEqual(r.report?.aside, []); assert.match(r.files['src/sum.js'], /a \+ b/);
});
test('code that remembers is compared with stories', async () => {
  const box = (off: string) => ({ 'src/box.js': `export function createBox(now) {\n  const all = [];\n  return {\n    add(x) { all.push(x); return all.length; },\n    drop(x) { ${off} },\n    list: () => [...all],\n  };\n}\n` }), good = box('const i = all.indexOf(x); if (i >= 0) all.splice(i, 1);'), bad = box('all.splice(all.indexOf(x), 1);');
  assert.ok(stateful(good)); assert.ok(stateful({ 'a.js': 'export class A {}' })); assert.ok(stateful({ 'a.js': 'export const make = () => ({ go: () => 1 });' }));
  assert.ok(!stateful({ 'a.js': 'export function f(l) {\n  if (!l) return { a: 1, b: [2] };\n  return l.map((x) => x + 1);\n}' })); assert.ok(!stateful({ 'a.js': 'export const g = (r) => { return { items: r, page: 1 }; };\nconst h = (x) => { if (x) { return 1; } };' }));
  const stories = "export const stories = { 'a stranger': ({ createBox }) => { const b = createBox(), s = []; s.push(b.add('a')); b.drop('z'); s.push(b.list()); return s; }, 'fine': ({ createBox }) => [createBox().add(1), undefined], 'random': () => [Math.random()], 'never': () => new Promise(() => {}) };";
  const d = await differStories(bad, good, stories); assert.equal(d?.length, 1); assert.equal(d![0].mine, '[1,[]]'); assert.equal(d![0].other, '[1,["a"]]'); assert.match(d![0].call, /^"a stranger": /); assert.equal(await differStories(bad, good, 'nonsense('), undefined);
  const write = (f: Record<string, string>) => Object.entries(f).map(([n, t]) => `=== ${n}\n${t}`).join(''), tests = `=== test/request.test.js\n${T}import { createBox } from '../src/box.js';\ntest('adds', () => { assert.equal(createBox().add(1), 1); });`;
  const s = says(write(bad), tests, `${write(good)}=== stories.js\n${stories}`, '1 why: a stranger removes nothing\n1 verdict: B', write(good)), r = await runCode({ request: 'a box', dir: folder(), ask: s.ask, twin: true }); assert.equal(r.status, 'passed'); assert.equal(r.rounds.length, 2); assert.match(r.rounds[0].problems[0], /a stranger/);
});

test('when something stays open, three separate versions vote about the tests and the code', async () => {
  const calls = '=== calls.json\n[["sum", [1, 2]], ["sum", [2, 2]]]', wrong = `${adds.replace('3)', '4)')}\ntest('two', () => { assert.equal(sum(2, 2), 4); });`; // the first test is wrong, and the referee does not see it
  const s = says(sum('a + b'), wrong, '1 why: x\n1 verdict: code', sum('b + a - 0 * a + (a === 9 ? 1 : 0)').replace('b + a', 'a + b + (a === 1 ? 5 : 0)') + calls, sum('a * 9'), '1 verdict: code\n2 verdict: code', sum('b + a')), d = folder(), r = await runCode({ request: 'add', dir: d, maxRounds: 2, ask: s.ask, twin: true });
  assert.match(r.files['src/sum.js'], /=> (a \+ b|b \+ a);/); assert.match(readFileSync(join(d, 'src/sum.js'), 'utf8'), /=> (a \+ b|b \+ a);/);
});

test('a broken version has no vote', async () => {
  const two = `${adds.replace('3)', '4)')}\ntest('two', () => { assert.equal(sum(2, 2), 4); });`, r = await runCode({ request: 'add', dir: folder(), maxRounds: 1, ask: says(sum('a + b'), two, '1 verdict: code', sum('nothere') + '=== calls.json\n[["sum", [1, 2]]]', sum('gone')).ask, twin: true });
  assert.equal(r.status, 'best-effort'); assert.match(r.files['src/sum.js'], /=> a \+ b;/);
});

test('entries of lists are mixed, so that a slip with two special ones shows', async () => {
  const order = (tie: string) => ({ 'src/rank.js': `export const rank = (l) => [...l].sort((a, b) => (a.s == null && b.s == null ? ${tie} : a.s == null ? 1 : b.s == null ? -1 : a.s - b.s)).map((x) => x.n);\n` }), calls: any = [['rank', [[{ n: 'Al' }, { n: 'Bo', s: 3 }]]], ['rank', [[{ n: 'Cy' }, { n: 'Di', s: 1 }]]]];
  const d = await differ(order('0'), order('a.n < b.n ? -1 : 1'), calls, 'rank'); assert.ok(d!.length > 0); assert.deepEqual(spread(calls), spread(calls));
});
test('answers come piece by piece, a loop is stopped, and a plain answer still works', async () => {
  const { createServer } = await import('node:http'), { chat, loops } = await import('../src/models/openai.ts'); let how = 'ok', closed = false;
  const s = createServer((q, r) => { q.resume(); if (how === 'plain') { r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content: 'whole' }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 1 } })); return; }
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const say = (o: object) => r.write(`data: ${JSON.stringify(o)}\n\n`), bit = (c: string) => say({ choices: [{ delta: { content: c } }] });
    if (how === 'loop') { const t = setInterval(() => bit('the same long line of words that never stops, again and again. '.repeat(6)), 2); r.on('close', () => { closed = true; clearInterval(t); }); return; }
    bit('gr'); const raw = Buffer.from('data: {"choices":[{"delta":{"content":"ü"}}]}\n\n'); r.write(raw.subarray(0, 40)); setTimeout(() => { r.write(raw.subarray(40)); bit('n'); if (how === 'ok') { say({ choices: [{ delta: {}, finish_reason: 'stop' }] }); say({ choices: [], usage: { prompt_tokens: 5, completion_tokens: 3 } }); r.write('data: [DONE]\n\n'); } r.end(); }, 20); });
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); const config = { baseUrl: `http://127.0.0.1:${(s.address() as any).port}/v1`, model: 'x' }, go = () => chat([{ role: 'user', content: 'hi' }], { config });
  try { const a = await go(); assert.equal(a.text, 'grün'); assert.deepEqual([a.inputTokens, a.outputTokens], [5, 3]); how = 'plain'; assert.equal((await go()).text, 'whole'); how = 'broken'; await assert.rejects(go(), /broke off/); how = 'loop'; await assert.rejects(go(), /repeated itself/); await new Promise((ok) => setTimeout(ok, 50)); assert.ok(closed, 'the server is told to stop'); } finally { s.closeAllConnections(); s.close(); }
  assert.ok(!loops("  { text: 'a', price: 10, qty: 1, rate: 20 },\n".split('').map((c, i) => c + (i % 9)).join('').repeat(3)));
});

test('when the request answers an open point against the code, Cod repairs it and does not ask', async () => {
  const t = adds + "\ntest('zero', () => { assert.equal(sum(1, 0), 1); });", bad = sum('b ? a - b : a'), go = (last: string) => runCode({ request: 'add', dir: folder(), ask: says(bad, t, '1 verdict: code', `${bad}=== calls.json\n[["sum", [1, 2]]]`, bad, '1 why: 1 + 2 is 3\n1 verdict: A', '1 why: 1 + 2 is 3\n1 verdict: B', last).ask, twin: true });
  const a = await go(sum('a + b')); assert.equal(a.status, 'passed'); assert.deepEqual(a.questions, []); assert.match(a.files['src/sum.js'], /a \+ b/); assert.doesNotMatch(a.files['test/request.test.js'], /skip/);
  const b = await go(sum('3')); assert.equal(b.status, 'unsure', 'a repair that breaks another test is not taken'); assert.match(b.questions[0].text, /Prose thinks 3 is right/); assert.match(b.files['src/sum.js'], /a - b/);
});

test('an arrow key on a fresh page starts at the chosen tab, for own tests only', { skip: !hasChrome() }, async () => {
  const d = folder(), tab = (id: string, name: string, on: boolean) => `<button type="button" role="tab" id="${id}" aria-selected="${on}" tabindex="${on ? 0 : -1}">${name}</button>`, files: Record<string, string> = { 'index.html': `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>T</title></head><body><h1>T</h1><div role="tablist" aria-label="T">${tab('a', 'One', true)}${tab('b', 'Two', false)}</div><script type="module" src="p.js"></script></body></html>`, 'p.js': `const t = [...document.querySelectorAll('[role=tab]')]; const go = (i) => t.forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; if (k === i) b.focus(); });\nt.forEach((b, i) => { b.addEventListener('click', () => go(i)); b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') go((i + 1) % 2); }); });\n`, 'test/page.json': JSON.stringify([{ name: 'arrow', do: [['key', 'ArrowRight'], ['focus', 'Two'], ['value', '#b', 'Two'], ['value', '#b', 'true']] }]) }; put(d, files);
  assert.deepEqual((await visit(d, files, true)).problems, []); assert.match((await visit(d, files)).problems.join(), /the focus is on/);
});

test('a word inside a longer word, or the name of a hidden button, does not count as visible in own tests', { skip: !hasChrome() }, async () => {
  const d = folder(), page = (body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>T</title></head><body>${body}</body></html>`, step = (w: string) => JSON.stringify([{ name: 'gone', do: [['hide', w]] }]);
  const run = async (body: string, w: string, own = true) => { const f = { 'index.html': page(body), 'test/page.json': step(w) }; put(d, f); return (await visit(d, f, own)).problems.join(); };
  assert.equal(await run('<h1>Class Booking</h1>', 'Book'), ''); assert.match(await run('<h1>Class Booking</h1>', 'Book', false), /still visible/);
  assert.equal(await run('<h1>Book a class</h1><button type="button" hidden>Book</button>', 'Book'), ''); assert.match(await run('<h1>Book a class</h1>', 'Book'), /still visible/);
});
test('counted things get the card about whole numbers', async () => {
  const { knowHow } = await import('../packs/code/know.ts'); assert.match(knowHow("a number field 'People' which takes 1 to 6", {}), /Number\.isInteger/); assert.doesNotMatch(knowHow('make a slug from a title', {}), /Number\.isInteger/);
});

test('a css selector without quotation marks still counts, and a broken one is not found', { skip: !hasChrome() }, async () => {
  const d = folder(), go = async (w: string, n: number) => { const f = { 'index.html': '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>T</title><link rel="stylesheet" href="styles.css"></head><body><h1>T</h1></body></html>', 'styles.css': 'h1 { color: #222; }', 'test/page.json': JSON.stringify([{ name: 'style', do: [['count', w, n]] }]) }; put(d, f); return (await visit(d, f, true)).problems.join(); };
  assert.equal(await go('link[rel=stylesheet][href=styles.css]', 1), ''); assert.equal(await go('link[href="styles.css"]', 1), ''); assert.match(await go('link[[', 1), /-1/);
});

test('a repair with only the changed function keeps the rest of the file', async () => {
  const old = "import { net } from './sums.js';\n\n// three digits\nexport const number = (n) => {\n  return String(n);\n};\n\nexport function credit(i) {\n  const l = [];\n\n  return l;\n}\n", part = "export function credit(i) {\n  return -i;\n}\n", r = rejoin(old, part);
  assert.match(r, /import \{ net \}/); assert.match(r, /\/\/ three digits\nexport const number = \(n\) => \{\n  return String\(n\);\n\};/); assert.match(r, /return -i/); assert.doesNotMatch(r, /const l = \[\]/); assert.equal(r.match(/function credit/g)!.length, 1);
  assert.equal(rejoin(old, old.replace('return l', 'return i')), old.replace('return l', 'return i')); assert.equal(rejoin(old, 'const number = 1, credit = 2;\nexport { number, credit };\n'), 'const number = 1, credit = 2;\nexport { number, credit };\n');
  const two = "=== src/sum.js\nexport const one = () => 1;\nexport const sum = (a, b) => a - b;\n", s = says(two, adds.replace('{ sum }', '{ sum, one }') + "\ntest('one', () => { assert.equal(one(), 1); });", '1 verdict: code', sum('a + b')), k = await runCode({ request: 'add', dir: folder(), ask: s.ask }); assert.equal(k.status, 'passed'); assert.equal(k.rounds.length, 2); assert.match(k.files['src/sum.js'], /one = /);
});

test('a verdict says in words who is wrong, and a test is judged without what the code gave', async () => {
  assert.deepEqual([...verdicts('Test 1\nwhy: a\nverdict: test is right\nTest 2\nverdict: test is wrong\nTest 3\nverdict: the code is wrong')].map(([n, d]) => [n, d.who]), [[1, 'code'], [2, 'test'], [3, 'code']]);
  const s = says(sum('a - b'), adds, '1 why: 1 and 2 is 3\n1 verdict: test is right', sum('a + b')), r = await runCode({ request: 'add', dir: folder(), ask: s.ask }), asked = String(s.seen[2].at(-1).content); assert.equal(r.status, 'passed'); assert.match(asked, /assert\.equal\(sum/); assert.doesNotMatch(asked, /failed|got -1/);
});

test('a lookup by any name starts empty, and an object that is handed out stays as it is', () => {
  const t = (c: string) => neat({ 'src/a.js': c }).files['src/a.js'];
  assert.match(t('export function make() {\n  const all = {};\n  return { on(name, f) { (all[name] ??= []).push(f); } };\n}\n'), /const all = Object\.create\(null\);/);
  for (const c of ['export const count = (l) => {\n  const all = {};\n  for (const x of l) all[x] = 1;\n  return all;\n};\n', 'const o = {};\no.a = 1;\nexport const f = (k) => o[k];\n']) assert.equal(t(c), c);
});
test('the text of a list item is read as its text, not as its number', { skip: !hasChrome() }, async () => {
  const d = folder(), go = async (want: string, own: boolean) => { const f = { 'index.html': '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>T</title></head><body><h1>T</h1><ul id="n"><li><span>second</span> <em>Edit</em></li></ul></body></html>', 'test/page.json': JSON.stringify([{ name: 'li', do: [['value', '#n li:first-child', want]] }]) }; put(d, f); return (await visit(d, f, own)).problems.join(); };
  assert.equal(await go('second', true), ''); assert.match(await go('sec', true), /holds "second Edit"/); assert.match(await go('second', false), /holds "second Edit"/);
});

test('each case of a list is a test of its own, so one wrong value does not cost the right ones', async () => {
  const { oneByOne, entries } = await import('../packs/code/rows.ts');
  assert.deepEqual(entries("[[1, 'a, ]'], [f(2, 3), \"b\"], ]"), ["[1, 'a, ]']", '[f(2, 3), "b"]']); assert.equal(entries('[1, 2 // x\n]'), undefined);
  const list = "test('adds', () => { for (const [a, b, want] of [[1, 2, 3], [2, 2, 5]]) assert.equal(sum(a, b), want); });\n", out = oneByOne(T + "import { sum } from '../src/sum.js';\n" + list + "test('other', () => { assert.equal(sum(0, 0), 0); });\n");
  assert.deepEqual([...out.matchAll(/test\('([^']+)'/g)].map((m) => m[1]), ['adds: [1, 2, 3]', 'adds: [2, 2, 5]', 'other']);
  for (const same of ["test('two', () => { for (const a of [1, 2]) assert.ok(a); assert.ok(true); });\n", "test('one', () => { for (const a of [1]) assert.ok(a); });\n", "test('var', () => { for (const a of list) assert.ok(a); });\n"]) assert.equal(oneByOne(same), same);
  const s = says(sum('a - b'), `=== test/request.test.js\n${T}import { sum } from '../src/sum.js';\n${list}`, '1 verdict: test is right\n2 why: 2 and 2 is 4\n2 verdict: test is wrong', sum('a + b')), r = await runCode({ request: 'add', dir: folder(), ask: s.ask }); assert.equal(r.status, 'passed'); assert.match(r.files['src/sum.js'], /a \+ b/, 'the right case still finds the fault'); assert.equal(r.report!.aside!.length, 1);
});

test('an older version with an answer already found wrong does not come back in the vote', async () => {
  const tests = adds + "\ntest('big', () => { assert.equal(sum(9, 1), 0); });", calls = '=== calls.json\n[["sum", [9, 1]]]'; let compared = 0, wrote = 0;
  const ask = async (m: any[]) => { const sys = String(m[0].content), user = String(m.at(-1).content), out = (text: string) => ({ text, inputTokens: 0, outputTokens: 0, seconds: 0 }) as any;
    if (/calls\.json/.test(sys)) return out(sum('b + a') + calls);
    if (/\n +A gives (.*)\n/.test(user)) { compared++; return out(`1 why: 9 and 1 is 10\n1 verdict: ${user.match(/\n +A gives (.*)\n/)![1] === '10' ? 'A' : 'B'}`); }
    if (/The tests:\n|The cases:\n/.test(user)) return out('1 verdict: code');
    if (/The names in the code:/.test(user)) return out(tests);
    return out(sum(wrote++ ? (wrote === 2 ? 'a + b' : 'a + b + 0') : 'a > 5 ? 0 : a + b')); };
  const r = await runCode({ request: 'add', dir: folder(), ask, twin: true }); assert.ok(compared, 'the comparison ran'); assert.doesNotMatch(r.files['src/sum.js'], /a > 5/, JSON.stringify([r.status, r.rounds.map((x) => [x.result, x.problems])])); assert.equal(r.rounds.at(-1)!.result, 'passed');
});
