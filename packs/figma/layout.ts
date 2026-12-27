// The Prose layout format: indented lines in, a fully resolved tree out.
// Everything wrong is reported with its line number before Figma is touched.
import { defaultStyle, type Style } from './style.ts';
import { iconFor, icons } from './icons.ts';

export type Size = number | 'fill' | 'hug';
type Attrs = Record<string, string>;
export type Raw = { kind: string; label: string; attrs: Attrs; line: number; children: Raw[] };

export type FrameNode = {
  type: 'frame'; name: string; dir: 'row' | 'col'; gap: number; pad: [number, number, number, number];
  align: 'start' | 'center' | 'end'; justify: 'start' | 'center' | 'end' | 'between';
  w: Size; h: Size; fill?: string; stroke?: string; radius: number; children: LayoutNode[];
};
export type TextNode = { type: 'text'; name: string; text: string; style: string; color: string; w: Size; align: 'left' | 'center' | 'right' };
export type IconNode = { type: 'icon'; name: string; svg: string; size: number; color: string };
export type BoxNode = { type: 'box'; name: string; w: Size; h: Size; fill: string; radius: number };
// A simple line drawing. Points are percent of the drawing, so it keeps its shape at any size.
export type Mark = { kind: 'line'; name: string; points: [number, number][]; curve: boolean; size: number; color: string }
  | { kind: 'shape'; name: string; points: [number, number][]; curve: boolean; color: string }
  | { kind: 'circle'; name: string; at: [number, number]; size: number; line: number; from: number; to: number; color: string } // size and slice in percent
  | { kind: 'dot'; name: string; at: [number, number]; size: number; color: string }
  | { kind: 'label'; name: string; text: string; at: [number, number]; style: string; color: string };
export type DrawNode = { type: 'drawing'; name: string; w: Size; h: Size; marks: Mark[] };
export type LayoutNode = FrameNode | TextNode | IconNode | BoxNode | DrawNode;
export const wordsOf = (n: LayoutNode): string[] => (n.type === 'text' ? [n.text] : n.type === 'frame' ? n.children.flatMap(wordsOf) : n.type === 'drawing' ? n.marks.flatMap((m) => (m.kind === 'label' ? [m.text] : [])) : []);
export type Layout = { kind: string; style: Style; root: FrameNode };
export type Problem = { line: number; message: string };
export class LayoutError extends Error {
  problems: Problem[];
  constructor(problems: Problem[]) {
    super(problems.map((p) => `line ${p.line}: ${p.message}`).join('\n'));
    this.problems = problems;
  }
}

const ROOTS = ['screen', 'card', 'section', 'board']; // board: any other kind of design, of any size
export const TAGS = ['header', 'nav', 'main', 'section', 'footer', 'article', 'aside', 'form', 'list', 'item', 'figure'];
const BOX_KEYS = ['w', 'h', 'gap', 'pad', 'align', 'justify', 'fill', 'stroke', 'radius', 'as'];
const KEYS: Record<string, string[]> = {
  screen: BOX_KEYS, card: BOX_KEYS, section: BOX_KEYS, board: BOX_KEYS, row: BOX_KEYS, col: BOX_KEYS,
  text: ['style', 'color', 'w', 'align', 'name'], icon: ['size', 'color', 'name'],
  image: ['w', 'h', 'fill', 'radius', 'pad', 'gap', 'align', 'justify'], draw: ['w', 'h'], line: ['points', 'curve', 'color', 'size'], dot: ['at', 'color', 'size'], label: ['at', 'color', 'style'], shape: ['points', 'curve', 'color'], circle: ['at', 'size', 'color', 'line', 'from', 'to'],
  divider: [], button: ['variant', 'w', 'icon'], input: ['placeholder', 'w'],
};
const MARKS = ['line', 'dot', 'label', 'shape', 'circle'];
const MAX_NODES = 400;
export const DEFAULT_NAME = /^(Frame|Group|Rectangle|Ellipse|Vector|Text|Line|Component|Instance|Section|row|col)\s*\d*$/i;

