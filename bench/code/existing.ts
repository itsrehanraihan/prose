// Twenty changes to projects that exist already, for the third Cod. Written before the third Cod had met the local model. `hidden` and `page` are never shown.
import type { Task } from './tasks.ts';
import { R, T, there } from './final.ts';
const html = (title: string, body: string) => `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width">\n  <title>${title}</title>\n  <link rel="stylesheet" href="styles.css">\n</head>\n<body>\n${body}\n  <script type="module" src="src/page.js"></script>\n</body>\n</html>\n`, css = { 'styles.css': 'body { font-family: sans-serif; margin: 24px; }\n[hidden] { display: none; }\n' };
export const tasks: Task[] = [
  { id: 'fix-recipe', request: `The recipe helper of this cooking site has two faults. 1: scale(recipe, people) changes the recipe it is given, so scaling twice gives wrong amounts. It must return a new recipe and leave the old one alone, also its ingredients. 2: show(amount) writes 0.5 as '0.5', but it must use fractions: a quarter is '1/4', a half '1/2' and three quarters '3/4', also after a whole number, such as '1 1/2'. Amounts are first rounded to the nearest quarter, half a quarter up. An amount above 0 that would become 0 is shown as '1/4', and 0 itself as '0'. Repair both in src/recipe.js. Then add shoppingList(recipes) to src/list.js. It adds up the ingredients of several recipes. Ingredients with the same name and the same unit become one, capitals in the name do not matter and the first way of writing stays. The result is a list of { name, unit, amount }, in the order in which they first appear.`,
    start: { 'src/recipe.js': R`// recipe: { title, people, ingredients: [{ name, unit, amount }] }
export function scale(recipe, people) {
  for (const i of recipe.ingredients) i.amount = (i.amount / recipe.people) * people;
  recipe.people = people;
  return recipe;
}

export const show = (amount) => String(Math.round(amount * 4) / 4);
`, 'src/list.js': R`import { show } from './recipe.js';

export const lines = (recipe) => recipe.ingredients.map((i) => [show(i.amount), i.unit, i.name].filter(Boolean).join(' '));
` },
    hidden: T + R`import { scale, show } from '../src/recipe.js'; import { lines, shoppingList } from '../src/list.js';
const r = () => ({ title: 'Soup', people: 2, ingredients: [{ name: 'Milk', unit: 'l', amount: 0.5 }, { name: 'Onion', unit: '', amount: 1 }] });
test('scaling leaves the old one alone', () => { const a = r(), b = scale(a, 6); assert.deepEqual(a, r()); assert.equal(b.people, 6); assert.equal(b.title, 'Soup'); assert.deepEqual(b.ingredients.map((i) => i.amount), [1.5, 3]); assert.deepEqual(scale(a, 1).ingredients.map((i) => i.amount), [0.25, 0.5]); });
test('fractions', () => { for (const [n, t] of [[0.25, '1/4'], [0.5, '1/2'], [0.75, '3/4'], [1, '1'], [1.5, '1 1/2'], [12.75, '12 3/4'], [2, '2']]) assert.equal(show(n), t); });
test('rounding', () => { for (const [n, t] of [[0, '0'], [0.01, '1/4'], [0.1, '1/4'], [0.375, '1/2'], [0.9, '1'], [1.1, '1'], [1.125, '1 1/4'], [2.99, '3']]) assert.equal(show(n), t, String(n)); });
test('lines use fractions', () => assert.deepEqual(lines(r()), ['1/2 l Milk', '1 Onion']));
test('shopping list', () => { const a = r(), b = { title: 'Pie', people: 1, ingredients: [{ name: 'flour', unit: 'g', amount: 200 }, { name: 'milk', unit: 'l', amount: 1 }, { name: 'Milk', unit: 'cup', amount: 2 }] }; assert.deepEqual(shoppingList([a, b]), [{ name: 'Milk', unit: 'l', amount: 1.5 }, { name: 'Onion', unit: '', amount: 1 }, { name: 'flour', unit: 'g', amount: 200 }, { name: 'Milk', unit: 'cup', amount: 2 }]); assert.deepEqual(a, r()); assert.deepEqual(shoppingList([]), []); });`,
    answer: { 'src/recipe.js': R`export const scale = (recipe, people) => ({ ...recipe, people, ingredients: recipe.ingredients.map((i) => ({ ...i, amount: (i.amount / recipe.people) * people })) });
export function show(amount) { let q = Math.round(amount * 4); if (!q && amount > 0) q = 1; const whole = Math.floor(q / 4), part = ['', '1/4', '1/2', '3/4'][q % 4]; return [whole || !part ? whole : '', part].filter((x) => x !== '').join(' '); }
`, 'src/list.js': R`import { show } from './recipe.js';
export const lines = (recipe) => recipe.ingredients.map((i) => [show(i.amount), i.unit, i.name].filter(Boolean).join(' '));
export function shoppingList(recipes) { const m = new Map(); for (const i of recipes.flatMap((r) => r.ingredients)) { const k = i.name.toLowerCase() + '|' + i.unit, o = m.get(k); if (o) o.amount += i.amount; else m.set(k, { name: i.name, unit: i.unit, amount: i.amount }); } return [...m.values()]; }
` } },
  { id: 'fix-roles', request: `The access rules of this office app let the wrong people in. 1: can(user, action, doc) says yes to everybody for a document that has no owner. Without an owner only an admin may edit or delete it. 2: a user whose account is blocked can still read. A blocked user may do nothing at all, not even as admin. 3: an editor may delete documents of others, but an editor may only edit them. Everybody may do everything with their own documents. Everybody who is not blocked may read documents that are not private, and a private document can be read only by its owner and by admins. An unknown action is never allowed. Repair src/access.js. Then add src/list.js with visibleTo(user, docs), which returns the documents this user may read, newest first by their field changed, a date like '2026-05-01'. Documents of the same day keep their order.`,
    start: { 'src/access.js': R`// user: { id, role, blocked }, role is 'admin', 'editor' or 'viewer'. doc: { id, owner, private, changed }
export function can(user, action, doc) {
  if (user.role === 'admin') return true;
  if (!doc.owner || doc.owner === user.id) return true;
  if (action === 'read') return !doc.private;
  if (user.role === 'editor') return !doc.private;
  return false;
}
`, 'src/menu.js': R`import { can } from './access.js';

export const menu = (user, doc) => ['read', 'edit', 'delete'].filter((a) => can(user, a, doc));
` },
    hidden: T + R`import { can } from '../src/access.js'; import { menu } from '../src/menu.js'; import { visibleTo } from '../src/list.js';
const u = (id, role, blocked) => ({ id, role, ...(blocked ? { blocked } : {}) }), d = (owner, priv = false, more = {}) => ({ id: 1, owner, private: priv, changed: '2026-05-01', ...more });
test('no owner', () => { for (const role of ['viewer', 'editor']) assert.deepEqual(menu(u('a', role), d(undefined)), role === 'editor' ? ['read'] : ['read'], role); assert.deepEqual(menu(u('a', 'admin'), d(undefined)), ['read', 'edit', 'delete']); assert.deepEqual(menu(u('a', 'editor'), d(undefined, true)), []); assert.deepEqual(menu(u(undefined, 'viewer'), d(undefined)), ['read']); });
test('blocked', () => { for (const role of ['viewer', 'editor', 'admin']) { assert.deepEqual(menu(u('a', role, true), d('a')), []); assert.deepEqual(menu(u('a', role, true), d('b')), []); } });
test('editors', () => { assert.deepEqual(menu(u('a', 'editor'), d('b')), ['read', 'edit']); assert.deepEqual(menu(u('a', 'editor'), d('a')), ['read', 'edit', 'delete']); });
test('viewers and private', () => { assert.deepEqual(menu(u('a', 'viewer'), d('a', true)), ['read', 'edit', 'delete']); assert.deepEqual(menu(u('a', 'viewer'), d('b')), ['read']); assert.equal(can(u('a', 'viewer'), 'read', d('b', true)), false); assert.equal(can(u('a', 'editor'), 'read', d('b', true)), false); assert.equal(can(u('a', 'admin'), 'read', d('b', true)), true); });
test('unknown action', () => { for (const role of ['viewer', 'editor', 'admin']) assert.equal(can(u('a', role), 'print', d('a')), false, role); });
test('list', () => { const l = Object.freeze([d('b', false, { id: 1 }), d('b', true, { id: 2 }), d('a', true, { id: 3, changed: '2026-06-01' }), d('b', false, { id: 4, changed: '2025-12-31' }), d('c', false, { id: 5 })]); assert.deepEqual(visibleTo(u('a', 'viewer'), l).map((x) => x.id), [3, 1, 5, 4]); assert.deepEqual(visibleTo(u('a', 'viewer', true), l), []); });`,
    answer: { 'src/access.js': R`export function can(user, action, doc) { if (user.blocked || !['read', 'edit', 'delete'].includes(action)) return false; if (user.role === 'admin' || (doc.owner && doc.owner === user.id)) return true; if (doc.private) return false; return action === 'read' || (action === 'edit' && user.role === 'editor' && !!doc.owner); }
`, 'src/list.js': R`import { can } from './access.js';
export const visibleTo = (user, docs) => docs.filter((d) => can(user, 'read', d)).sort((a, b) => (a.changed < b.changed ? 1 : a.changed > b.changed ? -1 : 0));
` } },
  { id: 'fix-router', request: `The small router of this website finds the wrong pages. 1: match('/shop/', routes) finds nothing, but one slash at the end must not matter. 2: the route '/blog/new' is never reached when '/blog/:id' stands before it. A route with fixed words must win over one with a name in that place, wherever it stands in the list. The first place where two routes differ in this way decides. 3: values in the address stay encoded, so '/tag/caf%C3%A9' gives 'caf%C3%A9' and not 'café'. A value that cannot be decoded, such as '%E0', stays as it is. Everything from a question mark or a # on is no part of the path. Repair src/router.js. match returns { route, params } or null. Then add link(route, params) to the same file. It fills the names of a route and encodes the values, so link('/tag/:name', { name: 'a b/c' }) is '/tag/a%20b%2Fc'. A missing value throws an Error with the message 'Missing name', with the name in question.`,
    start: { 'src/router.js': R`// routes: ['/', '/shop', '/blog/:id']
export function match(path, routes) {
  for (const route of routes) {
    const a = route.split('/'), b = path.split('/');
    if (a.length !== b.length) continue;
    const params = {};
    if (a.every((part, i) => (part.startsWith(':') ? (params[part.slice(1)] = b[i]) : part === b[i]))) return { route, params };
  }
  return null;
}
`, 'src/title.js': R`import { match } from './router.js';

const titles = { '/': 'Home', '/shop': 'Shop', '/blog/:id': 'Post', '/blog/new': 'New post' };
export const title = (path) => titles[match(path, Object.keys(titles))?.route] ?? 'Not found';
` },
    hidden: T + R`import { link, match } from '../src/router.js'; import { title } from '../src/title.js';
test('slash at the end', () => { assert.deepEqual(match('/shop/', ['/shop']), { route: '/shop', params: {} }); assert.deepEqual(match('/', ['/']), { route: '/', params: {} }); assert.equal(match('/shop', ['/']), null); assert.equal(title('/blog/7/'), 'Post'); });
test('fixed words win', () => { const l = Object.freeze(['/blog/:id', '/blog/new', '/:a/edit', '/blog/:id/edit']); assert.equal(match('/blog/new', l).route, '/blog/new'); assert.deepEqual(match('/blog/7', l), { route: '/blog/:id', params: { id: '7' } }); assert.equal(match('/blog/edit', l).route, '/blog/:id'); assert.equal(title('/blog/new'), 'New post'); assert.equal(match('/a/b', ['/:x/b', '/a/:y']).route, '/a/:y'); });
test('values', () => { assert.deepEqual(match('/tag/caf%C3%A9', ['/tag/:name']).params, { name: 'café' }); assert.deepEqual(match('/tag/%E0', ['/tag/:name']).params, { name: '%E0' }); assert.deepEqual(match('/tag/a%2Fb', ['/tag/:name']).params, { name: 'a/b' }); });
test('question mark and hash', () => { assert.equal(match('/shop?page=2', ['/shop']).route, '/shop'); assert.equal(match('/shop/#top', ['/shop']).route, '/shop'); assert.deepEqual(match('/tag/x?y=/z', ['/tag/:name']).params, { name: 'x' }); });
test('nothing', () => { assert.equal(match('/nope', ['/', '/shop']), null); assert.equal(title('/a/b/c'), 'Not found'); });
test('link', () => { assert.equal(link('/tag/:name', { name: 'a b/c' }), '/tag/a%20b%2Fc'); assert.equal(link('/shop', {}), '/shop'); assert.equal(link('/u/:id/p/:n', { id: 7, n: 0 }), '/u/7/p/0'); assert.throws(() => link('/u/:id', {}), { message: 'Missing id' }); });`,
    answer: { 'src/router.js': R`const dec = (t) => { try { return decodeURIComponent(t); } catch { return t; } };
export function match(path, routes) { const b = path.replace(/[?#].*$/s, '').replace(/(.)\/$/, '$1').split('/'); let best = null; for (const route of routes) { const a = route.split('/'); if (a.length !== b.length || !a.every((p, i) => (p.startsWith(':') ? b[i] !== '' : p === b[i]))) continue; const key = a.map((p) => (p.startsWith(':') ? 1 : 0)).join(''); if (!best || key < best.key) best = { key, route, params: Object.fromEntries(a.flatMap((p, i) => (p.startsWith(':') ? [[p.slice(1), dec(b[i])]] : []))) }; } return best && { route: best.route, params: best.params }; }
export const link = (route, params) => route.split('/').map((p) => { if (!p.startsWith(':')) return p; const v = params?.[p.slice(1)]; if (v === undefined || v === null) throw new Error('Missing ' + p.slice(1)); return encodeURIComponent(v); }).join('/');
` } },
  { id: 'add-refunds', request: `Add refunds to the ledger of this shop. An order has the fields id, total in whole pence and payments, a list of { amount, method } in the order in which they were made. Add refund(order, amount) to src/ledger.js. It returns a list of { amount, method } that says how to pay the money back: the last payment is used first, then the one before it, never more than was paid with each. Refunds that were made earlier are in order.refunds, a list of the same form, which may be missing. What was already paid back with a method can not be paid back again. An amount that is not a whole number above 0 throws an Error with the message 'Wrong amount', and an amount above what is left throws 'Too much'. Payments with the same method stay separate in the result, but when earlier refunds used a method, they count against the last payments with that method first. The order is not changed. balance(order) must from now on also count the refunds: it is what was paid, less what was paid back, less the total.`,
    start: { 'src/ledger.js': R`// order: { id, total, payments: [{ amount, method }] }, amounts in whole pence
const sum = (list) => list.reduce((s, p) => s + p.amount, 0);

export const paid = (order) => sum(order.payments);
export const balance = (order) => paid(order) - order.total;
`, 'src/status.js': R`import { balance } from './ledger.js';

export const status = (order) => (balance(order) < 0 ? 'open' : balance(order) > 0 ? 'overpaid' : 'paid');
`, 'test/status.test.js': R`import test from 'node:test';
import assert from 'node:assert/strict';
import { status } from '../src/status.js';

test('status', () => {
  assert.equal(status({ id: 1, total: 500, payments: [{ amount: 500, method: 'card' }] }), 'paid');
  assert.equal(status({ id: 2, total: 500, payments: [] }), 'open');
});
` },
    hidden: T + R`import { balance, paid, refund } from '../src/ledger.js'; import { status } from '../src/status.js';
const p = (amount, method) => ({ amount, method }), o = (payments, refunds, total = 1000) => ({ id: 1, total, payments, ...(refunds ? { refunds } : {}) });
test('last payment first', () => { const x = o([p(300, 'gift'), p(700, 'card')]), was = JSON.stringify(x); assert.deepEqual(refund(x, 200), [p(200, 'card')]); assert.deepEqual(refund(x, 700), [p(700, 'card')]); assert.deepEqual(refund(x, 800), [p(700, 'card'), p(100, 'gift')]); assert.deepEqual(refund(x, 1000), [p(700, 'card'), p(300, 'gift')]); assert.equal(JSON.stringify(x), was); });
test('earlier refunds', () => { const x = o([p(300, 'gift'), p(700, 'card')], [p(600, 'card')]); assert.deepEqual(refund(x, 150), [p(100, 'card'), p(50, 'gift')]); assert.throws(() => refund(x, 401), { message: 'Too much' }); assert.deepEqual(refund(o([p(300, 'gift'), p(700, 'card')], [p(700, 'card')]), 300), [p(300, 'gift')]); });
test('the same method twice', () => { assert.deepEqual(refund(o([p(400, 'card'), p(600, 'card')]), 700), [p(600, 'card'), p(100, 'card')]); assert.deepEqual(refund(o([p(400, 'card'), p(100, 'gift'), p(500, 'card')], [p(600, 'card')]), 350), [p(100, 'gift'), p(250, 'card')]); });
test('wrong amounts', () => { const x = o([p(1000, 'card')]); for (const a of [0, -5, 1.5, NaN, '5', undefined]) assert.throws(() => refund(x, a), { message: 'Wrong amount' }, String(a)); assert.throws(() => refund(x, 1001), { message: 'Too much' }); assert.throws(() => refund(o([]), 1), { message: 'Too much' }); });
test('balance', () => { const x = o([p(1000, 'card')], [p(200, 'card')]); assert.equal(balance(x), -200); assert.equal(paid(x), 1000); assert.equal(status(x), 'open'); assert.equal(balance(o([p(1200, 'card')])), 200); assert.equal(status(o([p(1200, 'card')], [p(200, 'card')])), 'paid'); });`,
    answer: { 'src/ledger.js': R`const sum = (list) => list.reduce((s, p) => s + p.amount, 0);
export const paid = (order) => sum(order.payments);
export const balance = (order) => paid(order) - sum(order.refunds ?? []) - order.total;
export function refund(order, amount) { if (!Number.isInteger(amount) || amount <= 0) throw new Error('Wrong amount'); const back = new Map(); for (const r of order.refunds ?? []) back.set(r.method, (back.get(r.method) ?? 0) + r.amount); const out = []; let left = amount; for (const p of [...order.payments].reverse()) { const gone = Math.min(p.amount, back.get(p.method) ?? 0); back.set(p.method, (back.get(p.method) ?? 0) - gone); const use = Math.min(left, p.amount - gone); if (use > 0) { out.push({ amount: use, method: p.method }); left -= use; } } if (left) throw new Error('Too much'); return out; }
` } },
  { id: 'fix-table', request: `The text table for this command line tool comes out crooked. 1: columns are only as wide as their heading, so longer values push the rest away. A column must be as wide as its longest value or heading. 2: a missing value is written as 'undefined', but it must be empty. null is empty too, and 0 and false are shown. 3: there are spaces at the end of lines. No line may end with a space. Columns are separated by two spaces. Repair table(rows, columns) in src/table.js. columns is a list of names, or of { key, title, align }, also mixed. Without a title the key is the heading. With align 'right' the values and the heading of that column stand on the right. Under the headings there is a line of - signs, as wide as each column, with the same two spaces between. When columns is left out, use all keys of all rows in the order in which they first appear. No rows and no columns give an empty text.`,
    start: { 'src/table.js': R`export function table(rows, columns) {
  const line = (cells) => cells.map((c, i) => String(c).padEnd(columns[i].length)).join('  ');
  return [line(columns), line(columns.map((c) => '-'.repeat(c.length))), ...rows.map((r) => line(columns.map((c) => r[c])))].join('\n');
}
`, 'src/report.js': R`import { table } from './table.js';

export const report = (title, rows, columns) => title + '\n\n' + table(rows, columns) + '\n';
` },
    hidden: T + R`import { table } from '../src/table.js'; import { report } from '../src/report.js';
const j = (...l) => l.join('\n'), rows = Object.freeze([{ name: 'Tea', qty: 5 }, { name: 'Green tea', qty: 120 }]);
test('width', () => assert.equal(table(rows, ['name', 'qty']), j('name       qty', '---------  ---', 'Tea        5', 'Green tea  120')));
test('nothing, zero and false', () => assert.equal(table([{ a: null, b: 0 }, { b: false }], ['a', 'b']), j('a  b', '-  -----', '   0', '   false')));
test('no spaces at the end', () => { const t = table([{ a: 'long value' }, { a: 'x', b: 'y' }], ['a', 'b']); assert.ok(t.split('\n').every((l) => l === l.trimEnd()), JSON.stringify(t)); assert.equal(t.split('\n')[2], 'long value'); });
test('titles and right', () => assert.equal(table(rows, [{ key: 'qty', title: 'Pieces', align: 'right' }, 'name']), j('Pieces  name', '------  ---------', '     5  Tea', '   120  Green tea')));
test('right heading', () => assert.equal(table([{ n: 12345 }], [{ key: 'n', align: 'right' }]), j('    n', '-----', '12345')));
test('columns left out', () => { assert.equal(table([{ a: 1 }, { b: 2, a: 3 }]), j('a  b', '-  -', '1', '3  2')); assert.equal(table([]), ''); assert.equal(table([], ['a']), j('a', '-')); assert.equal(report('T', rows, ['qty']), 'T\n\nqty\n---\n5\n120\n'); });`,
    answer: { 'src/table.js': R`export function table(rows, columns = [...new Set(rows.flatMap((r) => Object.keys(r)))]) { if (!columns.length) return ''; const c = columns.map((x) => (typeof x === 'string' ? { key: x } : x)), text = (v) => (v === undefined || v === null ? '' : String(v)), body = [c.map((x) => x.title ?? x.key), ...rows.map((r) => c.map((x) => text(r[x.key])))], w = c.map((_, i) => Math.max(...body.map((l) => l[i].length))), line = (l) => l.map((v, i) => (c[i].align === 'right' ? v.padStart(w[i]) : v.padEnd(w[i]))).join('  ').trimEnd(); return [line(body[0]), line(w.map((n) => '-'.repeat(n))), ...body.slice(1).map(line)].join('\n'); }
` } },
  { id: 'fix-retry', request: `The helper that calls a slow partner service again has three faults. 1: retry(task, options) calls the task once more than it should: options.times is the number of calls in all, 3 when it is left out. 2: it waits after the last failure too, but then it must give up at once. 3: when all calls fail it returns undefined, but it must throw the last error. The wait doubles each time: options.wait milliseconds after the first failure, 100 when left out, then twice as long, and so on, but never longer than options.longest when that is given. Waiting is done with options.sleep(ms), which returns a promise. When it is left out, a timer is used. The task gets the number of the call, starting at 1. Repair this in src/retry.js. Then add options.when(error). It is asked after each failure, and when it returns false there are no more calls and that error is thrown.`,
    start: { 'src/retry.js': R`const timer = (ms) => new Promise((done) => setTimeout(done, ms));

export async function retry(task, options = {}) {
  const { times = 3, wait = 100, sleep = timer } = options;
  for (let n = 0; n <= times; n++) {
    try {
      return await task(n);
    } catch (e) {
      await sleep(wait * n);
    }
  }
}
`, 'src/rates.js': R`import { retry } from './retry.js';

export const loadRates = (ask, options) => retry(() => ask('/rates'), options);
` },
    hidden: T + R`import { retry } from '../src/retry.js'; import { loadRates } from '../src/rates.js';
const go = async (fails, o = {}) => { const waits = [], calls = []; let r; try { r = await retry(async (n) => { calls.push(n); if (calls.length <= fails) throw new Error('no ' + n); return 'ok'; }, { sleep: async (ms) => { waits.push(ms); }, ...o }); } catch (e) { r = e.message; } return [r, calls, waits]; };
test('works at once', async () => assert.deepEqual(await go(0), ['ok', [1], []]));
test('works later', async () => { assert.deepEqual(await go(1), ['ok', [1, 2], [100]]); assert.deepEqual(await go(2), ['ok', [1, 2, 3], [100, 200]]); });
test('gives up', async () => { assert.deepEqual(await go(9), ['no 3', [1, 2, 3], [100, 200]]); assert.deepEqual(await go(9, { times: 1 }), ['no 1', [1], []]); });
test('waits', async () => { assert.deepEqual((await go(9, { times: 5, wait: 10 }))[2], [10, 20, 40, 80]); assert.deepEqual((await go(9, { times: 5, wait: 10, longest: 25 }))[2], [10, 20, 25, 25]); });
test('when', async () => { const seen = []; assert.deepEqual(await go(9, { times: 5, when: (e) => { seen.push(e.message); return e.message !== 'no 2'; } }), ['no 2', [1, 2], [100]]); assert.deepEqual(seen, ['no 1', 'no 2']); });
test('a task that is not async, and the real timer', async () => { let n = 0; assert.equal(await retry(() => { if (++n < 2) throw new Error('x'); return 0; }, { wait: 5 }), 0); assert.equal(await loadRates(async (p) => p), '/rates'); });`,
    answer: { 'src/retry.js': R`const timer = (ms) => new Promise((done) => setTimeout(done, ms));
export async function retry(task, { times = 3, wait = 100, longest = Infinity, sleep = timer, when = () => true } = {}) { for (let n = 1; ; n++) { try { return await task(n); } catch (e) { const more = when(e) !== false; if (n >= times || !more) throw e; await sleep(Math.min(longest, wait * 2 ** (n - 1))); } } }
` } },
  { id: 'add-waitlist', request: `Add a waiting list to the courses of this yoga studio. Today createCourse({ places }) in src/course.js has book(name) and cancel(name), and book returns false when the course is full. From now on book(name) returns 'booked' when there is a place, and 'waiting' when there is none, and then the name goes to the end of the waiting list. Somebody who is already booked or waiting gets the same answer again and is not added twice. cancel(name) removes the name from the course or from the waiting list. When a booked person cancels, the first one who waits is booked, and cancel returns that name. In all other cases it returns null, also for a name nobody knows. Names are the same without regard to capitals and spaces around them, and are kept as they were first written, without the spaces around them. Add position(name), which gives the place in the waiting list starting at 1, and 0 for everybody else. people() and waiting() return lists that can be changed without changing the course. src/desk.js must go on working and say 'Ana is on the waiting list, place 2' for somebody who waits.`,
    start: { 'src/course.js': R`export function createCourse({ places }) {
  const names = [];
  return {
    book(name) {
      if (names.length >= places) return false;
      names.push(name);
      return true;
    },
    cancel(name) {
      const i = names.indexOf(name);
      if (i >= 0) names.splice(i, 1);
    },
    people: () => names,
  };
}
`, 'src/desk.js': R`// What the front desk says after somebody asked for a place
export const answer = (course, name) => (course.book(name) ? name + ' has a place' : 'Sorry, the course is full');
` },
    hidden: T + R`import { createCourse } from '../src/course.js'; import { answer } from '../src/desk.js';
const full = () => { const c = createCourse({ places: 2 }); return [c, ['Ana', 'Bo', 'Cy', 'Di'].map((n) => c.book(n))]; };
test('booking', () => { const [c, r] = full(); assert.deepEqual(r, ['booked', 'booked', 'waiting', 'waiting']); assert.deepEqual(c.people(), ['Ana', 'Bo']); assert.deepEqual(c.waiting(), ['Cy', 'Di']); });
test('twice', () => { const [c] = full(); assert.equal(c.book(' ana '), 'booked'); assert.equal(c.book('CY'), 'waiting'); assert.deepEqual([c.people(), c.waiting()], [['Ana', 'Bo'], ['Cy', 'Di']]); const d = createCourse({ places: 1 }); d.book('  Eve '); assert.deepEqual(d.people(), ['Eve']); });
test('cancelling', () => { const [c] = full(); assert.equal(c.cancel(' BO'), 'Cy'); assert.deepEqual([c.people(), c.waiting()], [['Ana', 'Cy'], ['Di']]); assert.equal(c.cancel('Di'), null); assert.equal(c.cancel('Nobody'), null); assert.equal(c.cancel('Ana'), null); assert.deepEqual([c.people(), c.waiting()], [['Cy'], []]); assert.equal(c.book('Bo'), 'booked'); });
test('position', () => { const [c] = full(); assert.deepEqual(['Ana', 'cy', 'Di ', 'Who'].map((n) => c.position(n)), [0, 1, 2, 0]); c.cancel('Ana'); assert.equal(c.position('Di'), 1); });
test('lists are copies', () => { const [c] = full(); c.people().push('X'); c.waiting().length = 0; assert.deepEqual([c.people(), c.waiting()], [['Ana', 'Bo'], ['Cy', 'Di']]); });
test('the desk', () => { const c = createCourse({ places: 1 }); assert.equal(answer(c, 'Bo'), 'Bo has a place'); assert.equal(answer(c, 'Cy'), 'Cy is on the waiting list, place 1'); assert.equal(answer(c, 'Ana'), 'Ana is on the waiting list, place 2'); assert.equal(answer(c, 'Ana'), 'Ana is on the waiting list, place 2'); });`,
    answer: { 'src/course.js': R`export function createCourse({ places }) { const names = [], wait = [], key = (n) => n.trim().toLowerCase(), at = (l, n) => l.findIndex((x) => key(x) === key(n)); return { book(name) { if (at(names, name) >= 0) return 'booked'; if (at(wait, name) >= 0) return 'waiting'; if (names.length < places) { names.push(name.trim()); return 'booked'; } wait.push(name.trim()); return 'waiting'; }, cancel(name) { const w = at(wait, name), i = at(names, name); if (w >= 0) wait.splice(w, 1); if (i < 0) return null; names.splice(i, 1); const next = wait.shift(); if (next === undefined) return null; names.push(next); return next; }, position: (name) => at(wait, name) + 1, people: () => [...names], waiting: () => [...wait] }; }
`, 'src/desk.js': R`export const answer = (course, name) => (course.book(name) === 'booked' ? name + ' has a place' : name + ' is on the waiting list, place ' + course.position(name));
` } },
  { id: 'fix-export', request: `The export of this address book makes files that Excel reads wrongly. 1: toCsv(people) puts no quotes around values with a comma, a quote or a line break. Such values need quotes around them, and a quote inside is written twice. Other values have no quotes. 2: phone numbers lose their 0 in Excel, so a value that starts with 0 and has only digits, two or more of them, is written as ="0151" and, because that holds quotes, as "=""0151""". 3: a value that starts with = + - or @ can start a formula, so an apostrophe is put before it, also when it is quoted. Lines end with \\r\\n, also the last one. The heading is name,phone,note and a missing value is empty. Repair src/csv.js. Then add fromCsv(text) to the same file. It reads such a file back and gives the same people: fromCsv(toCsv(people)) has the same values, with missing ones as empty texts. It takes \\n as well as \\r\\n between lines, and empty lines at the end do not count.`,
    start: { 'src/csv.js': R`export const fields = ['name', 'phone', 'note'];

export function toCsv(people) {
  return [fields.join(','), ...people.map((p) => fields.map((f) => p[f]).join(','))].join('\n');
}
`, 'src/download.js': R`import { toCsv } from './csv.js';

export const download = (people) => ({ name: 'people.csv', type: 'text/csv', body: toCsv(people) });
` },
    hidden: T + R`import { fromCsv, toCsv } from '../src/csv.js'; import { download } from '../src/download.js';
const h = 'name,phone,note\r\n', p = (name, phone = '', note = '') => ({ name, phone, note });
test('plain', () => { assert.equal(toCsv([]), h); assert.equal(toCsv([p('Ana', '151', 'hi there')]), h + 'Ana,151,hi there\r\n'); assert.equal(toCsv([{ name: 'Bo' }]), h + 'Bo,,\r\n'); });
test('quotes', () => { assert.equal(toCsv([p('Lee, Ana', '', 'says "hi"')]), h + '"Lee, Ana",,"says ""hi"""\r\n'); assert.equal(toCsv([p('A', '', 'one\ntwo')]), h + 'A,,"one\ntwo"\r\n'); });
test('zeros', () => { assert.equal(toCsv([p('A', '0151')]), h + 'A,"=""0151""",\r\n'); assert.equal(toCsv([p('A', '0')]), h + 'A,0,\r\n'); assert.equal(toCsv([p('A', '0151 22')]), h + 'A,0151 22,\r\n'); });
test('formulas', () => { assert.equal(toCsv([p('=1+1', '+49', '-x')]), h + "'=1+1,'+49,'-x\r\n"); assert.equal(toCsv([p('@a,b')]), h + '"\'@a,b",,\r\n'); });
test('there and back', () => { const l = [p('Lee, Ana', '0151', 'says "hi"'), p('=1+1', '+49 1', 'one\r\ntwo'), p('Bo'), p('@a,b', '0', '-')]; assert.deepEqual(fromCsv(toCsv(l)).map((x) => ({ ...x })), l); assert.deepEqual(fromCsv(toCsv([{ name: 'Bo' }])).map((x) => ({ ...x })), [p('Bo')]); });
test('reading', () => { assert.deepEqual(fromCsv('name,phone,note\nAna,1,x\nBo,2,\n\n').map((x) => ({ ...x })), [p('Ana', '1', 'x'), p('Bo', '2')]); assert.deepEqual(fromCsv(h), []); assert.equal(download([]).body, h); });`,
    answer: { 'src/csv.js': R`export const fields = ['name', 'phone', 'note'];
const out = (v) => { let t = String(v ?? ''); if (/^0\d+$/.test(t)) t = '="' + t + '"'; else if (/^[=+\-@]/.test(t)) t = "'" + t; return /[",\r\n]/.test(t) ? '"' + t.replaceAll('"', '""') + '"' : t; };
export const toCsv = (people) => [fields, ...people.map((p) => fields.map((f) => p[f]))].map((l) => l.map(out).join(',') + '\r\n').join('');
const back = (t) => (/^="0\d+"$/.test(t) ? t.slice(2, -1) : /^'[=+\-@]/.test(t) ? t.slice(1) : t);
export function fromCsv(text) { const rows = [['']]; let q = false; for (let i = 0; i < text.length; i++) { const c = text[i], r = rows.at(-1); if (q) { if (c === '"' && text[i + 1] === '"') { r[r.length - 1] += '"'; i++; } else if (c === '"') q = false; else r[r.length - 1] += c; } else if (c === '"') q = true; else if (c === ',') r.push(''); else if (c === '\n') rows.push(['']); else if (c !== '\r' || text[i + 1] !== '\n') r[r.length - 1] += c; } while (rows.length && rows.at(-1).length === 1 && !rows.at(-1)[0]) rows.pop(); return rows.slice(1).map((r) => Object.fromEntries(fields.map((f, i) => [f, back(r[i] ?? '')]))); }
` } },
  { id: 'fix-shifts', request: `The work plan of this bakery counts hours wrongly. A shift is { person, day, from, to } with times like '22:00'. 1: hours(shift) is negative when a shift goes past midnight. When to is earlier than from, the shift ends on the next day, and the same time in both means 0 hours. 2: a shift longer than 6 hours has a break of 30 minutes and one longer than 9 hours a break of 45 minutes in all, which are not paid. Today every shift loses 30 minutes. hours(shift) returns the paid hours as a number, such as 7.5. 3: total(shifts, person) adds the hours of everybody. It must take only that person. Repair src/hours.js. Then add clashes(shifts) to src/check.js. It returns pairs of shifts of the same person that overlap, as a list of [first, second] in the order of the list given. day is a date like '2026-03-30', and a shift past midnight can overlap with one of the next day. When one shift ends exactly as the next begins, they do not overlap. A shift of 0 hours overlaps with nothing.`,
    start: { 'src/hours.js': R`// shift: { person, day, from, to }
export const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export const hours = (shift) => (minutes(shift.to) - minutes(shift.from) - 30) / 60;

export const total = (shifts, person) => shifts.reduce((s, x) => s + hours(x), 0);
`, 'src/check.js': R`import { hours } from './hours.js';

// Shifts that are longer than the law allows
export const tooLong = (shifts) => shifts.filter((s) => hours(s) > 10);
` },
    hidden: T + R`import { hours, total } from '../src/hours.js'; import { clashes, tooLong } from '../src/check.js';
const s = (from, to, person = 'Ana', day = '2026-03-30') => ({ person, day, from, to });
test('past midnight', () => { assert.equal(hours(s('22:00', '02:00')), 4); assert.equal(hours(s('22:00', '06:00')), 7.5); assert.equal(hours(s('08:00', '08:00')), 0); assert.equal(hours(s('23:30', '00:00')), 0.5); });
test('breaks', () => { for (const [a, b, h] of [['08:00', '12:00', 4], ['08:00', '14:00', 6], ['08:00', '14:30', 6], ['08:00', '17:00', 8.5], ['08:00', '17:45', 9], ['06:00', '18:00', 11.25]]) assert.equal(hours(s(a, b)), h, a + ' ' + b); });
test('total', () => { const l = [s('08:00', '12:00'), s('08:00', '13:00', 'Bo'), s('22:00', '02:00')]; assert.equal(total(l, 'Ana'), 8); assert.equal(total(l, 'Bo'), 5); assert.equal(total(l, 'Cy'), 0); });
test('clashes on one day', () => { const a = s('08:00', '12:00'), b = s('11:00', '13:00'), c = s('12:00', '14:00'), d = s('08:00', '12:00', 'Bo'); assert.deepEqual(clashes([a, b, c, d]), [[a, b], [b, c]]); assert.deepEqual(clashes([a, c]), []); assert.deepEqual(clashes([]), []); });
test('clashes over midnight', () => { const a = s('22:00', '06:00', 'Ana', '2026-02-28'), b = s('05:00', '09:00', 'Ana', '2026-03-01'), c = s('06:00', '09:00', 'Ana', '2026-03-01'), z = s('07:00', '07:00', 'Ana', '2026-03-01'); assert.deepEqual(clashes([a, b]), [[a, b]]); assert.deepEqual(clashes([b, a]), [[b, a]]); assert.deepEqual(clashes([a, c]), []); assert.deepEqual(clashes([c, z]), []); });
test('too long', () => assert.equal(tooLong([s('06:00', '18:00'), s('08:00', '18:00')]).length, 1));`,
    answer: { 'src/hours.js': R`export const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const length = (s) => (minutes(s.to) - minutes(s.from) + 1440) % 1440;
export const hours = (s) => { const m = length(s); return (m - (m > 540 ? 45 : m > 360 ? 30 : 0)) / 60; };
export const total = (shifts, person) => shifts.filter((x) => x.person === person).reduce((s, x) => s + hours(x), 0);
`, 'src/check.js': R`import { hours, length, minutes } from './hours.js';
export const tooLong = (shifts) => shifts.filter((s) => hours(s) > 10);
const span = (s) => { const a = Date.parse(s.day + 'T00:00:00Z') / 60000 + minutes(s.from); return [a, a + length(s)]; };
export function clashes(shifts) { const out = []; shifts.forEach((a, i) => shifts.slice(i + 1).forEach((b) => { const [p, q] = span(a), [r, t] = span(b); if (a.person === b.person && q > p && t > r && p < t && r < q) out.push([a, b]); })); return out; }
` } },
  { id: 'add-units', request: `The parcel shop of this project only knows centimetres and kilograms. Let it take other units too. Change parse(text) in src/size.js, which reads a size such as '30x20x10' and returns { length, width, height } in centimetres. From now on it also takes a unit at the end: mm, cm, m or in, with or without a space, and an inch is 2.54 cm. Without a unit it is cm. The signs between the numbers may be x, X or × with spaces around them, and numbers may have a decimal point or a decimal comma. The result is sorted, so that length is the largest and height the smallest, and each value is rounded to one decimal, half up. Text that is no size, or has a 0 in it, gives null. Then add weight(text) to the same file, which reads '2.5 kg', '800g', '1 lb' or '3' and returns whole grams, rounded. Without a unit it is kg, and a pound is 453.592 g. It returns null for text that is no weight and for 0. Units are read without regard to capitals. price in src/price.js must work with all of this, and return null when the size or the weight is null.`,
    start: { 'src/size.js': R`export function parse(text) {
  const [length, width, height] = text.split('x').map(Number);
  return { length, width, height };
}
`, 'src/price.js': R`import { parse } from './size.js';

// Price in pence. Small parcels are up to 45 x 35 x 16 cm, weight in kg
export function price(size, kilos) {
  const s = parse(size), small = s.length <= 45 && s.width <= 35 && s.height <= 16;
  return small && Number(kilos) <= 2 ? 349 : 549;
}
` },
    hidden: T + R`import { parse, weight } from '../src/size.js'; import { price } from '../src/price.js';
const p = (t) => { const r = parse(t); return r && [r.length, r.width, r.height]; };
test('units', () => { assert.deepEqual(p('30x20x10'), [30, 20, 10]); assert.deepEqual(p('300x200x100mm'), [30, 20, 10]); assert.deepEqual(p('1x0.5x0.2 m'), [100, 50, 20]); assert.deepEqual(p('10x10x1 IN'), [25.4, 25.4, 2.5]); assert.deepEqual(p('30x20x10 cm'), [30, 20, 10]); });
test('writing', () => { assert.deepEqual(p(' 30 X 20 × 10 '), [30, 20, 10]); assert.deepEqual(p('30,5x20x10'), [30.5, 20, 10]); });
test('sorted', () => { assert.deepEqual(p('9x100x20'), [100, 20, 9]); assert.deepEqual(Object.keys(parse('1x2x3')).sort(), ['height', 'length', 'width']); });
test('no size', () => { for (const t of ['', 'abc', '30x20', '30x20x10x5', '0x5x5', '-1x5x5', '30x20x10 ft', '30xx10', '1.2.3x4x5']) assert.equal(parse(t), null, t); });
test('weight', () => { for (const [t, g] of [['2.5 kg', 2500], ['800g', 800], ['1 lb', 454], ['3', 3000], ['1,2KG', 1200], [' 2 LB ', 907]]) assert.equal(weight(t), g, t); for (const t of ['', '0', '0 kg', 'x', '5 oz', '-1', '1 2']) assert.equal(weight(t), null, t); });
test('price', () => { assert.equal(price('30x20x10', '2'), 349); assert.equal(price('300x200x100 mm', '800g'), 349); assert.equal(price('16x35x45', '2000 g'), 349); assert.equal(price('30x20x10', '2.1'), 549); assert.equal(price('1x1x1 m', '1'), 549); assert.equal(price('big', '1'), null); assert.equal(price('1x1x1', 'heavy'), null); });`,
    answer: { 'src/size.js': R`const N = '(\\d+(?:[.,]\\d+)?)', num = (t) => Number(t.replace(',', '.')), cm = { mm: 0.1, cm: 1, m: 100, in: 2.54 }, gram = { kg: 1000, g: 1, lb: 453.592 };
const size = new RegExp('^' + [N, N, N].join('\\s*[x×]\\s*') + '\\s*(mm|cm|m|in)?$', 'i'), heavy = new RegExp('^' + N + '\\s*(kg|g|lb)?$', 'i');
export function parse(text) { const m = text.trim().match(size); if (!m) return null; const v = m.slice(1, 4).map(num); if (v.some((x) => !x)) return null; const [length, width, height] = v.map((x) => Math.round(x * cm[(m[4] ?? 'cm').toLowerCase()] * 10 + 1e-9) / 10).sort((a, b) => b - a); return { length, width, height }; }
export function weight(text) { const m = text.trim().match(heavy); return (m && Math.round(num(m[1]) * gram[(m[2] ?? 'kg').toLowerCase()])) || null; }
`, 'src/price.js': R`import { parse, weight } from './size.js';
export function price(size, kilos) { const s = parse(size), w = weight(String(kilos)); if (!s || !w) return null; return s.length <= 45 && s.width <= 35 && s.height <= 16 && w <= 2000 ? 349 : 549; }
` } },
  { id: 'fix-search-rank', request: `The search of this help centre gives poor results. 1: search(articles, words) finds an article only when it holds the whole text somebody typed. It must split the text at spaces and find articles that hold every word, in the title or the body, in any order, without regard to capitals. A word may be the beginning of a longer word, but not its middle or end: 'pay' finds 'Payment' but not 'repay'. 2: accents matter, but 'cafe' must find 'Café' and the other way round. 3: the order is random. An article gets 3 points for each word typed that is found in its title and 1 point for each one found in its body. A word counts once for each of the two places. Most points first, and with the same points the order of the list stays. Text without words gives an empty list. A word that was typed twice counts once. Repair src/search.js. Then add an optional third argument limit, and return { items, total } in place of the list, where total counts all that were found. Without limit all are returned. src/page.js uses the search and must work as before.`,
    start: { 'src/search.js': R`// articles: [{ title, body }]
export function search(articles, words) {
  return articles.filter((a) => (a.title + a.body).includes(words)).sort(() => 0);
}
`, 'src/page.js': R`import { search } from './search.js';

export const heading = (articles, words) => search(articles, words).length + ' results for ' + words;
export const titles = (articles, words) => search(articles, words).map((a) => a.title);
` },
    hidden: T + R`import { search } from '../src/search.js'; import { heading, titles } from '../src/page.js';
const a = (title, body = '') => Object.freeze({ title, body }), L = Object.freeze([a('How to repay', 'Money back'), a('Shipping', 'Payment on the way'), a('Payment by card', 'Your card and payment'), a('Café gift card', 'For friends'), a('Card lost', 'Call us')]), t = (w, n) => search(L, w, n).items.map((x) => x.title);
test('every word, any order', () => { assert.deepEqual(t('payment card'), ['Payment by card']); assert.deepEqual(t('CARD pay'), ['Payment by card']); assert.deepEqual(t('card shipping'), []); });
test('the beginning of a word', () => { assert.deepEqual(t('pay'), ['Payment by card', 'Shipping']); assert.deepEqual(t('ment'), []); assert.deepEqual(search([a('x', 'a (big) deal')], 'big').total, 1); });
test('accents', () => { assert.deepEqual(t('cafe'), ['Café gift card']); assert.deepEqual(search([a('Cafe')], 'café').total, 1); });
test('order', () => { assert.deepEqual(t('card'), ['Payment by card', 'Café gift card', 'Card lost']); assert.deepEqual(search([a('one', 'tea tea tea'), a('two', 'tea'), a('Tea')], 'tea tea').items.map((x) => x.title), ['Tea', 'one', 'two']); });
test('nothing typed and limit', () => { assert.deepEqual(search(L, '   '), { items: [], total: 0 }); assert.deepEqual(t('card', 2), ['Payment by card', 'Café gift card']); assert.equal(search(L, 'card', 2).total, 3); assert.equal(search(L, '.').total, 0); });
test('the page', () => { assert.equal(heading(L, 'card'), '3 results for card'); assert.deepEqual(titles(L, 'gift'), ['Café gift card']); });`,
    answer: { 'src/search.js': R`const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function search(articles, words, limit = Infinity) { const w = [...new Set(plain(words).split(/\s+/).filter(Boolean))], parts = (t) => plain(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean); if (!w.length) return { items: [], total: 0 }; const all = articles.map((x) => { const T = parts(x.title), B = parts(x.body), has = (l, y) => l.some((z) => z.startsWith(y)); return { x, ok: w.every((y) => has(T, y) || has(B, y)), n: w.reduce((s, y) => s + 3 * has(T, y) + has(B, y), 0) }; }).filter((r) => r.ok).sort((a, b) => b.n - a.n).map((r) => r.x); return { items: all.slice(0, limit), total: all.length }; }
`, 'src/page.js': R`import { search } from './search.js';
export const heading = (articles, words) => search(articles, words).total + ' results for ' + words;
export const titles = (articles, words) => search(articles, words).items.map((a) => a.title);
` } },
  { id: 'fix-config', request: `The settings loader of this tool has faults. merge(base, own) in src/config.js puts the user's settings over the default ones. 1: it changes the default settings, but it must return a new object and change neither, also deep inside. 2: a group inside is replaced as a whole, so { log: { level: 'debug' } } loses log.file. Groups are merged at every depth. Lists are not merged: the user's list takes the place of the default one. 3: a setting that is undefined wipes out the default, but it must be ignored. null counts as a value and is taken. A key __proto__ is ignored. Repair this. Then add check(config, rules) to src/check.js. rules says for a path such as 'log.level' what is allowed: 'text', 'number', 'yes or no' for true and false, or a list of allowed values. It returns a list of messages in the order of the rules: "log.level must be one of info, debug", "port must be a number", "name must be text", "quiet must be yes or no". A setting that is missing gives "port is missing". NaN is not a number.`,
    start: { 'src/config.js': R`export function merge(base, own) {
  return Object.assign(base, own);
}
`, 'src/start.js': R`import { merge } from './config.js';

export const defaults = { port: 8080, name: 'tool', log: { level: 'info', file: 'log.txt' }, paths: ['src'] };
export const settings = (own) => merge(defaults, own);
` },
    hidden: T + R`import { merge } from '../src/config.js'; import { check } from '../src/check.js'; import { defaults, settings } from '../src/start.js';
test('changes nothing', () => { const b = { a: { b: { c: 1 } }, l: [1] }, o = { a: { b: { d: 2 } } }, r = merge(b, o); assert.deepEqual(b, { a: { b: { c: 1 } }, l: [1] }); assert.deepEqual(o, { a: { b: { d: 2 } } }); assert.deepEqual(r, { a: { b: { c: 1, d: 2 } }, l: [1] }); r.a.b.c = 9; r.l.push(2); assert.equal(b.a.b.c, 1); assert.deepEqual(b.l, [1]); });
test('groups and lists', () => { assert.deepEqual(settings({ log: { level: 'debug' }, paths: ['a', 'b'] }), { port: 8080, name: 'tool', log: { level: 'debug', file: 'log.txt' }, paths: ['a', 'b'] }); assert.equal(defaults.log.level, 'info'); assert.deepEqual(settings({}).log, { level: 'info', file: 'log.txt' }); });
test('undefined and null', () => { assert.deepEqual(merge({ a: 1, b: 2, c: { d: 1 } }, { a: undefined, b: null, c: { d: undefined } }), { a: 1, b: null, c: { d: 1 } }); });
test('other kinds', () => { assert.deepEqual(merge({ a: { b: 1 } }, { a: 5 }), { a: 5 }); assert.deepEqual(merge({ a: 5 }, { a: { b: 1 } }), { a: { b: 1 } }); assert.deepEqual(merge({ a: null }, { a: { b: 1 } }), { a: { b: 1 } }); assert.deepEqual(merge({ a: [1] }, { a: { b: 1 } }), { a: { b: 1 } }); });
test('proto', () => { const r = merge({}, JSON.parse('{"__proto__": {"bad": 1}, "a": {"__proto__": {"bad": 1}}}')); assert.equal({}.bad, undefined); assert.equal(r.bad, undefined); assert.equal(r.a.bad, undefined); });
test('check', () => { const rules = { 'log.level': ['info', 'debug'], port: 'number', name: 'text', quiet: 'yes or no' }; assert.deepEqual(check({ log: { level: 'debug' }, port: 1, name: '', quiet: false }, rules), []); assert.deepEqual(check({ log: { level: 'loud' }, port: '1', name: 5, quiet: 'no' }, rules), ['log.level must be one of info, debug', 'port must be a number', 'name must be text', 'quiet must be yes or no']); assert.deepEqual(check({ port: NaN, name: 'a', quiet: true }, rules), ['log.level is missing', 'port must be a number']); });`,
    answer: { 'src/config.js': R`const group = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export function merge(base, own) { const out = {}; for (const [k, v] of Object.entries(base)) if (k !== '__proto__') out[k] = group(v) ? merge(v, {}) : structuredClone(v); for (const [k, v] of Object.entries(own)) if (k !== '__proto__' && v !== undefined) out[k] = group(v) ? merge(group(out[k]) ? out[k] : {}, v) : structuredClone(v); return out; }
`, 'src/check.js': R`export function check(config, rules) { const out = []; for (const [path, rule] of Object.entries(rules)) { const v = path.split('.').reduce((o, k) => o?.[k], config); if (v === undefined) out.push(path + ' is missing'); else if (Array.isArray(rule)) { if (!rule.includes(v)) out.push(path + ' must be one of ' + rule.join(', ')); } else if (rule === 'text' ? typeof v !== 'string' : rule === 'number' ? typeof v !== 'number' || Number.isNaN(v) : typeof v !== 'boolean') out.push(path + ' must be ' + (rule === 'number' ? 'a number' : rule)); } return out; }
` } },
  { id: 'add-undo', request: `Add undo to the drawing board of this project. createBoard() in src/board.js has add(shape), move(id, x, y), remove(id) and shapes(). Add undo() and redo(). undo takes back the last change and returns true, or false when there is nothing to take back. redo does it again, and also returns true or false. A new change after an undo forgets everything that could be done again. A change that changes nothing, such as moving a shape to where it is or removing one that is not there, is no step for undo. Several moves of the same shape right after each other are one step, so one undo brings it back to where it was before the first of them. An undo or redo between them ends such a row of moves. A shape that comes back gets its old id and its old place in the order. add returns the id, and ids are never given twice, also after an undo. shapes() returns copies, so changing them does not change the board. src/toolbar.js gets buttons(board), which returns { undo, redo } with true when that button can be used, so the board needs canUndo() and canRedo().`,
    start: { 'src/board.js': R`export function createBoard() {
  const all = [];
  let next = 1;
  return {
    add(shape) {
      all.push({ ...shape, id: next });
      return next++;
    },
    move(id, x, y) {
      const s = all.find((s) => s.id === id);
      if (s) Object.assign(s, { x, y });
    },
    remove(id) {
      const i = all.findIndex((s) => s.id === id);
      if (i >= 0) all.splice(i, 1);
    },
    shapes: () => all,
  };
}
`, 'src/toolbar.js': R`export const count = (board) => board.shapes().length + ' shapes';
` },
    hidden: T + R`import { createBoard } from '../src/board.js'; import { buttons, count } from '../src/toolbar.js';
const make = () => { const b = createBoard(); b.add({ kind: 'box', x: 0, y: 0 }); b.add({ kind: 'dot', x: 5, y: 5 }); return b; }, at = (b) => b.shapes().map((s) => [s.id, s.x, s.y]);
test('add and remove', () => { const b = make(); b.remove(1); assert.deepEqual(at(b), [[2, 5, 5]]); assert.equal(b.undo(), true); assert.deepEqual(at(b), [[1, 0, 0], [2, 5, 5]]); assert.equal(b.undo(), true); assert.equal(b.undo(), true); assert.deepEqual(at(b), []); assert.equal(b.undo(), false); assert.equal(b.redo(), true); assert.equal(b.redo(), true); assert.equal(b.redo(), true); assert.equal(b.redo(), false); assert.deepEqual(at(b), [[2, 5, 5]]); });
test('a new change forgets', () => { const b = make(); b.undo(); assert.equal(b.add({ kind: 'box', x: 1, y: 1 }), 3); assert.equal(b.redo(), false); assert.deepEqual(at(b), [[1, 0, 0], [3, 1, 1]]); });
test('moves in a row', () => { const b = make(); b.move(1, 1, 1); b.move(1, 2, 2); b.move(2, 9, 9); b.undo(); assert.deepEqual(at(b), [[1, 2, 2], [2, 5, 5]]); b.undo(); assert.deepEqual(at(b), [[1, 0, 0], [2, 5, 5]]); b.redo(); assert.deepEqual(at(b), [[1, 2, 2], [2, 5, 5]]); b.move(1, 3, 3); b.undo(); assert.deepEqual(at(b), [[1, 2, 2], [2, 5, 5]]); });
test('no step', () => { const b = make(); b.undo(); b.move(1, 0, 0); b.remove(99); b.move(99, 1, 1); assert.equal(b.redo(), true); assert.equal(b.shapes().length, 2); b.undo(); b.undo(); assert.equal(b.undo(), false); });
test('copies', () => { const b = make(), s = { kind: 'box', x: 7, y: 7 }; b.shapes()[0].x = 99; b.shapes().pop(); assert.deepEqual(at(b), [[1, 0, 0], [2, 5, 5]]); b.add(s); s.x = 1; b.undo(); b.redo(); assert.deepEqual(at(b)[2], [3, 7, 7]); });
test('toolbar', () => { const b = createBoard(); assert.deepEqual(buttons(b), { undo: false, redo: false }); b.add({ x: 0, y: 0 }); assert.deepEqual(buttons(b), { undo: true, redo: false }); b.undo(); assert.deepEqual(buttons(b), { undo: false, redo: true }); assert.equal(count(b), '0 shapes'); });`,
    answer: { 'src/board.js': R`export function createBoard() { let all = [], next = 1, back = [], fore = [], row = null; const step = (now, r = null) => { if (r === null || r !== row) back.push(all); all = now; fore = []; row = r; }; return { add(shape) { const id = next++; step([...all, { ...shape, id }]); return id; }, move(id, x, y) { const s = all.find((q) => q.id === id); if (!s || (s.x === x && s.y === y)) return; step(all.map((q) => (q === s ? { ...q, x, y } : q)), id); }, remove(id) { if (all.some((q) => q.id === id)) step(all.filter((q) => q.id !== id)); }, undo() { row = null; if (!back.length) return false; fore.push(all); all = back.pop(); return true; }, redo() { row = null; if (!fore.length) return false; back.push(all); all = fore.pop(); return true; }, canUndo: () => back.length > 0, canRedo: () => fore.length > 0, shapes: () => all.map((q) => ({ ...q })) }; }
`, 'src/toolbar.js': R`export const count = (board) => board.shapes().length + ' shapes';
export const buttons = (board) => ({ undo: board.canUndo(), redo: board.canRedo() });
` } },
  { id: 'fix-since', request: `The words 'how long ago' in this chat app are wrong. ago(then, now) in src/ago.js gets two times in milliseconds. 1: it says '1 minutes ago'. One is written '1 minute ago', '1 hour ago' and '1 day ago'. 2: it rounds up, so 90 minutes are '2 hours ago', but only whole ones count: '1 hour ago'. 3: a time in the future gives negative numbers. Up to one minute in the future is 'just now', because clocks differ, and later than that is 'in 5 minutes', 'in 1 hour', 'in 2 days' with whole ones as well. Less than a minute ago is 'just now'. From 1 minute on it is minutes, from 60 minutes on hours, from 24 hours on days, and from 7 days on, in both directions, the date in UTC such as '3 May 2026'. Repair src/ago.js. Then add next(then, now) to the same file. It says after how many milliseconds the text of ago changes for a time in the past, so that the page can wait that long, and null when it never changes again. src/message.js stays as it is.`,
    start: { 'src/ago.js': R`export function ago(then, now) {
  const minutes = Math.round((now - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes + ' minutes ago';
  if (minutes < 1440) return Math.round(minutes / 60) + ' hours ago';
  return Math.round(minutes / 1440) + ' days ago';
}
`, 'src/message.js': R`import { ago } from './ago.js';

export const line = (message, now) => message.from + ', ' + ago(message.at, now);
` },
    hidden: T + R`import { ago, next } from '../src/ago.js'; import { line } from '../src/message.js';
const now = Date.UTC(2026, 4, 10, 12), M = 60000, H = 60 * M, D = 24 * H, f = (ms) => ago(now - ms, now);
test('the past', () => { for (const [ms, t] of [[0, 'just now'], [M - 1, 'just now'], [M, '1 minute ago'], [2 * M - 1, '1 minute ago'], [2 * M, '2 minutes ago'], [H - 1, '59 minutes ago'], [H, '1 hour ago'], [90 * M, '1 hour ago'], [2 * H, '2 hours ago'], [D - 1, '23 hours ago'], [D, '1 day ago'], [2 * D - 1, '1 day ago'], [7 * D - 1, '6 days ago']]) assert.equal(f(ms), t, String(ms)); });
test('the date', () => { assert.equal(f(7 * D), '3 May 2026'); assert.equal(ago(Date.UTC(2025, 11, 31, 23, 59), now), '31 December 2025'); assert.equal(f(-7 * D), '17 May 2026'); });
test('the future', () => { for (const [ms, t] of [[1, 'just now'], [M, 'just now'], [M + 1, 'in 1 minute'], [5 * M, 'in 5 minutes'], [H, 'in 1 hour'], [90 * M, 'in 1 hour'], [2 * D, 'in 2 days'], [7 * D - 1, 'in 6 days']]) assert.equal(f(-ms), t, String(ms)); });
test('next', () => { for (const [ms, n] of [[0, M], [M - 1, 1], [M, M], [90 * 1000, 30 * 1000], [H - 1, 1], [H, H], [90 * M, 30 * M], [D, D], [6 * D + H, 23 * H]]) assert.equal(next(now - ms, now), n, String(ms)); assert.equal(next(now - 7 * D, now), null); });
test('the message', () => assert.equal(line({ from: 'Ana', at: now - H }, now), 'Ana, 1 hour ago'));`,
    answer: { 'src/ago.js': R`const M = 60000, H = 60 * M, D = 24 * H, unit = (ms) => (ms < H ? [M, 'minute'] : ms < D ? [H, 'hour'] : [D, 'day']);
export function ago(then, now) { const ms = Math.abs(now - then), late = then > now; if (late ? ms <= M : ms < M) return 'just now'; if (ms >= 7 * D) return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(then); const [u, w] = unit(ms), n = Math.floor(ms / u), t = n + ' ' + w + (n === 1 ? '' : 's'); return late ? 'in ' + t : t + ' ago'; }
export function next(then, now) { const ms = now - then; if (ms >= 7 * D) return null; const u = unit(ms)[0]; return u - (ms % u); }
` } },
  { id: 'add-bundles', request: `Add bundles to the stock of this gift shop. stock is an object with the number of pieces of each product, such as { mug: 5, tea: 3 }. Today products is a list of { id, price }. A bundle also has parts, such as { id: 'set', price: 1500, parts: { mug: 1, tea: 2 } }, and holds no stock itself. Parts may be bundles too. Change available(products, stock, id) in src/stock.js, which says how many can be sold: for a bundle it is as many as can be made of its parts, counting all pieces it needs, also when two parts need the same product. A product that is not in stock counts as 0, and an unknown id gives 0. Then change sell(products, stock, basket), where basket is an object with the number of each id. It returns the new stock and does not change the old one. The basket as a whole must be possible: when there is not enough, it throws an Error with the message 'Not enough mug', naming the first product of the stock, in the order in which stock lists them, that is short. A product that is needed but not listed in stock is named after those. Products that are down to 0 stay in the stock with 0.`,
    start: { 'src/stock.js': R`export const available = (products, stock, id) => stock[id];

export function sell(products, stock, basket) {
  for (const id of Object.keys(basket)) {
    if (stock[id] < basket[id]) throw new Error('Not enough ' + id);
    stock[id] -= basket[id];
  }
  return stock;
}
`, 'src/shelf.js': R`import { available } from './stock.js';

export const shelf = (products, stock) => products.map((p) => p.id + ': ' + (available(products, stock, p.id) || 'sold out'));
` },
    hidden: T + R`import { available, sell } from '../src/stock.js'; import { shelf } from '../src/shelf.js';
const P = Object.freeze([{ id: 'mug', price: 700 }, { id: 'tea', price: 400 }, { id: 'set', price: 1500, parts: { mug: 1, tea: 2 } }, { id: 'box', price: 4000, parts: { set: 2, mug: 1 } }, { id: 'jar', price: 1 }]), S = Object.freeze({ mug: 5, tea: 7 });
test('available', () => { assert.deepEqual(['mug', 'tea', 'set', 'box', 'jar', 'what'].map((id) => available(P, S, id)), [5, 7, 3, 1, 0, 0]); assert.equal(available(P, { mug: 5 }, 'set'), 0); assert.equal(available(P, { mug: 6, tea: 99 }, 'box'), 2); assert.equal(available(P, { mug: 5, tea: 99 }, 'box'), 1); });
test('selling', () => { assert.deepEqual(sell(P, S, { set: 1, mug: 2 }), { mug: 2, tea: 5 }); assert.deepEqual(sell(P, S, { box: 1 }), { mug: 2, tea: 3 }); assert.deepEqual(sell(P, S, { mug: 5 }), { mug: 0, tea: 7 }); assert.deepEqual(sell(P, S, {}), { mug: 5, tea: 7 }); assert.deepEqual(S, { mug: 5, tea: 7 }); });
test('the whole basket', () => { assert.throws(() => sell(P, S, { set: 3, mug: 3 }), { message: 'Not enough mug' }); assert.throws(() => sell(P, S, { tea: 2, set: 3 }), { message: 'Not enough tea' }); assert.throws(() => sell(P, { tea: 0, mug: 0 }, { set: 1 }), { message: 'Not enough tea' }); });
test('not in stock', () => { assert.throws(() => sell(P, S, { jar: 1 }), { message: 'Not enough jar' }); assert.throws(() => sell(P, S, { jar: 1, tea: 8 }), { message: 'Not enough tea' }); });
test('shelf', () => assert.deepEqual(shelf(P, S), ['mug: 5', 'tea: 7', 'set: 3', 'box: 1', 'jar: sold out']));`,
    answer: { 'src/stock.js': R`function need(products, id, n, out = new Map()) { const p = products.find((x) => x.id === id); if (p?.parts) for (const [k, m] of Object.entries(p.parts)) need(products, k, n * m, out); else out.set(id, (out.get(id) ?? 0) + n); return out; }
export const available = (products, stock, id) => Math.min(...[...need(products, id, 1)].map(([k, n]) => Math.floor((stock[k] ?? 0) / n)));
export function sell(products, stock, basket) { const all = new Map(); for (const [id, n] of Object.entries(basket)) need(products, id, n, all); const short = [...Object.keys(stock), ...all.keys()].find((k) => (all.get(k) ?? 0) > (stock[k] ?? 0)); if (short !== undefined) throw new Error('Not enough ' + short); return Object.fromEntries(Object.entries(stock).map(([k, n]) => [k, n - (all.get(k) ?? 0)])); }
` } },
  { id: 'fix-comments', request: `The comments of this blog are put together wrongly. tree(comments) in src/tree.js gets a flat list of { id, parent, text, at } and returns the comments that answer nobody, each with a list replies, at every depth. 1: an answer that comes before its parent in the list is lost. The order of the list must not matter. 2: an answer to a comment that is not in the list is lost too. It is shown at the top level. 3: the comments given are changed. They must stay as they are. The top level is sorted by at with the newest first, and replies with the oldest first. With the same at the order of the list stays. A comment that has itself as its parent, or a ring of comments that answer each other, must not be lost or run forever: the comment of the ring that comes first in the list goes to the top level, with the others below it. Repair src/tree.js. Then add count(tree) to the same file, which counts all comments at every depth, and make src/show.js write 'Ana: Hi (2 replies)', where the number counts all answers below it at every depth, '1 reply' for one and nothing in brackets for none.`,
    start: { 'src/tree.js': R`// comments: [{ id, parent, name, text, at }], parent is null for a new thread
export function tree(comments) {
  const top = [], known = {};
  for (const c of comments) {
    c.replies = [];
    known[c.id] = c;
    if (c.parent === null) top.push(c);
    else if (known[c.parent]) known[c.parent].replies.push(c);
  }
  return top;
}
`, 'src/show.js': R`// One line for each comment, answers two spaces further in
export const show = (list, deep = 0) => list.flatMap((c) => [' '.repeat(deep * 2) + c.name + ': ' + c.text, ...show(c.replies, deep + 1)]);
` },
    hidden: T + R`import { count, tree } from '../src/tree.js'; import { show } from '../src/show.js';
const c = (id, parent, at = id) => Object.freeze({ id, parent, name: 'N' + id, text: 't', at }), ids = (l) => l.map((x) => (x.replies.length ? [x.id, ids(x.replies)] : x.id));
test('any order', () => { assert.deepEqual(ids(tree([c(3, 2), c(2, 1), c(1, null)])), [[1, [[2, [3]]]]]); assert.deepEqual(ids(tree(Object.freeze([c(1, null), c(2, 1), c(3, 1), c(4, null)]))), [4, [1, [2, 3]]]); });
test('parent is gone', () => assert.deepEqual(ids(tree([c(1, null), c(2, 99), c(3, 2)])), [[2, [3]], 1]));
test('sorted', () => { assert.deepEqual(ids(tree([c(1, null, 5), c(2, null, 9), c(3, null, 5), c(4, 1, 8), c(5, 1, 7), c(6, 1, 8)])), [2, [1, [5, 4, 6]], 3]); });
test('nothing is changed', () => { const l = [c(1, null), c(2, 1)]; assert.equal(tree(l)[0].text, 't'); assert.deepEqual(Object.keys(l[0]), ['id', 'parent', 'name', 'text', 'at']); assert.deepEqual(tree([]), []); });
test('rings', () => { assert.deepEqual(ids(tree([c(1, 1), c(2, 1)])), [[1, [2]]]); assert.deepEqual(ids(tree([c(2, 3), c(1, 2), c(3, 1)])), [[2, [[1, [3]]]]]); assert.deepEqual(ids(tree([c(9, 1), c(1, 2), c(2, 1)])), [[1, [2, 9]]]); });
test('count and show', () => { const t = tree([c(1, null), c(2, 1), c(3, 2), c(4, null)]); assert.equal(count(t), 4); assert.equal(count([]), 0); assert.deepEqual(show(t), ['N4: t', 'N1: t (2 replies)', '  N2: t (1 reply)', '    N3: t']); });`,
    answer: { 'src/tree.js': R`export function tree(comments) { const known = new Map(comments.map((c) => [c.id, { ...c, replies: [] }])), first = new Map(comments.map((c, i) => [c.id, i])), top = []; const inRing = (id) => { const seen = [id]; let p = known.get(id).parent; while (known.has(p) && !seen.includes(p)) { seen.push(p); p = known.get(p).parent; } return p === id && seen.every((x) => first.get(x) >= first.get(id)); }; for (const c of known.values()) { if (!known.has(c.parent) || inRing(c.id)) top.push(c); else known.get(c.parent).replies.push(c); } for (const c of known.values()) c.replies.sort((a, b) => a.at - b.at); return top.sort((a, b) => b.at - a.at); }
export const count = (list) => list.reduce((s, c) => s + 1 + count(c.replies), 0);
`, 'src/show.js': R`import { count } from './tree.js';
const more = (n) => (n ? ' (' + n + (n === 1 ? ' reply)' : ' replies)') : '');
export const show = (list, deep = 0) => list.flatMap((c) => [' '.repeat(deep * 2) + c.name + ': ' + c.text + more(count(c.replies)), ...show(c.replies, deep + 1)]);
` } },
  { id: 'fix-order-page', request: `The order form of this pizza place has faults. 1: the price in the element with id price is wrong when the number of pizzas is changed after the size. It must always be right for what is chosen now: Small is £8.00 and Large £11.50, for each pizza. 2: the button 'Order' sends the form even when the name is empty. Then it must not be sent, the element with id error shows 'Please write your name', and the focus goes to the field Name. A name of only spaces is empty too. The error goes away as soon as somebody types in the field Name. 3: a number below 1 or above 10 gives strange prices. The price is then '£0.00', the form is not sent, and the error is 'Between 1 and 10 pizzas', with the focus in the field Number. When both are wrong, the name comes first. Repair src/page.js. Then add a checkbox 'Extra cheese' to the form, with name cheese, that adds £1.20 for each pizza.`,
    start: { ...css, 'index.html': html('Pizza', `  <h1>Order a pizza</h1>\n  <form id="order" method="post" action="/order">\n    <p><label for="name">Name</label> <input id="name" name="name"></p>\n    <p><label for="size">Size</label> <select id="size" name="size"><option>Small</option><option>Large</option></select></p>\n    <p><label for="number">Number</label> <input id="number" name="number" type="number" value="1"></p>\n    <p>Price: <span id="price">£8.00</span></p>\n    <p id="error" role="alert"></p>\n    <button>Order</button>\n  </form>`), 'src/page.js': R`const size = document.getElementById('size');
const number = document.getElementById('number');
const price = document.getElementById('price');

size.addEventListener('change', () => {
  const each = size.value === 'Large' ? 11.5 : 8;
  price.textContent = '£' + (each * number.value).toFixed(2);
});
` },
    hidden: T + there, page: [{ name: 'the price follows', do: [['see', '£8.00'], ['fill', 'Number', '3'], ['see', '£24.00'], ['choose', 'Size', 'Large'], ['see', '£34.50'], ['fill', 'Number', '2'], ['see', '£23.00']] }, { name: 'a name is needed', do: [['fill', 'Name', '  '], ['press', 'Order'], ['not sent'], ['see', 'Please write your name'], ['focus', 'Name'], ['fill', 'Name', 'Ana'], ['hide', 'Please write your name'], ['press', 'Order'], ['sent']] }, { name: 'too many or none', do: [['fill', 'Name', 'Ana'], ['fill', 'Number', '11'], ['see', '£0.00'], ['press', 'Order'], ['not sent'], ['see', 'Between 1 and 10 pizzas'], ['focus', 'Number'], ['fill', 'Number', '10'], ['see', '£80.00'], ['press', 'Order'], ['sent']] }, { name: 'both wrong', do: [['fill', 'Number', '0'], ['press', 'Order'], ['not sent'], ['see', 'Please write your name'], ['hide', 'Between 1 and 10 pizzas'], ['focus', 'Name']] }, { name: 'extra cheese', do: [['press', 'Extra cheese'], ['see', '£9.20'], ['fill', 'Number', '2'], ['see', '£18.40'], ['count', 'form [name=cheese]', '1'], ['press', 'Extra cheese'], ['see', '£16.00']] }],
    answer: { 'index.html': html('Pizza', `  <h1>Order a pizza</h1>\n  <form id="order" method="post" action="/order" novalidate>\n    <p><label for="name">Name</label> <input id="name" name="name" aria-describedby="error"></p>\n    <p><label for="size">Size</label> <select id="size" name="size"><option>Small</option><option>Large</option></select></p>\n    <p><label for="number">Number</label> <input id="number" name="number" type="number" value="1" aria-describedby="error"></p>\n    <p><input id="cheese" name="cheese" type="checkbox"> <label for="cheese">Extra cheese</label></p>\n    <p>Price: <span id="price">£8.00</span></p>\n    <p id="error" role="alert"></p>\n    <button>Order</button>\n  </form>`), 'src/page.js': R`const $ = (i) => document.getElementById(i), ok = () => { const n = Number($('number').value); return Number.isInteger(n) && n >= 1 && n <= 10; };
const draw = () => { const each = ($('size').value === 'Large' ? 1150 : 800) + ($('cheese').checked ? 120 : 0); $('price').textContent = '£' + (ok() ? (each * $('number').value) / 100 : 0).toFixed(2); };
$('order').addEventListener('input', draw); $('order').addEventListener('change', draw); $('name').addEventListener('input', () => { $('error').textContent = ''; });
$('order').addEventListener('submit', (e) => { const wrong = !$('name').value.trim() ? ['Please write your name', 'name'] : !ok() ? ['Between 1 and 10 pizzas', 'number'] : null; $('error').textContent = wrong ? wrong[0] : ''; if (wrong) { e.preventDefault(); $(wrong[1]).focus(); } }); draw();
` } },
  { id: 'add-sorting', request: `Add sorting to the member table of this club page. The table with id members has the headings Name, Joined and Visits. Put a button with the word of the heading into each th. Pressing it sorts the rows by that column, first up, and pressing the same one again turns the order round. Another column starts up again. Names are sorted without regard to capitals, Joined by the date and Visits by the number, so 9 comes before 10. Rows that are equal keep the order they have in the file, in both directions. The th of the sorted column has aria-sort with 'ascending' or 'descending', and the other ones have no aria-sort. Nothing is sorted at the start. Add a field with the label 'Filter' above the table that shows only members whose name holds what is typed, without regard to capitals. Sorting and filter work together, and the element with id shown says '2 of 4 members'. The dates stay as they are written in the page.`,
    start: { ...css, 'index.html': html('Members', `  <h1>Members</h1>\n  <table id="members">\n    <thead><tr><th>Name</th><th>Joined</th><th>Visits</th></tr></thead>\n    <tbody>\n      <tr><td>dora</td><td>3 May 2025</td><td>10</td></tr>\n      <tr><td>Ben</td><td>12 January 2026</td><td>9</td></tr>\n      <tr><td>Anna</td><td>30 June 2024</td><td>9</td></tr>\n      <tr><td>Carl</td><td>1 February 2025</td><td>105</td></tr>\n    </tbody>\n  </table>`), 'src/page.js': R`// Marks members with many visits
for (const row of document.querySelectorAll('#members tbody tr')) {
  if (Number(row.cells[2].textContent) > 100) row.classList.add('regular');
}
` },
    hidden: T + there, page: [{ name: 'names', do: [['count', '#members th[aria-sort]', '0'], ['press', 'Name'], ['value', '#members tbody tr:nth-child(1) td:first-child', 'Anna'], ['value', '#members tbody tr:nth-child(4) td:first-child', 'dora'], ['count', '#members th[aria-sort=ascending]', '1'], ['press', 'Name'], ['value', '#members tbody tr:nth-child(1) td:first-child', 'dora'], ['count', '#members th[aria-sort=descending]', '1']] }, { name: 'dates', do: [['press', 'Joined'], ['value', '#members tbody tr:nth-child(1) td:first-child', 'Anna'], ['value', '#members tbody tr:nth-child(2) td:first-child', 'Carl'], ['value', '#members tbody tr:nth-child(4) td:first-child', 'Ben'], ['see', '30 June 2024']] }, { name: 'numbers and equal rows', do: [['press', 'Visits'], ['value', '#members tbody tr:nth-child(1) td:first-child', 'Ben'], ['value', '#members tbody tr:nth-child(2) td:first-child', 'Anna'], ['value', '#members tbody tr:nth-child(3) td:first-child', 'dora'], ['press', 'Visits'], ['value', '#members tbody tr:nth-child(1) td:first-child', 'Carl'], ['value', '#members tbody tr:nth-child(3) td:first-child', 'Ben'], ['press', 'Name'], ['value', '#members tbody tr:nth-child(1) td:first-child', 'Anna'], ['count', '#members th[aria-sort]', '1']] }, { name: 'filter', do: [['see', '4 of 4 members'], ['fill', 'Filter', 'A'], ['see', '3 of 4 members'], ['count', '#members tbody tr', '3'], ['press', 'Name'], ['fill', 'Filter', 'an'], ['see', '1 of 4 members'], ['see', 'Anna'], ['hide', 'Carl'], ['fill', 'Filter', ''], ['count', '#members tbody tr', '4'], ['count', '#members tr.regular', '1']] }],
    answer: { 'index.html': html('Members', `  <h1>Members</h1>\n  <p><label for="filter">Filter</label> <input id="filter"></p>\n  <p id="shown" role="status"></p>\n  <table id="members">\n    <thead><tr><th><button type="button">Name</button></th><th><button type="button">Joined</button></th><th><button type="button">Visits</button></th></tr></thead>\n    <tbody>\n      <tr><td>dora</td><td>3 May 2025</td><td>10</td></tr>\n      <tr><td>Ben</td><td>12 January 2026</td><td>9</td></tr>\n      <tr><td>Anna</td><td>30 June 2024</td><td>9</td></tr>\n      <tr><td>Carl</td><td>1 February 2025</td><td>105</td></tr>\n    </tbody>\n  </table>`), 'src/page.js': R`const body = document.querySelector('#members tbody'), rows = [...body.rows], th = [...document.querySelectorAll('#members th')], filter = document.getElementById('filter'); let col = -1, dir = 1;
for (const r of rows) if (Number(r.cells[2].textContent) > 100) r.classList.add('regular');
const key = [(t) => t.toLowerCase(), (t) => Date.parse(t + ' UTC'), Number], val = (r) => key[col](r.cells[col].textContent);
const draw = () => { const l = col < 0 ? rows : [...rows].sort((a, b) => dir * (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0)); body.append(...l); let n = 0; for (const r of rows) { r.hidden = !r.cells[0].textContent.toLowerCase().includes(filter.value.trim().toLowerCase()); if (!r.hidden) n++; } document.getElementById('shown').textContent = n + ' of ' + rows.length + ' members'; th.forEach((h, i) => (i === col ? h.setAttribute('aria-sort', dir > 0 ? 'ascending' : 'descending') : h.removeAttribute('aria-sort'))); };
th.forEach((h, i) => h.querySelector('button').addEventListener('click', () => { dir = i === col ? -dir : 1; col = i; draw(); })); filter.addEventListener('input', draw); draw();
` } },
  { id: 'fix-dialog', request: `The window for deleting a photo on this page does not work well. 1: the button 'Delete' of the second photo deletes the first one. The window must delete the photo whose button was pressed, and it asks 'Delete Lake?' with the name of that photo. 2: Escape does not close the window. It must close without deleting anything, just like the button 'Keep it'. 3: after closing, the focus is lost. It goes back to the button that opened the window, and when the photo was deleted, to the button of the next photo, or of the last one when there is no next. When no photo is left, the text 'No photos' is shown and the focus goes to it. Repair src/page.js. The window must be a dialog that opens with showModal, and when it opens, the focus is on 'Keep it'. Then add the element with id left that says '3 photos', '1 photo' or '0 photos'.`,
    start: { ...css, 'index.html': html('Photos', `  <h1>Photos</h1>\n  <ul id="photos">\n    <li>Forest <button type="button" aria-label="Delete Forest">Delete</button></li>\n    <li>Lake <button type="button" aria-label="Delete Lake">Delete</button></li>\n    <li>Harbour <button type="button" aria-label="Delete Harbour">Delete</button></li>\n  </ul>\n  <div id="ask" hidden>\n    <p id="question">Delete Forest?</p>\n    <button type="button" id="yes">Yes, delete</button>\n    <button type="button" id="no">Keep it</button>\n  </div>`), 'src/page.js': R`const ask = document.getElementById('ask');

for (const button of document.querySelectorAll('#photos button')) {
  button.addEventListener('click', () => {
    ask.hidden = false;
  });
}

document.getElementById('yes').addEventListener('click', () => {
  document.querySelector('#photos li').remove();
  ask.hidden = true;
});

document.getElementById('no').addEventListener('click', () => {
  ask.hidden = true;
});
` },
    hidden: T + there, page: [{ name: 'the right photo', do: [['see', '3 photos'], ['press', '[aria-label="Delete Lake"]'], ['see', 'Delete Lake?'], ['count', 'dialog:modal', '1'], ['focus', 'Keep it'], ['press', 'Yes, delete'], ['count', '#photos li', '2'], ['hide', 'Lake'], ['see', 'Forest'], ['see', '2 photos'], ['focus', '[aria-label="Delete Harbour"]']] }, { name: 'escape and keep', do: [['press', '[aria-label="Delete Harbour"]'], ['see', 'Delete Harbour?'], ['key', 'Escape'], ['hide', 'Delete Harbour?'], ['count', '#photos li', '3'], ['focus', '[aria-label="Delete Harbour"]'], ['press', '[aria-label="Delete Forest"]'], ['press', 'Keep it'], ['hide', 'Delete Forest?'], ['count', '#photos li', '3'], ['focus', '[aria-label="Delete Forest"]']] }, { name: 'the last in the row', do: [['press', '[aria-label="Delete Harbour"]'], ['press', 'Yes, delete'], ['focus', '[aria-label="Delete Lake"]']] }, { name: 'none left', do: [['hide', 'No photos'], ['press', '[aria-label="Delete Forest"]'], ['press', 'Yes, delete'], ['press', '[aria-label="Delete Lake"]'], ['press', 'Yes, delete'], ['see', '1 photo'], ['press', '[aria-label="Delete Harbour"]'], ['press', 'Yes, delete'], ['see', 'No photos'], ['see', '0 photos'], ['count', '#photos li', '0']] }],
    answer: { 'index.html': html('Photos', `  <h1>Photos</h1>\n  <p id="left" role="status">3 photos</p>\n  <p id="none" tabindex="-1" hidden>No photos</p>\n  <ul id="photos">\n    <li>Forest <button type="button" aria-label="Delete Forest">Delete</button></li>\n    <li>Lake <button type="button" aria-label="Delete Lake">Delete</button></li>\n    <li>Harbour <button type="button" aria-label="Delete Harbour">Delete</button></li>\n  </ul>\n  <dialog id="ask" aria-labelledby="question">\n    <p id="question"></p>\n    <button type="button" id="yes">Yes, delete</button>\n    <button type="button" id="no" autofocus>Keep it</button>\n  </dialog>`), 'src/page.js': R`const $ = (i) => document.getElementById(i), ask = $('ask'); let li = null;
for (const b of document.querySelectorAll('#photos button')) b.addEventListener('click', () => { li = b.closest('li'); $('question').textContent = b.getAttribute('aria-label') + '?'; ask.showModal(); $('no').focus(); });
$('no').addEventListener('click', () => ask.close()); $('yes').addEventListener('click', () => { const all = [...$('photos').children], i = all.indexOf(li), near = all[i + 1] ?? all[i - 1]; li.remove(); li = near ?? null; const n = all.length - 1; $('left').textContent = n + (n === 1 ? ' photo' : ' photos'); $('none').hidden = n > 0; ask.close(); });
ask.addEventListener('close', () => (li ? li.querySelector('button') : $('none')).focus());
` } },
  { id: 'add-wishes', request: `Add a wish list to this book shop page. Each book in the list with id books gets a button 'Save', which becomes 'Saved' with aria-pressed 'true' when the book is on the wish list, and pressing it again takes the book off and shows 'Save' with aria-pressed 'false'. The list with id wishes shows the saved books, the one that was saved last at the top, each as an li with the title and a button 'Remove'. Removing a book there also changes its button in the list of books. Without a saved book the text 'Nothing saved yet' is shown. The element with id total shows the price of all saved books together, such as '£21.98', and '£0.00' for none. The wish list is still there, in the same order, after the page is loaded again. When what is stored cannot be read, the page starts with an empty wish list. The prices are in data-price of each li in pence. The button 'Hide sold out' that is there already must go on working, and it does not change the wish list.`,
    start: { ...css, 'index.html': html('Books', `  <h1>Books</h1>\n  <p><button type="button" id="sold">Hide sold out</button></p>\n  <ul id="books">\n    <li data-id="b1" data-price="1299">The Long Walk</li>\n    <li data-id="b2" data-price="899" data-sold="yes">Salt and Stone</li>\n    <li data-id="b3" data-price="1010">Night Trains</li>\n  </ul>`), 'src/page.js': R`document.getElementById('sold').addEventListener('click', () => {
  for (const li of document.querySelectorAll('#books li')) {
    if (li.dataset.sold) li.hidden = !li.hidden;
  }
});
` },
    hidden: T + there, page: [{ name: 'nothing yet', do: [['see', 'Nothing saved yet'], ['see', '£0.00'], ['count', '#books button[aria-pressed=false]', '3'], ['count', '#wishes li', '0']] }, { name: 'saving', do: [['press', '#books li:nth-child(1) button'], ['press', '#books li:nth-child(2) button'], ['count', '#wishes li', '2'], ['count', '#books button[aria-pressed=true]', '2'], ['see', '£21.98'], ['see', 'Saved'], ['hide', 'Nothing saved yet'], ['press', '#books li:nth-child(1) button'], ['count', '#wishes li', '1'], ['see', '£8.99']] }, { name: 'removing below', do: [['press', '#books li:nth-child(3) button'], ['see', '£10.10'], ['press', '#wishes li:first-child button'], ['count', '#wishes li', '0'], ['count', '#books button[aria-pressed=true]', '0'], ['see', 'Nothing saved yet'], ['see', '£0.00']] }, { name: 'order and loading again', do: [['press', '#books li:nth-child(1) button'], ['press', '#books li:nth-child(3) button'], ['reload'], ['count', '#wishes li', '2'], ['see', '£23.09'], ['count', '#books button[aria-pressed=true]', '2'], ['press', '#wishes li:first-child button'], ['see', '£12.99'], ['count', '#books li:nth-child(3) button[aria-pressed=false]', '1']] }, { name: 'sold out still works', do: [['press', '#books li:nth-child(2) button'], ['press', 'Hide sold out'], ['count', '#books li', '2'], ['count', '#wishes li', '1'], ['see', '£8.99'], ['press', 'Hide sold out'], ['count', '#books li', '3']] }],
    answer: { 'index.html': html('Books', `  <h1>Books</h1>\n  <p><button type="button" id="sold">Hide sold out</button></p>\n  <ul id="books">\n    <li data-id="b1" data-price="1299">The Long Walk</li>\n    <li data-id="b2" data-price="899" data-sold="yes">Salt and Stone</li>\n    <li data-id="b3" data-price="1010">Night Trains</li>\n  </ul>\n  <h2>Wish list</h2>\n  <p id="none">Nothing saved yet</p>\n  <ul id="wishes"></ul>\n  <p>Total <span id="total"></span></p>`), 'src/page.js': R`const $ = (i) => document.getElementById(i), books = [...document.querySelectorAll('#books li')].map((li) => ({ li, id: li.dataset.id, title: li.textContent.trim(), price: Number(li.dataset.price) }));
$('sold').addEventListener('click', () => { for (const { li } of books) if (li.dataset.sold) li.hidden = !li.hidden; });
let l = []; try { const v = JSON.parse(localStorage.getItem('wishes') ?? '[]'); if (Array.isArray(v)) l = v.filter((id) => books.some((b) => b.id === id)); } catch {}
const flip = (id) => { l = l.includes(id) ? l.filter((x) => x !== id) : [id, ...l]; try { localStorage.setItem('wishes', JSON.stringify(l)); } catch {} draw(); }, but = (t, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', f); return b; };
for (const b of books) { b.but = but('Save', () => flip(b.id)); b.li.append(' ', b.but); }
const draw = () => { for (const b of books) { const on = l.includes(b.id); b.but.textContent = on ? 'Saved' : 'Save'; b.but.setAttribute('aria-pressed', String(on)); } const own = l.map((id) => books.find((b) => b.id === id)); $('wishes').replaceChildren(...own.map((b) => { const li = document.createElement('li'); li.append(b.title + ' ', but('Remove', () => flip(b.id))); return li; })); $('none').hidden = l.length > 0; $('total').textContent = '£' + (own.reduce((s, b) => s + b.price, 0) / 100).toFixed(2); }; draw();
` } },
];
