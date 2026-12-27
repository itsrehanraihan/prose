import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile } from '../packs/figma/layout.ts';
import { chooseLook, copyRules, designWith, neatRules, readSkill, styleOf, titleRule, upgrade, wrongLook, type Look } from '../src/taste.ts';

const fonts = { Fraunces: ['Regular'], Onest: ['Regular', 'Medium'] };
const look = (more = {}): Look => ({ name: 'Rise / Bakery', idea: 'Warm and early', displayFont: 'Fraunces', textFont: 'Onest', corners: { control: 4, panel: 8 }, colors: { ground: '#F2EFEB', surface: '#F8F6F3', surfaceAlt: '#E7E3DE', ink: '#14110D', secondary: '#5F5952', border: '#C9C3BB', accent: '#8A6A3B', plate: '#14110D', textOnPlate: '#E8E4DE', mutedOnPlate: '#9C948A', borderOnPlate: '#3A352E' }, ...more });
const says = (...replies: object[]) => { const seen: any[] = []; return { seen, ask: async (m: any) => { seen.push(m); return { text: JSON.stringify(replies[Math.min(seen.length, replies.length) - 1]), inputTokens: 1, outputTokens: 1, seconds: 0 }; } }; };

test('a good look passes, weak or missing parts are named', () => {
  assert.deepEqual(wrongLook(look(), fonts), []);
  assert.match(wrongLook(look({ displayFont: 'Papyrus' }), fonts)[0], /not available/);
  assert.match(wrongLook(look({ colors: { ...look().colors, secondary: '#B0ACA6' } }), fonts)[0], /contrast/);
  assert.match(wrongLook(look({ colors: { ...look().colors, ground: '#FFFFFF' } }), fonts).join(), /pure white/);
  assert.match(wrongLook(look({ corners: { control: 4, panel: 60 } }), fonts)[0], /corners\.panel/);
  assert.match(wrongLook(look({ colors: { ...look().colors, border: '#2B2521' } }), fonts)[0], /much fainter/);
  assert.ok(wrongLook({} as Look, fonts).length > 5);
});
test('the model gets its mistakes back, and the last look and the request', async () => {
  const s = says(look({ textFont: 'Arial' }), look()), d = await chooseLook({ request: 'A bakery', skill: 'QUIET', fonts, last: look({ name: 'Old one' }), ask: s.ask });
  assert.equal(d.textFont, 'Onest'); assert.match(s.seen[0][0].content, /QUIET/); assert.match(s.seen[0][1].content, /A bakery[\s\S]*Old one/); assert.match(s.seen[1].at(-1).content, /Arial/);
  await assert.rejects(chooseLook({ request: 'x', skill: '', fonts, ask: says({}).ask }), /4 tries/);
});
test('dark panels are the ink, small designs get phone sizes, and no two looks share a style name', () => {
  const a = styleOf(look(), fonts), b = styleOf(look(), fonts, true), c = styleOf(look({ colors: { ...look().colors, accent: '#000001' } }), fonts);
  assert.equal(a.colors.primary, '#14110D'); assert.equal(a.text.title.size, 48); assert.equal(b.text.title.size, 28);
  assert.equal(new Set([a.name, b.name, c.name]).size, 3); assert.ok(!a.name.includes('/')); assert.equal(a.name, styleOf(look(), fonts).name);
  assert.ok(Object.values(a.text).every((t) => ['Regular', 'Medium'].includes(t.weight)));
  compile('section "S" w=1440 pad=48\n  text "Hi" style=statement color=mutedOnDark', a);
});
test('the title font must be used, and cards take the corners of the look', () => {
  const st = styleOf(look(), fonts, true), l = (s: string) => compile(`card "C" w=360\n  text "Hi" style=${s}`, st);
  assert.match(titleRule(look())(l('heading'))[0], /Fraunces.*"Hi" style=title/); assert.deepEqual(titleRule(look())(l('title')), []); assert.deepEqual(titleRule(look())(l('body')), []);
  assert.deepEqual(titleRule(look({ displayFont: 'Onest' }))(l('heading')), []);
  assert.equal((l('title').root as any).radius, 8); assert.equal((compile('card "C" w=360\n  text "Hi"').root as any).radius, 20);
  assert.deepEqual(wrongLook(look({ colors: { ...look().colors, border: '#2B2521' } }), fonts, true), []);
});
test('copy rules leave the words of the request alone', () => {
  const l = compile('card "C" w=360\n  text "Fresh!"\n  text "Hello!"');
  assert.equal(copyRules("with 'Hello!'")(l).length, 1); assert.equal(copyRules()(l).length, 2);
});
test('reads a skill folder without its settings block and says when there is none', () => {
  const d = mkdtempSync(join(tmpdir(), 'skill-')); assert.throws(() => readSkill(d), /No SKILL\.md/);
  mkdirSync(join(d, 'references')); writeFileSync(join(d, 'SKILL.md'), '---\nname: x\n---\nBe quiet'); writeFileSync(join(d, 'references/moves.md'), 'Split row');
  const s = readSkill(d); assert.match(s, /Be quiet[\s\S]*Split row/); assert.doesNotMatch(s, /name: x/); assert.match(designWith(s, look(), 8), /radius=8/);
});

