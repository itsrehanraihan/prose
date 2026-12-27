// The specialists Prose can run: what they can do is here. How they do it is in agents/<id>/config.json, which the person can change.
import { join } from 'node:path';
import { configOf, type Mode } from './config.ts';
/** `make` starts something new. `change` goes on from an earlier result in `dir`. `copy`: that result is copied first, because the job works inside its folder. */
export type Job = { id: string; name: string; hint: string; time: string; make: (request: string) => string[]; changeHint: string; changeTime: string; copy?: boolean; change: (request: string, dir: string, section?: number) => string[];
  /** This job starts from a finished result of another agent, by a button on it. `button`: the words on it. */ from?: { kind: string; button: string } };
export type Agent = { own: string[]; id: string; name: string; tool: string; ready: boolean; jobs: Job[] };
export const agents: Agent[] = [
  { id: 'dez', name: 'Dez', tool: 'design in Figma', ready: true, own: ['Your taste', 'The open Figma file', 'Stock photos you approve'], jobs: [
    { id: 'design', name: 'Design', hint: 'A poster, a logo, slides, a screen, a website section', time: '2 to 10 minutes', make: (r) => ['src/cli.ts', '--', r],
      changeHint: 'What should change? For example: make the headline shorter and add a second button', changeTime: '2 to 10 minutes', change: (r, dir) => ['src/cli.ts', '--from', join(dir, 'layout.txt'), '--', r] },
    { id: 'page', name: 'Home page, three sizes', hint: 'Home page for a six-table seafood restaurant in Whitby. Dinner from Wednesday to Sunday', time: '15 to 30 minutes', make: (r) => ['src/page-cli.ts', '--', r],
      changeHint: 'What should be different in this section?', changeTime: '15 to 40 minutes', copy: true, change: (r, dir, n = 1) => ['src/page-cli.ts', '--go', dir, '--redo', String(n), '--note', `${n}: ${r.replaceAll(' | ', ', ')}`] },
    { id: 'ask', name: 'Question', hint: '', time: 'about a minute', make: () => [], changeHint: 'Ask on', changeTime: 'about a minute', change: () => [] },
  ] },
  { id: 'cod', name: 'Cod', tool: 'code', ready: true, own: ['A copy of your folder', 'Tests it writes and runs', 'A browser to try pages'], jobs: [
    { id: 'program', name: 'Small program', hint: 'A function that says if a restaurant is open, from its opening hours. It can close after midnight', time: '2 to 10 minutes', make: (r) => ['src/code-cli.ts', '--', r],
      changeHint: 'What should change or be repaired?', changeTime: '2 to 10 minutes', change: (r, dir) => ['src/code-cli.ts', '--in', dir, '--', r] },
    { id: 'site', name: 'Website from a page', hint: '', time: 'about 2 minutes', from: { kind: 'pages', button: 'Make the website' }, make: (dir) => ['src/site-cli.ts', dir],
      changeHint: 'Which button should lead somewhere else? For example: Book should lead to the prices', changeTime: 'about 2 minutes', change: (r, dir) => ['src/site-cli.ts', '--from', dir, '--note', r] },
    { id: 'ask', name: 'Question', hint: '', time: 'about a minute', make: () => [], changeHint: 'Ask on', changeTime: 'about a minute', change: () => [] },
  ] },
  { id: 'bln', name: 'Bln', tool: '3D in Blender', ready: false, own: [], jobs: [] },
];
/** The agents with what their config says now. A broken config stops only its own agent. */
export type Live = Agent & { about: string; modes: Mode[]; mistake?: string };
export const team = (home?: string): Live[] => agents.map((a) => { try { const c = configOf(a.id, home); return { ...a, about: c.about, modes: c.modes }; } catch (e) { return { ...a, ready: false, about: '', modes: [], mistake: (e as Error).message }; } });
