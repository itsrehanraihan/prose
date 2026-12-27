import test from 'node:test';
import assert from 'node:assert/strict';
import { compileHtml, htmlGuide } from '../packs/figma/html.ts';
import { compile, formatGuide, LayoutError } from '../packs/figma/layout.ts';
import { defaultFormat } from '../packs/figma/formats.ts';
import { tasks } from '../bench/common.ts';

const problems = (src: string) => { try { compileHtml(src); return []; } catch (e) { assert.ok(e instanceof LayoutError, String(e)); return e.problems.map((p) => `${p.line}: ${p.message}`); } };
const card = (inner: string, css = '') => `<div class="card" aria-label="Test" style="width:360px;${css}">\n${inner}\n</div>`;
const kids = (inner: string, css = '') => compileHtml(card(inner, css)).root.children as any[];

test('the HTML example gives exactly the same layout as the line example', () => {
  const h = htmlGuide(), l = formatGuide();
  assert.deepEqual(compileHtml(h.slice(h.indexOf('Example:') + 9)), compile(l.slice(l.indexOf('Example:') + 9)));
});
test('edit tasks start from the same layout in both formats', () => {
  for (const t of tasks.filter((t) => t.start)) assert.deepEqual(compileHtml(t.startHtml!), compile(t.start!), t.id);
});
test('accepts a full page, code fence, comments and entities', () => {
  const { root } = compileHtml('```html\n<!DOCTYPE html>\n<html><head><title>x</title></head><body><!-- hi -->' + card('<p>Tom &amp; Ann<br>say <b>hi</b></p>') + '</body></html>\n```');
  assert.equal((root.children[0] as any).text, 'Tom & Ann say hi');
});
test('flex rows, space-between and flex:1', () => {
  const [row] = kids('<div aria-label="Pair" style="display:flex;width:100%;gap:8px;justify-content:space-between"><div aria-label="Left side" style="flex:1"><p>A</p><p>B</p></div><span>C</span></div>');
  assert.equal(row.dir, 'row'); assert.equal(row.justify, 'between'); assert.equal(row.gap, 8);
  assert.equal(row.children[0].w, 'fill'); assert.equal(row.children[0].dir, 'col');
});
test('buttons stretch in a flex column, as in a browser', () => {
  const [col] = kids('<div aria-label="Actions" style="display:flex;flex-direction:column"><button>Go</button><a>Skip</a></div>');
  assert.deepEqual(col.children.map((c: any) => c.w), ['fill', 'hug']);
});
test('text in a centered column is centered', () => {
  const [col] = kids('<div aria-label="Intro" style="display:flex;flex-direction:column;align-items:center"><h1>Hi</h1></div>');
  assert.equal(col.children[0].align, 'center');
});
test('fields: label before, label around, and wrapped in a div', () => {
  for (const f of ['<label>Email</label><input>', '<label>Email <input></label>', '<div><label>Email</label><input></div>', '<input aria-label="Email">'])
    assert.equal(kids(f)[0].name, 'field/Email', f);
});
test('a list item with an icon and text becomes a row', () => {
  const [list] = kids('<ul aria-label="Features"><li><i data-icon="check"></i> Fast</li></ul>');
  assert.equal(list.name, 'list/Features');
  assert.equal(list.children[0].dir, 'row'); assert.equal(list.children[0].name, 'item/Fast');
});
test('round avatars and color inheritance', () => {
  const [img, box] = kids('<div aria-label="Avatar" style="width:40px;height:40px;border-radius:50%;background:var(--subtle)"></div><div aria-label="Banner" style="background:var(--primary);color:var(--on-primary);padding:8px 12px"><p>Hi</p></div>');
  assert.equal(img.type, 'box'); assert.equal(img.radius, 20);
  assert.deepEqual(box.pad, [8, 12, 8, 12]); assert.equal(box.children[0].color, 'onPrimary');
});
for (const [name, src, want] of [
  ['empty', '', /empty/],
  ['wrong root', '<div><p>x</p></div>', /first element must be/],
  ['text around it', 'Here you go: ' + card('<p>x</p>'), /only one root/],
  ['raw color', card('<p style="color:#f00">x</p>'), /2: color: #f00 is not a color token/],
  ['font size', card('<p style="font-size:14px">x</p>'), /Use class=/],
  ['grid', card('<div aria-label="G" style="display:grid"><p>x</p></div>'), /display: grid/],
  ['margin', card('<p style="margin-top:4px">x</p><p>y</p>'), /margin-top is not supported/],
  ['style tag', card('<style>p{}</style>'), /<style> is not allowed/],
  ['script', card('<script>alert(1)</script>'), /<script> is not allowed/],
  ['no name', card('<div style="gap:4px"><p>x</p><p>y</p></div>'), /needs aria-label/],
  ['never closed', '<div class="card" aria-label="A"><p>x', /never closed/],
  ['bad icon', card('<i data-icon="rocket"></i>'), /no icon/],
] as [string, string, RegExp][]) test(`rejects: ${name}`, () => assert.match(problems(src).join('\n'), want));
test('the faster line format is the default', () => assert.equal(defaultFormat, 'lines'));
test('h1 is larger in a desktop section than on a phone', () => {
  const h1 = (kind: string) => (compileHtml(`<div class="${kind}" aria-label="Test"><h1>Hi</h1></div>`).root.children[0] as any).style;
  assert.equal(h1('section'), 'display'); assert.equal(h1('screen'), 'title');
});
test('bottom menu buttons put the icon above the label and share the width', () => {
  const [nav] = kids('<footer aria-label="Menu" style="display:flex"><button class="ghost" style="flex:1;flex-direction:column"><i data-icon="home" style="color:var(--muted)"></i><span class="caption">Home</span></button></footer>'.replace('home"', 'bell"'));
  const b = nav.children[0];
  assert.equal(b.dir, 'col'); assert.equal(b.w, 'fill'); assert.deepEqual(b.children.map((c: any) => [c.type, c.color]), [['icon', 'muted'], ['text', 'muted']]);
});
