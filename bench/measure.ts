import type { State } from '../packs/figma/checks.ts';
import { seen } from '../packs/figma/spacing.ts';

export const measure = (s: State) => {
  const l = (s.children ?? []).flatMap((c) => seen(c, s.fill, /^header\//)), t = l.filter((n) => n.type === 'TEXT'), lines = l.filter((n) => n.name === 'divider');
  const plate = l.some((n) => n.w >= s.w - 60 && n.h > 100 && n.type !== 'TEXT');
  return { left: Math.round(Math.min(...t.map((n) => n.x - s.x))), line: lines.length ? Math.round(Math.min(...lines.map((n) => n.x - s.x))) : undefined,
    top: Math.round(Math.min(...l.map((n) => n.y - s.y))), bottom: Math.round(s.y + s.h - Math.max(...l.map((n) => n.y + n.h))), height: Math.round(s.h), plate };
};

export { worstStretch } from '../src/photos.ts';

/** A hero starts with its header at the top of the page and ends with its photo at the bottom. */
export const heroBands = (s: State): string[] => {
  const find = (n: State): State | undefined => (/^header\//.test(n.name) ? n : (n.children ?? []).map(find).find(Boolean)), h = find(s), m = measure(s), out: string[] = [];
  if (!h || !m.plate) return out;
  const above = Math.round(h.y - s.y);
  if (above > 12) out.push(`${above} px is empty above the menu, it should be 0. Set the first number of the section's pad to 0`);
  if (m.bottom > 12) out.push(`${m.bottom} px is empty below the photo, it should be 4. Set the third number of the section's pad to 4`);
  return out;
};
