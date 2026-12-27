// Code checks on what Figma reports back. An error fails the design; a warning is only listed.
import { DEFAULT_NAME } from './layout.ts';
import { spacing, weakOnPhoto } from './spacing.ts';

export type State = {
  id: string; type: string; name: string; x: number; y: number; w: number; h: number; visible: boolean; opacity?: number;
  layout?: 'NONE' | 'HORIZONTAL' | 'VERTICAL' | 'GRID'; absolute?: boolean;
  line?: string; fill?: string; fillBound?: boolean; paint?: 'none' | 'solid' | 'other';
  text?: string; fontSize?: number; bold?: boolean; textStyled?: boolean; resize?: string; children?: State[];
};
export type Issue = { check: string; level: 'error' | 'warning'; layer: string; message: string };
/** `least`: smallest text. `board`: not a website, so website rules are left out. `frames`: several designs side by side. `fill`: a fixed height should be used. */
export type Expect = { height?: number; frames?: { n: number; w: number; h: number }; least?: number; board?: boolean; fill?: boolean; texts?: string[]; absent?: string[]; width?: number; mobile?: boolean; onPhoto?: string[]; failedActions?: string[] };
export type Report = { pass: boolean; errors: number; warnings: number; issues: Issue[]; textFound: number; textWanted: number };

const norm = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
// The largest wording inside a layer. Numbers and prices may be large on purpose, and field hints and button labels are not titles.
const biggest = (n: State): State | undefined => (n.type === 'TEXT' ? (/[a-z]/i.test(n.text ?? '') && n.fontSize ? n : undefined)
  : /^(button|input|field)\b/i.test(n.name) ? undefined : (n.children ?? []).filter((c) => c.visible).map(biggest).reduce((a, b) => (!a || (b && b.fontSize! > a.fontSize!) ? b : a), undefined));
/** Checks the person turned off in the config of the agent. */
let off = new Set<string>();
export const skipChecks = (ids: string[]): void => { off = new Set(ids); };
const CONTAINER = new Set(['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION']);

