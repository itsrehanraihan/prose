// How well does the local model design with a written taste (a skill)? It reads the whole skill, chooses its own direction,
// then designs a Home page section by section. Nothing here chooses colors, fonts, order, copy or layouts for it.
// node bench/taste.ts --skill ~/.claude/skills/rehan-taste --page "Rehan taste" "A small workshop that tunes and repairs pianos"
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Figma } from '../packs/figma/bridge.ts';
import { chat, type Message } from '../src/models/openai.ts';
import { runLoop } from '../src/loop.ts';
import { COLORS, copyRules, designWith, fontsIn, FONTS, readSkill, styleOf, upgrade, wrongLook } from '../src/taste.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { skill: { type: 'string' }, page: { type: 'string', default: 'Taste test' }, direction: { type: 'string' }, only: { type: 'string' }, into: { type: 'string' } } });
const niche = positionals.join(' ');
if (!niche || !o.skill) { console.error('Needs --skill and a niche'); process.exit(1); }
const skill = readSkill(o.skill);
const dir = join(import.meta.dirname, 'results', `taste-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}`);
mkdirSync(dir, { recursive: true });
const save = (f: string, v: unknown) => writeFileSync(join(dir, f), typeof v === 'string' ? v : JSON.stringify(v, null, 1));

type Direction = { name: string; idea: string; visitor: string; action: string; dials: Record<string, string>; setPiece: string; colors: Record<string, string>; displayFont: string; textFont: string; corners: { control: number; panel: number }; sections: { name: string; move: string; question: string; plate: 'light' | 'dark'; content: string }[] };

function wrong(d: Direction, fonts: Record<string, string[]>): string[] {
  const p = wrongLook(d, fonts);
  if (!d.setPiece) p.push('"setPiece" is missing');
  if (!Array.isArray(d.sections) || d.sections.length < 6 || d.sections.length > 8) p.push('sections must have 6 to 8 items');
  else d.sections.forEach((s, i) => { if (!s.name || !s.move || !s.content) p.push(`section ${i + 1} needs name, move and content`); if (!['light', 'dark'].includes(s.plate)) p.push(`section ${i + 1} plate must be light or dark`); });
  if (/[\u2013\u2014]/.test(JSON.stringify(d))) p.push('no en dashes or em dashes anywhere');
  return p;
}

