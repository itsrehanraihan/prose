import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chat, type Message } from '../src/models/openai.ts';
import { formats, defaultFormat, type Format } from '../packs/figma/formats.ts';
import { LayoutError, type Layout } from '../packs/figma/layout.ts';

export type Task = { id: string; kind: 'card' | 'screen' | 'section' | 'edit'; width: number; mobile: boolean; prompt: string; texts: string[]; absent?: string[]; start?: string; startHtml?: string };
// --set hard uses tasks-hard.json: requests the prompts and checks were not tuned on.
export const tasks: Task[] = JSON.parse(readFileSync(join(import.meta.dirname, flag('set') ? `tasks-${flag('set')}.json` : 'tasks.json'), 'utf8'));
export const resultsDir = join(import.meta.dirname, 'results');
mkdirSync(resultsDir, { recursive: true });

export function flag(name: string, fallback = ''): string {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1] ?? '';
}
export function pickTasks(): Task[] {
  const want = flag('tasks');
  if (!want) return tasks;
  const list = tasks.filter((t) => want.split(',').some((w) => w === t.id || w === t.kind));
  if (!list.length) throw new Error(`No task matches "${want}"`);
  return list;
}

export type Draft = { layout?: Layout; source: string; attempts: number; error?: string; inputTokens: number; outputTokens: number; seconds: number };
// The simplest possible Prose: one request, plus one retry with the exact error lines. The real loop replaces this in stage 2.
export async function draft(task: Task, format: Format = defaultFormat): Promise<Draft> {
  const start = format === 'html' ? task.startHtml : task.start;
  if (task.start && !start) throw new Error(`${task.id} has no ${format} start`);
  const { read, guide } = formats[format];
  const user = start ? `Current layout:\n${start}\n\nChange request: ${task.prompt}\nOutput the full new layout.` : task.prompt;
  const messages: Message[] = [{ role: 'system', content: guide() }, { role: 'user', content: user }];
  const d: Draft = { source: '', attempts: 0, inputTokens: 0, outputTokens: 0, seconds: 0 };
  while (d.attempts < 2) {
    d.attempts++;
    const r = await chat(messages);
    d.source = r.text; d.inputTokens += r.inputTokens; d.outputTokens += r.outputTokens; d.seconds += r.seconds;
    try { return { ...d, layout: read(r.text), error: undefined }; } catch (e) {
      if (!(e instanceof LayoutError)) throw e;
      d.error = e.message;
      messages.push({ role: 'assistant', content: r.text }, { role: 'user', content: `Fix these lines and output the full layout again:\n${e.message}` });
    }
  }
  return d;
}
