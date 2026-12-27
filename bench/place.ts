// Puts the chosen photos on a finished page and makes sure text on them stays readable.
// node bench/place.ts <page folder> [layer id]   (without an id: the page in finish.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Figma } from '../packs/figma/bridge.ts';
import type { State } from '../packs/figma/checks.ts';
import { readPng } from '../src/png.ts';
import { worstStretch } from './measure.ts';

const [dir, layer] = process.argv.slice(2), json = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const id = layer ?? json('finish.json').home, ink = json('style.json').colors?.primary ?? '#14110D';
const data = (p: string) => readFileSync(join(dir, 'photos', `${p}.jpg`)).toString('base64');
const figma = await Figma.connect(), root: State = await figma.call('read', { id });
const pictures = (n: State): State[] => (/^image\//.test(n.name) ? [n] : (n.children ?? []).flatMap(pictures));
const found = pictures(root), photoOf = (n: State) => json('photos.json').find((p: any) => p.places.some((x: any) => `image/${x.name}` === n.name))?.photo;
const words = (n: State): State[] => (!n.visible || n.paint === 'solid' && n.type !== 'TEXT' ? [] : n.type === 'TEXT' ? [n] : (n.children ?? []).flatMap(words));

for (const p of new Set(found.map(photoOf).filter(Boolean))) {
  const mine = found.filter((n) => photoOf(n) === p), names = [...new Set(mine.map((n) => n.name.slice(6)))], text = mine.filter((n) => (n.children ?? []).some((c) => words(c).length));
  for (const shade of text.length ? [0.5, 0.6, 0.7, 0.8, 0.9, 0.97] : [0]) {
    const r = await figma.call('photos', { id, ink, shade, photos: [{ names, data: data(p) }] });
    const weak: string[] = [];
    for (const n of text) {
      const png = readPng(Buffer.from((await figma.call('bare', { id: n.id })).png, 'base64')), k = png.w / n.w;
      for (const t of (n.children ?? []).flatMap(words)) {
        const lines = Math.max(1, Math.round(t.h / ((t.fontSize ?? 16) * 1.4))), wide = lines > 1 ? t.w : Math.min(t.w, t.text!.length * (t.fontSize ?? 16) * 0.55); // a text layer can be wider than its words
        const x = Math.max(0, t.x - n.x) * k, y = Math.max(0, t.y - n.y) * k, box = { x, y, w: Math.min(png.w - x, wide * k), h: Math.min(png.h - y, t.h * k) };
        const low = worstStretch(png.at, box, t.fill!, 40 * k), need = (t.fontSize ?? 0) >= 24 ? 3 : 4.5;
        if (!(low >= need)) weak.push(`"${t.text}" ${low.toFixed(1)}, needs ${need}`);
      }
    }
    console.log(`${p}: ${r.placed.length} place(s)${text.length ? `, shade ${shade}, ${weak.length ? `hard to read: ${weak.join(' ; ')}` : 'all text readable'}` : ''}`);
    if (!weak.length) break;
  }
}
const without = found.filter((n) => !photoOf(n)); if (without.length) console.log('Without a photo:', without.map((n) => n.name).join(' ; '));
for (const [i, s] of (root.children ?? []).entries()) writeFileSync(join(dir, `placed-${i + 1}.png`), Buffer.from((await figma.call('screenshot', { id: s.id, scale: 1 })).png, 'base64'));
figma.close();