async function direct(fonts: Record<string, string[]>) {
  const ask: Message[] = [
    { role: 'system', content: `You are the designer. This is the taste you design with. Follow it.\n\n${skill}` },
    { role: 'user', content: `Write the direction (step 2) for a Home page: ${niche}. It is a template, so use a made-up business name and sample facts.
Answer with one JSON object only, no other text:
{"name":"","idea":"one line","visitor":"","action":"","dials":{"ground":"","displayVoice":"","evidence":"","photoShare":"","density":"","corners":"","accentJob":""},"setPiece":"","colors":{${COLORS.map((c) => `"${c}":"#"`).join(',')}},"displayFont":"","textFont":"","corners":{"control":4,"panel":8},"sections":[{"name":"","move":"a shape from moves.md","question":"the visitor's question it answers","plate":"light or dark","content":"what is in it, with real sample facts, prices, names and hours"}]}
Six or seven sections: first the hero with the header navigation in it, last the closing with the footer. Only one or two are dark. Fonts you can use: ${Object.keys(fonts).join(', ')}.` },
  ];
  const t = performance.now(); let more: Message[] = [];
  for (let n = 1; n <= 4; n++) {
    const r = await chat([...ask, ...more], { maxTokens: 3500, temperature: 0.4, timeoutMs: 400_000 });
    let d: Direction | undefined, p: string[];
    try { d = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)); p = wrong(d!, fonts); } catch (e) { p = [`not valid JSON: ${(e as Error).message}`]; }
    console.log(`Direction, try ${n}: ${p.length ? p.join(' ; ') : 'ok'} (${r.inputTokens} tokens read, ${r.seconds.toFixed(0)} s)`);
    if (!p.length) return { d: d!, tries: n, seconds: (performance.now() - t) / 1000 };
    more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix these problems and answer with the full JSON again:\n${p.join('\n')}` }];
  }
  throw new Error('No usable direction after 4 tries');
}

const figma = await Figma.connect();
// After a pause Figma can say it is offline for a moment. A failed build cleans up after itself, so trying again is safe.
const once = figma.call.bind(figma);
figma.call = async (cmd, args) => {
  for (let n = 1; ; n++) try { return await once(cmd, args); } catch (e) {
    if (n > 5 || !/establish connection/i.test(String(e))) throw e;
    console.log(`   Figma was offline for a moment, trying again (${n})`);
    await new Promise((ok) => setTimeout(ok, 5000));
  }
};
const fonts = await fontsIn(figma);
console.log(`Fonts in Figma: ${Object.keys(fonts).length} of ${FONTS.length}`);
const page = await figma.call('page', { name: o.page });
console.log(`Page "${page.page}", ${page.layers} layers`);
const first = o.direction ? { d: upgrade(JSON.parse(readFileSync(o.direction, 'utf8')) as Direction), tries: 0, seconds: 0 } : await direct(fonts);
const d = first.d, style = styleOf(d, fonts), taste = designWith(skill, d, d.corners.panel), rules = copyRules();
save('direction.json', d); save('style.json', style);
console.log(`${d.name}: ${d.idea}\nSet piece: ${d.setPiece}\nFonts: ${d.displayFont} and ${d.textFont}\nSections: ${d.sections.map((s) => `${s.name} (${s.move}, ${s.plate})`).join(' > ')}\n`);

const rows: any[] = [], ids: string[] = [], swaps: Record<number, string> = {};
for (const [i, s] of d.sections.entries()) {
  if (o.only && !o.only.split(',').includes(String(i + 1))) continue;
  const request = `Design section ${i + 1} of ${d.sections.length} of the Home page, desktop, w=1440, first line: section "${s.name}". Only this section.
Shape: ${s.move}. It answers: ${s.question}. ${s.plate === 'dark' ? 'It is a dark plate, inset 4 from the page edge.' : 'It is open, on the light ground.'}
Content: ${s.content}`;
  const r = await runLoop({ request, figma, style, taste, rules, expect: { texts: [], width: 1440, mobile: false } });
  const name = `${i + 1}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  save(`${name}.txt`, r.source); save(`${name}.json`, r);
  if (r.rootId) { ids.push(r.rootId); swaps[i] = r.rootId; writeFileSync(join(dir, `${name}.png`), Buffer.from((await figma.call('screenshot', { id: r.rootId, scale: 1 })).png, 'base64')); }
  rows.push({ section: s.name, status: r.status, reason: r.reason, rounds: r.rounds.length, seconds: Math.round(r.seconds), inputTokens: r.inputTokens, outputTokens: r.outputTokens });
  console.log(`${r.status.toUpperCase().padEnd(12)} ${name.padEnd(28)} ${r.rounds.length} round(s) ${Math.round(r.seconds)} s`);
  for (const x of r.rounds) if (x.problems.length) console.log(`   round ${x.n}: ${x.problems.join(' ; ').slice(0, 300)}`);
}
// --into "Frame name": put the new sections into a copy of that page. The page itself stays as it was.
const old = o.into && (await figma.call('layers')).find((n: any) => n.name === o.into);
if (o.into && !old) console.log(`No frame called "${o.into}", so the new sections stay on their own`);
if (old ? ids.length : ids.length > 1 && !o.into) {
  const home = old ? await figma.call('revise', { id: old.id, swaps, name: `${o.into!.replace(/, version \d+$/, '')}, version ${Number(o.into!.match(/, version (\d+)$/)?.[1] ?? 1) + 1}` }) : await figma.call('stack', { ids, name: `Home, ${d.name}, 1440` });
  writeFileSync(join(dir, 'home.png'), Buffer.from((await figma.call('screenshot', { id: home.rootId, scale: 1 })).png, 'base64'));
}
save('rows.json', { niche, direction: { tries: first.tries, seconds: Math.round(first.seconds) }, rows });
console.log(`\nSaved in ${dir}`);
figma.close();
