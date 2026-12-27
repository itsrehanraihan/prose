// Any kind of design: what it is, how large, how it is used, and what that means for type, checks and the way it is written.
import type { Expect } from '../packs/figma/checks.ts';
import type { Layout, LayoutNode } from '../packs/figma/layout.ts';
import type { Style } from '../packs/figma/style.ts';
import { MOST_FRAMES, USES, wordsIn, type SizeRow, type Use } from './config.ts';

export type Canvas = { kind: string; use: Use; w: number; h: number; frames: number; asked?: number }; // h 0: grows. asked: more frames than fit in one go
const SAY: Record<Use, string> = { screen: 'to use on a screen', print: 'to print', display: 'to look at', mark: 'to use as a mark' };
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
// "Hero for a poster shop" is not a poster, and "a login form with a logo" is not a logo.
const NOT = '(?!\\s+(?:shop|store|studio|business|company|agency|portfolio|designer|maker|makers|school|website|site|page|section|brand|club|firm|service|printer|printing|artist|collector)s?\\b)';
const WEB = /\b(sections?|hero|website|web ?page|home ?page|landing|mobile|phone|screen|page)\b/i, PIECE = /\b(card|form|modal|dialog|pop-?up|button|table|log ?in|sign[- ]?(?:in|up)|nav ?bar|widget|panel|component|footer|header)\b/i;
const at = (s: string, re: RegExp) => { const i = s.search(re); return i < 0 ? Infinity : i; };
const wordRe = (w: string) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}s?\\b${NOT}`, 'i');
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** What a plan says on its Kind and Size lines. */
function fromPlan(t: string): Canvas | undefined {
  const k = t.match(/^Kind:[ \t]*(.+?)(?:,\s*(to use on a screen|to print|to look at|to use as a mark))?[ \t]*$/m), s = t.match(/^Size:[ \t]*(\d+)(?:\s*(?:x|×|by)\s*(\d+)|\s*wide)?/m); if (!k || !s) return undefined;
  const n = Number(t.match(/^Size:.*?(\d+) frames/m)?.[1] ?? 1), parts = [...(t.split('Parts, in order:')[1] ?? '').split(/\n\s*\n(?=\S)(?!\d+\.)/)[0].matchAll(/^\s*\d+\.\s/gm)].length;
  return { kind: k[1], use: USES.find((u) => SAY[u] === k[2]) ?? 'display', w: Number(s[1]), h: Number(s[2] ?? 0), frames: n > 1 ? clamp(parts || n, 1, MOST_FRAMES) : 1 };
}
export const wrongSize = (t: string): string | undefined => { if (!/^Kind:/m.test(t)) return undefined; const c = fromPlan(t); return !c ? 'Keep the Kind line and the Size line, like "Size: 1080 x 1350"' : c.w < 16 || c.w > 6000 || (c.h && c.h < 16) || c.h > 6000 ? 'The size must be between 16 and 6000 on each side' : undefined; };

/** The kind of design a request names. Nothing for website sections, phone screens and cards, which have their own way, and for what is not clear. */
export function canvasFrom(request: string, rows: SizeRow[] = []): Canvas | undefined {
  if (/^Design this approved plan\./.test(request) || /^Kind:/m.test(request)) return fromPlan(request);
  const text = request.replace(/'[^'\n]*'(?!\w)|"[^"\n]*"/g, (m) => ' '.repeat(m.length)), head = text.split(/\b(?:with|that|which|where|showing|using|containing|including|has)\b|[,.;:](?:\s|$)/i)[0];
  const find = (s: string) => { let best: { row: SizeRow; i: number; n: number } | undefined; for (const row of rows) for (const w of wordsIn(row)) { const i = at(s, wordRe(w)); if (i < Infinity && (!best || i < best.i || (i === best.i && w.length > best.n))) best = { row, i, n: w.length }; } return best; };
  const pick = (s: string) => { const r = find(s), web = at(s, WEB), piece = at(s, PIECE); return r && r.i <= web && r.i <= piece ? r.row : web < Infinity ? 'web' : piece < Infinity ? 'piece' : undefined; };
  const got = pick(head) ?? pick(text), m = text.match(/\b(\d{1,5}(?:\.\d+)?)\s*(mm|cm|in|inch|inches|px|pt)?\s*(?:x|×|by)\s*(\d{1,5}(?:\.\d+)?)\s*(mm|cm|in|inch|inches|px|pt)?\b/i), unit = (m?.[4] ?? m?.[2] ?? '').toLowerCase(), per = unit === 'mm' ? 72 / 25.4 : unit === 'cm' ? 72 / 2.54 : unit.startsWith('in') ? 72 : 1;
  const own = m && [m[1], m[3]].map((x) => Math.round(Number(x) * per)), size = own && own.every((v) => v >= (per === 1 && !unit ? 64 : 16) && v <= 6000) ? own : undefined;
  if (got === 'web' || (got === 'piece' && !size)) return undefined;
  const paper = text.match(/\b(A[2-6])\b/)?.[1], A: Record<string, [number, number]> = { A2: [1191, 1684], A3: [842, 1191], A4: [595, 842], A5: [420, 595], A6: [298, 420] };
  if (!got || got === 'piece') return size ? { kind: 'Design', use: per === 1 ? 'display' : 'print', w: size[0], h: size[1], frames: 1 } : undefined;
  const wide = Number(text.match(/\b(\d{3,4})\s*(?:px)?\s*wide\b/i)?.[1] ?? 0), flat = /\blandscape\b/i.test(text); let [w, h] = size ?? (paper ? A[paper] : [got.w, got.h]); if (!size && !paper && wide) { h = h && Math.round((h * wide) / w); w = wide; }
  if (flat && h > w) [w, h] = [h, w]; if (/\b(portrait|vertical)\b/i.test(text) && h && w > h) [w, h] = [h, w];
  const c = text.match(new RegExp(`\\b(\\d{1,2}|${NUMBERS.join('|')})[ -](?:[\\w-]+ ){0,3}?(?:slides?|frames|screens|posts|posters|cards|stories|pages|spreads|parts|tickets|labels|flyers|covers)\\b`, 'i')), n = c ? Number(c[1]) || NUMBERS.indexOf(c[1].toLowerCase()) + 1 : /\b(?:a|an|one|single|title|cover|closing)\s+(?:[\w-]+\s+)?slide\b(?!\s+deck)/i.test(text) ? 1 : got.frames ?? 1;
  return { kind: got.name, use: paper || per !== 1 ? 'print' : got.use, w, h, frames: clamp(n, 1, MOST_FRAMES), ...(n > MOST_FRAMES && { asked: n }) };
}
/** Clearly a website section, a phone screen or a card. Those keep the plan they always had. */
export const isWeb = (request: string, rows: SizeRow[] = []): boolean => !canvasFrom(request, rows) && (WEB.test(request) || PIECE.test(request) || /\b\d{3,4}\s*(?:px)?\s*wide\b/i.test(request));
export const sizeLines = (c: Canvas): string[] => [`Kind: ${c.kind}, ${SAY[c.use]}`, `Size: ${c.w}${c.h ? ` x ${c.h}` : ' wide'}${c.frames > 1 ? `, ${c.frames} frames` : ''}`];

/** The size of plain text. Everything else follows from it. Print counts 72 units an inch. */
export const bodyOf = (c: Canvas): number => { const side = Math.sqrt(c.w * (c.h || c.w)); return c.use === 'screen' ? (c.w < 260 ? 14 : c.w >= 1800 ? 28 : 16) : c.use === 'print' ? Math.max(8, Math.round(side / 64)) : Math.max(14, Math.round(side / 40)); };
const LADDER: Record<'ui' | 'show' | 'loud', Record<string, [number, number]>> = { // times the plain text, and line height
  ui: { display: [2.5, 1.1], title: [1.75, 1.15], statement: [1.4, 1.2], heading: [1.25, 1.25], subtitle: [1.125, 1.3], body: [1, 1.4], label: [0.875, 1.35], caption: [0.75, 1.35] },
  show: { display: [5.2, 1], title: [3, 1.05], statement: [2, 1.15], heading: [1.5, 1.2], subtitle: [1.2, 1.25], body: [1, 1.35], label: [0.9, 1.3], caption: [0.8, 1.3] },
  loud: { display: [7.5, 0.95], title: [4, 1], statement: [2.2, 1.12], heading: [1.6, 1.2], subtitle: [1.2, 1.25], body: [1, 1.35], label: [0.9, 1.3], caption: [0.8, 1.3] },
};
export const leastOf = (c: Canvas): number => (c.use === 'screen' ? Math.min(12, Math.round(bodyOf(c) * 0.75)) : Math.floor(bodyOf(c) * 0.75));
/** The same colors and fonts, with type that fits this canvas. */
export function fitted(s: Style, c: Canvas): Style {
  const b = bodyOf(c), l = LADDER[c.use === 'screen' ? 'ui' : c.w > 500 && /poster|cover|sign|thumbnail/i.test(c.kind) ? 'loud' : 'show'], least = leastOf(c);
  return { ...s, name: `${s.name} ${c.use} ${b}${l === LADDER.loud ? ' loud' : ''}`, text: Object.fromEntries(Object.entries(s.text).map(([k, t]) => { const [x, y] = l[k] ?? l.body, size = Math.max(least, Math.round(b * x)); return [k, { ...t, size, line: Math.round(size * y) }]; })) };
}
export const expectOf = (c: Canvas): Expect => ({ width: c.frames > 1 ? undefined : c.w, height: c.frames > 1 || !c.h ? undefined : c.h, frames: c.frames > 1 ? { n: c.frames, w: c.w, h: c.h } : undefined, mobile: c.use === 'screen' && c.w < 600, least: leastOf(c), board: true, fill: c.use !== 'mark' });

const nodes = (n: LayoutNode): LayoutNode[] => [n, ...('children' in n && n.children ? n.children.flatMap(nodes) : [])];
export const canvasRules = (c: Canvas) => (l: Layout): string[] => {
  const all = nodes(l.root), out: string[] = [], pressed = all.find((n) => /^(button|input|field)\//.test(n.name));
  if (l.kind !== 'board') out.push(`The first line must be ${first(c)}`);
  if (pressed && c.use !== 'screen') out.push(`Nobody can press "${pressed.name}" on this. Write it as text`);
  if (c.use === 'mark' && !/icon set/i.test(c.kind) && !all.some((n) => n.type === 'drawing' || n.type === 'text')) out.push('There is no drawn form and no name in it');
  if (/illustration|app icon/i.test(c.kind) && !all.some((n) => n.type === 'drawing')) out.push('Draw it: use draw with shape and circle');
  return out;
};
const margin = (c: Canvas) => Math.round(Math.min(c.w, c.h || c.w) * (c.use === 'screen' ? 0.035 : 0.07)), first = (c: Canvas) => (c.frames > 1 ? 'board "Name" without w and h' : `board "Name" w=${c.w}${c.h ? ` h=${c.h}` : ''}`);
const HOW: Record<Use, string> = {
  screen: 'People use this. Show real controls and real data. Use button and input only for what can be pressed or filled in.',
  print: 'This is printed. Nothing can be pressed, so no button and no input. Sizes are in points, 72 to an inch.',
  display: 'This is looked at for a few seconds. One idea, few words, one very large thing. Nothing can be pressed, so no button and no input.',
  mark: 'This is a mark, not a page. One simple form from a few shapes that stays clear when it is very small. At most the name with it. No slogan, no explanation, no button.',
};
/** How this canvas is written in the layout format. It comes after the general guide and wins over it. */
export const canvasGuide = (c: Canvas, s: Style): string => `

