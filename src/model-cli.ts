// Which model Prose uses, and what it cost so far.
//   npm run model                                   shows the model in use and the usage
//   npm run model -- --provider openai --model NAME      PROSE_API_KEY=... in the same line, so the key is not kept in your shell history file
//   npm run model -- --provider custom --url https://host/v1 --model NAME
//   npm run model -- --list      (models of the chosen provider)    --log (last 30 calls)    --reset (back to local)
import { parseArgs } from 'node:util';
import { localModel } from './models/openai.ts';
import { PROVIDERS, checkModel, checked, forget, publicChoice, saveChoice, savedChoice } from './models/provider.ts';
import { rows, summary } from './models/usage.ts';

const { values: o } = parseArgs({ options: { provider: { type: 'string' }, model: { type: 'string' }, url: { type: 'string' }, list: { type: 'boolean' }, context: { type: 'string' }, log: { type: 'boolean' }, reset: { type: 'boolean' } } });
const show = () => { const c = publicChoice(localModel); console.log(`Model: ${c.model} (${PROVIDERS.find((x) => x.id === c.provider)?.name ?? c.provider})\nAddress: ${c.baseUrl}${c.cloud ? '\nYour words leave this Mac for this provider.' : ''}${c.hasKey ? '\nA key is saved.' : ''}`); };
try {
  if (o.reset) { forget(); console.log('Back to the local model. Start the program again to use it.'); }
  else if (o.provider || o.model || o.url) {
    const before = savedChoice(), c = checked({ provider: o.provider ?? before?.provider ?? 'custom', baseUrl: o.url ?? (o.provider && o.provider !== before?.provider ? undefined : before?.baseUrl), model: o.model ?? before?.model, apiKey: process.env.PROSE_API_KEY, logging: before?.logging, context: o.context ?? before?.context }, before);
    const r = await checkModel(c); if (!r.ok) throw new Error(r.message);
    if (r.models.length && !r.models.includes(c.model)) throw new Error(`No model called "${c.model}". Some that exist: ${r.models.slice(0, 8).join(', ')}`);
    saveChoice(c); console.log(`Saved. ${c.model} at ${c.baseUrl}. Programs that are running keep their old model until they start again.`);
  } else if (o.list) { const r = await checkModel(localModel); console.log(r.ok ? r.models.join('\n') || 'The address does not list its models' : r.message); }
  else {
    show(); const day = summary(rows(), Date.now() - 86_400_000);
    console.log('\nLast 24 hours'); console.table(day.map((r) => ({ model: r.model, provider: r.provider, calls: r.calls, failed: r.failed, tokensIn: r.inTok, tokensOut: r.outTok, avgSec: r.secAvg, slowSec: r.secSlow, tokPerSec: r.tps })));
    if (o.log) for (const r of rows(30)) console.log(`${r.t.slice(0, 19)} ${r.job} ${r.model} ${r.ok ? `${r.sec}s ${r.inTok} in ${r.outTok} out` : `FAILED ${r.error ?? ''}`}`);
  }
} catch (e: any) { console.error(e.message); process.exit(1); }
