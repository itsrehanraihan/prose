// What the person has taught an agent. One readable file per agent. A lesson is used only after the person kept it.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { State } from '../packs/figma/checks.ts';
import { chat, type Message, type Reply } from './models/openai.ts';
import { rulesText } from './config.ts';
import { skillText } from './skills.ts';

export type Lesson = { size?: Size; id: number; text: string; from: 'your words' | 'your edit in Figma' | 'written by you'; state: 'new' | 'on' | 'off'; at: string; source?: string }; // source: session/turn it came from
export type Size = { style: string; px: number }; // a type size that code sets, wide designs only
export type Memory = { lessons: Lesson[]; off: string[] }; // off: files of the taste that are not loaded
export const HOME = process.env.PROSE_MEMORY ?? join(import.meta.dirname, '../.prose/memory');
const fileOf = (agent: string, home: string) => { if (!/^[a-z]+$/.test(agent)) throw new Error('No such agent'); return join(home, `${agent}.json`); };
export const recall = (agent: string, home = HOME): Memory => { const f = fileOf(agent, home); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { lessons: [], off: [] }; };
export function store(agent: string, m: Memory, home = HOME): void { mkdirSync(home, { recursive: true }); const f = fileOf(agent, home); writeFileSync(`${f}.new`, JSON.stringify(m, null, 1)); renameSync(`${f}.new`, f); }
export const tidy = (s: string) => s.replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, 200);
const same = (a: string, b: string) => { const k = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return k(a) === k(b); };
/** Adds a lesson once. One that was said before is not proposed again, also when it was turned off. */
export function learn(agent: string, l: Pick<Lesson, 'text' | 'from' | 'state' | 'source' | 'size'>, home = HOME): Lesson | undefined {
  const m = recall(agent, home), text = tidy(l.text); if (text.length < 4 || m.lessons.some((x) => same(x.text, text))) return undefined;
  const made: Lesson = { ...l, text, id: Math.max(0, ...m.lessons.map((x) => x.id)) + 1, at: new Date().toISOString() };
  m.lessons.push(made); store(agent, m, home); return made;
}
const MOST = 20;
/** The kept lessons as the agent reads them, the newest 20. Empty when there are none. */
export const kept = (agent: string, home = HOME): string => {
  const on = recall(agent, home).lessons.filter((l) => l.state === 'on').slice(-MOST);
  return on.length ? `\n\n=== What this person has taught you\nFollow these in every design, on top of everything above. They change only what they name: the rest of the layout, the space between things and the care for detail stay as good as ever. Only the request itself wins over them.\n${on.map((l) => `- ${l.text}`).join('\n')}` : '';
};
/** All an agent has from the person: the skills that are on, then the lessons, which win. */
export const taught = (agent: string, home = HOME): string => skillText(agent, join(home, '../skills')) + rulesText(agent, join(home, '../config')) + kept(agent, home);
/** Sizes from the kept lessons, the newest one wins. */
export const taughtSizes = (agent: string, home = HOME): Record<string, number> => Object.fromEntries(recall(agent, home).lessons.filter((l) => l.state === 'on' && l.size).map((l) => [l.size!.style, l.size!.px]));
/** Words that say a correction is meant for good. */
export const forGood = (words: string) => /\b(always|never|from now on|every time|in (the )?future|remember)\b/i.test(words);