=== This design is not a website: ${c.kind}, ${c.w}${c.h ? ` x ${c.h}` : ' wide'}${c.frames > 1 ? `, ${c.frames} frames` : ''}
${HOW[c.use]}
Keep the taste: its colors, fonts, calm and one large idea. Leave out what belongs to websites: menus, sections, footers, links.
${c.frames > 1 ? `First line: ${first(c)}. Directly under it exactly ${c.frames} cols, one for each part, each written like: col "01 What it says" w=${c.w}${c.h ? ` h=${c.h}` : ''} pad=${margin(c)} justify=between. Same margins, same place for the same thing in every one.` : `First line: ${first(c)} pad=${margin(c)}${c.h ? ' justify=between' : ''}. board takes the same keys as card.`}
Type on this canvas: ${Object.entries(s.text).map(([k, t]) => `${k} ${t.size}`).join(', ')}. The first thing to see is style=${c.use === 'screen' ? 'title' : 'display'}.${c.h ? ' The height is fixed: use all of it, and let nothing stick out. A picture or drawing may take the free space with h=fill.' : ''}
gap and pad grow with the canvas: ${Math.round(bodyOf(c) * 0.5)} between lines that belong together, ${Math.round(bodyOf(c) * 1.5)} or more between groups.
Filled forms go inside a draw, next to line, dot and label. Later ones lie on top:
  shape "Name" points="10,90 50,10 90,90" curve=no color=token is closed and filled, with 3 or more points
  circle "Name" at=50,50 size=60 color=token has a size in percent of the shorter side. line=4 draws only its edge. from=0 to=25 draws a slice of it, in percent of a full turn from the top
  label may use any style=, also display
Example of a draw: 
draw "Sun over a hill" w=fill h=fill
  circle "Sun" at=70,35 size=40 color=primary
  shape "Hill" points="0,100 0,75 40,55 75,70 100,60 100,100" curve=yes color=muted`;
