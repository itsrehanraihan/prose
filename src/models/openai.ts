// Any OpenAI-compatible server, local or remote.
import { savedChoice } from './provider.ts';
import { note } from './usage.ts';
import { contextOf, fit, tooBig } from './compact.ts';
import { isLocal } from './provider.ts';
export type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export type Message = { role: 'system' | 'user' | 'assistant'; content: string | Part[] };
// Words plus pictures, for models that can see. Pictures are data URLs, so nothing is uploaded elsewhere.
export const withPictures = (text: string, pictures: string[]): string | Part[] => (pictures.length ? [...pictures.map((url): Part => ({ type: 'image_url', image_url: { url } })), { type: 'text', text }] : text);
export type Reply = { text: string; inputTokens: number; outputTokens: number; seconds: number };
export type ModelConfig = { baseUrl: string; model: string; apiKey?: string; provider?: string; logging?: boolean; context?: number };
// The model in use. What the person saved (window or `npm run model`) comes first, then the PROSE_ variables, then the local model.
export const localModel: ModelConfig = {
  baseUrl: process.env.PROSE_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  model: process.env.PROSE_MODEL ?? 'claude-qwen4-local',
  apiKey: process.env.PROSE_API_KEY,
  ...savedChoice(),
};
/** Takes a new choice at once, for the next call of this program. Other programs read the saved file when they start. */
export const switchTo = (c: ModelConfig) => { for (const k of ['apiKey', 'provider', 'logging', 'context'] as const) delete localModel[k]; Object.assign(localModel, c); };
/** A model that got caught in a loop: the same long passage four times. */
export const loops = (text: string): boolean => { const end = text.slice(-300); return text.length > 1500 && end.trim().length > 100 && text.split(end).length > 4; };
// The answer comes piece by piece. Waiting for it in one piece failed after five minutes, because Node gives up on a server that is silent that long.
async function pieces(res: Response, stop: () => void): Promise<{ text: string; finish?: string; usage?: { prompt_tokens?: number; completion_tokens?: number } }> {
  const out: { text: string; finish?: string; usage?: any } = { text: '' }, words = new TextDecoder(); let rest = '', looked = 0, count = 0;
  const line = (l: string) => { const t = l.replace(/^data:\s*/, '').trim(); if (!l.startsWith('data:') || !t || t === '[DONE]') return; const d = JSON.parse(t); if (d.error) throw new Error(`Model error: ${String(d.error.message ?? d.error).slice(0, 300)}`); const c = d.choices?.[0]; if (c?.delta?.content) { out.text += c.delta.content; count++; } if (c?.finish_reason) out.finish = c.finish_reason; if (d.usage) out.usage = d.usage; };
  for await (const part of res.body as any) { rest += words.decode(part, { stream: true }); const l = rest.split('\n'); rest = l.pop()!; l.forEach(line); if (out.text.length - looked > 400) { looked = out.text.length; if (loops(out.text)) { stop(); throw new Error('The model repeated itself'); } } }
  line(rest); if (!out.finish) throw new Error('The answer of the model broke off'); out.usage ??= { completion_tokens: count }; return out;
}
async function call(messages: Message[], { config = localModel, maxTokens = 2500, temperature = 0.2, timeoutMs = 240_000, signal = undefined as AbortSignal | undefined } = {}): Promise<Reply> {
  const t = performance.now(), end = new AbortController();
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST', signal: AbortSignal.any([end.signal, AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]),
    headers: { 'content-type': 'application/json', ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}) },
    body: JSON.stringify({ model: config.model, messages, temperature, max_tokens: maxTokens, stream: true, stream_options: { include_usage: true } }),
  });
  if (!res.ok) throw new Error(`Model error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  let d: any;
  if (/event-stream/.test(res.headers.get('content-type') ?? '')) { const p = await pieces(res, () => end.abort()); d = { choices: [{ message: { content: p.text }, finish_reason: p.finish }], usage: p.usage }; } else d = await res.json();
  const choice = d.choices?.[0];
  if (!choice?.message?.content) throw new Error(`The model returned no text (${choice?.finish_reason ?? 'no choice'})`);
  if (choice.finish_reason === 'length') throw new Error(`The model hit the ${maxTokens} token limit`);
  return { text: choice.message.content, inputTokens: d.usage?.prompt_tokens ?? 0, outputTokens: d.usage?.completion_tokens ?? 0, seconds: (performance.now() - t) / 1000 };
}
/** Every call is counted: time, tokens, speed, failures. The words themselves are not kept. A request too big for the window is made smaller first. */
export async function chat(messages: Message[], o: Parameters<typeof call>[1] = {}): Promise<Reply> {
  const c = o.config ?? localModel, t = performance.now(), limit = contextOf(c, isLocal(c.baseUrl)), f = fit(messages, limit - (o.maxTokens ?? 2500) - 300), used = Math.round((f.after / limit) * 100), saved = f.before - f.after;
  try { const r = await call(f.messages, o); note(c, { ok: true, inTok: r.inputTokens, outTok: r.outputTokens, sec: r.seconds, used, saved }); return r; }
  catch (e: any) { const msg = String(e?.message ?? e), big = tooBig.test(msg) ? `The request is bigger than the window of the model (about ${f.after} of ${limit} tokens). Use a smaller project, or set a bigger window in Set up, Model. ${msg}` : msg; note(c, { ok: false, sec: (performance.now() - t) / 1000, error: msg, used, saved }); throw big === msg ? e : new Error(big); }
}