type Ask = (messages: Message[], options: { temperature: number; maxTokens: number; timeoutMs: number; signal?: AbortSignal }) => Promise<Reply>;
/** Asks the model what a correction says about the person's taste. Often nothing: most changes are about one design only. */
export async function lessonsFrom(o: { request: string; words?: string; edits?: string[]; known?: string[]; signal?: AbortSignal; ask?: Ask }): Promise<string[]> {
  const task = `A person ${o.words ? `asked for this change to a design:\n"${o.words}"` : `edited a design by hand. What they changed:\n${o.edits!.map((x) => `- ${x}`).join('\n')}`}
The design was for: ${o.request.slice(0, 500)}
${o.known?.length ? `You know already:\n${o.known.map((x) => `- ${x}`).join('\n')}\n` : ''}
Does this show a lasting preference that also holds for another business? A new fact, name, price, word or section for this one design is not a lesson. A choice about size, space, tone of the words, order, color use or what to leave out can be one.
Write at most 2 lessons, each one clear instruction of at most 140 characters, with the number if there is one, without names or facts of this business. When there is no lasting preference, or you know it already, return an empty list.
Answer with one JSON object only: {"lessons":[""]}`;
  let more: Message[] = [];
  for (let n = 1; n <= 2; n++) {
    const r = await (o.ask ?? chat)([{ role: 'user', content: task }, ...more], { temperature: 0.1, maxTokens: 300, timeoutMs: 120_000, signal: o.signal });
    try {
      const l = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)).lessons;
      if (Array.isArray(l) && l.length <= 2 && l.every((x) => typeof x === 'string' && x.length <= 170 && !/[$£€]\s?\d/.test(x))) return l.map(tidy).filter((x) => x.length > 3);
      throw new Error('at most 2 lessons of at most 140 characters, without prices');
    } catch (e) { more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix this and answer with the JSON again: ${(e as Error).message}` }]; }
  }
  return [];
}

const ROLES: Record<number, [string, string]> = { 64: ['display', 'the main headline'], 48: ['title', 'section titles'], 28: ['statement', 'statements'], 24: ['heading', 'small headings'] };
/** Lessons from what can be measured. Code writes these, because the model misreads them. */
export function measured(before: State, now: State): { text: string; size?: Size }[] {
  if (before.w < 1000) return [];
  const flat = (n: State): State[] => (n.visible ? [n, ...(n.children ?? []).flatMap(flat)] : []), a = new Map(flat(before).map((n) => [n.id, n])), out: { text: string; size?: Size }[] = [];
  for (const n of flat(now)) {
    const o = a.get(n.id), role = o?.fontSize && ROLES[Math.round(o.fontSize)], px = Math.round(n.fontSize ?? 0);
    if (role && px >= 14 && px <= 120 && Math.abs(px - o!.fontSize!) >= 2 && !out.some((x) => x.size?.style === role[0])) out.push({ text: `Set ${role[1]} at ${px} px in wide designs`, size: { style: role[0], px } });
    const g = o && spaceIn(o, n), heads = n.children?.find((c) => c.visible && c.type === 'TEXT'), first = heads && a.get(heads.id)?.fontSize, top = first && ROLES[Math.round(first)];
    if (g && top && !out.some((x) => x.text.includes(`under ${top[1]}`))) out.push({ text: `Leave ${g[1]} px of space under ${top[1]} in wide designs` });
  }
  return out.slice(0, 3);
}
const spaceIn = (o: State, n: State): [number, number] | undefined => {
  const k = (s: State) => (s.children ?? []).filter((c) => c.visible), a = k(o), b = k(n); if (o.layout !== 'VERTICAL' || n.layout !== 'VERTICAL' || a.length < 2 || b.length < 2 || a[0].id !== b[0].id || a[1].id !== b[1].id) return undefined;
  const x = Math.round(a[1].y - a[0].y - a[0].h), y = Math.round(b[1].y - b[0].y - b[0].h); return Math.abs(x - y) > 2 && y >= 0 ? [x, y] : undefined;
};
const called = (n: State) => (n.type === 'TEXT' ? `the text "${n.text!.slice(0, 40)}"` : `"${n.name.split('/').at(-1)}"`);
/** What a person changed by hand: the design as Prose built it against the same layers now. */
export function editsBetween(before: State, now: State): string[] {
  const all = (n: State, m = new Map<string, State>()): Map<string, State> => { if (n.visible) { m.set(n.id, n); n.children?.forEach((c) => all(c, m)); } return m; };
  const a = all(before), b = all(now), out: string[] = [], kids = (n: State) => (n.children ?? []).filter((c) => c.visible);
  const gapOf = (n: State, both: Set<string>): number | undefined => { const k = kids(n), i = k.findIndex((c, j) => j > 0 && both.has(c.id) && both.has(k[j - 1].id)); return i < 1 ? undefined : Math.round(n.layout === 'VERTICAL' ? k[i].y - k[i - 1].y - k[i - 1].h : k[i].x - k[i - 1].x - k[i - 1].w); };
  const gone = (n: State): void => { if (!b.has(n.id)) out.push(`${called(n)} was removed`); else kids(n).forEach(gone); };
  const fresh = (n: State): void => { if (!a.has(n.id)) out.push(`${called(n)} was added`); else kids(n).forEach(fresh); };
  gone(before); fresh(now);
  for (const [id, n] of b) {
    const o = a.get(id); if (!o) continue;
    if (o.text !== undefined && n.text !== undefined && o.text !== n.text) out.push(`the text "${o.text.slice(0, 80)}" now says "${n.text.slice(0, 80)}"`);
    if (o.fontSize && n.fontSize && Math.abs(o.fontSize - n.fontSize) >= 1) out.push(`${called(n)} went from ${o.fontSize} to ${n.fontSize} px`);
    if (!!o.bold !== !!n.bold && n.type === 'TEXT') out.push(`${called(n)} is ${n.bold ? 'bold now' : 'no longer bold'}`);
    if (!/^image\//.test(n.name) && o.paint === 'solid' && n.paint === 'solid' && o.fill !== n.fill) out.push(`the color of ${called(n)} went from ${o.fill} to ${n.fill}`);
    if (/^(image|drawing)\b/.test(n.name) && (Math.abs(o.w - n.w) > 8 || Math.abs(o.h - n.h) > 8)) out.push(`${called(n)} went from ${Math.round(o.w)}x${Math.round(o.h)} to ${Math.round(n.w)}x${Math.round(n.h)}`);
    if (n.layout === o.layout && (n.layout === 'VERTICAL' || n.layout === 'HORIZONTAL')) {
      const ka = kids(o).map((c) => c.id).filter((x) => b.has(x)), kb = kids(n).map((c) => c.id).filter((x) => a.has(x)), both = new Set(ka.filter((x) => kb.includes(x)));
      if (ka.length === kb.length && ka.join() !== kb.join() && both.size === ka.length) { const i = kb.findIndex((x, j) => x !== ka[j]); out.push(`${called(b.get(kb[i])!)} was moved ${n.layout === 'VERTICAL' ? 'up' : 'to the left'}, before ${called(b.get(kb[i + 1])!)}`); }
      else if (n.layout === 'VERTICAL') { const x = gapOf(o, both), y = gapOf(n, both); if (x !== undefined && y !== undefined && Math.abs(x - y) > 2) out.push(`the space between the items in "${n.name.split('/').at(-1)}" went from ${x} to ${y} px`); }
      if (n.layout === 'VERTICAL' && n.paint === 'solid' && kids(o)[0] && kids(o)[0].id === kids(n)[0]?.id) { const x = Math.round(kids(o)[0].y - o.y), y = Math.round(kids(n)[0].y - n.y); if (Math.abs(x - y) > 2) out.push(`the space above the first item in "${n.name.split('/').at(-1)}" went from ${x} to ${y} px`); }
    }
  }
  return out.slice(0, 20);
}
