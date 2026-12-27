// A question to an agent: an answer in words, nothing is built.
import type { Files } from '../packs/code/files.ts';
import { chat, type Message, type Reply } from './models/openai.ts';
const HOW: Record<string, string> = {
  cod: 'You are Cod, who writes and explains code. Explain so that somebody who does not program every day understands it. Name the file and the function you speak of. Say it plainly when the files you see do not answer the question.',
  dez: 'You are Dez, who designs websites and app screens. Answer from the point of view of the visitor, with sizes and spaces as numbers where that helps.',
};
export type Said = { request: string; text: string };
export async function answerFor(o: { agent: string; request: string; files?: Files; found?: string; before?: Said[]; memory?: string; signal?: AbortSignal; ask?: (m: Message[], x: { temperature: number; maxTokens: number; timeoutMs: number; signal?: AbortSignal }) => Promise<Reply> }): Promise<string> {
  const files = Object.entries(o.files ?? {}), m: Message[] = [{ role: 'system', content: `${HOW[o.agent] ?? ''}\nAnswer first, then the reason. Short and in plain words, at most 350 words. Use a list only for steps. Put code between lines with \`\`\`. Do not make up facts.${o.memory ?? ''}` },
    ...(o.before ?? []).slice(-4).flatMap((b): Message[] => [{ role: 'user', content: b.request.slice(0, 1500) }, { role: 'assistant', content: b.text.slice(0, 3000) }]),
    { role: 'user', content: `${files.length ? `The files:\n${files.map(([f, t]) => `=== ${f}\n${t}`).join('\n')}\n\n` : ''}${o.found ? `${o.found.trim()}\n\n` : ''}${o.request}` }];
  const r = await (o.ask ?? chat)(m, { temperature: 0.3, maxTokens: 1500, timeoutMs: 300_000, signal: o.signal }), t = r.text.trim(); if (!t) throw new Error('The model gave no answer'); return t;
}
