// The local model looks at its own page, writes its own spacing rules, then revises each section to follow them.
// node bench/finish.ts <page folder> --skill ~/.claude/skills/rehan-taste --page "Page name" --name "Frame name"
// --only 1,3 redoes just those sections with the rules it already made, looking at the page with its photos. --note "what the client said" goes to the model.
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Figma } from '../packs/figma/bridge.ts';
import type { State } from '../packs/figma/checks.ts';
import { compile } from '../packs/figma/layout.ts';
import { chat, withPictures, type Message } from '../src/models/openai.ts';
import { runLoop } from '../src/loop.ts';
import { gaps } from '../packs/figma/spacing.ts';
import { heroBands, measure } from './measure.ts';

const { values: o, positionals: [dir] } = parseArgs({ allowPositionals: true, options: { skill: { type: 'string' }, page: { type: 'string' }, name: { type: 'string' }, only: { type: 'string' }, note: { type: 'string' } } });
const read = (f: string) => readFileSync(join(dir, f), 'utf8'), json = (f: string) => JSON.parse(read(f));
const d = json('direction.json'), style = json('style.json');
const files = globSync(join(dir, '[1-9]-*.txt')).map((f) => f.split('/').at(-1)!.slice(0, -4)).filter((f) => !f.endsWith('-new')).sort();
const again = o.only?.split(',').map((n) => files[Number(n) - 1]);
const source = (f: string) => (again && existsSync(join(dir, `${f}-new.txt`)) ? `${f}-new.txt` : `${f}.txt`);
const picture = (png: string) => `data:image/png;base64,${png}`;

const figma = await Figma.connect();
await figma.call('page', { name: o.page });
const now: Record<string, { png: string; m: ReturnType<typeof measure>; g: string[] }> = {};
for (const f of again ?? files) {
  const b = await figma.call('build', { layout: compile(read(source(f)), style) }), placed = join(dir, `placed-${files.indexOf(f) + 1}.png`);
  let png = (await figma.call('screenshot', { id: b.rootId, scale: 0.6 })).png;
  if (again && existsSync(placed)) { const small = join(tmpdir(), 'placed.png'); execFileSync('sips', ['-Z', '1000', placed, '--out', small], { stdio: 'ignore' }); png = readFileSync(small).toString('base64'); }
  now[f] = { png, m: measure(b.state), g: [...gaps(b.state).map((x) => `"${x.node.name}" ${x.message}`), ...heroBands(b.state)] };
  await figma.call('undo', { tx: b.tx });
}
const facts = (f: string) => { const m = now[f].m; return `${f}: text starts ${m.left} px from the left${m.line !== undefined ? `, lines start at ${m.line}` : ''}, ${m.top} px empty above, ${m.bottom} px empty below, ${m.height} px high${m.plate ? ', holds a full-width plate' : ''}${now[f].g.map((x) => `; ${x}`).join('')}`; };
const todo = again ?? files, old: Plan | undefined = again && json('review.json');
console.log(todo.map(facts).join('\n'));

