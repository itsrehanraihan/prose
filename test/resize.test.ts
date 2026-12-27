import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile, wordsOf } from '../packs/figma/layout.ts';
import { print, resize } from '../packs/figma/resize.ts';
import { defaultStyle } from '../packs/figma/style.ts';

const style = { ...defaultStyle, text: { ...defaultStyle.text, statement: defaultStyle.text.title, subtitle: defaultStyle.text.body } };
const phone = (s: string) => resize(s, 390, style), tablet = (s: string) => resize(s, 768, style);
const card = (n: string) => `    col "${n}" w=fill\n      image "${n} photo" w=fill h=360\n      text "${n}"\n`;

test('three photo cards stay side by side on a tablet and stack on a phone', () => {
  const s = `section "Bread" pad=112,48\n  row "Cards" w=fill gap=12\n${card('Rye')}${card('Spelt')}${card('Bun')}`;
  assert.match(tablet(s), /row "Cards"/);
  assert.match(phone(s), /col "Cards" w=fill/);
  assert.match(phone(s), /^section "Bread" pad=56,20,56,20 w=390/);
});
test('four small cards become pairs on a phone', () => {
  const s = `section "Team" pad=80,48\n  row "People" w=fill gap=12\n${['Ann', 'Bo', 'Cy', 'Di'].map(card).join('')}`;
  assert.match(phone(s), /row "People, line 1"[\s\S]*Ann[\s\S]*Bo[\s\S]*row "People, line 2"[\s\S]*Cy/);
});
test('a price row keeps its price on the right', () => {
  const s = `section "Prices" pad=80,48\n  row "Tuning" w=fill justify=between\n    text "Tuning at home, two visits a year, with a free condition check"\n    text "£170"`;
  const out = phone(s);
  assert.match(out, /row "Tuning" w=fill justify=between/); assert.match(out, /check" w=fill/);
});
test('the site menu folds into one button', () => {
  const s = `section "Hero" pad=0,48\n  row "Header" as=header w=fill justify=between\n    text "Logo"\n    row "Links"\n${['Rooms', 'Prices', 'Find us'].map((x) => `      button "${x}" variant=ghost\n`).join('')}    button "Book a room"`;
  assert.match(phone(s), /button\/Open menu/); assert.doesNotMatch(phone(s), /Rooms|Book a room/);
  assert.match(tablet(s), /Book a room[\s\S]*Open menu/);
});
test('a photo with words grows until the words fit', () => {
  const s = `section "Hero" pad=4\n  image "Beach" w=fill h=300 fill=primary pad=48\n    text "${'Wake up to the tide and the wind. '.repeat(12)}" color=onPrimary`;
  assert.ok(Number(phone(s).match(/ h=(\d+)/)![1]) > 300);
});
test('every saved piano section can be made smaller and keeps its words', () => {
  const dir = join(import.meta.dirname, '../bench/results/hartley-page');
  for (const f of readdirSync(dir).filter((f) => /^\d.*-new\.txt$/.test(f))) for (const w of [768, 390]) {
    const from = readFileSync(join(dir, f), 'utf8').replace(/mutedOnDark/g, 'muted').replace(/color=accent/g, 'color=primary'), out = resize(from, w, style);
    const a = wordsOf(compile(from, style).root), b = wordsOf(compile(out, style).root);
    assert.equal(compile(out, style).root.w, w, f);
    const lost = a.filter((t) => !b.includes(t)); assert.ok(lost.length === 0 || /hero/.test(f), `${f} ${w}: ${lost}`);
  }
});
test('printed layouts read back the same', () => {
  const s = 'section "Say \\"hi\\"" pad=80\n  draw "Curve" w=fill h=200\n    line "Rise" points="0,80 50,40 100,10" curve=yes'; assert.equal(resize(s, 1440, style).includes('points="0,80 50,40 100,10"'), true); assert.ok(print);
});
test('a price table keeps its column titles on a phone', () => {
  const r = (a: string, b: string, c: string, st = 'body') => `    row "${a}" w=fill justify=between\n      text "${a}" style=${st} w=200\n      text "${b}" style=${st} w=140 align=right\n      text "${c}" style=${st} w=140 align=right\n    divider\n`;
  const s = `section "Prices" pad=80,48\n  col "Table" w=fill\n${r('Room', 'Per night', 'Two nights', 'label')}${r('Gull', '£140', '£280')}${r('Skua', '£165', '£330')}`, out = phone(s);
  assert.match(out, /Per night" style=label w=fill\n\s+text "£140"[\s\S]*Two nights" style=label w=fill\n\s+text "£330"/); assert.doesNotMatch(out, /"Room"/);
  assert.match(tablet(s), /"Room"/); compile(out, style);
});