export function parse(source: string, problems: Problem[]): Raw | undefined {
  const text = source.replace(/^\s*```\w*\s*$/gm, '');
  const stack: { indent: number; node: Raw }[] = [];
  let root: Raw | undefined;
  text.split('\n').forEach((full, i) => {
    const line = i + 1;
    if (!full.trim() || full.trim().startsWith('#')) return;
    const indent = full.replace(/\t/g, '  ').match(/^ */)![0].length;
    const head = full.trim().match(/^([a-z]+)\b/);
    if (!head || !KEYS[head[1]]) {
      problems.push({ line, message: `unknown kind "${full.trim().split(/\s/)[0]}". Use ${Object.keys(KEYS).join(', ')}` });
      return;
    }
    const node: Raw = { kind: head[1], label: '', attrs: {}, line, children: [] };
    let rest = full.trim().slice(head[1].length).trim();
    let labelled = false;
    while (rest) {
      const str = rest.match(/^"((?:[^"\\]|\\.)*)"/);
      const kv = rest.match(/^(points)=(?:"((?:[^"\\]|\\.)*)"|([\d.,]+(?:\s+[\d.]+,[\d.]+)*))/) ?? rest.match(/^([a-z]+)=(?:"((?:[^"\\]|\\.)*)"|(\S+))/i);
      const m = str && !labelled ? str : kv;
      if (!m) { problems.push({ line, message: `cannot read: ${rest.slice(0, 40)}` }); break; }
      if (m === str) { node.label = unescape(str![1]); labelled = true; }
      else {
        const key = kv![1];
        if (!KEYS[node.kind].includes(key)) problems.push({ line, message: `${node.kind} has no "${key}". Allowed: ${KEYS[node.kind].join(', ') || 'none'}` });
        node.attrs[key] = kv![2] !== undefined ? unescape(kv![2]) : kv![3];
      }
      rest = rest.slice(m[0].length).trim();
    }
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    if (!stack.length) {
      if (root) { problems.push({ line, message: 'only one root is allowed. Indent this line under the root' }); return; }
      if (!ROOTS.includes(node.kind)) problems.push({ line, message: `the first line must be ${ROOTS.join(', ')}` });
      root = node;
    } else {
      const parent = stack[stack.length - 1].node;
      if (node.kind === 'card') { node.kind = 'col'; node.attrs = { fill: 'surface', pad: '20', radius: 'panel', ...node.attrs }; } // a card inside is a white panel
      if (MARKS.includes(node.kind) !== (parent.kind === 'draw')) problems.push({ line, message: parent.kind === 'draw' ? `draw can only hold ${MARKS.join(', ')}` : `${node.kind} is only for inside a draw` });
      else if (!['screen', 'card', 'section', 'board', 'row', 'col', 'image', 'draw'].includes(parent.kind)) problems.push({ line, message: `${parent.kind} cannot contain other items` });
      if (node.kind === 'screen' || node.kind === 'section' || node.kind === 'board') problems.push({ line, message: `${node.kind} is only for the first line. Use col or row, with as=section if needed` });
      parent.children.push(node);
    }
    stack.push({ indent, node });
  });
  if (!root && !problems.length) problems.push({ line: 1, message: 'the layout is empty' });
  return root;
}
const unescape = (s: string) => s.replace(/\\(.)/g, '$1');

export function compile(source: string, style: Style = defaultStyle): Layout {
  const problems: Problem[] = [];
  return compileRaw(parse(source, problems), problems, style);
}
// Shared by every writing format: turns parsed items into a resolved layout, or reports every problem.
export function compileRaw(raw: Raw | undefined, problems: Problem[], style: Style = defaultStyle): Layout {
  let count = 0;
  const corners = { control: 12, panel: 16, ...style.corners };
  const bad = (n: Raw, message: string) => { problems.push({ line: n.line, message }); };

  const num = (n: Raw, key: string, fallback: number) => {
    let v = n.attrs[key];
    if (key === 'radius' && v === 'panel') v = String(corners.panel);
    if (v === undefined) return fallback;
    if (key === 'radius' && /^\d+(,\d+)+$/.test(v)) v = String(Math.max(...v.split(',').map(Number))); // one radius for all corners
    if (!/^\d+(\.\d+)?$/.test(v)) { bad(n, `${key} must be a number, got "${v}"`); return fallback; }
    return Number(v);
  };
  const pick = <T extends string>(n: Raw, key: string, allowed: readonly T[], fallback: T): T => {
    const v = n.attrs[key];
    if (v === undefined) return fallback;
    if (!allowed.includes(v as T)) { bad(n, `${key}=${v} is not allowed. Use ${allowed.join(', ')}`); return fallback; }
    return v as T;
  };
  const color = (n: Raw, key: string, fallback?: string) => {
    const v = n.attrs[key];
    if (v === undefined || v === 'none') return v === 'none' ? undefined : fallback;
    if (!style.colors[v]) { bad(n, `${key}=${v} is not a color token. Use ${Object.keys(style.colors).join(', ')}`); return fallback; }
    return v;
  };
  // "fill" inside a part that hugs its content: across the direction it means "as wide or tall as the others", which Figma can do. Otherwise it hugs.
  const size = (n: Raw, key: 'w' | 'h', parent: Size, fallback: Size, dir: 'row' | 'col' = 'col'): Size => {
    const v = n.attrs[key];
    if (v === undefined) return fallback === 'fill' && parent === 'hug' ? 'hug' : fallback;
    if (v === 'fill' && parent === 'hug') return key === 'h' ? (dir === 'row' ? 'fill' : 'hug') : dir === 'col' && n.kind === 'button' ? 'fill' : 'hug';
    if (v === 'fill' || v === 'hug') return v;
    const x = num(n, key, 0);
    if (x <= 0) bad(n, `${key} must be above 0`);
    return x;
  };
  const pad = (n: Raw, fallback: number, side = fallback): FrameNode['pad'] => {
    const v = n.attrs.pad;
    if (v === undefined) return [fallback, fallback ? side : 0, fallback, fallback ? side : 0];
    const p = v.split(',').map(Number);
    if (p.some((x) => !Number.isFinite(x) || x < 0) || ![1, 2, 4].includes(p.length)) { bad(n, `pad must be 1, 2 or 4 numbers, for example 16 or 12,16`); return [0, 0, 0, 0]; }
    if (p.length === 1) return [p[0], p[0], p[0], p[0]];
    if (p.length === 2) return [p[0], p[1], p[0], p[1]];
    return p as FrameNode['pad'];
  };
  const layerName = (n: Raw, tag?: string) => {
    if (!n.label.trim()) { bad(n, `${n.kind} needs a name in quotes that says what it is`); return n.kind; }
    if (DEFAULT_NAME.test(n.label.trim())) bad(n, `"${n.label}" is not a useful layer name`);
    return tag ? `${tag}/${n.label}` : n.label;
  };
  const text = (value: string, name: string, styleName: string, c: string, w: Size, align: TextNode['align'] = 'left'): TextNode =>
    ({ type: 'text', name, text: value, style: styleName, color: c, w, align });

  const narrow = Number(raw?.attrs.w ?? (raw?.kind === 'section' ? 1440 : 360)) <= 600;
  // Menus: on a phone, four or more icon buttons in a row become tabs (icon above label). Stacked side menu buttons line up on the left.
  // A part without a width takes the free space when something inside it asks for that.
  const wants = (n: Raw): boolean => ['row', 'col'].includes(n.kind) && n.children.some((c) => c.attrs.w === 'fill' || (c.attrs.w === undefined && wants(c)));
  const has = (n: Raw, ...kinds: string[]) => n.children.some((c) => kinds.includes(c.kind));
  const filled = (n: Raw) => n.attrs.fill !== undefined && n.attrs.fill !== 'none';
  // Good defaults for what was not written: space inside colored parts, equal heights for panels side by side, and text that follows its column.
  const defaults = (n: Raw, dir: 'row' | 'col'): Raw => {
    const cols = n.children.filter((c) => c.kind === 'col' && c.children.length);
    const tight = (c: Raw) => filled(c) && c.attrs.pad === undefined && has(c, 'text');
    const small = cols.length >= 4 ? '8' : '16', together = dir === 'row' && cols.length >= 2 && cols.some(tight);
    const side = n.attrs.align === 'center' ? 'center' : n.attrs.align === 'end' ? 'right' : '';
    const ends = (c: Raw) => c.kind === 'col' && filled(c) && c.children.length > 2 && c.children.at(-1)!.kind === 'button' && c.children.at(-2)!.kind !== 'button';
    return { ...n, children: n.children.map((c) => {
      const extra: Attrs = {};
      if (c.kind === 'text' && dir === 'col' && side && !c.attrs.align) extra.align = side;
      if (['row', 'col'].includes(c.kind) && c.children.length && c.attrs.pad === undefined && !has(c, 'image') && (tight(c) || (together && c.kind === 'col'))) extra.pad = small;
      if (dir === 'row' && c.kind === 'col' && filled(c) && c.attrs.h === undefined && cols.filter(filled).length >= 2) extra.h = 'fill';
      const card = Object.keys(extra).length ? { ...c, attrs: { ...extra, ...c.attrs } } : c;
      // Cards side by side that end in a button: the buttons line up at the bottom, also when one card has less in it.
      if (dir === 'row' && ends(c) && cols.filter(ends).length >= 2 && card.attrs.h === 'fill') {
        const { gap, align } = c.attrs, body: Raw = { ...c, label: 'Content', attrs: { w: 'fill', pad: `0,0,${gap ?? 12},0`, ...(gap && { gap }), ...(align && { align }) }, children: c.children.slice(0, -1) };
        return { ...card, attrs: { ...card.attrs, justify: 'between' }, children: [body, c.children.at(-1)!] }; // a filled part inside would collapse in Figma
      }
      return card;
    }) };
  };
  // Columns start at the same height. A field with a button beside it lines up at the bottom, because the field has a label above.
  const rowAlign = (n: Raw) => (has(n, 'input') && has(n, 'button') ? 'end' : n.children.filter((c) => c.kind === 'col').length >= 2 ? 'start' : 'center');
  const menus = (n: Raw, dir: 'row' | 'col', w: Size): Raw[] => {
    const buttons = n.children.filter((c) => c.kind === 'button'), links = buttons.filter((c) => c.attrs.variant === 'ghost');
    const set = (extra: (c: Raw) => Attrs) => n.children.map((c) => (c.kind === 'button' ? { ...c, attrs: { ...c.attrs, ...extra(c) } } : c));
    if (dir === 'row' && narrow && w !== 'hug' && buttons.length >= 4 && buttons.length === n.children.length && buttons.every((c) => c.attrs.icon && !c.attrs.stack))
      return set((c) => ({ stack: 'yes', w: 'fill', ...(c.attrs.variant === 'ghost' && links.length < buttons.length && { color: 'muted' }) }));
    if (dir === 'col' && buttons.length >= 3 && links.length >= 2 && buttons.every((c) => c.attrs.w === 'fill')) return set(() => ({ menu: 'yes' }));
    return n.children;
  };

  const points = (n: Raw, key: 'points' | 'at', least: number): [number, number][] => {
    const p = (n.attrs[key] ?? '').split(/\s+/).filter(Boolean).map((x) => x.split(',').map(Number) as [number, number]);
    if (p.length < least || p.some((x) => x.length !== 2 || x.some((v) => !Number.isFinite(v) || v < 0 || v > 100))) {
      bad(n, `${n.kind} needs ${key === 'at' ? 'at=50,50' : 'points="0,20 50,60 100,40"'}: x,y in percent of the drawing, from 0 to 100`);
      return Array.from({ length: least }, () => [0, 0]);
    }
    return p;
  };
  /** A label just under or beside a drawing (at=20,104) is meant that way, so the whole drawing is made a little smaller until it fits. */
  const fit = (n: Raw) => {
    const at = (c: Raw, key: 'points' | 'at') => (c.attrs[key] ?? '').split(/\s+/).filter(Boolean).map((p) => p.split(',').map(Number)), all = n.children.flatMap((c) => [...at(c, 'points'), ...at(c, 'at')]), labels = n.children.filter((c) => c.kind === 'label').flatMap((c) => at(c, 'at'));
    if (all.some((p) => p.length !== 2 || !p.every(Number.isFinite)) || !labels.flat().some((v) => v < 0 || v > 100) || all.flat().some((v) => v < -15 || v > 115)) return;
    const low = [0, 1].map((k) => Math.min(0, ...all.map((p) => p[k]))), high = [0, 1].map((k) => Math.max(100, ...all.map((p) => p[k])));
    for (const c of n.children) for (const key of ['points', 'at'] as const) if (c.attrs[key]) c.attrs[key] = at(c, key).map((p) => p.map((v, k) => Math.round(((v - low[k]) / (high[k] - low[k])) * 1000) / 10).join(',')).join(' ');
  };
  const drawing = (n: Raw, parentW: Size, parentH: Size, parentDir: 'row' | 'col', on?: string): DrawNode => {
    if (!n.children.some((c) => ['line', 'shape', 'circle'].includes(c.kind))) bad(n, 'draw is empty. Put at least one line inside it');
    fit(n);
    const w = size(n, 'w', parentW, 'fill'), h = size(n, 'h', parentH, 160, parentDir), ink = on === 'primary' ? 'onPrimary' : 'text';
    count += n.children.length;
    return { type: 'drawing', name: layerName(n, 'drawing'), w: w === 'hug' ? 320 : w, h: h === 'hug' ? 160 : h, marks: n.children.map((c): Mark => {
      const tone = color(c, 'color', ink) ?? ink;
      if (c.kind === 'label') return { kind: 'label', name: `text/${layerName(c)}`, text: c.label, at: points(c, 'at', 1)[0], style: pick(c, 'style', Object.keys(style.text), 'caption'), color: tone };
      if (c.kind === 'circle') {
        const d = num(c, 'size', 50), from = num(c, 'from', 0), to = num(c, 'to', 100);
        if (d <= 0 || d > 100) bad(c, 'size of a circle is in percent of the shorter side, 1 to 100');
        if (from > 100 || to > 100 || to <= from) bad(c, 'from= and to= are percent of a full turn, and to is larger than from');
        return { kind: 'circle', name: layerName(c, 'circle'), at: points(c, 'at', 1)[0], size: d, line: num(c, 'line', 0), from, to, color: tone };
      }
      if (c.kind === 'shape') return { kind: 'shape', name: layerName(c, 'shape'), points: points(c, 'points', 3), curve: pick(c, 'curve', ['yes', 'no'] as const, 'no') === 'yes', color: tone };
      if (c.kind === 'dot') return { kind: 'dot', name: layerName(c, 'dot'), at: points(c, 'at', 1)[0], size: num(c, 'size', 8), color: tone };
      return { kind: 'line', name: layerName(c, 'line'), points: points(c, 'points', 2), curve: pick(c, 'curve', ['yes', 'no'] as const, 'no') === 'yes', size: num(c, 'size', 1.5), color: tone };
    }) };
  };

  /** With a part that takes the free space, "between" has nothing left to share out, and Figma then ignores the gap. So it starts at the top and the gap counts. */
  const held = <T extends string>(justify: T, n: Raw): T | 'start' => (raw?.kind === 'board' && n.kind !== 'row' && justify === 'between' && n.children.some((c) => c.attrs.h === 'fill') ? 'start' : justify);
  function build(n: Raw, parentW: Size, parentH: Size, parentDir: 'row' | 'col', on?: string): LayoutNode {
    if (++count > MAX_NODES) { if (count === MAX_NODES + 1) bad(n, `more than ${MAX_NODES} items`); }
    const across: Size = parentDir === 'col' ? 'fill' : 'hug';
    switch (n.kind) {
      case 'text': {
        if (!n.label.trim()) bad(n, 'text needs its words in quotes');
        const styleName = pick(n, 'style', Object.keys(style.text), 'body');
        return text(n.label, n.attrs.name || `text/${n.label.slice(0, 32)}`, styleName, color(n, 'color', 'text') ?? 'text',
          size(n, 'w', parentW, across), pick(n, 'align', ['left', 'center', 'right'] as const, 'left'));
      }
      case 'icon': {
        const known = iconFor(n.label);
        if (!known) bad(n, `no icon "${n.label}". If none of these fits, leave the icon out: ${Object.keys(icons).join(', ')}`);
        return { type: 'icon', name: n.attrs.name || `icon/${n.label}`, svg: icons[known ?? ''] ?? '', size: num(n, 'size', 24), color: color(n, 'color', 'text') ?? 'text' };
      }
      case 'image':
        if (n.children.length) { // text on a photo: the photo holds the items, low by default
          const w = size(n, 'w', parentW, 'fill'), h = size(n, 'h', parentH, 480, parentDir), fill = color(n, 'fill', 'subtle') ?? 'subtle';
          return { type: 'frame', name: layerName(n, 'image'), dir: 'col', gap: num(n, 'gap', 12), pad: pad(n, typeof w === 'number' && w < 400 ? 20 : 48),
            align: pick(n, 'align', ['start', 'center', 'end'] as const, 'start'), justify: pick(n, 'justify', ['start', 'center', 'end', 'between'] as const, 'end'),
            w, h, fill, radius: num(n, 'radius', style.corners?.panel ?? 12), children: defaults(n, 'col').children.map((c) => build(c, w, h, 'col', fill)) };
        }
        const tone = color(n, 'fill', 'subtle') ?? 'subtle'; // an empty place for a photo has to be seen, so it is never the color of the page
        return { type: 'box', name: layerName(n, 'image'), w: size(n, 'w', parentW, across === 'fill' ? 'fill' : 48), h: size(n, 'h', parentH, 48, parentDir),
          fill: ['surface', 'background'].includes(tone) && on !== 'subtle' ? 'subtle' : tone, radius: num(n, 'radius', style.corners?.panel ?? 12) };
      case 'draw': return drawing(n, parentW, parentH, parentDir, on);
      case 'divider':
        return { type: 'box', name: 'divider', w: parentDir === 'col' ? (parentW === 'hug' ? 48 : 'fill') : 1, h: parentDir === 'col' ? 1 : 24, fill: on === 'primary' && style.colors.borderOnDark ? 'borderOnDark' : 'border', radius: 0 };
      case 'button': {
        const variant = pick(n, 'variant', ['primary', 'secondary', 'ghost'] as const, 'primary');
        const flip = on === 'primary'; // on a primary panel a primary button turns white, so it stays visible
        const fg = variant === 'secondary' ? 'text' : (variant === 'primary') !== flip ? 'onPrimary' : 'primary';
        const fill = variant === 'primary' ? (flip ? 'surface' : 'primary') : variant === 'secondary' ? 'subtle' : undefined;
        if (n.attrs.stack) { // icon above a small label, as in a bottom menu
          const c = color(n, 'color', fg) ?? fg;
          return { type: 'frame', name: layerName(n, 'button'), dir: 'col', gap: 4, pad: [8, 8, 8, 8], align: 'center', justify: 'center', w: size(n, 'w', parentW, 'hug'), h: 'hug', radius: 12,
            fill, children: [
              { type: 'icon', name: `icon/${n.attrs.icon}`, svg: icons[iconFor(n.attrs.icon ?? '') ?? ''] ?? (bad(n, `no icon "${n.attrs.icon}". If none of these fits, leave the icon out: ${Object.keys(icons).join(', ')}`), ''), size: 24, color: c },
              text(n.label, 'text/Label', 'caption', c, 'hug', 'center')] };
        }
        const children: LayoutNode[] = [text(n.label, 'text/Label', 'label', fg, 'hug', 'center')];
        if (n.attrs.icon) {
          if (!iconFor(n.attrs.icon)) bad(n, `no icon "${n.attrs.icon}". If none of these fits, leave the icon out: ${Object.keys(icons).join(', ')}`);
          children.push({ type: 'icon', name: `icon/${n.attrs.icon}`, svg: icons[iconFor(n.attrs.icon) ?? ''] ?? '', size: 20, color: fg });
        }
        return { type: 'frame', name: layerName(n, 'button'), dir: 'row', gap: 8, align: 'center', justify: n.attrs.menu ? 'start' : 'center',
          pad: variant === 'ghost' && (n.attrs.w ?? 'hug') === 'hug' ? [0, 0, 0, 0] : [0, 20, 0, 20], // a link lines up with the text around it
          w: size(n, 'w', parentW, 'hug', parentDir), h: 48, radius: corners.control, children, fill };
      }
      case 'input': {
        const w = size(n, 'w', parentW, parentW === 'hug' ? 280 : 'fill');
        return { type: 'frame', name: layerName(n, 'field'), dir: 'col', gap: 8, pad: [0, 0, 0, 0], align: 'start', justify: 'start', w, h: 'hug', radius: 0, children: [
          text(n.label, 'text/Label', 'label', 'text', 'fill'),
          { type: 'frame', name: `input/${n.label}`, dir: 'row', gap: 8, pad: [0, 16, 0, 16], align: 'center', justify: 'start', w: 'fill', h: 48, fill: 'surface', stroke: 'border', radius: corners.control,
            children: [text(n.attrs.placeholder || n.label, 'text/Placeholder', 'body', 'muted', 'fill')] },
        ] };
      }
      default: {
        const isRoot = ROOTS.includes(n.kind), board = n.kind === 'board', base = style.text.body?.size ?? 16;
        // Several frames side by side, such as slides or a flow of screens. Each one is a design of its own.
        const set = board && n.attrs.w === undefined && n.children.length > 0 && n.children.every((c) => ['row', 'col'].includes(c.kind) && /^\d+$/.test(c.attrs.w ?? ''));
        if (set) return { type: 'frame', name: layerName(n, 'board'), dir: 'row', gap: num(n, 'gap', 80), pad: pad(n, 80), align: 'start', justify: 'start', w: 'hug', h: 'hug', fill: color(n, 'fill', 'subtle'), radius: 0,
          children: n.children.map((c) => { const f = build({ ...c, attrs: { fill: 'background', pad: String(Math.round(Math.min(Number(c.attrs.w), Number(c.attrs.h) || Infinity) * 0.07)), gap: String(Math.round(base * 0.75)), ...c.attrs } }, 'hug', 'hug', 'row') as FrameNode; return { ...f, name: `frame/${c.label}` }; }) };
        if (!isRoot && !n.children.length && !n.attrs.fill && /^(spacer|space|gap)\b/i.test(n.label)) { // empty space, written on purpose
          const w = size(n, 'w', parentW, across), h = size(n, 'h', parentH, 1, parentDir);
          return { type: 'frame', name: layerName(n), dir: 'col', gap: 0, pad: [0, 0, 0, 0], align: 'start', justify: 'start', w: w === 'hug' ? 1 : w, h: h === 'hug' ? 1 : h, radius: 0, children: [] };
        }
        if (!isRoot && !n.children.length && n.attrs.fill && n.attrs.fill !== 'none') { // a plain shape, such as the filled part of a progress bar
          const w = size(n, 'w', parentW, across), h = size(n, 'h', parentH, 8, parentDir);
          return { type: 'box', name: layerName(n), w: w === 'hug' ? 48 : w, h: h === 'hug' ? 8 : h, fill: color(n, 'fill', 'subtle') ?? 'subtle', radius: num(n, 'radius', 0) };
        }
        const dir: 'row' | 'col' = n.kind === 'row' ? 'row' : 'col';
        if (board && n.attrs.w === undefined) bad(n, 'board needs w= in pixels, or only cols with w= and h= directly in it for several frames');
        const w = isRoot ? size(n, 'w', 1, n.kind === 'card' ? 360 : n.kind === 'screen' ? 390 : 1440) : size(n, 'w', parentW, wants(n) ? 'fill' : across);
        const h = isRoot ? size(n, 'h', 1, 'hug') : size(n, 'h', parentH, 'hug', parentDir);
        if (isRoot && typeof w !== 'number') bad(n, 'the root needs a width in pixels');
        if (isRoot && h === 'fill') bad(n, 'the root height must be a number or hug');
        if (!n.children.length) bad(n, `${n.kind} "${n.label}" is empty. Put items inside, or give it a fill, w and h to draw a plain shape`);
        // Side padding when none was asked for. If a part brings its own, it may be full-bleed, so nothing is added.
        const bare = !n.children.some((c) => c.attrs.pad !== undefined || c.kind === 'image' || (c.attrs.fill && c.attrs.fill !== 'none'));
        const sides = board ? (bare ? Math.round(Math.min(typeof w === 'number' ? w : 1000, typeof h === 'number' ? h : 1000) * 0.07) : 0) : n.kind === 'card' ? 24 : isRoot && bare ? (n.kind === 'screen' ? 20 : 64) : 0;
        const fill = color(n, 'fill', isRoot ? (n.kind === 'card' ? 'surface' : 'background') : undefined);
        // Both sides of a design or panel get the same space. No space at all on one side is a choice, for a photo that runs to the edge.
        const p = pad(n, sides, n.kind === 'section' ? 80 : sides);
        if ((isRoot || fill) && p[1] && p[3] && Math.abs(p[1] - p[3]) > 4) bad(n, `pad gives ${p[3]} px on the left and ${p[1]} px on the right. The order is top, right, bottom, left, so write pad=${p[0]},${Math.min(p[1], p[3])},${p[2]},${Math.min(p[1], p[3])}`);
        const kids = menus(defaults(n, dir), dir, w);
        const tag = isRoot ? n.kind : n.attrs.as !== undefined ? pick(n, 'as', TAGS, 'section') : undefined;
        return { type: 'frame', name: layerName(n, tag), dir, gap: Math.max(num(n, 'gap', board ? Math.round(base * 0.75) : 12), dir === 'col' && n.children.some((c) => c.kind === 'divider') ? 12 : 0), pad: p,
          align: pick(n, 'align', ['start', 'center', 'end'] as const, dir === 'row' ? rowAlign(n) : 'start'),
          justify: held(pick(n, 'justify', ['start', 'center', 'end', 'between'] as const, 'start'), n),
          w, h, fill, stroke: color(n, 'stroke'),
          radius: num(n, 'radius', n.kind === 'card' ? style.corners?.panel ?? 20 : 0), children: kids.map((c) => build(c, w, h, dir, fill ?? on)) };
      }
    }
  }
  const root = raw && ROOTS.includes(raw.kind) ? (build(raw, 1, 1, 'col') as FrameNode) : undefined;
  if (problems.length || !root) throw new LayoutError(problems.sort((a, b) => a.line - b.line));
  return { kind: raw!.kind, style, root };
}

// What the model reads. Kept short on purpose: it is sent with every request.
export function formatGuide(style: Style = defaultStyle): string {
  return `Write one Figma layout as indented lines (2 spaces per level). Output only the lines.
Line: kind "Name or words" key=value ...
First line: card (default w=360), screen (w=390) or section (w=1440).
Containers: row, col. Keys: w h (number|fill|hug) gap pad (16, or 12,16 for top and bottom, sides, or 8,16,24,16 for top, right, bottom, left) align (start|center|end) justify (start|center|end|between) fill stroke radius as (${TAGS.join('|')}).
Items:
text "words" style=${Object.keys(style.text).join('|')} color=token align=left|center|right w=fill|hug
button "Label" variant=primary|secondary|ghost w=fill icon=name
input "Label" placeholder="..."
icon "name" size=24 color=token
image "What it shows" w=48 h=48 radius=24
Text on a photo: the image is the container, so no col around it and no empty image above the text:
  image "What it shows" w=fill h=600 fill=primary pad=48 justify=end
    text "Words on the photo" color=onPrimary
draw "What it shows" w=fill h=200 is for diagrams and drawn lines (image is only for photos). Inside it, x,y are percent, 0,0 is top left:
  line "Name" points="0,80 30,40 100,10" curve=yes color=token size=2
  dot "Name" at=30,40 size=8 color=token
  label "Words" at=30,60 color=token
divider
Color tokens: ${Object.keys(style.colors).join(' ')}
Icons: ${Object.keys(icons).join(' ')} (it must show what its label says, so leave it out when none fits)
Rules: name each container for its content. Use every requested text exactly. On a screen or section set pad on the first line, unless a part fills the full width. A card inside is col fill=surface pad=20 radius=${style.corners?.panel ?? 16}. The one most important summary may use fill=primary with color=onPrimary. Rows in a list: divider between them. In a wide section keep 24 to 40 px between a large title, photo or card group and what is above or below it (gap= on the col that holds them), and no empty area over 64. A divider adds 12 px by itself. All words on a photo use color=onPrimary. Title above cards or lists is larger than titles inside: style=title above, style=heading inside. Main headline of a section: style=display. Equal cards in a row: w=fill. Label left and value right: row w=fill justify=between. Links are button variant=ghost. Progress bar: row "Track" w=fill fill=subtle holding an empty col "Filled" w=120 h=4 fill=primary.
Example:
card "Invite" w=360 gap=20
  col "Heading" as=header gap=4
    text "Invite your team" style=heading
    text "They get an email with a link." color=muted
  input "Email" placeholder="name@company.com"
  button "Send invite" w=fill`;
}
