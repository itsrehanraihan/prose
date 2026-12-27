// Spacing checks: how much air there is between the things you can see. Measured on what Figma built.
import type { State } from './checks.ts';

/** What can be seen in a section: words, pictures, lines, buttons and filled panels. `skip` leaves out layers by name. */
export const seen = (n: State, page?: string, skip?: RegExp): State[] => {
  if (!n.visible || skip?.test(n.name)) return [];
  if (n.type === 'TEXT' || /^(divider|drawing|button|icon)\b/.test(n.name)) return [n];
  const panel = /^image\//.test(n.name) || (page && n.paint === 'solid' && n.fill !== page);
  return [...(panel ? [n] : []), ...(n.children ?? []).flatMap((c) => seen(c, page, skip))];
};

const called = (n: State) => (n.type === 'TEXT' ? `"${n.text!.slice(0, 40)}"` : n.name === 'divider' ? 'the line' : /^image\//.test(n.name) ? `the picture "${n.name.slice(6, 46)}"` : `"${n.name.split('/').at(-1)}"`);
const inside = (a: State, b: State) => a !== b && a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
// The site menu: one low row with several entries. A heading block may be tagged header too, and is not a menu.
const menus = (n: State): State[] => {
  if (!n.visible) return [];
  if (/^(header|nav)\//.test(n.name) && n.h <= 120 && seen(n).filter((c) => c.type === 'TEXT' || /^button/.test(c.name)).length > 2) return [n];
  return (n.children ?? []).flatMap(menus);
};
// The smallest part that holds two layers, so a message can say whose gap to change.
const holder = (n: State, a: State, b: State): State => { const has = (s: State, t: State): boolean => s === t || (s.children ?? []).some((c) => has(c, t)); const c = (n.children ?? []).find((k) => has(k, a) && has(k, b)); return c ? holder(c, a, b) : n; };
export type Gap = { node: State; message: string };

/**
 * Gaps between things above each other. Titles, large pictures and panels need air, and no empty band may cut a section in two.
 * What a panel or photo holds is left alone. Small designs, such as cards and phone screens, may be tighter.
 */
export function gaps(s: State, site = true): Gap[] {
  const wide = site && s.w >= 1000, menu = menus(s), all = (s.children ?? []).flatMap((c) => seen(c, s.fill)), out: Gap[] = [];
  const l = all.filter((n) => !all.some((b) => b.type !== 'TEXT' && inside(n, b) && !(n.name === 'divider' && n.y >= b.y + b.h - 1))).sort((a, b) => a.y - b.y);
  const text = (n: State) => n.type === 'TEXT', part = (n: State) => !text(n) && n.name !== 'divider' && !/^(button|icon)\b/.test(n.name) && n.h >= 80;
  const title = (n: State) => text(n) && (n.fontSize ?? 0) >= 32 && /[a-z]{3}/i.test(n.text ?? ''); // prices and figures are not titles
  const whose = (a: State, b: State) => { const h = holder(s, a, b); return (h !== s || !site) && h.layout === 'VERTICAL' ? `. The part that holds both is "${h.name.split('/').at(-1)}", so set its gap to ${site ? 32 : Math.max(16, Math.round(Math.min(s.w, s.h) * 0.03))}` : ''; };
  const photo = (n: State) => /^image\//.test(n.name) && n.h >= 120;
  const small = (n: State) => (text(n) && (n.fontSize ?? 0) <= 18) || /^icon\b/.test(n.name); // captions and lead-ins may sit close
  for (const b of l) {
    const over = l.filter((a) => a !== b && a.y + a.h <= b.y + 1 && a.x < b.x + b.w && b.x < a.x + a.w).sort((p, q) => q.y + q.h - p.y - p.h)[0];
    if (!over) continue;
    const end = over.y + over.h, gap = Math.round(b.y - end);
    const starts = (title(b) || photo(b) || (text(b) && (b.fontSize ?? 0) >= 22 && !text(over))) && !title(over); // a new part, which may stand further away
    if (gap > (menu.some((m) => inside(over, m)) ? 160 : starts ? 120 : 80) && wide && !l.some((n) => n.y < b.y - 1 && n.y + n.h > end + 1)) out.push({ node: b, message: `has ${gap} px of empty space above it, after ${called(over)}. At most ${starts ? 96 : 64} looks connected` });
    // A caption belongs to the photo above it, so the next photo keeps its distance.
    if (wide && photo(b) && text(over) && gap < 24 && l.some((p) => photo(p) && p.y + p.h <= over.y + 1 && over.y - p.y - p.h < 120 && Math.abs(p.x - b.x) < 4)) { out.push({ node: b, message: `is only ${gap} px below ${called(over)}, which belongs to the photo above. Make it 40${whose(over, b)}` }); continue; }
    const heading = [over, b].some((n) => text(n) && !title(n)); // a small heading may sit closer to its cards than a large title
    if (gap >= (!wide ? 8 : heading ? 12 : 20) || (text(over) && text(b)) || small(over) || small(b) || ![over, b].some((n) => title(n) || part(n))) continue;
    if (part(over) && part(b) && (gap <= 1 || gap >= 8)) continue; // bands that touch, and lists or grids of cards
    out.push({ node: b, message: `is only ${gap} px below ${called(over)}, make it ${wide && !heading ? '24 to 40' : '12 to 24'}${over.name === 'divider' ? '. The line already adds 12 px, so give the row or col right after the line pad=20,0,0,0' : whose(over, b)}` });
  }
  return out;
}

const sections = (root: State) => { const kids = (root.children ?? []).filter((c) => c.visible && /^section\//.test(c.name)); return kids.length > 1 ? kids : [root]; };

/** Every spacing problem in a design or a page of sections. */
export function spacing(root: State, site = true): Gap[] { // site: a website, where wide parts need more air
  if (!site) return gaps(root, false);
  const parts = sections(root), out = parts.flatMap((p) => gaps(p));
  if (root.w < 1000) return out;
  const top = menus(root)[0], above = top ? Math.round(top.y - root.y) : 0;
  if (top && above > 40 && !seen({ ...root, name: 'page' }).some((n) => n.y < top.y - 1 && !inside(top, n))) out.push({ node: top, message: `has ${above} px of empty space above it, and the site menu belongs at the very top. Make the first number of pad 0 on the first line, or 24 on the plate or photo that holds the menu, and give that plate or photo justify=between so the menu stays on top` });
  // On a page, sections that start at the left share one margin. Centered ones are left out.
  const left = parts.length < 2 ? [] : parts.map((p) => ({ p, x: Math.round(Math.min(...(p.children ?? []).flatMap((c) => seen(c, p.fill)).filter((n) => n.type === 'TEXT').map((n) => n.x - p.x))), note: (p.children ?? []).flatMap((c) => seen(c, p.fill)).some((n) => /^image\//.test(n.name) && n.x - p.x <= 48 && n.h >= 300 && !(n.children ?? []).some((c) => c.type === 'TEXT')) })).filter((m) => m.x <= 160);
  const count = (x: number) => left.filter((m) => Math.abs(m.x - x) <= 4).length, usual = [...left].sort((a, b) => count(b.x) - count(a.x))[0];
  for (const m of left) if (Math.abs(m.x - usual.x) > 4 && !m.note) out.push({ node: m.p, message: `starts ${m.x} px from the left, the other sections start at ${usual.x}` });
  return out;
}

/** Words on a photo in a weak color. `strong` holds the colors that may be used there. */
export const weakOnPhoto = (s: State, strong: string[]): State[] => {
  // Words on a solid card that lies on the photo are judged against the card, by the contrast check.
  const words = (n: State): State[] => (!n.visible || /^button/.test(n.name) || (n.type !== 'TEXT' && !/^image\//.test(n.name) && n.paint === 'solid' && !!n.fill && (n.opacity ?? 1) === 1) ? [] : n.type === 'TEXT' ? [n] : (n.children ?? []).flatMap(words));
  const photos = (n: State): State[] => (!n.visible ? [] : /^image\//.test(n.name) ? [n] : (n.children ?? []).flatMap(photos));
  const ok = strong.map((c) => c.toLowerCase());
  return photos(s).flatMap(words).filter((t) => t.fill && !ok.includes(t.fill.toLowerCase()));
};
