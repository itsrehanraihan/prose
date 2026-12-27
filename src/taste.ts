// A written taste (a skill folder) for every design. The model reads it, chooses a look for the business, then designs with that look.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { contrast } from '../packs/figma/checks.ts';
import { wordsOf, type Layout, type LayoutNode } from '../packs/figma/layout.ts';
import type { Style, TextStyle } from '../packs/figma/style.ts';
import { chat, type Message, type Reply } from './models/openai.ts';

export const FONTS = ['Instrument Sans', 'Instrument Serif', 'Hanken Grotesk', 'Host Grotesk', 'Schibsted Grotesk', 'Bricolage Grotesque', 'Onest', 'Figtree', 'Manrope', 'DM Sans', 'Fraunces', 'Literata', 'Source Serif 4', 'EB Garamond', 'Libre Caslon Text', 'Young Serif', 'Gloock', 'Newsreader', 'Spectral', 'Lora'];
export const COLORS = ['ground', 'surface', 'surfaceAlt', 'ink', 'secondary', 'border', 'accent', 'plate', 'textOnPlate', 'mutedOnPlate', 'borderOnPlate'];
export type Look = { name: string; idea: string; colors: Record<string, string>; displayFont: string; textFont: string; corners: { control: number; panel: number } };
export type Fonts = Record<string, string[]>; // family to its weights, as Figma reports them

/** The skill's own words, without its settings block. Missing parts are left out. */
export const PARTS = ['SKILL.md', 'references/niches.md', 'references/foundations.md', 'references/moves.md', 'references/sites.md'];
export function readSkill(folder: string, parts = PARTS, off: string[] = []): string {
  const dir = folder.replace(/^~(?=\/)/, homedir());
  if (!existsSync(join(dir, 'SKILL.md'))) throw new Error(`No SKILL.md in ${dir}`);
  return parts.filter((f) => !off.includes(f) && existsSync(join(dir, f))).map((f) => `=== ${f}\n${readFileSync(join(dir, f), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '')}`).join('\n\n');
}

/** Looks saved before dark grounds were possible had no plate color: it was always the ink. */
export const upgrade = <T extends Look>(d: T): T => {
  const c = d.colors;
  return !c || c.plate || !c.textOnDark ? d : { ...d, colors: { ...c, plate: c.ink, textOnPlate: c.textOnDark, mutedOnPlate: c.mutedOnDark, borderOnPlate: c.borderOnDark } };
};