// 1. The model reviews its page and decides the spacing rules.
type Plan = { side: number; top: number; bottom: number; sections: { file: string; problems: string; change: string }[] };
const skill = ['SKILL.md', 'references/foundations.md', 'references/moves.md'].map((f) => readFileSync(join(o.skill!, f), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '')).join('\n\n');
const review: Message[] = [{ role: 'system', content: `You are the designer. This is the taste you design with.\n\n${skill}` }, { role: 'user', content: withPictures(`This is your Home page for ${d.name}, 1440 wide, ${todo.length} sections. ${old ? `The pictures show it with the real photos. Your page rules are already set and stay: side ${old.side}, top ${old.top}, bottom ${old.bottom}. The client says: "${o.note}"` : 'The client says: "It has gap and spacing issues. It looks like a wireframe rather than a website." The grey and dark blocks will be real photos, so do not count those as a problem.'}
Measured:
${todo.map(facts).join('\n')}

Look at the pictures and the numbers. Decide one side margin, one space above and one space below for every open section, then say for each section what is wrong with gaps, alignment, sizes and emptiness, and what you will change so it looks finished. No new facts and no removed words.
Answer with JSON only: {"side":number,"top":number,"bottom":number,"sections":[{"file":"${todo[0]}","problems":"","change":"exact changes with numbers"}]} with all ${todo.length} sections.`, todo.map((f) => picture(now[f].png))) }];
let plan: Plan | undefined, more: Message[] = [];
for (let n = 1; n <= 3 && !plan; n++) {
  const r = await chat([...review, ...more], { maxTokens: 3500, temperature: 0.3, timeoutMs: 600_000 });
  let p: string[] = [], v: any;
  try {
    v = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1));
    if (!(v.side >= 24 && v.side <= 160)) p.push('side must be 24 to 160'); if (!(v.top >= 24 && v.top <= 160) || !(v.bottom >= 24 && v.bottom <= 160)) p.push('top and bottom must be 24 to 160');
    if (old && v) Object.assign(v, { side: old.side, top: old.top, bottom: old.bottom });
    for (const f of todo) if (!v.sections?.some((s: any) => s.file === f && s.change)) p.push(`${f} is missing`);
  } catch (e) { p = [`not valid JSON: ${(e as Error).message}`]; }
  console.log(`\nReview, try ${n}: ${p.join(' ; ') || 'ok'} (${r.inputTokens} tokens read, ${r.seconds.toFixed(0)} s)`);
  if (p.length) more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix this and answer with the full JSON again:\n${p.join('\n')}` }]; else plan = v;
}
if (!plan) throw new Error('The model gave no usable review');
writeFileSync(join(dir, again ? 'review-2.json' : 'review.json'), JSON.stringify(plan, null, 1));
console.log(`Its rules: side ${plan.side}, above ${plan.top}, below ${plan.bottom}\n${plan.sections.map((s) => `- ${s.file}: ${s.problems} > ${s.change}`).join('\n')}\n`);

// 2. The model revises each section. Its own rules are measured in Figma.
const taste = `You are the designer of ${d.name}. Taste: quiet printed look, regular weight, hairlines instead of boxes, large jumps in size, tight and deliberate spacing. Related things sit close (4 to 12 px), groups are clearly apart (24 to 48 px), no large accidental empty areas. Dark plate: fill=primary with color=onPrimary, inset with pad=4 on the first line.`;
const ids: string[] = [], rows: any[] = [];
for (const f of files) {
  if (!todo.includes(f)) { ids.push((await figma.call('build', { layout: compile(read(source(f)), style) })).rootId); console.log(`AS IT WAS ${f}`); continue; }
  const s = plan.sections.find((x) => x.file === f)!, start = read(source(f)).replace(/^```\w*\s*|```\s*$/gm, '').trim(), before = now[f].m, foot = f === files.at(-1);
  const inspect = (state: State) => {
    const m = measure(state), p: string[] = [];
    if (Math.abs(m.left - plan!.side) > 4) p.push(`the text starts ${m.left} px from the left, your own margin is ${plan!.side}`);
    if (m.line !== undefined && !m.plate && Math.abs(m.line - plan!.side) > 4) p.push(`the lines start at ${m.line} px, your own margin is ${plan!.side}`);
    if (!m.plate && !foot && Math.abs(m.top - plan!.top) > 8) p.push(`${m.top} px is empty above, your own rule is ${plan!.top}`);
    if (!m.plate && !foot && Math.abs(m.bottom - plan!.bottom) > 8) p.push(`${m.bottom} px is empty below, your own rule is ${plan!.bottom}. ${m.bottom > plan!.bottom ? `Take ${m.bottom - plan!.bottom} px off the bottom pad of the section, because the last row inside adds its own pad` : ''}`);
    p.push(...heroBands(state)); // gaps and words on photos are checked by Prose itself
    const wide = (function find(n: State): State | undefined { return /^image\//.test(n.name) && n.w >= state.w - 200 ? n : (n.children ?? []).map(find).find(Boolean); })(state);
    if (wide && (wide.x - state.x < 3 || wide.x - state.x > 8)) p.push(`the photo starts ${Math.round(wide.x - state.x)} px from the page edge, it should be 4 on both sides (put it in a col with pad=0,4,4,4) with pad=44 inside so its words start at 48`);
    const pics = (n: State): string[] => [...(/^image\//.test(n.name) ? [n.name.slice(6)] : []), ...(n.children ?? []).flatMap(pics)], had = [...start.matchAll(/image "([^"]+)"/g)].map((x) => x[1]), has = pics(state);
    for (const x of new Set(has)) if (!had.includes(x)) p.push(`the picture "${x}" is new. Only use the pictures that were there, with the same names`);
    return p;
  };
  const r = await runLoop({ figma, style, start, taste, inspect, pictures: [picture(now[f].png)], expect: { texts: [], width: 1440, mobile: false },
    request: `Improve the gaps, alignment and sizes of this section so it looks like a finished website. Keep every word and keep the names of pictures you keep. Page rules: text starts ${plan.side} px from the left and right edges, ${plan.top} px empty above and ${plan.bottom} px below (a full-width plate instead sits 4 px from the edges, and its text still starts at ${plan.side}).
What you saw: ${s.problems}
Your change: ${s.change}
Measured now: ${facts(f)}` });
  let id = r.rootId, used = 'new';
  if (r.status !== 'passed') { // never put a worse section on the page
    if (r.tx) await figma.call('undo', { tx: r.tx });
    id = (await figma.call('build', { layout: compile(start, style) })).rootId; used = 'old kept';
  }
  ids.push(id!);
  writeFileSync(join(dir, `${f}-new.txt`), used === 'new' ? r.source : start); writeFileSync(join(dir, `${f}-new.json`), JSON.stringify(r, null, 1));
  const m = measure(await figma.call('read', { id })), png = (await figma.call('screenshot', { id, scale: 1 })).png;
  writeFileSync(join(dir, `${f}-new.png`), Buffer.from(png, 'base64'));
  rows.push({ f, used, status: r.status, rounds: r.rounds.length, seconds: Math.round(r.seconds), before, after: m });
  console.log(`${used.toUpperCase().padEnd(9)} ${f.padEnd(22)} ${r.rounds.length} round(s) ${Math.round(r.seconds)} s  height ${before.height} > ${m.height}, left ${before.left} > ${m.left}`);
  for (const x of r.rounds) if (x.problems.length) console.log(`   round ${x.n}: ${x.problems.join(' ; ').slice(0, 700)}`);
}
const home = await figma.call('stack', { ids, name: o.name });
writeFileSync(join(dir, 'finish.json'), JSON.stringify({ home: home.rootId, name: o.name, rows }, null, 1));
console.log(`\nDone: "${o.name}"`);
figma.close();
