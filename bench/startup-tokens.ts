// How much text each agent sends before it does anything. A stand-in server records the request, so no model runs.
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { agents, runAgent } from './adapters/agents.ts';
import { flag, resultsDir } from './common.ts';
import { formatGuide } from '../packs/figma/layout.ts';

const tokenizer = flag('tokenizer', 'http://127.0.0.1:8080/tokenize');
const count = async (text: string) => ((await (await fetch(tokenizer, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: text }) })).json()) as any).tokens.length;
const PROMPT = 'Say hi.';
const rows: any[] = [{ agent: 'prose', figma: true, tokens: await count(formatGuide()), tools: 0 }];

async function capture(agent: (typeof agents)[number], figma: boolean) {
  const seen: any[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (req.method !== 'POST' || !req.url!.includes('completions')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ object: 'list', data: [{ id: 'bench-model', object: 'model' }] })); }
      const b = JSON.parse(body);
      seen.push(b);
      const base = { id: 'x', created: 1, model: 'bench-model' }, usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
      if (!b.stream) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ ...base, object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: 'Hi' }, finish_reason: 'stop' }], usage })); }
      res.setHeader('content-type', 'text/event-stream');
      for (const c of [{ delta: { role: 'assistant', content: 'Hi' }, finish_reason: null }, { delta: {}, finish_reason: 'stop' }]) res.write(`data: ${JSON.stringify({ ...base, object: 'chat.completion.chunk', choices: [{ index: 0, ...c }], usage: c.finish_reason ? usage : null })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const run = await runAgent(agent, PROMPT, { baseUrl: `http://127.0.0.1:${(server.address() as any).port}/v1`, model: 'bench-model', figma, timeoutMs: 55_000 });
  server.close(); server.closeAllConnections();
  // Agents may also ask for a chat title. The main request is the one with the most text.
  const text = (b: any) => JSON.stringify(b.tools ?? []) + b.messages.map((m: any) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
  const main = seen.sort((a, b) => text(b).length - text(a).length)[0];
  if (!main) return { agent, figma, error: `no request seen. ${run.output.slice(-600)}` };
  const names = (main.tools ?? []).map((t: any) => t.function?.name);
  return { agent, figma, tokens: await count(text(main)), tools: names.length, figmaTools: names.filter((n: string) => /figma/i.test(n)), requests: seen.length };
}
// Safe to run together: they use separate folders and no model.
const chosen = agents.filter((a) => !flag('agents') || flag('agents').split(',').includes(a));
rows.push(...(await Promise.all(chosen.flatMap((a) => [capture(a, false), capture(a, true)]))));
writeFileSync(join(resultsDir, `startup${flag('agents') ? '-' + flag('agents') : ''}.json`), JSON.stringify({ date: new Date().toISOString(), rows }, null, 1));
for (const r of rows) console.log(JSON.stringify(r));
