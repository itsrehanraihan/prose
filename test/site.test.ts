import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compare, lookAt } from '../packs/code/look.ts';
import { labels, makeSite } from '../packs/code/site.ts';
import { compile } from '../packs/figma/layout.ts';
import { defaultStyle } from '../packs/figma/style.ts';
import { choose, needed, wrongChoice, writeSite, type Page } from '../src/site.ts';

const hero = (menu: string, w: number, size = 'row') => compile(`section "Open" w=${w} pad=20\n  row "Site menu" as=header w=fill justify=between\n    text "Rye & Co"\n${menu}\n  text "Bread <by> hand" style=display w=fill\n  ${size} "Facts" w=fill gap=12\n    text "£4 a loaf" w=fill\n    text "Baked at 5" w=fill`, defaultStyle);
const wide = '    row "Links" gap=20\n      button "Bread" variant=ghost\n      button "Visit" variant=ghost\n      button "Write" variant=ghost', small = '    row "button/Open menu" w=48 h=48 align=center justify=center\n      icon "menu"';
const end = (w: number) => compile(`section "Visit us" w=${w} pad=20\n  text "Visit us" style=title\n  text "hi@rye.co"`, defaultStyle), bread = (w: number) => compile(`section "The bread" w=${w} pad=20\n  text "The bread" style=title\n  col "Tall" w=fill h=900\n    text "Rye, wheat and oat"`, defaultStyle);
const styles = { desktop: defaultStyle, tablet: defaultStyle, phone: defaultStyle };
const page = { request: 'Rye & Co, a bakery', plan: { name: 'Rye & Co', sections: [] }, look: {}, styles, photos: [], sections: [{ name: 'Open', at: { desktop: hero(wide, 1440), tablet: hero(wide, 810), phone: hero(small, 360, 'col') } }, { name: 'The bread', at: { desktop: bread(1440), tablet: bread(810), phone: bread(360) } }, { name: 'Visit us', at: { desktop: end(1440), tablet: end(810), phone: end(360) } }] } as unknown as Page;
const good = { title: 'Rye & Co, a bakery', description: 'Bread by hand from Rye & Co, baked at 5 every morning, at £4 a loaf.', links: { Bread: '#the-bread', Visit: '#visit-us', Write: 'mailto:hi@rye.co' } };

test('three layouts become one page, each word once', () => {
  const f = makeSite({ name: 'Rye', title: 'Rye', description: 'x', sections: page.sections, styles, photos: [], links: good.links }), h = f['index.html'];
  assert.equal(h.match(/£4 a loaf/g)!.length, 1); assert.equal(h.match(/<h1/g)!.length, 1); assert.match(h, /<h1[^>]*>Bread &lt;by&gt; hand<\/h1>/); assert.match(h, /<h2[^>]*>The bread/); assert.match(h, /href="#the-bread"/); assert.match(h, /<nav[^>]*id="site-links"/); assert.match(h, /aria-label="Open menu"/); assert.match(h, /mailto:hi@rye.co/);
  assert.match(f['styles.css'], /@media \(max-width: 699px\) \{[^@]*\.facts \{ flex-direction: column;/); assert.doesNotMatch(h + f['styles.css'], /undefined|NaN/);
  assert.deepEqual(labels(page.sections), ['Bread', 'Visit', 'Write', 'Open menu']); assert.deepEqual(needed(page), ['Bread', 'Visit', 'Write']);
});
test('links that cannot be right are refused', () => {
  assert.deepEqual(wrongChoice(good, page), []);
  assert.match(wrongChoice({ ...good, links: { ...good.links, Visit: '#contact' } }, page).join(), /"Visit" leads to #contact, which does not exist/); assert.match(wrongChoice({ ...good, links: { ...good.links, Visit: '#open' } }, page).join(), /cannot lead there/);
  assert.match(wrongChoice({ ...good, links: { ...good.links, Write: 'mailto:other@rye.co' } }, page).join(), /does not exist/); assert.match(wrongChoice({ ...good, links: { Bread: '#the-bread' } } as never, page).join(), /"Visit" has no link/); assert.match(wrongChoice({ ...good, description: `${good.description} Since 1984.` }, page).join(), /1984 is not on the page/);
});
test('the model repairs a wrong link', async () => {
  const seen: string[] = [], answers = [{ ...good, links: { ...good.links, Bread: '#shop' } }, good];
  const c = await choose(page, { ask: (async (m: { content: string }[]) => { seen.push(m.at(-1)!.content); return { text: JSON.stringify(answers.shift()), seconds: 0, inputTokens: 0, outputTokens: 0 }; }) as never });
  assert.deepEqual(c, good); assert.match(seen[1], /"Bread" leads to #shop/);
});
test('pictures are compared by place and strength', () => { const p = (c: string, h = 64) => ({ w: 64, h, at: (_: number, y: number) => (y < 16 ? c : '#808080') }); assert.equal(compare(p('#808080'), p('#828282')).same, 100); assert.equal(compare(p('#ff0000'), p('#808080')).same, 75); assert.equal(compare(p('#808080', 32), p('#808080')).same, 50); });
test('a real browser finds nothing wrong in a good site, and says what is wrong in a broken one', { skip: !existsSync('/Applications/Google Chrome.app') }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'prose-site-')), size = [{ size: 'phone', width: 360 }];
  try {
    const files = writeSite(page, good, dir); assert.deepEqual((await lookAt(dir, size))[0].problems, []);
    writeFileSync(join(dir, 'src/site.js'), 'throw new Error("no menu")'); writeFileSync(join(dir, 'styles.css'), `${files['styles.css']}\n.the-bread { min-width: 700px; }`);
    const bad = (await lookAt(dir, size))[0].problems.join('|'); assert.match(bad, /too wide/); assert.match(bad, /menu does not open/); assert.match(bad, /no menu/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('a button the model cannot place never costs the website', async () => {
  const seen: string[] = [], stuck = { ...good, title: 'Rye & Co \u2014 a bakery', links: { ...good.links, Visit: '#open' } };
  const c = await choose(page, { ask: (async (m: { content: string }[]) => { seen.push(m.at(-1)!.content); return { text: JSON.stringify(stuck), seconds: 0, inputTokens: 0, outputTokens: 0 }; }) as never });
  assert.equal(seen.length, 4); assert.match(seen[0], /"Visit" may lead to mailto:hi@rye\.co #the-bread #visit-us/); assert.match(seen[1], /cannot lead there\. Use one of mailto:hi@rye\.co #the-bread #visit-us/);
  assert.deepEqual(c.guessed, ['Visit']); assert.deepEqual(wrongChoice(c, page), []); assert.doesNotMatch(c.title, /\u2014/);
});
test('labels of a drawing stand where each size puts them and never stick out', async () => {
  const at = (w: number, y: number) => compile(`section "Steps" w=${w} pad=20\n  text "Steps" style=display\n  draw "Path" w=fill h=180\n    line "Way" points="5,50 95,50" curve=no color=text size=1\n    label "Drop off your bike" at=95,${y} color=text`, defaultStyle);
  const f = makeSite({ name: 'Rye', title: 'Rye', description: 'x', sections: [{ name: 'Steps', at: { desktop: at(1440, 28), tablet: at(810, 28), phone: at(360, 71) } }], styles, photos: [], links: {} });
  assert.match(f['styles.css'], /left: clamp\(\d+px, 95%, calc\(100% - \d+px\)\);\s+top: 28%/); assert.match(f['styles.css'], /@media \(max-width: 699px\) \{[^@]*top: 71%/); assert.doesNotMatch(f['index.html'], /class="mark[^>]*style=/);
});
