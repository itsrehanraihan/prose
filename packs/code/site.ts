// Turns the layouts of a finished Dez page into a website: one set of HTML, and CSS for the three sizes. Plain code, no model.
import { fileName } from './names.ts';
import type { FrameNode, Layout, LayoutNode, TextNode } from '../figma/layout.ts';
import type { Style } from '../figma/style.ts';
import type { Files } from './files.ts';

export type SizeName = 'desktop' | 'tablet' | 'phone';
export const SIZES: SizeName[] = ['desktop', 'tablet', 'phone'];
const UPTO: Record<SizeName, number> = { desktop: 0, tablet: 1199, phone: 699 }; // between the designs of 1440, 810 and 360
export type Section = Partial<Record<SizeName, Layout>>;
export type Photo = { places: string[]; src: string; shade?: Partial<Record<SizeName, { shade: number; top?: number }>> };
export type SiteInput = { name: string; title: string; description: string; lang?: string; sections: { name: string; at: Section }[]; styles: Record<SizeName, Style>; photos: Photo[]; links?: Record<string, string>; extra?: { html: string; css: string } };
type Css = Record<string, string>;
type Part = { by: Partial<Record<SizeName, LayoutNode>>; parts: Part[] };

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const px = (n: number) => (n ? `${Math.round(n * 100) / 100}px` : '0');
const key = (n: LayoutNode) => (n.type === 'text' ? `t:${n.text}` : n.type === 'icon' ? `i:${n.name}` : n.name);
const kids = (n?: LayoutNode): LayoutNode[] => (n?.type === 'frame' ? n.children : []);
const first = (p: Part): LayoutNode => (p.by.desktop ?? p.by.tablet ?? p.by.phone)!;

