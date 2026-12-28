// Keeps a request inside the window of the model. When it is too big, the oldest steps go first, then the middle of the biggest files,
// and the model is told that something was left out. The task, the instructions and the newest message always stay whole.
// Nothing is summarized by the model: that would cost a slow call on a model that works on one thing at a time, and it could invent facts.
import type { Message } from './openai.ts';

export const CHARS_PER_TOKEN = 3.2, PICTURE = 900; // careful on purpose: code has more tokens per letter than words do
const size = (m: Message) => (typeof m.content === 'string' ? m.content.length : m.content.reduce((s, p) => s + (p.type === 'text' ? p.text.length : PICTURE * CHARS_PER_TOKEN), 0));
export const tokens = (m: Message[]) => Math.ceil(m.reduce((s, x) => s + size(x), 0) / CHARS_PER_TOKEN) + 4 * m.length;

/** The window of the model in tokens: what the person set, else PROSE_CONTEXT, else 64k for a model on this Mac and 128k for a provider. */
export const contextOf = (c: { context?: number; baseUrl: string }, local: boolean) => c.context ?? (Number(process.env.PROSE_CONTEXT) || (local ? 65536 : 128000));

const LEFT = (what: string) => `... ${what} left out to fit the window of the model ...`;
/** The middle of a long text goes, the start and the end stay. */
export function shorten(text: string, keep: number): string {
  if (text.length <= keep) return text; const lines = text.split('\n');
  if (lines.length > 6) { let head = Math.ceil(lines.length * 0.6), tail = Math.floor(lines.length * 0.25); const cut = (h: number, t: number) => [...lines.slice(0, h), LEFT(`${lines.length - h - t} lines`), ...lines.slice(lines.length - t)].join('\n'); while (head + tail > 2 && cut(head, tail).length > keep) { head = Math.max(1, Math.floor(head * 0.8)); tail = Math.floor(tail * 0.8); if (head === 1 && tail === 0) break; } return cut(head, tail); }
  const h = Math.floor(keep * 0.7), t = Math.floor(keep * 0.3); return `${text.slice(0, h)}\n${LEFT(`${text.length - h - t} letters`)}\n${text.slice(text.length - t)}`;
}

export type Fitted = { messages: Message[]; before: number; after: number; steps: string[] };
/** `room`: tokens the input may take (window minus the answer). Returns the same messages when they fit. */
export function fit(messages: Message[], room: number): Fitted {
  const before = tokens(messages); if (before <= room) return { messages, before, after: before, steps: [] };
  let m = messages.map((x) => ({ ...x })), steps: string[] = [];
  // 1. The oldest steps in the middle, always an answer with the message after it, so the turns keep taking turns.
  const first = m.findIndex((x) => x.role === 'user'); let dropped = 0;
  while (tokens(m) > room && first >= 0 && m.length - 2 - (first + 1) >= 2) { m.splice(first + 1, 2); dropped += 2; }
  if (dropped) { const last = m[m.length - 1]; if (typeof last.content === 'string') last.content = `(${dropped / 2} earlier step${dropped > 2 ? 's were' : ' was'} left out to save room.)\n${last.content}`; steps.push(`${dropped} earlier messages`); }
  // 2. The biggest file or text goes down, again and again, until it fits or nothing big is left.
  for (let i = 0; i < 40 && tokens(m) > room; i++) {
    let best: { mi: number; start: number; end: number; len: number } | undefined;
    m.forEach((x, mi) => { if (x.role === 'system' || typeof x.content !== 'string') return; const parts = [...x.content.matchAll(/^=== .*$/gm)], marks = parts.length ? parts.map((p, k) => [p.index!, parts[k + 1]?.index ?? x.content.length]) : [[0, x.content.length]]; for (const [s, e] of marks as number[][]) if (e - s > (best?.len ?? 1500)) best = { mi, start: s, end: e, len: e - s }; });
    if (!best) break; const x = m[best.mi], t = x.content as string, cut = shorten(t.slice(best.start, best.end), Math.floor(best.len * 0.6));
    if (cut.length >= best.len) break; x.content = t.slice(0, best.start) + cut + t.slice(best.end); if (!steps.includes('long files')) steps.push('long files');
  }
  return { messages: m, before, after: tokens(m), steps };
}
export const tooBig = /context (length|window|size)|too (long|many tokens|large)|maximum context|exceeds? (the )?(model'?s )?(context|limit)|n_ctx|prompt is too/i;
