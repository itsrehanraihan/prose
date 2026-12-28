// Which model Prose talks to. The person brings their own server or their own API key, and picks it here or in the window.
// The choice is saved in .prose/model.json (readable by the owner only). The key is never sent anywhere but to the address it was saved for.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type Provider = { id: string; name: string; baseUrl: string; model: string; key: boolean; tested: boolean };
export type Choice = { provider: string; baseUrl: string; model: string; apiKey?: string; logging?: boolean; context?: number };
export const PROVIDERS: Provider[] = [
  { id: 'local', name: 'Local model on this Mac', baseUrl: 'http://127.0.0.1:8080/v1', model: 'claude-qwen4-local', key: false, tested: true },
  { id: 'lmstudio', name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', model: '', key: false, tested: false },
  { id: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434/v1', model: '', key: false, tested: false },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: '', key: true, tested: false },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: '', key: true, tested: false },
  { id: 'custom', name: 'Another OpenAI compatible address', baseUrl: '', model: '', key: false, tested: false },
];
export const choiceFile = () => process.env.PROSE_MODEL_FILE ?? join(import.meta.dirname, '../../.prose/model.json');
export const isLocal = (url: string) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname); } catch { return false; } };

export function savedChoice(file = choiceFile()): Choice | undefined {
  try { const c = JSON.parse(readFileSync(file, 'utf8')); return typeof c?.baseUrl === 'string' && typeof c?.model === 'string' ? c : undefined; } catch { return undefined; }
}
/** What may be shown: never the key. `cloud`: the words of a request leave this Mac. */
export const publicChoice = (c: { provider?: string; baseUrl: string; model: string; apiKey?: string; logging?: boolean; context?: number }) => ({ context: c.context, provider: c.provider ?? 'local', baseUrl: c.baseUrl, model: c.model, hasKey: !!c.apiKey, cloud: !isLocal(c.baseUrl), logging: c.logging !== false });

/** Checks a choice and returns what to save. The key stays only for the same address it was given for, and a remote address needs https. */
export function checked(b: { provider?: unknown; baseUrl?: unknown; model?: unknown; apiKey?: unknown; logging?: unknown; context?: unknown }, before?: Choice): Choice {
  const p = PROVIDERS.find((x) => x.id === b.provider); if (!p) throw new Error('Choose one of the providers in the list');
  const raw = String(p.id === 'custom' ? b.baseUrl ?? '' : b.baseUrl || p.baseUrl).trim().replace(/\/+$/, '');
  let u: URL; try { u = new URL(raw); } catch { throw new Error('The address is not a web address, for example https://api.openai.com/v1'); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw new Error('Use a plain http or https address, without a name, password or question mark in it');
  if (u.protocol === 'http:' && !isLocal(raw)) throw new Error('A remote address must start with https, so your key and words are not sent in the open');
  const model = String(b.model ?? '').trim(); if (!/^[\w.:/@+-]{1,200}$/.test(model)) throw new Error('Write the name of the model, with letters, numbers and . : / @ + - only');
  let apiKey: string | undefined;
  if (typeof b.apiKey === 'string' && b.apiKey.trim()) { apiKey = b.apiKey.trim(); if (apiKey.length > 500 || /\s/.test(apiKey)) throw new Error('The key looks wrong. It is one piece of text without spaces'); }
  else if (before?.apiKey && new URL(before.baseUrl).origin === u.origin) apiKey = before.apiKey;
  const ctx = b.context === undefined || b.context === '' || b.context === null ? undefined : Number(b.context); if (ctx !== undefined && (!Number.isInteger(ctx) || ctx < 4096 || ctx > 4_000_000)) throw new Error('The window of the model is a whole number of tokens, from 4096 up');
  if (p.key && !apiKey) throw new Error(`${p.name} needs your API key`);
  return { provider: p.id, baseUrl: raw, model, ...(apiKey ? { apiKey } : {}), ...(b.logging === false ? { logging: false } : {}), ...(ctx ? { context: ctx } : {}) };
}
export function saveChoice(c: Choice, file = choiceFile()) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(c, null, 1), { mode: 0o600 }); renameSync(tmp, file);
}
export const forget = (file = choiceFile()) => { if (existsSync(file)) rmSync(file); };

/** Asks the address which models it has. A refused key and an unreachable server are told apart. */
export async function checkModel(c: { baseUrl: string; apiKey?: string }, ms = 6000): Promise<{ ok: true; models: string[] } | { ok: false; why: 'refused' | 'unreachable' | 'other'; message: string }> {
  try {
    const r = await fetch(`${c.baseUrl}/models`, { headers: c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {}, signal: AbortSignal.timeout(ms), redirect: 'error' });
    if (r.status === 401 || r.status === 403) return { ok: false, why: 'refused', message: 'The provider did not accept the key' };
    if (!r.ok) return { ok: false, why: 'other', message: `The address answered with ${r.status}` };
    const d: any = await r.json().catch(() => ({})), ids = (Array.isArray(d?.data) ? d.data : []).map((m: any) => String(m?.id ?? '')).filter(Boolean).slice(0, 300);
    return { ok: true, models: ids };
  } catch { return { ok: false, why: 'unreachable', message: isLocal(c.baseUrl) ? 'Nothing answers at this address. Start the model server first' : 'This address cannot be reached' }; }
}
/** Keys and bearer words must never reach a log or a screen, even inside an error text from a server. */
export const redact = (s: string, key?: string) => { let t = String(s); if (key) t = t.split(key).join('[key]'); return t.replace(/Bearer\s+\S+/gi, 'Bearer [key]').replace(/\b(sk|pk|rk|key)-[A-Za-z0-9_-]{8,}/g, '[key]'); };
