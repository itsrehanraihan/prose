// Reads what a request asks for literally, so code can check it: quoted words, width, words that must go.
import type { Expect } from '../packs/figma/checks.ts';
import { iconFor } from '../packs/figma/icons.ts';
import { wordsOf, type Layout, type LayoutNode } from '../packs/figma/layout.ts';

const QUOTED = `(?<!\\w)'(.+?)'(?!\\w)|"([^"]+)"|\u201C([^\u201D]+)\u201D`;
const list = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => m.slice(1).find((x) => x !== undefined)!.trim());

export function expectFrom(request: string, editing = false): Expect {
  const absent = !editing ? [] : [ // in a new design, 'DAC' to 'SIN' is a route, not a replacement
    ...list(request, new RegExp(`(?:${QUOTED})(?=\\s+(?:to|with|into)\\s+['"\u201C])`, 'g')),
    ...list(request, new RegExp(`\\b(?:remove|delete)\\s+(?:the\\s+)?(?:\\w+\\s+)?(?:${QUOTED})`, 'gi')),
  ];
  const texts = [...new Set(list(request, new RegExp(QUOTED, 'g')))].filter((t) => !absent.includes(t));
  const width = Number(request.match(/\b(\d{3,4})\s*(?:px)?\s*wide\b/i)?.[1] ?? request.match(/\bwidth\s*(?:of|=|:)?\s*(\d{3,4})\b/i)?.[1] ?? 0) || undefined;
  return { texts, absent, width, mobile: width ? width < 600 : /\b(mobile|phone|ios|android)\b/i.test(request) };
}
// An edit should keep everything it was not asked to change. Returns words that vanished without a reason.
export function lostTexts(before: string[], after: string[], request: string): string[] {
  if (/\b(remove|delete|drop|shorten|rewrite|simplify|translate|redesign)\b/i.test(request)) return [];
  const lost = before.filter((t) => !after.includes(t));
  const replaced = [...request.matchAll(/\b(?:to|with|into)\s+['"\u201C]/gi)].length;
  return lost.length > replaced ? lost : [];
}

const nodesOf = (n: LayoutNode): LayoutNode[] => [n, ...('children' in n && n.children ? n.children.flatMap(nodesOf) : [])];
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** What a new design must respect besides the quoted words: no made-up business name, and two pictures for before and after. */
export const requestRules = (request: string) => (l: Layout): string[] => {
  const all = nodesOf(l.root), out: string[] = [];
  const logos = all.filter((n) => /\b(logo|brand|wordmark)\b/i.test(n.name) && n.type !== 'text').flatMap(wordsOf);
  for (const t of new Set(logos)) if (!/^(your )?logo$/i.test(t.trim()) && !plain(request).includes(plain(t))) out.push(`"${t}" is a made-up name. The request gives no such name, so write "Logo" there`);
  if (/\bbefore[\s-]*(?:and|&|\/)?[\s-]*after\b/i.test(request) && /\b(photo|image|picture|shot)/i.test(request) && all.filter((n) => /^image\//.test(n.name)).length < 2) out.push('before and after needs two images side by side, one for each, with a short label for each');
  const grid = request.match(/\b(\d{1,2})\s*(?:x|×|by)\s*(\d{1,2})\s+grid\b/i), want = grid ? Number(grid[1]) * Number(grid[2]) : 0;
  if (grid && want <= 60) { // equal items: the same icon, or boxes of the same size
    const count = new Map<string, number>();
    for (const n of all) if (n.type !== 'text' && n !== l.root) { const k = n.type === 'icon' ? `icon ${n.svg} ${n.size}` : `${n.type} ${n.w} ${n.h}`; count.set(k, (count.get(k) ?? 0) + 1); }
    const most = Math.max(0, ...count.values());
    if (![...count.values()].includes(want)) out.push(`a ${grid[1]}x${grid[2]} grid has ${want} equal items${most > 2 ? `, this one has ${most}` : ''}. Write every row with all its items`);
  }
  return out;
};
/** Icons the request names that Prose cannot draw, or that the design left out. Told to the person, not to the model. */
export function iconNotes(request: string, l: Layout): string[] {
  const used = new Set(nodesOf(l.root).filter((n) => n.type === 'icon').map((n) => iconFor(n.name.replace(/^icon\//, ''))));
  const plainWords = /^(an?|the|small|large|big|simple|little|tiny|round|line|social|app|matching|with|and|or|each|one|two|three|four|five|six|of|its|their|menu|no|this|that|same|white|black|dark|light)$/i;
  const named = [...request.matchAll(/([\p{L}-]+)\s+icon\b/giu)].map((m) => m[1]).filter((w) => !plainWords.test(w));
  return [...new Set(named)].filter((w) => !iconFor(w) || !used.has(iconFor(w))).map((w) => (iconFor(w) ? `The ${w} icon was left out` : `Prose has no ${w} icon, so check that spot`));
}
