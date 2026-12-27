// Strict HTML in, the same resolved tree out. Only the writing format differs from layout.ts:
// everything after parsing (sizes, tokens, names, limits) is shared.
import { compileRaw, TAGS, type Layout, type Problem, type Raw } from './layout.ts';
import { defaultStyle, type Style } from './style.ts';
import { icons } from './icons.ts';

type El = { tag: string; attrs: Record<string, string>; line: number; kids: (El | Txt)[] };
type Txt = { text: string; line: number };
const isEl = (n: El | Txt): n is El => 'tag' in n;

const VOID = ['input', 'img', 'hr', 'br', 'meta', 'link'];
const CONTAINERS = ['div', 'ul', 'ol', 'li', ...TAGS.filter((t) => t !== 'list' && t !== 'item')];
const TEXT: Record<string, string> = { h1: 'title', h2: 'heading', h3: 'heading', p: 'body', span: 'body', strong: 'label', b: 'label', em: 'body', small: 'caption', label: 'label' };
const WRAPPERS = ['html', 'body'];
const HARMLESS = /^(box-sizing|font-family|cursor|text-decoration|outline|list-style|list-style-type|min-width|min-height|flex-shrink|overflow|white-space|object-fit)$/;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', bull: '•', mdash: '—', ndash: '–', rarr: '→', copy: '©' };
const decode = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e: string) => {
  if (e[0] !== '#') return ENTITIES[e] ?? all;
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

function parseHtml(source: string, problems: Problem[]): El {
  const src = source.replace(/^\s*```\w*\s*$/gm, '');
  const top: El = { tag: '#top', attrs: {}, line: 1, kids: [] };
  const stack = [top];
  const token = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-z][a-z0-9]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|([^<]+|<)/gi;
  let line = 1;
  for (const m of src.matchAll(token)) {
    const at = line + (m[5] ? (m[5].match(/^\s*/)![0].match(/\n/g) ?? []).length : 0);
    line += (m[0].match(/\n/g) ?? []).length;
    const parent = stack[stack.length - 1];
    if (m[5]) {
      const text = decode(m[5].replace(/\s+/g, ' '));
      if (text.trim()) parent.kids.push({ text, line: at });
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      if (m[1]) {
        const i = stack.findLastIndex((e) => e.tag === tag);
        if (i > 0) {
          if (i !== stack.length - 1) problems.push({ line: at, message: `</${tag}> closes before <${stack[stack.length - 1].tag}>` });
          stack.length = i;
        } else problems.push({ line: at, message: `</${tag}> has no opening tag` });
        continue;
      }
      const attrs: Record<string, string> = {};
      for (const a of m[3].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
      const el: El = { tag, attrs, line: at, kids: [] };
      parent.kids.push(el);
      if (!VOID.includes(tag) && !m[4]) stack.push(el);
    }
  }
  if (stack.length > 1) problems.push({ line: stack[stack.length - 1].line, message: `<${stack[stack.length - 1].tag}> is never closed` });
  return top;
}

const words = (n: El | Txt): string => (isEl(n) ? (n.tag === 'br' ? ' ' : n.kids.map(words).join('')) : n.text);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const inline = (n: El | Txt): boolean => !isEl(n) || n.tag === 'br' || (['span', 'strong', 'b', 'em'].includes(n.tag) && !n.attrs.class && !n.attrs.style && n.kids.every(inline));

export function compileHtml(source: string, style: Style = defaultStyle): Layout {
  const problems: Problem[] = [];
  let rootKind = '';
  const top = parseHtml(source, problems);
  const bad = (line: number, message: string) => { problems.push({ line, message }); };

  // Reads one inline style into the keys layout.ts already understands.
  function css(el: El, parentDir: 'row' | 'col') {
    const out: Record<string, string> = {};
    const seen: Record<string, string> = {};
    for (const part of (el.attrs.style ?? '').split(';')) {
      const i = part.indexOf(':');
      if (i < 0) { if (part.trim()) bad(el.line, `cannot read style "${part.trim()}"`); continue; }
      seen[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
    }
    const px = (key: string, v: string) => {
      const m = v.match(/^(\d+(?:\.\d+)?)(px)?$/);
      if (!m) bad(el.line, `${key}: ${v} is not supported. Use pixels`);
      return m?.[1] ?? '0';
    };
    const token = (key: string, v: string) => {
      if (/^(none|transparent|inherit)$/.test(v)) return v === 'inherit' ? '' : 'none';
      const m = v.match(/^var\(--([\w-]+)\)$/);
      const name = m?.[1].replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
      if (!name || !style.colors[name]) { bad(el.line, `${key}: ${v} is not a color token. Use var(--name) with ${Object.keys(style.colors).join(', ')}`); return ''; }
      return name;
    };
    const length = (key: string, v: string) => (v === '100%' ? 'fill' : /^(auto|fit-content|max-content)$/.test(v) ? 'hug' : px(key, v));
    for (const [key, v] of Object.entries(seen)) {
      if (key === 'display') { if (!/^(flex|block|inline-flex|inline-block)$/.test(v)) bad(el.line, `display: ${v} is not supported. Use flex`); }
      else if (key === 'flex-direction') { if (!/^(row|column)$/.test(v)) bad(el.line, `flex-direction must be row or column`); }
      else if (key === 'gap') out.gap = px(key, v);
      else if (key === 'padding') {
        const p = v.split(/\s+/).map((x) => px(key, x));
        out.pad = (p.length === 3 ? [p[0], p[1], p[2], p[1]] : p).join(',');
      }
      else if (key === 'width') out.w = length(key, v);
      else if (key === 'height') out.h = length(key, v);
      else if (key === 'max-width') { if (v !== '100%') out.w ??= px(key, v); }
      else if (key === 'flex' || key === 'flex-grow') { if (/^1\b/.test(v) && parentDir === 'row') out.w = 'fill'; } // in a column it has no effect either
      else if (key === 'align-items') { if (v !== 'stretch') out.align = v.replace('flex-', '').replace('baseline', 'end'); }
      else if (key === 'justify-content') out.justify = v.replace('flex-', '').replace('space-', '');
      else if (key === 'background' || key === 'background-color') { const c = token(key, v); if (c) out.fill = c; }
      else if (key === 'color') { const c = token(key, v); if (c) out.color = c; }
      else if (key === 'border') {
        if (/^(none|0)$/.test(v)) continue;
        const m = v.match(/^1px solid (.+)$/);
        if (!m) bad(el.line, `border: ${v} is not supported. Use 1px solid var(--border)`); else { const c = token(key, m[1]); if (c) out.stroke = c; }
      }
      else if (key === 'border-radius') out.radius = v === '50%' ? String(Math.round(Number(px('width', seen.width ?? '48px')) / 2)) : px(key, v);
      else if (key === 'text-align') { if (/^(left|center|right)$/.test(v)) out.textAlign = v; else bad(el.line, `text-align must be left, center or right`); }
      else if (key === 'margin') { if (!/^(0(px)?|0 auto|auto)$/.test(v)) bad(el.line, 'margin is not supported. Use gap or padding on the parent'); }
      else if (/^(font-size|font-weight|font|line-height|letter-spacing)$/.test(key)) bad(el.line, `${key} is not supported. Use class="${Object.keys(style.text).join('|')}"`);
      else if (!HARMLESS.test(key)) bad(el.line, `${key} is not supported`);
    }
    return { out, flex: /flex/.test(seen.display ?? ''), column: seen['flex-direction'] === 'column' };
  }
  const only = (o: Record<string, string>, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)));
  const raw = (kind: string, label: string, attrs: Record<string, string>, line: number, children: Raw[] = []): Raw => ({ kind, label, attrs, line, children });
  type Ctx = { dir: 'row' | 'col'; align?: string; textAlign?: string; color?: string; stretch: boolean };

  function textNode(el: El, value: string, ctx: Ctx, base?: string): Raw {
    const { out } = css(el, ctx.dir);
    const classes = (el.attrs.class ?? '').split(/\s+/).filter(Boolean);
    const styles = classes.filter((c) => style.text[c]);
    for (const c of classes) if (!style.text[c]) bad(el.line, `class "${c}" is not a text style. Use ${Object.keys(style.text).join(', ')}`);
    const align = out.textAlign ?? ctx.textAlign ?? (ctx.dir === 'col' && ctx.align === 'center' ? 'center' : undefined);
    const color = out.color ?? ctx.color;
    return raw('text', value, { style: styles[0] ?? base ?? 'body', ...(color && { color }), ...(out.w && { w: out.w }), ...(align && { align }) }, el.line);
  }

  function field(input: El, label: string, ctx: Ctx): Raw {
    const { out } = css(input, ctx.dir);
    const name = clean(label || input.attrs['aria-label'] || input.attrs.placeholder || '');
    if (!name) bad(input.line, '<input> needs a <label> or aria-label');
    return raw('input', name || 'Unnamed field', { ...(input.attrs.placeholder && { placeholder: input.attrs.placeholder }), ...only(out, ['w']) }, input.line);
  }

  function children(el: El, ctx: Ctx): Raw[] {
    const list: Raw[] = [];
    for (let i = 0; i < el.kids.length; i++) {
      const kid = el.kids[i], next = el.kids[i + 1];
      if (isEl(kid) && kid.tag === 'label' && !kid.kids.some((k) => isEl(k) && k.tag === 'input') && next && isEl(next) && next.tag === 'input') {
        list.push(field(next, words(kid), ctx)); i++;
      } else { const r = convert(kid, ctx); if (r) list.push(r); }
    }
    return list;
  }

  function convert(n: El | Txt, ctx: Ctx): Raw | undefined {
    if (!isEl(n)) return textNode({ tag: 'span', attrs: {}, line: n.line, kids: [] }, clean(n.text), ctx);
    const { tag, attrs, line } = n;
    if (tag === 'br') return undefined;
    if (tag === 'hr') return raw('divider', '', {}, line);
    if (tag === 'i') {
      const { out } = css(n, ctx.dir);
      if (!attrs['data-icon']) bad(line, '<i> needs data-icon="name"');
      const size = out.w ?? out.h, color = out.color ?? ctx.color;
      return raw('icon', attrs['data-icon'] ?? 'check', { ...(size && { size }), ...(color && { color }) }, line);
    }
    if (tag === 'img') return raw('image', attrs.alt ?? attrs['aria-label'] ?? '', only(css(n, ctx.dir).out, ['w', 'h', 'fill', 'radius']), line);
    if (tag === 'input') return field(n, '', ctx);
    if (tag === 'label') {
      const inner = n.kids.find((k) => isEl(k) && k.tag === 'input') as El | undefined;
      if (inner) return field(inner, words({ ...n, kids: n.kids.filter((k) => k !== inner) }), ctx);
    }
    if (tag === 'button' || tag === 'a') {
      const { out, column } = css(n, ctx.dir);
      const variants = (attrs.class ?? '').split(/\s+/).filter(Boolean);
      const variant = variants.find((c) => ['primary', 'secondary', 'ghost'].includes(c)) ?? (tag === 'a' ? 'ghost' : 'primary');
      for (const c of variants) if (!['primary', 'secondary', 'ghost'].includes(c)) bad(line, `class "${c}" is not a button variant. Use primary, secondary or ghost`);
      const icon = n.kids.find((k) => isEl(k) && k.tag === 'i') as El | undefined;
      const stack = !!icon && column, tint = out.color ?? (stack ? css(icon, 'col').out.color : undefined);
      const w = out.w ?? (tag === 'button' && ctx.dir === 'col' && ctx.stretch ? 'fill' : undefined);
      return raw('button', clean(words(n)), { variant, ...(w && { w }), ...(icon && { icon: icon.attrs['data-icon'] ?? '' }), ...(stack && { stack: 'yes', ...(tint && { color: tint }) }) }, line);
    }
    if (TEXT[tag] && n.kids.every(inline)) return textNode(n, clean(words(n)), ctx, tag === 'h1' && rootKind === 'section' ? 'display' : TEXT[tag]);
    if (!CONTAINERS.includes(tag) && !TEXT[tag]) { bad(line, `<${tag}> is not allowed. Use div, ${TAGS.filter((t) => t !== 'list' && t !== 'item').join(', ')}, ul, li, h1, h2, h3, p, span, small, a, button, label, input, img, i, hr`); return undefined; }
    return container(n, ctx);
  }

  function container(n: El, ctx: Ctx, root?: string): Raw | undefined {
    const { tag, attrs, line } = n;
    const { out, flex, column } = css(n, ctx.dir);
    if (!root && attrs.class?.split(/\s+/).some((c) => !style.text[c])) bad(line, `class "${attrs.class}" does nothing here. Use style="..."`);
    const plain = !Object.keys(out).length;
    const onlyText = n.kids.length > 0 && n.kids.every(inline);
    if (!root && onlyText && !out.fill && !out.stroke && !out.pad && !out.h) return textNode(n, clean(words(n)), ctx);
    if (!root && !n.kids.length && out.w && out.h) return raw('image', attrs['aria-label'] ?? '', only(out, ['w', 'h', 'fill', 'radius']), line);
    const flows = !flex && n.kids.some((k) => isEl(k) && k.tag === 'i') && n.kids.every((k) => inline(k) || (isEl(k) && ['i', 'span', 'strong', 'b'].includes(k.tag)));
    const dir: 'row' | 'col' = root ? 'col' : (flex && !column) || flows ? 'row' : 'col';
    if (root && flex && !column) bad(line, 'the root is always a column. Put a <div style="display:flex"> inside it');
    const kids = children(n, { dir, align: out.align, textAlign: out.textAlign ?? ctx.textAlign, color: out.color ?? ctx.color, stretch: flex && !out.align });
    if (!root && !attrs['aria-label'] && kids.length === 1 && plain && kids[0].kind !== 'text') return kids[0]; // a wrapper that does nothing
    let label = clean(attrs['aria-label'] ?? '');
    if (!label && tag === 'li') label = clean(n.kids.map(words).join(' ')).slice(0, 32);
    if (!label) { bad(line, `<${tag}> needs aria-label="what it is"`); label = 'Unnamed part'; }
    const as = tag === 'ul' || tag === 'ol' ? 'list' : tag === 'li' ? 'item' : TAGS.includes(tag) ? tag : undefined;
    const box = only(out, ['w', 'h', 'gap', 'pad', 'align', 'justify', 'fill', 'stroke', 'radius']);
    if (!root && dir === 'row' && !box.w && ctx.dir === 'col' && ctx.align && ctx.align !== 'start') box.w = 'hug'; // a centered column does not stretch its rows
    return raw(root ?? dir, label, { ...box, ...(as && !root && { as }) }, line, kids);
  }

  let roots = top.kids;
  while (roots.some((r) => isEl(r) && WRAPPERS.includes(r.tag))) roots = roots.flatMap((r) => (isEl(r) && WRAPPERS.includes(r.tag) ? r.kids : [r]));
  roots = roots.filter((r) => !isEl(r) || !['head', 'meta', 'link', 'title'].includes(r.tag));
  let out: Raw | undefined;
  if (!roots.length) { if (!problems.length) bad(1, 'the layout is empty'); }
  else if (roots.length > 1) bad(roots[1].line, 'only one root element is allowed, and no text around it');
  else {
    const r = roots[0];
    const kinds = isEl(r) ? (r.attrs.class ?? '').split(/\s+/).filter((c) => ['card', 'screen', 'section'].includes(c)) : [];
    if (!isEl(r) || kinds.length !== 1) bad(r.line, 'the first element must be <div class="card">, <div class="screen"> or <div class="section">');
    else { rootKind = kinds[0]; out = container(r, { dir: 'col', stretch: false }, kinds[0]); }
  }
  return compileRaw(out, problems, style);
}

export function htmlGuide(style: Style = defaultStyle): string {
  return `Write one design as strict HTML with inline flexbox styles. Output only the HTML.
Root: <div class="card" aria-label="..." style="width:360px"> (or class="screen" width 390, class="section" width 1440). The root is a column.
Containers: div, ${TAGS.filter((t) => t !== 'list' && t !== 'item').join(', ')}, ul, li. Each needs aria-label saying what it is.
Styles allowed: display:flex flex-direction gap padding width height (px or 100%) flex:1 align-items justify-content background border:1px solid border-radius color text-align. No margin, font-size, grid, position, <style> or script.
Items:
<h1> (${style.text.title.size}px, or ${style.text.display.size}px in a section) <h2> (${style.text.heading.size}px) <p> <span> (${style.text.body.size}px) <small> (${style.text.caption.size}px), or class=${Object.entries(style.text).map(([k, t]) => `${k}(${t.size}px)`).join('|')}
<button class="primary|secondary|ghost">Label</button>, with <i data-icon="name"></i> inside if needed. Bottom menu: <button class="ghost" style="flex:1;flex-direction:column"> with icon and label
<a>Link</a>
<label>Label</label><input placeholder="...">
<i data-icon="name" style="width:24px;color:var(--primary)"></i>
<img alt="What it shows" style="width:48px;height:48px;border-radius:24px">
<hr>
Colors, only as var(--name): ${Object.keys(style.colors).join(' ')}
Icons: ${Object.keys(icons).join(' ')}
Rules: use every requested text exactly. padding:20px on main content of a screen. Equal cards in a row: flex:1. Label left and value right: justify-content:space-between.
Example:
<div class="card" aria-label="Invite" style="width:360px;gap:20px">
  <header aria-label="Heading" style="display:flex;flex-direction:column;gap:4px">
    <h2>Invite your team</h2>
    <p style="color:var(--muted)">They get an email with a link.</p>
  </header>
  <label>Email</label><input placeholder="name@company.com">
  <button class="primary" style="width:100%">Send invite</button>
</div>`;
}