/** Puts two lists together in one order. Items with the same key become one. */
function weave(a: Part[], b: Part[]): Part[] {
  const k = (p: Part) => key(first(p)), n = a.length, m = b.length, t = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = k(a[i]) === k(b[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out: Part[] = []; let i = 0, j = 0;
  while (i < n && j < m) { if (k(a[i]) === k(b[j])) out.push({ by: { ...a[i++].by, ...b[j++].by }, parts: [] }); else if (t[i + 1][j] >= t[i][j + 1]) out.push(a[i++]); else out.push(b[j++]); }
  return [...out, ...a.slice(i), ...b.slice(j)];
}
export const merge = (by: Part['by']): Part => ({ by, parts: SIZES.map((s) => kids(by[s]).map((n): Part => ({ by: { [s]: n }, parts: [] }))).reduce(weave, []).map((p) => merge(p.by)) });

const FLEX = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' };
/** How one layer looks at one size. The defaults are written out, so another size can put them back. */
function look(n: LayoutNode, parent: FrameNode | undefined, style: Style): Css {
  const c: Css = {}, row = parent?.dir === 'row', token = (t: string) => `var(--${kebab(t)})`;
  const w = n.type === 'icon' ? n.size : n.w, h = n.type === 'icon' ? n.size : n.type === 'text' ? 'hug' : n.h, holds = n.type === 'frame' && n.children.length > 0;
  if (!parent) c.width = '100%';
  else if (w === 'fill') { if (row) { c.flex = '1 1 0'; c['min-width'] = '0'; } else c['align-self'] = 'stretch'; }
  else if (typeof w === 'number') { c.width = px(w); if (row) c.flex = '0 0 auto'; c['max-width'] = '100%'; }
  if (typeof h === 'number') c[holds && !/^(button|input)\//.test(n.name) ? 'min-height' : 'height'] = px(h);
  else if (h === 'fill' && parent) { if (row) c['align-self'] = 'stretch'; else c.flex = '1 1 auto'; }
  if (n.type === 'frame') {
    c.display = 'flex'; c['flex-direction'] = n.dir === 'row' ? 'row' : 'column'; c.gap = px(n.gap); c['align-items'] = FLEX[n.align]; c['justify-content'] = FLEX[n.justify];
    c.padding = n.pad.map(px).join(' '); if (n.fill) c.background = token(n.fill); if (n.stroke) c.border = `1px solid ${token(n.stroke)}`; if (n.radius) c['border-radius'] = px(n.radius);
  }
  if (n.type === 'box') { c.background = token(n.fill); if (n.radius) c['border-radius'] = px(n.radius); }
  if (n.type === 'drawing') { c.position = 'relative'; if (typeof n.h === 'number') c.height = px(n.h); }
  if (n.type === 'icon') c.color = token(n.color);
  if (n.type === 'text') { const t = style.text[n.style]; c['font-size'] = px(t.size); c['line-height'] = px(t.line); c['letter-spacing'] = t.track ? `${t.track / 100}em` : 'normal'; c.color = token(n.color); if (n.align !== 'left') c['text-align'] = n.align; }
  return c;
}
const BACK: Css = { flex: '0 1 auto', 'min-width': 'auto', 'align-self': 'auto', width: 'auto', 'max-width': 'none', 'min-height': '0', height: 'auto', background: 'none', border: '0', 'border-radius': '0', 'text-align': 'left' };
const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
export const slug = (s: string) => fileName(s.replace(/^\w+\//, '')) || 'part';
const dark = (d = { shade: 0.7 } as { shade: number; top?: number }): Css => { const a = (n: number) => String(Math.round(n * 1000) / 1000); return { '--low': a(d.shade), '--mid': a(d.shade * 0.35), '--high': a(d.shade * (d.top ? 0.3 : 0.264)), '--edge': a(d.top ?? d.shade * 0.15) }; }; // the same shade as on the photos in Figma
const pathOf = (p: [number, number][], curve: boolean) => { // the same curve as in Figma, in percent
  const f = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100; let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], z = p[i - 2] ?? a, y = p[i + 1] ?? b; d += !curve || p.length < 3 ? `L${f(b[0])} ${f(b[1])}` : `C${f(a[0] + (b[0] - z[0]) / 6)} ${f(a[1] + (b[1] - z[1]) / 6)} ${f(b[0] - (y[0] - a[0]) / 6)} ${f(b[1] - (y[1] - a[1]) / 6)} ${f(b[0])} ${f(b[1])}`; }
  return d;
};
/** Every button and link in the design, once. */
export const labels = (sections: SiteInput['sections']): string[] => { const out = new Set<string>(), walk = (n: LayoutNode) => { if (n.type !== 'frame') return; if (/^button\//.test(n.name)) out.add(n.name.slice(7)); else n.children.forEach(walk); }; for (const s of sections) for (const z of SIZES) if (s.at[z]) walk(s.at[z]!.root); return [...out]; };

/** Where a label of a drawing stands at one size. As in Figma it never sticks out at the sides, so its middle keeps half its length from the edge. */
const spot = (n: LayoutNode | undefined, m: { text: string; at: [number, number] }): Css => { const here = n?.type === 'drawing' ? n.marks.find((x) => x.kind === 'label' && x.text === m.text) : undefined, [x, y] = here?.at ?? m.at, half = px(Math.ceil(m.text.length * 3.3 + 3)); return { left: `clamp(${half}, ${x}%, calc(100% - ${half}))`, top: `${y}%` }; };
export function makeSite(o: SiteInput): Files {
  const used = new Map<string, string>(), rules: { cls: string; at: Partial<Record<SizeName, Css>> }[] = []; let h1 = false, nav = false, pictures = 0;
  const have = SIZES.filter((s) => o.sections.some((x) => x.at[s]));
  const classFor = (name: string, at: Partial<Record<SizeName, Css>>) => { // the same name with the same look shares a class
    const body = JSON.stringify(at); for (let i = 1; ; i++) { const cls = i > 1 ? `${name}-${i}` : name, was = used.get(cls); if (was === undefined) { used.set(cls, body); rules.push({ cls, at }); return cls; } if (was === body) return cls; }
  };
  const ids = o.sections.map((s) => slug(s.name)), href = (label: string) => o.links?.[label] ?? '#top';
  const draw = (p: Part, up: Part | undefined, depth: string, inside: { header?: boolean; button?: boolean }): string => {
    const n = first(p), at: Partial<Record<SizeName, Css>> = {}, isPhoto = /^image\//.test(n.name), photo = isPhoto ? o.photos.find((x) => x.places.includes(n.name.slice(6))) : undefined;
    for (const s of have) { const m = p.by[s], parent = up?.by[s]; if (m) at[s] = look(m, parent?.type === 'frame' ? parent : undefined, o.styles[s]); else if (!up || up.by[s]) at[s] = { display: 'none' }; }
    if (isPhoto) for (const s of have) if (p.by[s]) Object.assign(at[s]!, { position: 'relative', overflow: 'hidden', ...(photo && { background: 'none', ...(p.parts.length && dark(photo.shade?.[s])) }) });
    const own = n.type === 'text' ? classFor(`text-${n.style}`, at) : classFor(isPhoto ? `photo-${slug(n.name).split('-').slice(0, 3).join('-')}` : slug(n.name), at), inner = (x = inside) => p.parts.map((c) => draw(c, p, `${depth}  `, x)).join('');
    const wrap = (tag: string, attrs: string, body: string) => `${depth}<${tag} class="${own}"${attrs}>${body ? `\n${body}${depth}` : ''}</${tag}>\n`;
    if (n.type === 'text') {
      const t = (n as TextNode).text, words = esc(t), figure = !/[a-z]{3}/i.test(t);
      let tag = 'p'; if (inside.button) tag = 'span'; else if (!figure && !h1 && n.style === 'display') { tag = 'h1'; h1 = true; } else if (!figure && (n.style === 'title' || n.style === 'display')) tag = 'h2'; else if (!figure && n.style === 'heading') tag = 'h3';
      const link = inside.button ? '' : /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(t) ? `mailto:${t}` : /^\+?[\d ()]{9,}$/.test(t) ? `tel:${t.replace(/[^\d+]/g, '')}` : '';
      return `${depth}<${tag} class="${own}">${link ? `<a href="${link}">${words}</a>` : words}</${tag}>\n`;
    }
    if (n.type === 'icon') return `${depth}<span class="${own}" aria-hidden="true">${n.svg.replace(/<svg[^>]*>/, (m) => m.replace(/\s(width|height)="[^"]*"/g, '').replace('<svg', '<svg width="100%" height="100%"')).replace(/#000000|#000\b|black/g, 'currentColor')}</span>\n`;
    if (n.type === 'drawing') {
      const lines = n.marks.filter((m) => m.kind === 'line'), rest = n.marks.filter((m) => m.kind !== 'line');
      return `${depth}<div class="${own}" role="img" aria-label="${esc(n.name.replace(/^drawing\//, ''))}">\n${depth}  <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" fill="none" aria-hidden="true">${lines.map((m) => (m.kind === 'line' ? `<path d="${pathOf(m.points, m.curve)}" stroke="var(--${kebab(m.color)})" stroke-width="${m.size}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : '')).join('')}</svg>\n${rest.map((m) => (m.kind === 'dot' ? `${depth}  <i class="dot" style="left:${m.at[0]}%;top:${m.at[1]}%;width:${m.size}px;height:${m.size}px;background:var(--${kebab(m.color)})"></i>\n` : m.kind === 'label' ? `${depth}  <span class="mark ${classFor(`text-${m.style}`, Object.fromEntries(have.map((s) => { const t = o.styles[s].text[m.style]; return [s, { 'font-size': px(t.size), 'line-height': px(t.line), color: `var(--${kebab(m.color)})`, ...spot(p.by[s], m) }]; })))}">${esc(m.text)}</span>\n` : '')).join('')}${depth}</div>\n`;
    }
    if (n.name === 'divider') return `${depth}<hr class="${own}">\n`;
    const picture = photo ? `${depth}  <img class="fit" src="${esc(photo.src)}" alt="${p.parts.length ? '' : esc(n.name.slice(6))}"${pictures++ ? ' loading="lazy"' : ''}>\n` : '';
    if (n.type === 'box') return isPhoto ? wrap('div', photo ? '' : ` role="img" aria-label="${esc(n.name.slice(6))}"`, picture) : wrap('div', ' aria-hidden="true"', '');
    if (isPhoto) return `${depth}<div class="${own}${photo ? ' shaded' : ''}">\n${picture}${inner()}${depth}</div>\n`;
    if (/^button\//.test(n.name)) {
      const label = n.name.slice(7), icon = !p.parts.some((c) => first(c).type === 'text'), menu = /\bmenu\b/i.test(label) && icon;
      return menu ? wrap('button', ` type="button" aria-label="${esc(label)}" aria-expanded="false" aria-controls="site-links" data-menu`, inner({ button: true })) : wrap('a', ` href="${esc(href(label))}"${icon ? ` aria-label="${esc(label)}"` : ''}`, inner({ button: true }));
    }
    if (/^input\//.test(n.name)) return `${depth}<input class="${own}" aria-label="${esc(n.name.slice(6))}" placeholder="${esc(p.parts.map((c) => { const t = first(c); return t.type === 'text' ? t.text : ''; }).join(''))}">\n`;
    if (/^header\//.test(n.name)) return wrap('header', ' data-header', inner({ header: true }));
    if (inside.header && !nav && p.parts.length > 2 && p.parts.every((c) => /^button\//.test(first(c).name) && !/\bmenu\b/i.test(first(c).name))) { nav = true; return wrap('nav', ' id="site-links" aria-label="Main"', inner()); }
    if (/^(footer\/)?footer$/i.test(n.name)) return wrap('footer', '', inner());
    return wrap('div', '', inner());
  };
  const body = o.sections.map((s, i) => { const p = merge(Object.fromEntries(have.filter((z) => s.at[z]).map((z) => [z, s.at[z]!.root]))); return draw(p, undefined, '    ', { header: false }).replace(/^(\s*)<div class="([^"]+)">/, `$1<section class="$2" id="${ids[i]}">`).replace(/<\/div>\n$/, '</section>\n'); }).join('');
  const d = o.styles.desktop, fonts = [...new Set([d.font, ...Object.values(d.text).map((t) => t.font).filter((f): f is string => !!f)])], medium = Object.values(d.text).some((t) => t.weight === 'Medium');
  const css = (c: Css) => Object.entries(c).map(([k, v]) => `  ${k}: ${v};`).join('\n');
  const change = (from: Css, to: Css): Css => (to.display === 'none' ? (from.display === 'none' ? {} : { display: 'none' }) : { ...Object.fromEntries(Object.keys(from).filter((k) => !(k in to)).map((k) => [k, k === 'display' ? 'block' : BACK[k] ?? 'initial'])), ...Object.fromEntries(Object.entries(to).filter(([k, v]) => from[k] !== v)) });
  const face = (n: string) => { const t = Object.entries(d.text).find(([k]) => n === `text-${k}` || n.startsWith(`text-${k}-`))?.[1]; return t ? `  font-family: "${t.font ?? d.font}", ${t.font && /serif|Fraunces|Newsreader|Lora/i.test(t.font) && !/sans/i.test(t.font) ? 'Georgia, serif' : 'sans-serif'};\n  font-weight: ${t.weight === 'Medium' ? 500 : t.weight === 'Bold' ? 700 : t.weight === 'Semi Bold' ? 600 : 400};\n` : ''; };
  const sheet = [`:root {\n${Object.entries(d.colors).map(([k, v]) => `  --${kebab(k)}: ${v};`).join('\n')}\n}`,
    `*, *::before, *::after { box-sizing: border-box; }\nhtml { scroll-behavior: smooth; -webkit-text-size-adjust: 100%; }\nbody { margin: 0; background: var(--background); color: var(--text); font-family: "${d.font}", sans-serif; -webkit-font-smoothing: antialiased; }\nh1, h2, h3, p, hr { margin: 0; font-weight: 400; overflow-wrap: break-word; }\nhr { border: 0; }\na { color: inherit; text-decoration: none; }\np a:hover { text-decoration: underline; }\nbutton { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }\n:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }\n.skip { position: absolute; left: 12px; top: -60px; padding: 12px 16px; background: var(--surface); color: var(--text); z-index: 20; }\n.skip:focus { top: 12px; }\n.fit { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }\n.shaded > *:not(.fit) { position: relative; z-index: 2; }\n.shaded::after { content: ""; position: absolute; inset: 0; z-index: 1; background: linear-gradient(to top, rgb(from var(--primary) r g b / var(--low)), rgb(from var(--primary) r g b / var(--mid)) 65%, rgb(from var(--primary) r g b / var(--high)) 80%, rgb(from var(--primary) r g b / var(--edge))); }\n.dot { position: absolute; border-radius: 50%; transform: translate(-50%, -50%); }\n.mark { position: absolute; transform: translate(-50%, -50%); white-space: nowrap; }\n@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }`,
    ...rules.map((r) => `.${r.cls} {\n${face(r.cls)}${css(r.at.desktop ?? r.at.tablet ?? r.at.phone ?? {})}\n}`),
    ...have.slice(1).map((s, i) => { const lines = rules.map((r) => { const from = r.at[have[i]] ?? {}, to = r.at[s]; if (!to) return ''; const x = change(from, to); return Object.keys(x).length ? `  .${r.cls} { ${Object.entries(x).map(([k, v]) => `${k}: ${v};`).join(' ')} }` : ''; }).filter(Boolean); return `@media (max-width: ${UPTO[s]}px) {\n${lines.join('\n')}\n}`; }),
    `/* The phone menu: the same links, opened by the button. */\n[data-header] { position: relative; z-index: 5; }\n[data-header].is-open #site-links { display: flex; flex-direction: column; align-items: stretch; gap: 0; position: absolute; top: calc(100% + 8px); left: 0; right: 0; width: auto; padding: 8px 20px; background: var(--surface); border-radius: ${d.corners?.panel ?? 12}px; z-index: 10; }\n[data-header].is-open #site-links * { color: var(--text); justify-content: flex-start; }`, o.extra?.css ?? ''].filter(Boolean).join('\n\n');
  const family = fonts.map((f) => `family=${f.replaceAll(' ', '+')}:wght@400${medium ? ';500' : ''}`).join('&');
  const html = `<!doctype html>\n<html lang="${o.lang ?? 'en'}">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${esc(o.title)}</title>\n  <meta name="description" content="${esc(o.description)}">\n  <link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?${family}&display=swap">\n  <link rel="stylesheet" href="styles.css">\n  <script type="module" src="src/site.js"></script>\n</head>\n<body id="top">\n  <a class="skip" href="#main">Skip to content</a>\n  <main id="main">\n${body}  </main>\n${o.extra?.html ?? ''}</body>\n</html>\n`;
  return { 'index.html': html, 'styles.css': `${sheet}\n` };
}
