// Turns a desktop section into a tablet or phone section. Fixed rules, no model: rows that no longer fit become columns or pairs,
// margins and gaps shrink, menus fold. The result is normal layout text, so the model can still repair it.
import { LayoutError, parse, type Problem, type Raw } from './layout.ts';
import type { Style } from './style.ts';

const S = (width: number) => (width < 600 ? { side: 20, pad: 0.5, gap: 0.6, least: 24, rowGap: 12, photo: 0.6, plate: 560 } : { side: 32, pad: 0.72, gap: 0.8, least: 24, rowGap: 20, photo: 0.8, plate: 640 });
const box = (n: Raw) => ['section', 'row', 'col'].includes(n.kind) || (n.kind === 'image' && n.children.length > 0);
const filled = (n: Raw) => n.kind === 'image' || (n.attrs.fill !== undefined && n.attrs.fill !== 'none') || n.attrs.stroke !== undefined;
const number = (v?: string) => (v !== undefined && /^\d+(\.\d+)?$/.test(v) ? Number(v) : undefined);
const pads = (n: Raw): number[] => {
  const p = (n.attrs.pad ?? (n.kind === 'image' && n.children.length ? '48' : n.kind === 'section' ? '80,64' : '0')).split(',').map(Number);
  return p.length === 1 ? [p[0], p[0], p[0], p[0]] : p.length === 2 ? [p[0], p[1], p[0], p[1]] : p;
};
const all = (n: Raw): Raw[] => [n, ...n.children.flatMap(all)];
const gapOf = (n: Raw) => number(n.attrs.gap) ?? 12;

export function print(n: Raw, depth = 0): string {
  const q = (s: string) => `"${s.replace(/(["\\])/g, '\\$1')}"`;
  const attrs = Object.entries(n.attrs).map(([k, v]) => `${k}=${/^[^\s"]+$/.test(v) ? v : q(v)}`);
  return [`${'  '.repeat(depth)}${[n.kind, ...(n.label ? [q(n.label)] : []), ...attrs].join(' ')}`, ...n.children.map((c) => print(c, depth + 1))].join('\n');
}