export function check(root: State | null | undefined, expect: Expect = {}): Report {
  const issues: Issue[] = [];
  const add = (check: string, level: Issue['level'], node: State | null, message: string) => issues.push({ check, level, layer: node?.name ?? '-', message });
  const wanted = expect.texts ?? [];
  const words: string[] = [];
  const atEdge: State[] = [];

  for (const f of expect.failedActions ?? []) add('failed-action', 'error', null, f);
  if (!root) {
    add('nothing-built', 'error', null, 'no design was found');
    return finish(0);
  }
  if (expect.width && Math.abs(root.w - expect.width) > 1) add('width', 'error', root, `width is ${root.w}, asked for ${expect.width}`);

  if (expect.height && Math.abs(root.h - expect.height) > 1) add('width', 'error', root, `height is ${Math.round(root.h)}, asked for ${expect.height}`);
  const least = expect.least ?? 12, wide = root.w >= 1000 && !expect.board, frames = expect.frames ? (root.children ?? []).filter((c) => c.visible) : [];
  if (expect.frames) {
    const f = expect.frames; if (frames.length !== f.n) add('frames', 'error', root, `has ${frames.length} frames, asked for ${f.n}`);
    for (const c of frames) if (Math.abs(c.w - f.w) > 1 || (f.h && Math.abs(c.h - f.h) > 1)) add('frames', 'error', c, `is ${Math.round(c.w)} x ${Math.round(c.h)}, asked for ${f.w}${f.h ? ` x ${f.h}` : ' wide'}`);
  }
  const each = frames.length ? frames : [root], inside = (n: State) => frames.find((f) => n.x >= f.x - 1 && n.x < f.x + f.w) ?? root;
  const margin = expect.board ? Math.max(least * 0.75, Math.round(Math.min(each[0].w, each[0].h) * 0.03)) : root.w > 1000 ? 24 : 12;
  // Half an empty sheet is a mistake, unless the design is one mark in the middle.
  if (expect.fill) for (const f of each) if (expect.height ?? expect.frames?.h) {
    const low = (n: State): number => (!n.visible ? 0 : n.type === 'TEXT' || !n.children?.length ? (n.name === 'divider' ? 0 : n.y + n.h - f.y) : Math.max(0, ...n.children.map(low))), end = low(f);
    if (end && end < f.h * 0.6) add('empty', 'error', f, `ends at ${Math.round(end)} of ${Math.round(f.h)} px, the rest is empty`);
  }
  const visit = (n: State, parent: State | null, bg: string | null, edge = false, panel: State | null = null) => {
    if (!n.visible) return;
    if (!edge && parent && (n.type === 'TEXT' || /^(button|input)\b/i.test(n.name)) && ((p) => Math.min(n.x - p.x, p.x + p.w - n.x - n.w))(inside(n)) < margin) { edge = true; atEdge.push(n); }
    const icon = /^icon\//.test(n.name);
    if (parent) {
      const out = Math.max(parent.x - n.x, parent.y - n.y, n.x + n.w - (parent.x + parent.w), n.y + n.h - (parent.y + parent.h));
      if (out > 1) add('overflow', 'error', n, `sticks out of "${parent.name}" by ${Math.round(out)} px`);
      if (n.absolute) add('absolute', 'warning', n, 'is placed by hand inside auto layout');
    }
    if (n.type !== 'TEXT' && DEFAULT_NAME.test(n.name)) add('name', 'error', n, 'still has a default layer name');
    const drawn = !!parent && /^drawing\//.test(parent.name); // a straight line has no height, and that is fine
    if (drawn && bg && n.type !== 'TEXT') { const tone = n.line ?? n.fill; if (tone && contrast(tone, bg) < 1.5) add('faint', 'error', n, 'can hardly be seen on its background'); }
    if (/^image\//.test(n.name) && !n.children?.length && n.paint === 'solid' && n.fill && n.fill === bg) add('hidden-image', 'error', n, 'has the same color as the part behind it, so nobody can see it');
    if (drawn ? n.w < 0.5 && n.h < 0.5 : n.w < 0.5 || n.h < 0.5) add('zero-size', 'error', n, 'has no visible size');

    if (n.type === 'TEXT') {
      const t = n.text ?? '';
      if (panel) {
        const side = Math.min(n.x - panel.x, panel.x + panel.w - n.x - n.w), top = Math.min(n.y - panel.y, panel.y + panel.h - n.y - n.h);
        if ((side >= -1 && side < 4) || (top >= -1 && top < 2)) add('tight', 'error', n, `touches the edge of the colored part "${panel.name}"`);
      }
      if (!t.trim()) add('empty-text', 'error', n, 'is empty');
      words.push(norm(t));
      if ((n.fontSize ?? 16) < least) add('small-text', 'error', n, `is ${n.fontSize} px, the minimum is ${least}`);
      if (n.fill && bg) {
        const big = expect.board ? least * 2 : 24, large = (n.fontSize ?? 0) >= big || ((n.fontSize ?? 0) >= big * 0.7775 && n.bold);
        const ratio = contrast(n.fill, bg);
        const need = large ? 3 : 4.5;
        if (ratio < need) add('contrast', 'error', n, `contrast is ${ratio.toFixed(1)}, needs ${need}`);
      } else add('contrast', 'warning', n, 'contrast could not be measured');
      if (n.textStyled === false) add('text-style', 'warning', n, 'has no text style');
      if (n.resize === 'NONE' || n.resize === 'TRUNCATE') add('fixed-text', 'warning', n, 'has a fixed box and may cut off words');
    }
    if (n.paint === 'solid' && n.fillBound === false) add('color-token', 'warning', n, 'uses a fixed color instead of a variable');

    const kids = (n.children ?? []).filter((c) => c.visible);
    if (CONTAINER.has(n.type) && !icon && !/^drawing\//.test(n.name) && n.layout === 'NONE' && kids.length > 1) {
      add('auto-layout', 'error', n, `holds ${kids.length} layers without auto layout`);
    }
    // A heading above a group of cards or rows must not be smaller than the titles inside them.
    if (n.layout !== 'HORIZONTAL') kids.forEach((group, i) => {
      const parts = (group.children ?? []).filter((c) => c.visible && CONTAINER.has(c.type));
      const heading = kids.slice(0, i).findLast((c) => c.type === 'TEXT');
      if (!heading?.fontSize || parts.length < 2) return;
      const label = heading.fontSize <= 14; // a small label above a field or list may be a step smaller than what it names
      const bigger = parts.map((p) => biggest(p)).find((t) => t && t.fontSize! > (label ? 16 : heading.fontSize!));
      if (bigger) add('hierarchy', 'error', heading, `"${heading.text}" is ${heading.fontSize} px, smaller than "${bigger.text}" below it at ${bigger.fontSize} px`);
    });
    // Three or more columns side by side start at the same height.
    const cols = n.layout === 'HORIZONTAL' ? kids.filter((c) => c.layout === 'VERTICAL' && (c.children?.length ?? 0) > 1 && !/^(button|input|field)\b/i.test(c.name)) : [];
    if (cols.length >= 3) {
      const top = Math.min(...cols.map((c) => c.y)), low = cols.find((c) => c.y - top > 4);
      if (low) add('columns', 'error', low, `starts ${Math.round(low.y - top)} px lower than the columns beside it`);
    }
    // The rows of a table share their columns.
    if (n.layout === 'VERTICAL') {
      const rows = kids.filter((c) => c.layout === 'HORIZONTAL' && (c.children?.length ?? 0) >= 3 && c.children!.every((x) => x.type === 'TEXT'));
      const shape = (r: State) => r.children!.map((x) => Math.round(x.x + x.w)).slice(1), like = (a: State, b: State) => { const p = shape(a), q = shape(b); return p.length === q.length && p.every((v, i) => Math.abs(v - q[i]) <= 6 || Math.abs(a.children![i + 1].x - b.children![i + 1].x) <= 6); };
      const usual = [...rows].sort((a, b) => rows.filter((r) => like(r, b)).length - rows.filter((r) => like(r, a)).length)[0];
      const odd = rows.length >= 3 ? rows.find((r) => !like(r, usual)) : undefined;
      if (odd) add('table', 'error', odd, `does not line up with the columns of the other rows, such as "${usual.name.split('/').at(-1)}"`);
    }
    // Words side by side need air: a label and its price in a full row can end up touching.
    if (n.layout === 'HORIZONTAL') for (const [i, b] of kids.entries()) {
      const a = kids[i - 1]; if (!a) continue;
      const ends = (s: State): State[] => (!s.visible || s.paint === 'solid' ? [] : s.type === 'TEXT' ? [s] : (s.children ?? []).flatMap(ends));
      const close = ends(b).find((t) => ends(a).some((s) => s.y < t.y + t.h && t.y < s.y + s.h && t.x - s.x - s.w < 6 && t.x >= s.x));
      if (close) add('touching', 'error', close, `touches the words before it in "${n.name}"`);
      // Cards side by side: a price at the end of one card must not read as part of the next.
      const near = !close && wide && a.layout === 'VERTICAL' && b.layout === 'VERTICAL' && ends(b).find((t) => ends(a).some((s) => s.y < t.y + t.h && t.y < s.y + s.h && t.x - s.x - s.w < 20 && t.x >= s.x && s.x > a.x + a.w / 2));
      if (near) add('near', 'error', near, `is only ${Math.round(b.x - a.x - a.w)} px from the words of the card before it. Set gap=24 on "${n.name.split('/').at(-1)}"`);
    }
    // A wide column with centered words beside something else floats in the middle of nowhere.
    if (wide && n.layout === 'HORIZONTAL' && kids.length > 1) for (const c of kids) {
      const t = c.layout === 'VERTICAL' && c.paint !== 'solid' && c.w > 500 ? (c.children ?? []).filter((x) => x.visible && x.type === 'TEXT' && x.w < c.w * 0.6) : [];
      if (t.length > 1 && t.every((x) => Math.abs(x.x + x.w / 2 - c.x - c.w / 2) < 3)) add('floating', 'error', c, 'has centered words in a wide empty column');
    }
    if (n.type === 'GROUP' && kids.length > 1) add('auto-layout', 'error', n, 'is a group, not auto layout');
    if (!icon) {
      const flow = kids.filter((c) => c.type === 'TEXT' || CONTAINER.has(c.type));
      for (let i = 0; i < flow.length; i++) for (let j = i + 1; j < flow.length; j++) {
        const a = flow[i], b = flow[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 1 && oy > 1) add('overlap', 'error', b, `overlaps "${a.name}"`);
      }
    }
    if (expect.mobile && CONTAINER.has(n.type) && /^(button|input)\b/i.test(n.name) && n.h < 44) add('touch-target', 'error', n, `is ${Math.round(n.h)} px high, needs 44`);

    const next = n.paint === 'solid' && n.fill ? n.fill : n.paint === 'other' ? null : bg;
    // In a drawing a later form lies on the earlier ones, so it is judged against the one under it.
    const under = (c: State, i: number) => (/^drawing\//.test(n.name) ? n.children!.slice(0, i).findLast((u) => u.visible && u.type !== 'TEXT' && u.paint === 'solid' && u.fill && c.x + c.w / 2 >= u.x && c.x + c.w / 2 <= u.x + u.w && c.y + c.h / 2 >= u.y && c.y + c.h / 2 <= u.y + u.h)?.fill : undefined);
    for (const [i, c] of (n.children ?? []).entries()) visit(c, n, n.type === 'TEXT' ? bg : under(c, i) ?? next, edge, parent && n.type !== 'TEXT' && n.paint === 'solid' && n.fill && n.fill !== bg ? n : panel);
  };
  visit(root, null, null);
  if (atEdge.length) add('edge', 'error', atEdge[0], `touches the side of the design${atEdge.length > 1 ? `, and so do ${atEdge.length - 1} more` : ''}. Leave at least ${margin} px`);

  // Photos are evidence. A section that only has stamps of them shows nothing. Square ones may be portraits.
  if (wide) for (const part of root.children?.some((c) => /^section\//.test(c.name)) ? root.children : /^section\//.test(root.name) ? [root] : []) {
    const photos = (n: State): State[] => (!n.visible ? [] : /^image\//.test(n.name) ? [n] : (n.children ?? []).flatMap(photos)), p = photos(part);
    if (p.length > 2 && p.every((x) => x.w < 200 && Math.abs(x.w - x.h) > 4)) add('small-photos', 'error', p[0], `is only ${Math.round(p[0].w)} px wide, and so are the other photos here. Nobody can see what they show`);
  }
  for (const g of expect.board ? each.flatMap((f) => spacing(f, false)) : spacing(root)) add('spacing', 'error', g.node, g.message);
  if (expect.onPhoto) for (const t of weakOnPhoto(root, expect.onPhoto)) add('on-photo', 'error', t, 'sits on a photo, so it needs a stronger color');

  let found = 0;
  for (const t of wanted) {
    if (words.some((w) => w.includes(norm(t)))) found++;
    else add('missing-text', 'error', root, `"${t}" is missing`);
  }
  for (const t of expect.absent ?? []) if (words.includes(norm(t))) add('old-text', 'error', root, `"${t}" should be gone`);
  return finish(found);

  function finish(textFound: number): Report {
    if (off.size) issues.splice(0, issues.length, ...issues.filter((i) => !off.has(i.check)));
    const errors = issues.filter((i) => i.level === 'error').length;
    return { pass: errors === 0, errors, warnings: issues.length - errors, issues, textFound, textWanted: wanted.length };
  }
}
