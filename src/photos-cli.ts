// node src/photos-cli.ts <run folder>                        suggests photos and saves small previews to look at. Run again: only the missing ones
// node src/photos-cli.ts <run folder> --again 2 "too dark"   looks for another photo for number 2
// A folder from .prose/pages works too: one approval fills desktop, tablet and phone.
// node src/photos-cli.ts <run folder> --approve all|1,3      downloads the approved photos and places them in Figma
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Figma } from '../packs/figma/bridge.ts';
import { defaultFormat, formats } from '../packs/figma/formats.ts';
import { defaultStyle } from '../packs/figma/style.ts';
import { expectFrom } from './request.ts';
import { candidates, choose, picture, place, previews, slotsOf, wishes, type Candidate, type Suggestion, type Wish } from './photos.ts';
import { fontsIn, styleOf, upgrade, type Look } from './taste.ts';

const { values: o, positionals: [dir, note] } = parseArgs({ allowPositionals: true, options: { again: { type: 'string' }, approve: { type: 'string' } } });
const page = !!dir && existsSync(join(dir, 'page.json'));
if (!dir || !(page || existsSync(join(dir, 'layout.txt')))) { console.error('Name the folder of a finished design, for example .prose/runs/2026-12-25T15-18-00'); process.exit(1); }
const json = (f: string) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : undefined), file = join(dir, 'photos.json');
const { request, rootId, frames } = json(page ? 'page.json' : 'receipt.json'), look: Look | undefined = json('look.json') && upgrade(json('look.json')), source = page ? '' : readFileSync(join(dir, 'layout.txt'), 'utf8');
const sources = page ? readdirSync(dir).filter((f) => /^\d+-[^.]+\.txt$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b)).map((f) => readFileSync(join(dir, f), 'utf8')) : [source];
const slots = slotsOf(...sources.map((s) => formats[defaultFormat].read(s, look ? styleOf(look, {}) : defaultStyle))), about = `You are the designer of this design. Request: ${request}${look ? `\nLook: ${look.idea} Ground ${look.colors.ground}, accent ${look.colors.accent}.` : ''}`;
const save = (l: Suggestion[]) => writeFileSync(file, JSON.stringify(l, null, 1));