export function wrongLook(d: Look, fonts: Fonts, saved = false): string[] { // a saved look was accepted before, so line strength is not judged again
  const p: string[] = [], c = d.colors ?? {};
  for (const k of ['name', 'idea'] as const) if (!d[k]) p.push(`"${k}" is missing`);
  for (const k of COLORS) if (!/^#[0-9A-Fa-f]{6}$/.test(c[k] ?? '')) p.push(`colors.${k} must be a hex color like #A1B2C3`);
  if (!p.length) for (const [a, b, need] of [['ink', 'ground', 7], ['secondary', 'ground', 4.5], ['secondary', 'surface', 4.5], ['secondary', 'surfaceAlt', 4.5], ['textOnPlate', 'plate', 7], ['mutedOnPlate', 'plate', 4.5], ['plate', 'ground', 7]] as const) {
    const r = contrast(c[a], c[b]); if (r < need) p.push(`${a} ${c[a]} on ${b} ${c[b]} has contrast ${r.toFixed(2)}, needs ${need}`);
  }
  if (!p.length && !saved) for (const [a, b] of [['border', 'ground'], ['borderOnPlate', 'plate']] as const) { // thin lines should be seen, but only just
    const r = contrast(c[a], c[b]); if (r < 1.15 || r > 2.2) p.push(`${a} ${c[a]} is a thin line on ${b} ${c[b]}, and its contrast is ${r.toFixed(2)}. Make it ${r > 2.2 ? 'much fainter' : 'a little stronger'}, about 1.3 to 1.8`);
  }
  if (!p.length && !saved && contrast(c.surfaceAlt, c.ground) < 1.09) p.push(`surfaceAlt ${c.surfaceAlt} can hardly be told from the ground ${c.ground}. Make it a clearer step, contrast 1.1 to 1.25`);
  if (/^#(f{6}|0{6})$/i.test(c.ground ?? '')) p.push('the ground may not be pure white or black');
  for (const k of ['displayFont', 'textFont'] as const) if (!fonts[d[k]]) p.push(`${k} "${d[k]}" is not available. Choose from: ${Object.keys(fonts).join(', ')}`);
  for (const k of ['control', 'panel'] as const) if (!(d.corners?.[k] >= 0 && d.corners[k] <= 20)) p.push(`corners.${k} must be a number from 0 to 20`);
  return p;
}

/** Type scale and tracking follow the skill's foundations, with its phone sizes for small designs. Colors, fonts and corners come from the look. */
export function styleOf(d: Look, fonts: Fonts, size: boolean | 'tablet' = false): Style { // true: phone
  const small = size === true, mid = size === 'tablet';
  // Prose never changes a saved style, so another look for the same business needs another name.
  const code = createHash('sha1').update(JSON.stringify([COLORS.map((k) => d.colors[k]), d.displayFont, d.textFont])).digest('hex').slice(0, 4);
  const c = d.colors, medium = fonts[d.textFont]?.includes('Medium') ? 'Medium' : 'Regular';
  const big = (size: number, line: number, track: number): TextStyle => ({ size, line, weight: 'Regular', track, font: d.displayFont });
  return {
    name: `${d.name.replace(/[\/\\]/g, ' ').trim()} ${code}${small ? ' small' : mid ? ' tablet' : ''}`, font: d.textFont, corners: d.corners,
    colors: { background: c.ground, surface: c.surface, subtle: c.surfaceAlt, text: c.ink, muted: c.secondary, border: c.border, primary: c.plate, onPrimary: c.textOnPlate, mutedOnDark: c.mutedOnPlate, borderOnDark: c.borderOnPlate, accent: c.accent },
    text: {
      ...(small ? { display: big(34, 36, -4), title: big(28, 30, -3.5), statement: big(19, 23, -3) } : mid ? { display: big(52, 54, -4), title: big(42, 44, -3.5), statement: big(26, 30, -3) } : { display: big(64, 66, -4), title: big(48, 50, -3.5), statement: big(28, 32, -3) }),
      heading: { size: small ? 18 : mid ? 22 : 24, line: small ? 22 : mid ? 26 : 28, weight: 'Regular', track: -2.5 }, subtitle: { size: small ? 17 : 18, line: small ? 22 : 23, weight: medium, track: -2 },
      body: { size: 16, line: 22, weight: 'Regular', track: -1 }, label: { size: 14, line: 18, weight: 'Regular', track: -0.5 }, caption: { size: 12, line: 16, weight: 'Regular' },
    },
  };
}

/** Rules of the skill that code can judge without guessing. Words the person asked for are theirs. */
export const copyRules = (request = '') => (l: Layout): string[] => {
  const t = wordsOf(l.root).filter((x) => !request.includes(x));
  return [
    ...t.filter((x) => /[\u2013\u2014]/.test(x)).map((x) => `"${x.slice(0, 40)}" has a long dash. Write it without`),
    ...t.filter((x) => /!/.test(x)).map((x) => `"${x.slice(0, 40)}" has an exclamation mark`),
  ];
};

/** Plain layout mistakes that can be seen before anything is built. */
export const neatRules = (l: Layout): string[] => {
  const out: string[] = [], frames = (n: LayoutNode) => (n.type === 'frame' ? n.children.filter((c) => c.type === 'frame') : []), last = (n: FrameNode) => n.name.split('/').at(-1);
  const texts = (n: LayoutNode): string[] => (n.type === 'text' ? [n.style] : n.type === 'frame' && !/^button/.test(n.name) ? n.children.flatMap(texts) : []);
  const walk = (n: LayoutNode, depth: number): void => {
    if (n.type !== 'frame' || /^button/.test(n.name)) return;
    const kids = frames(n) as FrameNode[], wide = typeof l.root.w !== 'number' || l.root.w >= 1000;
    if (wide && depth < 4 && n.dir === 'col' && /\b(nav|navbar|navigation|menu|header)\b/i.test(n.name) && n.children.length === 2 && n.children[0].type === 'text' && kids[0]?.dir === 'row' && kids[0].children.length > 2 && kids[0].children.every((c) => /^button/.test(c.name) || c.type === 'text')) out.push(`"${last(n)}" puts the logo above the menu links. Make it a row with justify=between`);
    const cards = kids.filter((c) => !/^button/.test(c.name) && c.fill && c.radius > 0);
    if (n.dir === 'row' && n.gap === 0 && cards.length > 1 && cards.length === n.children.length) out.push(`The cards in "${last(n)}" touch each other. Give it gap=16`);
    if (wide && n.dir === 'row' && [n.children[0], n.children.at(-1)].some((c) => c?.name === 'divider')) out.push(`The line in the row "${last(n)}" stands upright. Take it out of the row and put it on its own line in the col around it`);
    const items = kids.filter((c) => { const t = texts(c); return t.includes('heading') && t.includes('body'); });
    if (n.dir === 'col' && items.length > 1 && items.length === n.children.length && n.gap + items[0].pad[2] + items[1].pad[0] < 8) out.push(`The items in "${last(n)}" have no space between them. Give it gap=24`);
    n.children.forEach((c) => walk(c, depth + 1));
  };
  walk(l.root, 0); return out;
};

/** A look with its own title font should show it: a design whose biggest words are small headings never does. */
export const titleRule = (look: Look) => (l: Layout): string[] => {
  const found: { style: string; text: string }[] = [];
  const walk = (n: LayoutNode) => { if (n.type === 'text') found.push({ style: n.style, text: n.text }); if ('children' in n) n.children?.forEach(walk); };
  walk(l.root);
  const small = found.find((t) => t.style === 'heading' || t.style === 'subtitle');
  return !small || look.displayFont === look.textFont || found.some((t) => ['display', 'title', 'statement'].includes(t.style)) ? [] : [`Nothing uses the title font ${look.displayFont}. Give "${small.text.slice(0, 40)}" style=title`];
};

/** The taste as the designer reads it: the skill, the chosen look, and how both are written in the layout format. */
export const designWith = (skill: string, look: Look, panel: number) => `You are the designer. This is the taste you design with. Follow it.

${skill}

=== The direction you chose
${JSON.stringify(look, null, 1)}

=== How the taste is written in the layout format below
Large section heading: style=title color=muted. Details: color=text. Two-tone statement: two texts, style=statement, first color=text, second color=muted.
Section with a hairline: divider, then row with col w=275 for the short title and col w=fill for the content.
Rows of prices, questions or hours: row w=fill justify=between, with a divider between them.
Plate, the part that stands out${contrast(look.colors.ground, '#000000') < 4.5 ? ' (light on this dark ground)' : ' (dark on this light ground)'}: col w=fill fill=primary pad=48 radius=${panel}. Text on it: color=onPrimary, quiet text color=mutedOnDark. An inset of 4 is pad=4 on the first line.
Photo: image "what it shows" w=fill h=480 radius=${panel}. Photo plate with words on it: the same image with fill=primary pad=48, items indented under it. Drawn set piece: draw. A paper or interface piece: col fill=surface pad=20 radius=${panel}, with small rows in it.
Title of a card or phone screen: style=title. Hero headline: style=display. All type is regular weight.`;

type Ask = (messages: Message[], options: { temperature: number; maxTokens: number; timeoutMs: number }) => Promise<Reply>;
/** The model chooses colors, fonts and corners for the business in the request. `last` is the look of the previous design, so the next one differs. */
export async function chooseLook(o: { request: string; skill: string; fonts: Fonts; last?: Look; ask?: Ask; onTry?: (n: number, problems: string[], seconds: number) => void }): Promise<Look> {
  const messages: Message[] = [
    { role: 'system', content: `You are the designer. This is the taste you design with. Follow it.\n\n${o.skill}` },
    { role: 'user', content: `Choose the look for this request. What the request says about colors, fonts or mood wins over the taste.
Request: ${o.request}
${o.last ? `Your last design was "${o.last.name}": ground ${o.last.colors.ground}, fonts ${o.last.displayFont} and ${o.last.textFont}, corners ${o.last.corners.control} and ${o.last.corners.panel}. If this is another business, make it clearly different.\n` : ''}The ground may be light or dark, whatever fits. What each color is for:
ground: the page. ink: all main text on the ground, so light when the ground is dark. secondary: quieter text on the ground. surface and surfaceAlt: one small step away from the ground. border: a thin line on the ground, only just visible.
plate: panels that stand out and the main button. On a light ground it is the same as ink. On a dark ground it is a light paper color. textOnPlate, mutedOnPlate, borderOnPlate: text, quieter text and thin lines on that plate.
Write every color as # and six digits. Mix a see-through color with its background first.
Answer with one JSON object only, no other text:
{"name":"the business in the request, or two or three words for it","idea":"one line: the feeling, and why it fits these visitors","colors":{${COLORS.map((c) => `"${c}":"#"`).join(',')}},"displayFont":"","textFont":"","corners":{"control":4,"panel":8}}
Fonts you can use: ${Object.keys(o.fonts).join(', ')}.` },
  ];
  let more: Message[] = [], p: string[] = [];
  for (let n = 1; n <= 4; n++) {
    const r = await (o.ask ?? chat)([...messages, ...more], { maxTokens: 900, temperature: 0.4, timeoutMs: 300_000 });
    let d: Look | undefined;
    try { d = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)); p = wrongLook(d!, o.fonts); } catch (e) { p = [`not valid JSON: ${(e as Error).message}`]; }
    o.onTry?.(n, p, r.seconds);
    if (!p.length) return d!;
    more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix these problems and answer with the full JSON again:\n${p.join('\n')}` }];
  }
  throw new Error(`No usable look after 4 tries: ${p.join(' ; ')}`);
}

export async function fontsIn(figma: { call(cmd: string, args?: object): Promise<any> }): Promise<Fonts> {
  const found: Fonts = await figma.call('fonts', { names: FONTS });
  const fonts = Object.fromEntries(FONTS.filter((f) => found[f]?.includes('Regular')).map((f) => [f, found[f]]));
  if (!Object.keys(fonts).length) throw new Error('Figma reports none of the fonts the taste uses');
  return fonts;
}

/** Sizes the person taught, for wide designs. The style gets its own name, since Prose never changes a saved style. */
export function resized(s: Style, sizes: Record<string, number>): Style {
  const on = Object.entries(sizes).filter(([k, px]) => s.text[k] && s.text[k].size !== px); if (!on.length) return s;
  return { ...s, name: `${s.name} ${on.map(([k, px]) => `${k}${px}`).join(' ')}`, text: { ...s.text, ...Object.fromEntries(on.map(([k, px]) => [k, { ...s.text[k], size: px, line: Math.round((px * s.text[k].line) / s.text[k].size) }])) } };
}
