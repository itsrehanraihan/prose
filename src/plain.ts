// Cod's open points, put into words for somebody who does not read code. Reading code is the model's work, not the person's.
import { chat, type Message, type Reply } from './models/openai.ts';

export type Plain = { ask: string; test: string; code: string };
type Open = { text: string; test: string; code: string };
const GUIDE = `A program was written for a person who does not read code. One example can end in two ways, and the request does not settle which one is right. Put that into one question the person can answer from daily life.
- Describe the situation with its real days, times, names and amounts. "sun", "00:00" is Sunday at midnight, ["18:00","02:00"] is open from 18:00 to 02:00.
- "a" and "b" are the two answers, in the words of the situation, like "Open" and "Closed". Never only true, false, null or a number without its meaning.
- No code: no names of functions, no brackets, no quotation marks around values, nothing about tests or programs.
- "ask" is one or two short sentences, at most 220 characters, and ends with a question mark. "a" and "b" have at most 60 characters.
Answer only with JSON: {"ask":"...","a":"...","b":"..."}`;

export function wrongPlain(d: { ask?: unknown; a?: unknown; b?: unknown }, call = ''): string[] {
  const p: string[] = [], names = [...call.matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]).filter((n) => /[A-Z_$]/.test(n.slice(1)));
  for (const [k, max] of [['ask', 220], ['a', 60], ['b', 60]] as const) {
    const t = d?.[k]; if (typeof t !== 'string' || !t.trim() || t.length > max) { p.push(`"${k}" must be a text of at most ${max} characters`); continue; }
    if (/[{}[\]`]|=>|===?|\w\(|\b(function|undefined|null|boolean|string|array|the (test|code|program))\b/i.test(t) || names.some((n) => t.includes(n))) p.push(`"${k}" still holds code. Say what it means in daily life`);
    if (k !== 'ask' && /^(true|false|-?\d+(\.\d+)?)\.?$/i.test(t.trim())) p.push(`"${k}" must say what the answer means, not only ${t.trim()}`);
  }
  if (typeof d?.ask === 'string' && !d.ask.trim().endsWith('?')) p.push('"ask" must end with a question mark');
  if (typeof d?.a === 'string' && typeof d?.b === 'string' && d.a.trim().toLowerCase() === d.b.trim().toLowerCase()) p.push('"a" and "b" must be different');
  return p;
}

/** One plain question for each open point. A point that cannot be said without code gives undefined, and the window then says so in its own words. */
export async function plainFor(o: { request: string; questions: Open[]; signal?: AbortSignal; ask?: (m: Message[], x: { temperature: number; maxTokens: number; timeoutMs: number; signal?: AbortSignal }) => Promise<Reply> }): Promise<(Plain | undefined)[]> {
  const out: (Plain | undefined)[] = [];
  for (const q of o.questions) {
    const call = q.text.split(': should this give ')[0], m: Message[] = [{ role: 'system', content: GUIDE }, { role: 'user', content: `The request:\n${o.request.slice(0, 3000)}\n\nThe example:\n${call.slice(0, 1200)}\n\nResult a: ${q.test.slice(0, 300)}\nResult b: ${q.code.slice(0, 300)}` }]; let good: Plain | undefined;
    for (let n = 0; n < 2 && !good; n++) {
      o.signal?.throwIfAborted(); const r = await (o.ask ?? chat)(m, { temperature: 0.2, maxTokens: 400, timeoutMs: 120_000, signal: o.signal }); let p: string[];
      try { const d = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)); p = wrongPlain(d, call); if (!p.length) good = Object.fromEntries([['ask', d.ask], ['test', d.a], ['code', d.b]].map(([k, t]) => [k, t.trim().replace(/\s*[\u2013\u2014]\s*/g, ', ')])) as Plain; } catch { p = ['this is not valid JSON']; }
      if (!good) m.push({ role: 'assistant', content: r.text.slice(0, 800) }, { role: 'user', content: `Not right yet: ${p.join('; ')}. Answer again, only with the JSON.` });
    }
    out.push(good);
  }
  return out;
}