if (o.approve) {
  const all: Suggestion[] = json('photos.json') ?? [], want = o.approve === 'all' ? all : all.filter((s) => o.approve!.split(',').map(Number).includes(s.n));
  if (!want.length) { console.error('There is nothing to approve yet. Ask for suggestions first'); process.exit(1); }
  mkdirSync(join(dir, 'photos'), { recursive: true });
  const loaded = await Promise.all(want.map(async (s) => {
    const kept = join(dir, 'photos', `${s.n}-${s.photo.replace(/[^\w-]+/g, '-')}.jpg`);
    if (!existsSync(kept)) writeFileSync(kept, (await picture(s.pick.url)).data);
    return { s, data: readFileSync(kept) };
  }));
  const figma = await Figma.connect(), wide = expectFrom(request).width ?? 0;
  const style = look ? styleOf(look, await fontsIn(figma), wide > 0 && wide < 700) : defaultStyle;
  let bad = 0;
  if (page) {
    const shades: Record<string, Record<string, { shade: number; top?: number }>> = {}; // the website darkens its photos the same way
    for (const [name, id] of Object.entries((frames ?? {}) as Record<string, string>)) {
      const root = await figma.call('read', { id }).catch(() => undefined);
      if (!root) { console.log(`${name} is gone from Figma. Build it again with: npm run page -- --go ${dir}`); bad++; continue; }
      const weak: string[] = []; let places = 0;
      for (const { s, data } of loaded) { const r = await place(figma, id, root, s.places, data, style.colors.primary); places += r.places; weak.push(...r.weak); if (r.shade) (shades[s.photo] ??= {})[name] = { shade: r.shade, ...(r.top && { top: r.top }) }; if (!r.places) weak.push(`${s.photo} has no place here`); }
      bad += weak.length;
      console.log(`${name}: ${loaded.length} photos in ${places} places, ${weak.length ? `look at: ${weak.join(' ; ')}` : 'all words readable'}`);
      writeFileSync(join(dir, `${name}-photos.png`), Buffer.from((await figma.call('screenshot', { id, scale: 1, max: 8000 })).png, 'base64'));
    }
    const now: Record<string, unknown> = {}; for (const [name, id] of Object.entries((frames ?? {}) as Record<string, string>)) { const s = await figma.call('read', { id }).catch(() => undefined); if (s) now[name] = s; }
    writeFileSync(join(dir, 'shades.json'), JSON.stringify(shades, null, 1));
    writeFileSync(join(dir, 'state.json'), JSON.stringify(now)); // the photos are not an edit by hand
    figma.close(); process.exit(bad ? 2 : 0);
  }
  let id = rootId, root = await figma.call('read', { id }).catch(() => undefined);
  if (!root) { const b = await figma.call('build', { layout: formats[defaultFormat].read(source, style) }); id = b.rootId; root = b.state; console.log('The design was gone from Figma, so it was built again'); }
  for (const { s, data } of loaded) {
    const r = await place(figma, id, root, s.places, data, style.colors.primary); bad += r.weak.length + (r.places ? 0 : 1);
    console.log(`${s.n}. ${s.photo}: ${r.places} place(s)${r.shade ? `, shade ${r.shade}, ${r.weak.length ? `hard to read: ${r.weak.join(' ; ')}` : 'all words readable'}` : ''}`);
  }
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ design: await figma.call('read', { id }) }));
  writeFileSync(join(dir, 'design-photos.png'), Buffer.from((await figma.call('screenshot', { id, scale: 2 })).png, 'base64'));
  figma.close(); process.exitCode = bad ? 2 : 0;
} else {
  if (!slots.length) { console.log('This design has no empty pictures'); process.exit(0); }
  const old: Suggestion[] = json('photos.json') ?? [], again = Number(o.again) || 0, list: Suggestion[] = again ? old.filter((s) => s.n !== again) : [];
  const before = old.find((s) => s.n === again); if (again && !before) { console.error(`There is no suggestion ${again}`); process.exit(1); }
  const todo: { n: number; w: Wish }[] = before ? [{ n: again, w: before }] : (json('wishes.json') as Wish[] ?? await wishes(slots, about)).map((w, i) => ({ n: i + 1, w })).filter((t) => !old.some((s) => s.n === t.n));
  if (!before) { list.push(...old); if (!json('wishes.json')) writeFileSync(join(dir, 'wishes.json'), JSON.stringify(todo.map((t) => t.w), null, 1)); }
  for (const { n, w } of todo) {
    const s = slots.find((x) => x.name === w.places[0])!, wide = s.w === 'fill' || Number(s.w) > Number(s.h), skip = [...(before?.seen ?? []), ...list.map((x) => x.pick.url)];
    // candidates.json holds photos somebody already collected by hand: { photo: [candidate] }
    const own = (json('candidates.json')?.[w.photo] as Candidate[] | undefined)?.filter((c) => !skip.includes(c.url)), found = own ?? await candidates(w, wide, skip);
    let got: Awaited<ReturnType<typeof choose>>, shown: { c: (typeof found)[0]; data: string; raw: Buffer }[] = [], looked = 0, why: string | undefined;
    for (let i = 0; i < found.length && !got; i += 8) { // eight at a time, until one fits
    const p = await previews(found.slice(i, i + 8)); shown = p.shown; why = p.shown.length ? why : p.why;
    looked += shown.length;
    if (shown.length) got = await choose(w, shown, about, list.map((x) => `${x.photo}, ${x.pick.title}`), note);
    }
    if (!got) { console.log(`${n}. ${w.photo}: ${looked ? `no fitting photo for "${w.search}" among ${looked}` : found.length ? `the previews did not load: ${why}. Run this again` : `nothing found for "${w.search}"`}`); continue; }
    writeFileSync(join(dir, `preview-${n}.jpg`), shown.find((x) => x.c === got!.pick)!.raw);
    list.push({ ...w, n, pick: got.pick, why: got.why, seen: [...skip, got.pick.url] }); list.sort((a, b) => a.n - b.n); save(list);
    console.log(`${n}. ${w.places.join(' + ')}: "${got.pick.title}" by ${got.pick.by}, ${got.pick.site}, ${got.pick.license}. ${got.why}\n   ${got.pick.page}`);
  }
  console.log(`Nothing is downloaded or placed yet. Previews: ${dir}/preview-*.jpg`);
}
