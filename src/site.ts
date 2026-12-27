// Cod turns an approved Dez page into a website. The look is carried over by plain code. The local model decides where every button leads.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { labels, makeSite, SIZES, slug, type Photo, type Section, type SizeName } from '../packs/code/site.ts';
import type { Files } from '../packs/code/files.ts';
import { compile, type LayoutNode } from '../packs/figma/layout.ts';
import type { Style } from '../packs/figma/style.ts';
import { chat, type Message } from './models/openai.ts';
import { plainDashes } from './ask.ts';
import { fileOf, type Plan } from './page.ts';
import { styleOf, upgrade, type Look } from './taste.ts';

export type Choice = { title: string; description: string; links: Record<string, string>; guessed?: string[] }; // guessed: links that Prose chose because the model found none
export type Page = { request: string; plan: Plan; look: Look; styles: Record<SizeName, Style>; sections: { name: string; at: Section }[]; photos: (Photo & { file: string })[] };
export function readPage(dir: string): Page {
  const json = (f: string) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : undefined), plan: Plan = json('plan.json'), saved: Look = json('look.json');
  if (!plan || !saved) throw new Error(`${dir} is not a page made by Dez`);
  const look = upgrade(saved), fonts = { [look.displayFont]: ['Regular', 'Medium'], [look.textFont]: ['Regular', 'Medium'] }, shades = json('shades.json') ?? {};
  const styles = { desktop: styleOf(look, fonts), tablet: styleOf(look, fonts, 'tablet'), phone: styleOf(look, fonts, true) };
  const sections = plan.sections.map((s, i) => ({ name: s.name, at: Object.fromEntries(SIZES.map((z): [SizeName, string] => [z, join(dir, `${fileOf(i, s)}${z === 'desktop' ? '' : `.${z}`}.txt`)]).filter(([, f]) => existsSync(f)).map(([z, f]) => [z, compile(readFileSync(f, 'utf8'), styles[z])])) as Section })).filter((s) => s.at.desktop);
  const kept = existsSync(join(dir, 'photos')) ? readdirSync(join(dir, 'photos')) : [];
  const photos = ((json('photos.json') ?? []) as { n: number; photo: string; places: string[] }[]).flatMap((p) => { const f = kept.find((x) => x.startsWith(`${p.n}-`)); return f ? [{ places: p.places, src: `images/${f}`, shade: shades[p.photo], file: join(dir, 'photos', f) }] : []; });
  return { request: json('page.json')?.request ?? '', plan, look, styles, sections, photos };
}
const words = (n: LayoutNode): string[] => (n.type === 'text' ? [n.text] : n.type === 'frame' ? n.children.flatMap(words) : []);
const buttons = (n: LayoutNode): string[] => (n.type !== 'frame' ? [] : /^button\//.test(n.name) ? [n.name.slice(7)] : n.children.flatMap(buttons));
/** Contact lines that the approved design shows. Nothing else may be used. */
const contacts = (p: Page) => [...new Set(p.sections.flatMap((s) => words(s.at.desktop!.root)).flatMap((t) => (/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(t) ? [`mailto:${t}`] : /^\+?[\d ()]{9,}$/.test(t) ? [`tel:${t.replace(/[^\d+]/g, '')}`] : [])))];
export const needed = (p: Page) => labels(p.sections).filter((l) => !/\bmenu\b/i.test(l));
const holders = (p: Page, l: string) => p.sections.filter((s) => SIZES.some((z) => s.at[z] && buttons(s.at[z]!.root).includes(l))).map((s) => `#${slug(s.name)}`);
/** Where a button may lead: a contact, or a section without that same button. */
export const targets = (p: Page, l: string): string[] => { const held = holders(p, l), all = p.sections.map((s) => `#${slug(s.name)}`), free = all.filter((x) => !held.includes(x)); return [...contacts(p), ...(free.length ? free : all.slice(-1))]; };
/** The place for a button that the model could not place: a contact first, then where the visitor finds the business. */
const guess = (p: Page, l: string): string => { const t = targets(p, l); return t.find((x) => !x.startsWith('#')) ?? t.find((x) => /contact|visit|find|location|come|reach|where/.test(x)) ?? t.find((x) => /service|price|offer|hour|time/.test(x)) ?? t[0]; };
export function wrongChoice(c: Choice, p: Page): string[] {
  const ok = [...p.sections.map((s) => `#${slug(s.name)}`), ...contacts(p)], out: string[] = [], all = needed(p);
  if (!c || typeof c.links !== 'object' || !c.links) return ['links is missing'];
  if (typeof c.title !== 'string' || !c.title.includes(p.plan.name) || c.title.length > 65) out.push(`title must hold "${p.plan.name}" and have at most 65 characters`);
  if (typeof c.description !== 'string' || c.description.length < 50 || c.description.length > 160) out.push(`description must have 50 to 160 characters, it has ${c.description?.length ?? 0}`);
  if (/[–—]/.test(`${c.title}${c.description}`)) out.push('no long dashes in title and description');
  const facts = `${p.request} ${p.sections.flatMap((s) => words(s.at.desktop!.root)).join(' ')}`, figures = `${c.title} ${c.description}`.match(/\d+/g)?.filter((n) => !new RegExp(`(^|\\D)${n}(\\D|$)`).test(facts)); if (figures?.length) out.push(`${figures.join(', ')} is not on the page`);
  for (const l of all) { const to = c.links[l]; if (!to) out.push(`"${l}" has no link`); else if (!ok.includes(to)) out.push(`"${l}" leads to ${to}, which does not exist. Use one of ${targets(p, l).join(' ')}`); else if (!targets(p, l).includes(to)) { const here = p.sections.find((s) => to === `#${slug(s.name)}` && SIZES.some((z) => s.at[z] && buttons(s.at[z]!.root).includes(l))); if (here) out.push(`"${l}" is also a button inside "${here.name}", so it cannot lead there. Use one of ${targets(p, l).join(' ')}`); } }
  return out;
}
export async function choose(p: Page, o: { note?: string; before?: Choice; ask?: typeof chat; signal?: AbortSignal; onTry?: (n: number, problems: string[], seconds: number) => void } = {}): Promise<Choice> {
  const messages: Message[] = [{ role: 'system', content: 'You connect the buttons of an approved website design. Answer with one JSON object only.' }, { role: 'user', content: `Website: ${p.request}
Sections, with the words in them:
${p.sections.map((s) => `#${slug(s.name)}: ${words(s.at.desktop!.root).join(' | ').slice(0, 420)}`).join('\n')}
Contact on the page: ${contacts(p).join(' ') || 'none'}
Buttons and links: ${needed(p).map((l) => `"${l}" may lead to ${targets(p, l).join(' ')}`).join('; ')}
For each button or link choose where it leads: the section that answers what its words promise, or a contact when the visitor has to write or call. Use only the places listed behind it.
{"title":"for the browser tab, with the name, at most 65 characters","description":"for Google, 50 to 160 characters, only facts from above","links":{"button words":"#section or mailto:"}}${o.before ? `\nThe answer so far: ${JSON.stringify(o.before)}\nThe person wants this changed: ${o.note}\nChange only that and keep the rest.` : ''}` }]; let more: Message[] = [], bad: string[] = [];
  for (let n = 1; n <= 4; n++) {
    const r = await (o.ask ?? chat)([...messages, ...more], { maxTokens: 900, temperature: 0.2, timeoutMs: 300_000, signal: o.signal }); let c: Choice | undefined;
    try { c = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)); for (const k of ['title', 'description'] as const) if (typeof c![k] === 'string') c![k] = plainDashes(c![k]); bad = wrongChoice(c!, p); } catch (e) { bad = [`not valid JSON: ${(e as Error).message}`]; }
    o.onTry?.(n, bad, r.seconds); if (!bad.length) return c!;
    if (n === 4 && c && typeof c.links === 'object' && c.links) { // a website with one link to look at is better than none
      const guessed = needed(p).filter((l) => !targets(p, l).includes(c!.links[l])), whole = { ...c, links: { ...c.links, ...Object.fromEntries(guessed.map((l) => [l, guess(p, l)])) }, guessed }; if (!wrongChoice(whole, p).length) return whole; }
    more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix these problems and answer with the full JSON again:\n${bad.join('\n')}` }];
  }
  throw new Error(`No usable links after 4 tries: ${bad.join(' ; ')}`);
}
const MENU = `// Opens and closes the menu on small screens.
for (const button of document.querySelectorAll('[data-menu]')) {
  const header = button.closest('[data-header]'), links = document.getElementById(button.getAttribute('aria-controls'));
  if (!header || !links) continue;
  const set = (open) => { header.classList.toggle('is-open', open); button.setAttribute('aria-expanded', String(open)); };
  button.addEventListener('click', () => set(button.getAttribute('aria-expanded') !== 'true'));
  links.addEventListener('click', (event) => { if (event.target.closest('a')) set(false); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') { set(false); button.focus(); } });
  document.addEventListener('click', (event) => { if (!header.contains(event.target)) set(false); });
}
`;
const TEST = (name: string, texts: string[]) => `import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), all = (r) => [...html.matchAll(r)].map((m) => m[1]);
const plain = html.replace(/<[^>]+>/g, '\\n').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
test('every approved word is on the page', () => { for (const t of ${JSON.stringify(texts)}) assert.ok(plain.includes(t), t); });
test('every id is used once', () => { const ids = all(/\\sid="([^"]+)"/g); assert.equal(new Set(ids).size, ids.length); });
test('every link leads somewhere', () => { for (const h of all(/href="(#[^"]*)"/g)) assert.ok(all(/\\sid="([^"]+)"/g).includes(h.slice(1)), h); assert.ok(!html.includes('href=""')); });
test('every file exists', () => { for (const f of all(/(?:src|href)="((?!https?:|#|mailto:|tel:)[^"]+)"/g)) assert.ok(existsSync(new URL('../' + f, import.meta.url)), f); });
test('one main heading, a title and a description', () => { assert.equal(all(/<(h1)\\b/g).length, 1); assert.ok(all(/<title>([^<]+)</g)[0].includes(${JSON.stringify(name)})); assert.ok(all(/name="description" content="([^"]+)"/g)[0].length >= 50); });
test('every photo has a description or is a background', () => { assert.ok(!/<img(?![^>]*\\salt=)/.test(html)); });
`;
/** Writes the whole site into a folder and returns its text files. */
export function writeSite(p: Page, c: Choice, dir: string): Files {
  const texts = [...new Set(p.sections.flatMap((s) => words(s.at.desktop!.root)))];
  const files: Files = { ...makeSite({ name: p.plan.name, title: c.title, description: c.description, sections: p.sections, styles: p.styles, photos: p.photos, links: c.links }), 'src/site.js': MENU, 'test/site.test.js': TEST(p.plan.name, texts), 'package.json': `${JSON.stringify({ name: slug(p.plan.name), private: true, type: 'module', scripts: { test: 'node --test' } }, null, 2)}\n` };
  for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); }
  mkdirSync(join(dir, 'images'), { recursive: true }); for (const x of p.photos) copyFileSync(x.file, join(dir, x.src));
  return files;
}
