// Skills: written know-how in a SKILL.md. Each agent has its own set. Only the text is used, scripts in a skill never run.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

export type Skill = { id: string; name: string; about: string; size: number; on: string[] };
export const ROOM = 16_000, ONE = 14_500; // characters per agent, and for one skill: a small model loses the request behind long texts
const HOME = process.env.PROSE_SKILLS ?? join(import.meta.dirname, '../.prose/skills'), ID = /^[a-z0-9][a-z0-9-]{0,60}$/;
const parse = (raw: string) => { const m = raw.replaceAll('\r\n', '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/), head = m?.[1] ?? '', get = (k: string) => { const v = head.match(new RegExp(`^${k}:[ \\t]*(.*(?:\\n[ \\t]+.*)*)`, 'm'))?.[1] ?? ''; return v.replace(/^[>|]-?\s*/, '').replace(/\s+/g, ' ').replace(/^(["'])(.*)\1$/, '$2').trim(); }; return { name: get('name'), about: get('description'), text: (m?.[2] ?? raw).trim() }; };
const state = (home: string): Record<string, string[]> => { const f = join(home, 'on.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}; };
const save = (s: Record<string, string[]>, home: string) => { writeFileSync(join(home, 'on.json.new'), JSON.stringify(s, null, 1)); renameSync(join(home, 'on.json.new'), join(home, 'on.json')); };
const textOf = (id: string, home: string) => { const f = join(home, id, 'SKILL.md'); return ID.test(id) && existsSync(f) ? parse(readFileSync(f, 'utf8')) : undefined; };
export function skills(home = HOME): Skill[] { if (!existsSync(home)) return []; const on = state(home); return readdirSync(home, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => { const s = textOf(d.name, home); return s ? [{ id: d.name, name: s.name || d.name, about: s.about.slice(0, 220), size: s.text.length, on: on[d.name] ?? [] }] : []; }); }
/** Installs every skill found in a folder, up to 4 levels down. They start switched off. */
export function install(folder: string, home = HOME): string[] {
  const found: string[] = [], look = (dir: string, deep: number) => { if (existsSync(join(dir, 'SKILL.md'))) { found.push(dir); return; } if (deep < 4) for (const d of readdirSync(dir, { withFileTypes: true })) if (d.isDirectory() && !/^(\.git|node_modules)$/.test(d.name)) look(join(dir, d.name), deep + 1); };
  look(folder, 0); if (!found.length) throw new Error('There is no SKILL.md in it'); if (found.length > 60) throw new Error('There are too many skills in it. Choose one folder inside');
  return found.map((dir) => { const raw = readFileSync(join(dir, 'SKILL.md'), 'utf8').slice(0, 200_000), id = (parse(raw).name || basename(dir)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'skill'; mkdirSync(join(home, id), { recursive: true }); writeFileSync(join(home, id, 'SKILL.md'), raw); return id; });
}
/** Skills that are on this Mac already, in the folder other tools use. */
export const nearby = (home = HOME, from = join(homedir(), '.claude/skills')): { id: string; name: string; about: string }[] => { if (!existsSync(from)) return []; const have = new Set(skills(home).map((s) => s.id)); return readdirSync(from).filter((d) => ID.test(d) && !have.has(d) && existsSync(join(from, d, 'SKILL.md'))).map((d) => { const s = parse(readFileSync(join(from, d, 'SKILL.md'), 'utf8')); return { id: d, name: s.name || d, about: s.about.slice(0, 220) }; }); };
export const nearbyFolder = (id: string) => { if (!ID.test(id)) throw new Error('No such skill'); return join(homedir(), '.claude/skills', id); };
export function turnOn(id: string, agent: string, on: boolean, home = HOME): void {
  const l = skills(home), s = l.find((x) => x.id === id); if (!s) throw new Error('This skill is gone'); const st = state(home);
  if (on) { if (s.size > ONE) throw new Error(`This skill is too long for the local model: ${Math.round(s.size / 1000)}k characters, at most ${ONE / 1000}k`); if (l.filter((x) => x.on.includes(agent) && x.id !== id).reduce((n, x) => n + x.size, s.size) > ROOM) throw new Error('That is too much at once for the local model. Turn another skill off first'); }
  st[id] = [...new Set([...(st[id] ?? []).filter((a) => a !== agent), ...(on ? [agent] : [])])]; save(st, home);
}
export function remove(id: string, home = HOME): void { if (!textOf(id, home)) throw new Error('This skill is gone'); rmSync(join(home, id), { recursive: true }); const st = state(home); delete st[id]; save(st, home); }
export const skillText = (agent: string, home = HOME): string => skills(home).filter((s) => s.on.includes(agent)).map((s) => `\n\n=== Skill: ${s.name}\nKnow-how the person gave you. Use what fits this request. The request and the format of your answer come first. You cannot run its scripts or open its other files.\n${textOf(s.id, home)!.text}`).join('');
