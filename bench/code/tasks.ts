// Five small coding tasks. `hidden` is never shown to the model. `answer` is a reference that proves the hidden test can be passed.
import type { Files } from '../../packs/code/files.ts';
import type { Visit } from '../../packs/code/page.ts';
export type Task = { id: string; request: string; start?: Files; hidden: string; page?: Visit[]; answer: Files }; // `page`: what a visitor does, also hidden
const T = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { readFileSync } from 'node:fs';\n";
export const tasks: Task[] = [
  { id: 'hours', request: `Write src/hours.js with a function isOpen(hours, day, time) for a restaurant website. hours is an object such as { mon: ['12:00', '22:00'], fri: ['18:00', '02:00'] }. day is one of mon, tue, wed, thu, fri, sat, sun and time is text like '13:30'. Return true when the place is open at that moment. The opening time counts as open, the closing time counts as closed. When the closing time is earlier than the opening time, the place closes after midnight on the next day, so fri 18:00 to 02:00 is still open on sat at 01:30. A day that is missing is closed.`,
    hidden: `${T}import { isOpen } from '../src/hours.js';
const h = { mon: ['12:00', '22:00'], fri: ['18:00', '02:00'], sun: ['20:00', '01:00'] };
test('normal day', () => { assert.equal(isOpen(h, 'mon', '13:30'), true); assert.equal(isOpen(h, 'mon', '11:59'), false); assert.equal(isOpen(h, 'mon', '23:00'), false); });
test('edges', () => { assert.equal(isOpen(h, 'mon', '12:00'), true); assert.equal(isOpen(h, 'mon', '22:00'), false); assert.equal(isOpen(h, 'sat', '02:00'), false); assert.equal(isOpen(h, 'fri', '18:00'), true); });
test('after midnight', () => { assert.equal(isOpen(h, 'sat', '01:30'), true); assert.equal(isOpen(h, 'fri', '23:59'), true); assert.equal(isOpen(h, 'fri', '01:30'), false); });
test('sunday night runs into monday', () => { assert.equal(isOpen(h, 'mon', '00:30'), true); assert.equal(isOpen(h, 'mon', '01:00'), false); });
test('missing day', () => { assert.equal(isOpen(h, 'tue', '13:00'), false); assert.equal(isOpen({}, 'mon', '13:00'), false); });`,
    answer: { 'src/hours.js': `const D = ['mon','tue','wed','thu','fri','sat','sun'];
export function isOpen(h, day, time) { const a = h[day], y = h[D[(D.indexOf(day) + 6) % 7]]; if (a && (a[1] < a[0] ? time >= a[0] : time >= a[0] && time < a[1])) return true; return !!y && y[1] < y[0] && time < y[1]; }\n` } },
  { id: 'basket', request: `Write src/basket.js for a pottery studio shop. Export total(items, code). items is a list of { price, qty } where price is in whole pence. Return an object { subtotal, discount, delivery, total }, all in whole pence. The code 'CLAY10' takes 10 percent off the subtotal, rounded down to whole pence. The code 'FIVER' takes 500 pence off, but never more than the subtotal. Codes work in small or capital letters, and an unknown or missing code gives no discount. Delivery is 395 pence, and free when the subtotal minus the discount is 5000 pence or more. An empty basket has no delivery cost.`,
    hidden: `${T}import { total } from '../src/basket.js';
const eq = (a, b) => assert.deepEqual({ ...a }, b);
test('no code', () => eq(total([{ price: 1200, qty: 2 }, { price: 350, qty: 1 }]), { subtotal: 2750, discount: 0, delivery: 395, total: 3145 }));
test('ten percent rounds down', () => eq(total([{ price: 999, qty: 1 }], 'clay10'), { subtotal: 999, discount: 99, delivery: 395, total: 1295 }));
test('fiver never more than the subtotal', () => { eq(total([{ price: 300, qty: 1 }], 'FIVER'), { subtotal: 300, discount: 300, delivery: 395, total: 395 }); eq(total([{ price: 900, qty: 1 }], 'Fiver'), { subtotal: 900, discount: 500, delivery: 395, total: 795 }); });
test('free delivery is judged after the discount', () => { eq(total([{ price: 5000, qty: 1 }]), { subtotal: 5000, discount: 0, delivery: 0, total: 5000 }); eq(total([{ price: 5000, qty: 1 }], 'CLAY10'), { subtotal: 5000, discount: 500, delivery: 395, total: 4895 }); eq(total([{ price: 5500, qty: 1 }], 'FIVER'), { subtotal: 5500, discount: 500, delivery: 0, total: 5000 }); });
test('empty and unknown', () => { eq(total([]), { subtotal: 0, discount: 0, delivery: 0, total: 0 }); eq(total([], 'FIVER'), { subtotal: 0, discount: 0, delivery: 0, total: 0 }); eq(total([{ price: 100, qty: 3 }], 'NOPE'), { subtotal: 300, discount: 0, delivery: 395, total: 695 }); });`,
    answer: { 'src/basket.js': `export function total(items, code = '') { const subtotal = items.reduce((n, i) => n + i.price * i.qty, 0), c = String(code ?? '').toUpperCase(); const discount = c === 'CLAY10' ? Math.floor(subtotal / 10) : c === 'FIVER' ? Math.min(500, subtotal) : 0; const delivery = !items.length || subtotal - discount >= 5000 ? 0 : 395; return { subtotal, discount, delivery, total: subtotal - discount + delivery }; }\n` } },
  { id: 'markdown', request: `Write src/markdown.js with a function toHtml(text) that turns simple Markdown into HTML for a blog. Lines starting with # or ## become <h1> or <h2>. Lines starting with "- " that follow each other become one <ul> with an <li> for each line. Other lines that follow each other become one <p>, joined with a space. An empty line ends a paragraph or a list. Inside any of these, **bold** becomes <strong>bold</strong> and [words](address) becomes <a href="address">words</a>. Turn &, < and > in the text into &amp;, &lt; and &gt;. A link whose address starts with javascript: becomes only its words. Join the blocks with a line break and add nothing else. Empty text gives ''.`,
    hidden: `${T}import { toHtml } from '../src/markdown.js';
test('headings and paragraphs', () => assert.equal(toHtml('# Hello\\n\\nOne\\ntwo\\n\\n## Next\\n\\nThree'), '<h1>Hello</h1>\\n<p>One two</p>\\n<h2>Next</h2>\\n<p>Three</p>'));
test('lists', () => { assert.equal(toHtml('- a\\n- b\\n\\nend'), '<ul><li>a</li><li>b</li></ul>\\n<p>end</p>'); });
test('inline', () => assert.equal(toHtml('A **big** [link](https://a.co/x) and **two**'), '<p>A <strong>big</strong> <a href="https://a.co/x">link</a> and <strong>two</strong></p>'));
test('inline in headings and lists', () => { assert.equal(toHtml('## A **b**'), '<h2>A <strong>b</strong></h2>'); assert.equal(toHtml('- [x](/y)'), '<ul><li><a href="/y">x</a></li></ul>'); });
test('escapes', () => { assert.equal(toHtml('Salt & <b>pepper</b>'), '<p>Salt &amp; &lt;b&gt;pepper&lt;/b&gt;</p>'); assert.equal(toHtml('# <script>'), '<h1>&lt;script&gt;</h1>'); });
test('unsafe link', () => { const h = toHtml('[hi](javascript:x) there'); assert.equal(h, '<p>hi there</p>'); });
test('unsafe link in capitals or after a space', () => { for (const a of ['JavaScript:x', ' javascript:x']) assert.doesNotMatch(toHtml('[hi](' + a + ')'), /href/i, a); });
test('empty', () => assert.equal(toHtml(''), ''));`,
    answer: { 'src/markdown.js': `const inline = (s) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\\*\\*(.+?)\\*\\*/g,'<strong>$1</strong>').replace(/\\[([^\\]]+)\\]\\(([^)]+)\\)/g,(m,w,a)=>/^\\s*javascript:/i.test(a)?w:'<a href="'+a.replaceAll('"','&quot;')+'">'+w+'</a>');
export function toHtml(text) { const out = []; let p = [], l = []; const end = () => { if (p.length) out.push('<p>'+inline(p.join(' '))+'</p>'); if (l.length) out.push('<ul>'+l.map((x)=>'<li>'+inline(x)+'</li>').join('')+'</ul>'); p = []; l = []; };
for (const line of text.split('\\n')) { const h = line.match(/^(##?) (.*)$/); if (!line.trim()) end(); else if (h) { end(); out.push('<h'+h[1].length+'>'+inline(h[2])+'</h'+h[1].length+'>'); } else if (line.startsWith('- ')) { if (p.length) end(); l.push(line.slice(2)); } else { if (l.length) end(); p.push(line.trim()); } } end(); return out.join('\\n'); }\n` } },
  { id: 'fix', request: `Two things are wrong in this booking code. 1: free(bookings, table, start, end) refuses a booking that starts exactly when another one ends, but that should be allowed. 2: add() changes the list it is given, but it must return a new list and leave the old one alone. Repair both. Then add cancel(bookings, id) to src/bookings.js, which returns a new list without that booking and throws an Error with the message 'No such booking' when the id is not there. Everything else must keep working.`,
    start: { 'src/bookings.js': `import { minutes } from './time.js';

// Is this table free from start to end?
export function free(bookings, table, start, end) {
  return !bookings.some((b) => b.table === table && minutes(start) <= minutes(b.end) && minutes(end) >= minutes(b.start));
}

export function add(bookings, booking) {
  if (minutes(booking.end) <= minutes(booking.start)) throw new Error('The end must be after the start');
  if (!free(bookings, booking.table, booking.start, booking.end)) throw new Error('This table is taken');
  const id = Math.max(0, ...bookings.map((b) => b.id)) + 1;
  bookings.push({ ...booking, id });
  return bookings;
}
`, 'src/time.js': `// '18:30' becomes 1110\nexport const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));\n`,
      'test/bookings.test.js': `import test from 'node:test';
import assert from 'node:assert/strict';
import { add, free } from '../src/bookings.js';
const one = [{ id: 1, table: 4, start: '18:00', end: '20:00' }];
test('a table is taken while someone sits there', () => { assert.equal(free(one, 4, '19:00', '21:00'), false); assert.equal(free(one, 5, '19:00', '21:00'), true); });
test('a booking gets the next id', () => { assert.equal(add(one.slice(), { table: 5, start: '18:00', end: '19:00' }).at(-1).id, 2); });
` },
    hidden: `${T}import { add, cancel, free } from '../src/bookings.js';
const one = () => [{ id: 1, table: 4, start: '18:00', end: '20:00' }];
test('touching times are free', () => { assert.equal(free(one(), 4, '20:00', '21:00'), true); assert.equal(free(one(), 4, '17:00', '18:00'), true); });
test('overlap is still refused', () => { for (const [a, b] of [['19:59', '21:00'], ['17:00', '18:01'], ['18:30', '19:00'], ['17:00', '21:00'], ['18:00', '20:00']]) assert.equal(free(one(), 4, a, b), false, a + b); });
test('add leaves the old list alone', () => { const l = Object.freeze(one()); const n = add(l, { table: 4, start: '20:00', end: '21:00', name: 'Ada' }); assert.equal(l.length, 1); assert.equal(n.length, 2); assert.deepEqual(n[1], { id: 2, table: 4, start: '20:00', end: '21:00', name: 'Ada' }); });
test('add still refuses', () => { assert.throws(() => add(one(), { table: 4, start: '19:00', end: '21:00' }), /This table is taken/); assert.throws(() => add([], { table: 4, start: '19:00', end: '19:00' }), /The end must be after the start/); });
test('cancel', () => { const l = Object.freeze([...one(), { id: 7, table: 2, start: '18:00', end: '19:00' }]); assert.deepEqual(cancel(l, 1).map((b) => b.id), [7]); assert.equal(l.length, 2); assert.throws(() => cancel(l, 3), { message: 'No such booking' }); });
test('time.js is untouched', () => assert.match(readFileSync(new URL('../src/time.js', import.meta.url), 'utf8'), /slice\\(0, 2\\)/));`,
    answer: { 'src/bookings.js': `import { minutes } from './time.js';
export const free = (l, table, s, e) => !l.some((b) => b.table === table && minutes(s) < minutes(b.end) && minutes(e) > minutes(b.start));
export function add(l, b) { if (minutes(b.end) <= minutes(b.start)) throw new Error('The end must be after the start'); if (!free(l, b.table, b.start, b.end)) throw new Error('This table is taken'); return [...l, { ...b, id: Math.max(0, ...l.map((x) => x.id)) + 1 }]; }
export function cancel(l, id) { if (!l.some((b) => b.id === id)) throw new Error('No such booking'); return l.filter((b) => b.id !== id); }\n` } },
  { id: 'form', request: `Build a contact form page for a boxing gym called Southpaw. index.html loads styles.css and src/form.js as a module. The form has id contact and three fields: name, email and message, a textarea. Each field has a label tied to it and a place for its error with id name-error, email-error and message-error, which the field points to with aria-describedby. src/form.js exports check(values), where values is { name, email, message }. It returns an object with a short text for each field that is wrong, and {} when all is well. Spaces at the start and end do not count. name must be filled in. email must be filled in and have one @ with something before it and a dot somewhere after it with text on both sides of that dot. message needs at least 10 characters. When the form is sent with mistakes, the page shows the texts, does not send, and moves the focus to the first wrong field. Importing src/form.js in Node, where there is no page, must not fail.`,
    hidden: `${T}import { check } from '../src/form.js';
const ok = { name: 'Ada', email: 'ada@gym.co', message: 'I want to box' }, keys = (v) => Object.keys(check({ ...ok, ...v })).sort();
test('all is well', () => { assert.deepEqual({ ...check(ok) }, {}); assert.deepEqual(keys({ name: '  Ada ', email: ' ada@gym.co ' }), []); });
test('empty', () => { assert.deepEqual(Object.keys(check({ name: '', email: '', message: '' })).sort(), ['email', 'message', 'name']); assert.deepEqual(keys({ name: '   ' }), ['name']); for (const t of Object.values(check({ name: '', email: '', message: '' }))) assert.ok(typeof t === 'string' && t.length > 3); });
test('email', () => { for (const e of ['ada', '@gym.co', 'ada@gym', 'ada@.co', 'ada@gym.', 'a@b@gym.co']) assert.deepEqual(keys({ email: e }), ['email'], e); for (const e of ['a.b@gym.co.uk', 'a+b@g-m.io']) assert.deepEqual(keys({ email: e }), [], e); });
test('message', () => { assert.deepEqual(keys({ message: '123456789' }), ['message']); assert.deepEqual(keys({ message: '1234567890' }), []); assert.deepEqual(keys({ message: '   12345   ' }), ['message']); });
test('page', () => { const h = readFileSync(new URL('../index.html', import.meta.url), 'utf8'); assert.match(h, /<html[^>]*\\blang=/); assert.match(h, /<title>[^<]+<\\/title>/); assert.match(h, /name=["']viewport["']/); assert.match(h, /<form[^>]*\\bid=["']contact["']/); assert.match(h, /<link[^>]*styles\\.css/); assert.match(h, /<script(?=[^>]*type=["']module["'])(?=[^>]*src=["'](\\.\\/)?src\\/form\\.js["'])/); assert.match(h, /Southpaw/); assert.match(h, /<button|type=["']submit["']/);
  for (const f of ['name', 'email', 'message']) { const el = [...h.matchAll(/<(?:input|textarea)\\b[^>]*>/g)].map((m) => m[0]).find((x) => new RegExp('name=["\\']' + f + '["\\']').test(x)); assert.ok(el, f); const id = el.match(/\\bid=["']([^"']+)["']/)?.[1]; assert.ok(id, f + ' id'); assert.match(h, new RegExp('<label[^>]*for=["\\']' + id + '["\\']')); assert.match(el, new RegExp('aria-describedby=["\\'][^"\\']*' + f + '-error')); assert.match(h, new RegExp('id=["\\']' + f + '-error["\\']')); } assert.match(h, /<textarea/); });
test('styles exist', () => assert.ok(readFileSync(new URL('../styles.css', import.meta.url), 'utf8').length > 50));`,
    page: [{ name: 'a correct message is really sent', do: [['fill', '[name=name]', 'Ada'], ['fill', '[name=email]', 'ada@gym.co'], ['fill', '[name=message]', 'I want to start boxing'], ['press', 'form#contact button'], ['sent']] },
      { name: 'an empty form is not sent and shows why', do: [['press', 'form#contact button'], ['not sent'], ['see', '#name-error'], ['focus', '[name=name]']] },
      { name: 'the focus goes to the first wrong field', do: [['fill', '[name=name]', 'Ada'], ['press', 'form#contact button'], ['not sent'], ['focus', '[name=email]']] }],
    answer: { 'src/form.js': `export function check(v) { const e = {}, t = (k) => String(v[k] ?? '').trim(); if (!t('name')) e.name = 'Enter your name'; if (!/^[^@\\s]+@[^@\\s.]+(\\.[^@\\s.]+)+$/.test(t('email'))) e.email = 'Enter your email'; if (t('message').length < 10) e.message = 'Write at least 10 characters'; return e; }\nif (typeof document !== 'undefined') { const f = document.getElementById('contact'); f.addEventListener('submit', (ev) => { const e = check(Object.fromEntries(new FormData(f))); for (const k of ['name', 'email', 'message']) document.getElementById(k + '-error').textContent = e[k] ?? ''; const bad = Object.keys(e)[0]; if (bad) { ev.preventDefault(); f.elements[bad].focus(); } }); }\n`,
      'styles.css': 'body { font-family: sans-serif; margin: 40px; color: #222; background: #fafafa; }\n',
      'index.html': `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Southpaw</title><link rel="stylesheet" href="styles.css"><script type="module" src="src/form.js"></script></head><body><form id="contact">${['name', 'email'].map((f) => `<label for="${f}">${f}</label><input id="${f}" name="${f}" aria-describedby="${f}-error"><p id="${f}-error"></p>`).join('')}<label for="message">message</label><textarea id="message" name="message" aria-describedby="message-error"></textarea><p id="message-error"></p><button>Send</button></form></body></html>\n` } },
];