export function resize(source: string, width: number, style: Style): string {
  const problems: Problem[] = [], raw = parse(source, problems);
  if (!raw || problems.length) throw new LayoutError(problems);
  const s = S(width), phone = width < 600;
  const words = (n: Raw) => { const t = style.text[n.attrs.style ?? 'body'] ?? style.text.body; return n.label.length * t.size * 0.5; };
  // How wide an item wants to be. Words that may wrap count for less.
  const wants = (n: Raw, wrap = false): number => {
    const w = number(n.attrs.w);
    if (n.kind === 'text') return w ?? Math.min(words(n), wrap || n.attrs.w === 'fill' ? 200 : Infinity);
    if (n.kind === 'button') return n.label.length * 7.6 + (n.attrs.variant === 'ghost' ? 0 : 40) + (n.attrs.icon ? 28 : 0);
    if (n.kind === 'icon') return number(n.attrs.size) ?? 24;
    if (n.kind === 'divider') return 1;
    if (n.kind === 'draw') return Math.min(w ?? 280, 280);
    if (n.kind === 'image' && !n.children.length) return w === undefined ? (n.attrs.w === 'fill' ? 200 : 48) : w > 200 ? 200 : w;
    if (!box(n)) return 220;
    const p = pads(n), side = Math.min(p[1] + p[3], s.side * 2), kids = n.children.map((c) => wants(c, n.kind !== 'row'));
    if (!n.children.length) return Math.min(w ?? 48, 200);
    const inner = side + (n.kind === 'row' ? kids.reduce((a, b) => a + b, 0) + Math.min(gapOf(n), s.rowGap) * (kids.length - 1) : Math.max(...kids));
    return w && w <= 200 ? w : Math.max(inner, w ? 180 : 0);
  };
  // About how high something becomes, for photos that hold words.
  const tall = (n: Raw, room: number): number => {
    if (n.kind === 'text') { const t = style.text[n.attrs.style ?? 'body'] ?? style.text.body; return Math.ceil((n.label.length * t.size * 0.52) / room) * t.line; }
    if (n.kind === 'button') return 48;
    if (n.kind === 'input') return 76;
    if (n.kind === 'icon') return 24;
    if (n.kind === 'divider') return 1;
    if (!box(n) || (n.kind === 'image' && number(n.attrs.h))) return number(n.attrs.h) ?? 48;
    const p = pads(n), kids = n.children.map((c) => tall(c, Math.max(80, (room - p[1] - p[3]) / (n.kind === 'row' ? n.children.length : 1))));
    return p[0] + p[2] + (n.kind === 'row' ? Math.max(0, ...kids) : kids.reduce((a, b) => a + b, 0) + gapOf(n) * Math.max(0, kids.length - 1));
  };
  const set = (n: Raw, attrs: Record<string, string | undefined>): Raw => ({ ...n, attrs: Object.fromEntries(Object.entries({ ...n.attrs, ...attrs }).filter(([, v]) => v !== undefined)) as Raw['attrs'] });
  const make = (kind: string, label: string, attrs: Raw['attrs'], children: Raw[] = [], line = 0): Raw => ({ kind, label, attrs, line, children });

  const menu = (n: Raw): Raw | undefined => { // logo, the one action, and a button that opens the menu
    const parts = all(n).slice(1), links = parts.filter((c) => c.kind === 'button');
    if (links.filter((c) => c.attrs.variant === 'ghost').length < 3 || parts.some((c) => c.kind === 'input' || (c.kind === 'text' && c.label.length > 40))) return undefined;
    const logo = parts.find((c) => (c.kind === 'text' || c.kind === 'image' || c.kind === 'icon' || (c.kind === 'button' && c.attrs.variant === 'ghost' && c === parts.find((x) => !box(x)) && /logo/i.test(c.label))));
    const action = links.findLast((c) => c.attrs.variant !== 'ghost');
    const ink = parts.find((c) => c.kind === 'text')?.attrs.color ?? 'text';
    const open = make('row', 'button/Open menu', { w: '48', h: '48', align: 'center', justify: 'center' }, [make('icon', 'menu', { size: '24', color: ink })]);
    const right = action && !phone ? make('row', 'Menu actions', { w: 'hug', gap: '12', align: 'center' }, [action, open]) : open;
    return set({ ...n, kind: 'row', children: [...(logo ? [set(logo, { w: logo.kind === 'text' ? 'hug' : logo.attrs.w })] : []), right] }, { w: 'fill', h: undefined, justify: logo ? 'between' : 'end', align: 'center', gap: '12' });
  };

  // A price table on a phone: each row becomes a small list, and every value gets its column title beside it.
  const table = (kids: Raw[]): Raw[] => {
    const rows = kids.filter((c) => c.kind !== 'divider'), head = rows[0]?.children ?? [];
    const cells = (r: Raw) => r.kind === 'row' && r.children.length >= head.length && r.children.every((c) => c.kind === 'text');
    if (rows.length < 3 || head.length < 3 || !rows.every(cells) || !head.every((c) => ['label', 'caption'].includes(c.attrs.style))) return kids;
    if (rows.slice(1).some((r) => ['label', 'caption'].includes(r.children[0].attrs.style))) return kids;
    const free = (c: Raw, w?: string) => set(c, { w, align: undefined });
    return kids.slice(kids.indexOf(rows[0]) + (kids[kids.indexOf(rows[0]) + 1]?.kind === 'divider' ? 2 : 1)).map((r) => {
      if (r.kind === 'divider') return r;
      const [name, ...values] = r.children, extra = values.slice(head.length - 1), light = filled(r) && r.attrs.fill !== 'primary';
      const top = set(name, { w: 'fill', style: 'heading', align: undefined });
      return set({ ...r, kind: 'col', children: [extra.length ? make('row', `${r.label} title`, { w: 'fill', justify: 'between', align: 'center', gap: '12' }, [top, ...extra.map((c) => free(c))]) : top,
        ...values.slice(0, head.length - 1).map((v, i) => make('row', `${r.label}, ${head[i + 1].label}`, { w: 'fill', justify: 'between', gap: '12' }, [set(free(head[i + 1], 'fill'), light ? { color: 'muted' } : {}), free(v)]))] }, { w: 'fill', justify: undefined, align: undefined, gap: '8' });
    });
  };

  let folded = false;
  const change = (n: Raw, room: number, margin: boolean): Raw => {
    if (n.kind === 'image' && !n.children.length) {
      const w = number(n.attrs.w), h = number(n.attrs.h);
      const small = (w ?? 999) <= 96 && (h ?? 999) <= 120, wide = w === undefined || w > room ? room : w;
      if (small || h === undefined) return w && w > room ? set(n, { w: 'fill' }) : n;
      const fits = w && w > room ? 'fill' : n.attrs.w;
      return set(n, { w: fits, h: h <= 120 ? n.attrs.h : String(Math.round(Math.max(Math.min(h, 160), Math.min(h * s.photo, wide * 1.15)))) });
    }
    if (n.kind === 'draw') return set(n, { w: (number(n.attrs.w) ?? 0) > room * 0.6 ? 'fill' : n.attrs.w });
    if (!box(n)) return (number(n.attrs.w) ?? 0) > room ? set(n, { w: 'fill' }) : n;
    if (!n.children.length) return (number(n.attrs.w) ?? 0) > room ? set(n, { w: 'fill' }) : n;

    if (!folded && ['row', 'col'].includes(n.kind) && (/^(header|nav)$/.test(n.attrs.as ?? '') || /\b(header|nav|navigation|menu|top bar)\b/i.test(n.label))) {
      const m = menu(n); if (m) { folded = true; n = m; }
    }
    const root = n.kind === 'section', p = pads(n), plain = !filled(n) && !root;
    const side = (v: number) => (root ? (v <= 8 ? v : s.side) : plain && margin && v >= 24 ? 0 : Math.min(v, s.side));
    const over = (v: number) => (v > 40 ? Math.max(root ? 40 : s.side, Math.round((v * s.pad) / 4) * 4) : v);
    const pad = [over(p[0]), side(p[1]), over(p[2]), side(p[3])], inside = Math.max(60, room - pad[1] - pad[3]);
    const gap = n.attrs.gap === undefined ? undefined : gapOf(n) > 32 ? String(Math.max(s.least, Math.round((gapOf(n) * s.gap) / 4) * 4)) : n.attrs.gap;
    const has = n.attrs.pad !== undefined || pad.some((v, i) => v !== p[i]);
    const next = set(n, { gap, pad: has ? pad.join(',') : undefined, ...(n.kind !== 'image' && !root && n.children.some((c) => c.kind !== 'icon') ? { h: n.attrs.h === 'fill' ? 'fill' : undefined } : {}), ...((number(n.attrs.w) ?? 0) > room ? { w: 'fill' } : {}) });
    const held = margin && !filled(n) ? true : pad[1] >= 12;
    const down = (c: Raw, r = inside) => change(c, Math.min(r, number(c.attrs.w) ?? r), held);
    const done = (x: Raw): Raw => {
      if (x.kind !== 'image') return x;
      const need = tall(x, inside) + 32, h = number(x.attrs.h) ?? 480;
      return set(x, { h: String(Math.round(Math.max(need, Math.min(h, s.plate)))) });
    };
    if (phone && n.kind === 'col') next.children = table(next.children);
    if (n.kind !== 'row') return done({ ...next, children: next.children.map((c) => down(c)) });

    const text = (c: Raw) => all(c).every((x) => ['text', 'row', 'col', 'icon', 'divider'].includes(x.kind));
    // Rows: keep, share the space, make pairs, or put the items under each other.
    const kids = next.children, space = Math.min(gapOf(next), s.rowGap), left = inside - space * (kids.length - 1);
    const size = kids.map((c) => wants(c)), total = size.reduce((a, b) => a + b, 0);
    // Space between does not keep a gap when a row is full, so the first words take the free room and wrap.
    const row = (children: Raw[], extra = {}) => ({ ...set(next, { gap: String(space), ...extra }), children: next.attrs.justify === 'between' && ['text', 'row', 'col'].includes(children[0].kind) && children[0].attrs.w === undefined && text(children[0]) && children.length === 2 ? [set(children[0], { w: 'fill' }), children[1]] : children });
    const narrower = (c: Raw, i: number) => ((number(c.attrs.w) ?? 0) > size[i] && box(c) && (number(c.attrs.w) ?? 0) > 200 ? set(c, { w: String(Math.round(Math.max(size[i], Math.min(number(c.attrs.w)!, inside * 0.32)))) }) : c);
    if (total <= left) {
      const k = kids.map(narrower), open = k.filter((c) => c.attrs.w === 'fill' || (box(c) && c.attrs.w === undefined)).length;
      const fixed = k.reduce((a, c, i) => a + (c.attrs.w === 'fill' || (box(c) && c.attrs.w === undefined) ? 0 : number(c.attrs.w) ?? size[i]), 0);
      return row(k.map((c, i) => down(c, c.attrs.w === 'fill' || (box(c) && c.attrs.w === undefined) ? (left - fixed) / Math.max(1, open) : Math.max(size[i], number(c.attrs.w) ?? 0))));
    }
    const small = size.map((v) => v <= inside * 0.4), flex = kids.filter((_, i) => !small[i]), rest = left - size.filter((_, i) => small[i]).reduce((a, b) => a + b, 0);
    if (kids.length <= 3 && flex.length === 1 && text(flex[0]) && rest >= (phone ? 150 : 200) && !(flex[0].kind === 'text' && ['display', 'title'].includes(flex[0].attrs.style)))
      return row(kids.map((c, i) => (small[i] ? down(c, size[i]) : down(set(c, { w: 'fill' }), rest))));
    const cards = kids.filter((c) => c.kind !== 'divider'), same = cards.every((c) => c.kind === cards[0].kind) && ['col', 'image'].includes(cards[0].kind);
    const brief = cards.every((c) => all(c).every((x) => x.kind !== 'text' || x.label.length <= (phone ? 40 : 160)) && !all(c).some((x) => ['input', 'draw'].includes(x.kind)));
    const each = (inside - space) / 2;
    if (same && cards.length >= 4 && brief && each >= 150) {
      const lines: Raw[] = [];
      for (let i = 0; i < cards.length; i += 2) {
        const two = cards.slice(i, i + 2).map((c) => down(set(c, { w: 'fill' }), each));
        if (two.length < 2) two.push(make('col', 'Spacer', { w: 'fill' }));
        lines.push(make('row', `${n.label}, line ${i / 2 + 1}`, { w: 'fill', gap: String(space), align: n.attrs.align ?? 'start' }, two));
      }
      return { ...set(next, { w: 'fill', gap: String(Math.max(space, 20)), align: undefined, justify: undefined, h: undefined }), kind: 'col', children: lines };
    }
    // On a phone the words come first, then the picture.
    const media = (c: Raw) => !all(c).some((x) => ['text', 'button', 'input'].includes(x.kind)) && all(c).some((x) => ['image', 'draw'].includes(x.kind));
    if (phone && cards.length === 2 && media(cards[0]) && all(cards[1]).some((x) => ['display', 'title', 'statement', 'heading'].includes(x.attrs.style))) cards.reverse();
    const large = cards.some((c) => box(c) || c.kind === 'image' || c.kind === 'draw');
    const stacked = cards.filter((c) => !/^(spacer|space|gap)\b/i.test(c.label) || c.children.length).map((c) => {
      const w = number(c.attrs.w), wide = (box(c) && (c.children.length > 0)) || ((c.kind === 'image' || c.kind === 'draw') && (w === undefined || w > 160)) || c.kind === 'text' || c.kind === 'input';
      return down(set(c, { ...(wide ? { w: 'fill' } : {}), ...(c.attrs.h === 'fill' ? { h: c.kind === 'image' ? '280' : undefined } : {}), ...(c.kind === 'text' && c.attrs.align === 'right' ? { align: undefined } : {}) }));
    });
    return { ...set(next, { w: 'fill', gap: String(large ? Math.min(Math.max(gapOf(next), s.least), 40) : Math.min(gapOf(next), 16)), align: undefined, justify: undefined, h: undefined }), kind: 'col', children: stacked };
  };
  return print(set(change(raw, width, false), { w: String(width) }));
}
