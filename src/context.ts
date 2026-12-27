// What an agent has in mind before it starts, and how much room that takes.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatGuide } from '../packs/figma/layout.ts';
import { configOf, rulesText } from './config.ts';
import { cards } from '../packs/code/know.ts';
import { guide, testGuide } from './code.ts';
import { HOME, kept, recall } from './memory.ts';
import { skills } from './skills.ts';
import { PARTS, readSkill } from './taste.ts';

export type Loaded = { id: string; name: string; used: string; tokens: number; on: boolean; fixed: boolean };
const about = (s: string) => Math.round(s.length / 4.2 / 10) * 10;
const NAMES: Record<string, [string, string]> = {
  'SKILL.md': ['Your taste', 'look, design'], 'references/niches.md': ['Kinds of business', 'look, page plan'], 'references/foundations.md': ['Type, spacing and colors', 'look, design'],
  'references/moves.md': ['Section shapes', 'look, design'], 'references/sites.md': ['Sites already made', 'look, page plan'],
};
export const tasteFolder = (): string | undefined => { const f = join(import.meta.dirname, '../.prose/settings.json'); return process.env.PROSE_TASTE ?? (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).taste : undefined); };
export function loadedFor(agent: string, home?: string, folder = tasteFolder()): Loaded[] {
  const off = recall(agent, home).off, lessons = kept(agent, home), mine = skills(join(home ?? HOME, '../skills')).filter((s) => s.on.includes(agent)), out: Loaded[] = [{ id: 'brief', name: 'Brief of this agent', used: 'questions, plan', tokens: about(configOf(agent, join(home ?? HOME, '../config')).brief), on: true, fixed: true }, ...((r) => (r ? [{ id: 'rules', name: 'Your rules', used: 'every step', tokens: about(r), on: true, fixed: true }] : []))(rulesText(agent, join(home ?? HOME, '../config'))), ...mine.map((s) => ({ id: `skill-${s.id}`, name: `Skill: ${s.name}`, used: 'every step', tokens: Math.round(s.size / 42) * 10, on: true, fixed: true }))];
  if (agent === 'cod') { out.push({ id: 'format', name: 'How to write code', used: 'code', tokens: about(guide), on: true, fixed: true }, { id: 'tests', name: 'How to write tests', used: 'tests', tokens: about(testGuide), on: true, fixed: true }, { id: 'know', name: 'Know-how, up to 4 of ' + cards.length + ' cards by request', used: 'code', tokens: about(cards.map((c) => c.text).sort((a, b) => b.length - a.length).slice(0, 4).join('')), on: true, fixed: true }); if (lessons) out.push({ id: 'lessons', name: 'Your lessons', used: 'every step', tokens: about(lessons), on: true, fixed: true }); return out; }
  if (folder) for (const f of PARTS) { const text = readSkill(folder, [f]); if (text) out.push({ id: f, name: NAMES[f]?.[0] ?? f, used: NAMES[f]?.[1] ?? 'design', tokens: about(text), on: !off.includes(f), fixed: f === 'SKILL.md' }); }
  out.push({ id: 'format', name: 'How to write a layout', used: 'design', tokens: about(formatGuide()), on: true, fixed: true });
  if (lessons) out.push({ id: 'lessons', name: 'Your lessons', used: 'every step', tokens: about(lessons), on: true, fixed: true });
  return out;
}
/** The files of the taste that may be left out. */
export const optional = PARTS.filter((f) => f !== 'SKILL.md');