test('a dark ground works with a light plate, and looks saved earlier still open', () => {
  const night = look({ colors: { ground: '#0E1418', surface: '#151C21', surfaceAlt: '#1B242A', ink: '#E4EBEF', secondary: '#9FB0BA', border: '#2A353C', accent: '#5FB3C8', plate: '#E4EBEF', textOnPlate: '#0E1418', mutedOnPlate: '#4A5962', borderOnPlate: '#C3CDD3' } });
  assert.deepEqual(wrongLook(night, fonts), []); assert.match(designWith('', night, 8), /light on this dark ground/); assert.match(designWith('', look(), 8), /dark on this light ground/);
  const { plate, textOnPlate, mutedOnPlate, borderOnPlate, ...c } = look().colors;
  assert.deepEqual(wrongLook(upgrade(look({ colors: { ...c, textOnDark: textOnPlate, mutedOnDark: mutedOnPlate, borderOnDark: borderOnPlate } })), fonts), []);
});
test('plain layout mistakes are caught before anything is built', () => {
  const f = (name: string, dir: string, children: any[], more = {}): any => ({ type: 'frame', name, dir, gap: 0, pad: [0, 0, 0, 0], align: 'start', justify: 'start', w: 'fill', h: 'hug', radius: 0, children, ...more });
  const t = (style = 'body'): any => ({ type: 'text', name: 'text/x', text: 'x', style, color: 'text', w: 'hug', align: 'left' }), b = () => f('button/A', 'row', [t()]), line = { type: 'box', name: 'divider' } as any;
  const rules = (...children: any[]) => neatRules({ kind: 'section', style: {} as any, root: f('section/S', 'col', children, { w: 1440 }) });
  const links = f('Links', 'row', [b(), b(), b()]), card = () => f('Card', 'row', [t()], { fill: 'surface', radius: 12 }), step = () => f('Step', 'row', [t('heading'), t()]);
  assert.match(rules(f('Nav', 'col', [t(), links]))[0], /logo above/); assert.deepEqual(rules(f('Nav', 'row', [t(), links])), []);
  assert.match(rules(f('Cards', 'row', [card(), card()]))[0], /touch/); assert.deepEqual(rules(f('Cards', 'row', [card(), card()], { gap: 16 })), []);
  assert.match(rules(f('Steps', 'col', [step(), step()]))[0], /no space/); assert.deepEqual(rules(f('Steps', 'col', [step(), step()], { gap: 24 })), []);
  assert.match(rules(f('Row', 'row', [line, t(), t()]))[0], /upright/); assert.deepEqual(rules(f('Row', 'row', [t(), line, t()])), []);
});
