// node src/page-cli.ts "Home page for ..."             plans and builds a Home page at 1440, 810 and 360
// node src/page-cli.ts --go <page folder>              goes on after a stop: finished sections are kept
// node src/page-cli.ts --go <page folder> --redo 3,5   designs these sections again   --sizes  only makes tablet and phone again
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { oldPlugin } from '../packs/figma/token.ts';
import { Figma } from '../packs/figma/bridge.ts';
import { check } from '../packs/figma/checks.ts';
import { compile } from '../packs/figma/layout.ts';
import { runLoop } from './loop.ts';
import { recall, taught, taughtSizes } from './memory.ts';
import { fileOf, pageRules, planPage, sectionRequest, SIZES, sizeSection, withoutAction, type Plan } from './page.ts';
import { skipChecks } from '../packs/figma/checks.ts';
import { configOf } from './config.ts';
import { chooseLook, copyRules, designWith, fontsIn, neatRules, readSkill, resized, styleOf, type Look } from './taste.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { go: { type: 'string' }, redo: { type: 'string' }, sizes: { type: 'boolean' }, note: { type: 'string' } } });
const home = join(import.meta.dirname, '../.prose'), at = new Date().toISOString().slice(0, 19).replaceAll(':', '-'), dir = o.go ?? join(home, 'pages', at);
const has = (f: string) => existsSync(join(dir, f)), text = (f: string) => readFileSync(join(dir, f), 'utf8'), json = (f: string) => (has(f) ? JSON.parse(text(f)) : undefined);
const request: string = o.go ? json('page.json')?.request : positionals.join(' ').trim();
if (!request) { console.error('Say what the page is for, for example: npm run page -- "Home page for a small bakery in Leeds"'); process.exit(1); }
const folder = process.env.PROSE_TASTE ?? JSON.parse(readFileSync(join(home, 'settings.json'), 'utf8')).taste, lessons = taught('dez'), skill = readSkill(folder, undefined, recall('dez').off) + lessons;
mkdirSync(dir, { recursive: true });
const save = (f: string, v: unknown) => writeFileSync(join(dir, f), typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 1));
save('page.json', { request });
const t0 = performance.now(), clock = () => `${Math.round((performance.now() - t0) / 60000)} min`;

const figma = await Figma.connect(), old = oldPlugin(await figma.call('ping')); if (old) { console.error(old); process.exit(1); }
const picture = async (id: string, f: string, scale = 1) => save(f, Buffer.from((await figma.call('screenshot', { id, scale, max: 8000 })).png, 'base64'));
const fonts = await fontsIn(figma);
await figma.call('page', { name: 'Prose Pages' });
const tried = (what: string) => (n: number, p: string[], s: number) => console.log(`${what} ${n}: ${p.length ? p.join(' ; ') : 'ok'}, ${s.toFixed(0)} s`);
skipChecks(configOf('dez').checksOff);
const look: Look = json('look.json') ?? await chooseLook({ request, skill, fonts, last: existsSync(join(home, 'last-look.json')) ? JSON.parse(readFileSync(join(home, 'last-look.json'), 'utf8')) : undefined, onTry: tried('Look') });
save('look.json', look); writeFileSync(join(home, 'last-look.json'), JSON.stringify(look, null, 1));
const plan: Plan = json('plan.json') ?? await planPage({ request, skill, look, onTry: tried('Plan') });
plan.menu = withoutAction(plan.menu, plan.action); // plans saved before this rule
save('plan.json', plan);
console.log(`${plan.name}: ${look.idea}\nFonts ${look.displayFont} and ${look.textFont}\nSections: ${plan.sections.map((s) => `${s.name} (${s.plate})`).join(' > ')}`);

const style = resized(styleOf(look, fonts), taughtSizes('dez')), taste = designWith(skill, look, look.corners.panel), redo = o.redo?.split(',').map(Number) ?? [];
// --note "2: larger photos | 5: no ferry" speaks to one section each, a note without a number to all that are made again
const notes = (o.note ?? '').split(' | ').filter(Boolean).map((t): [number, string] => { const m = t.match(/^(\d): (.*)$/s); return m ? [Number(m[1]), m[2]] : [0, t]; });
const ids: Record<string, string[]> = { desktop: [] }, open: string[] = [];
for (const [i, s] of plan.sections.entries()) {
  const f = fileOf(i, s);
  if (has(`${f}.txt`) && !redo.includes(i + 1)) {
    ids.desktop.push((await figma.call('build', { layout: compile(text(`${f}.txt`), style) })).rootId);
    console.log(`Section ${i + 1}, ${s.name}: kept`);
    continue;
  }
  const words = sectionRequest(plan, i) + notes.filter(([n]) => (n ? n === i + 1 : redo.includes(i + 1))).map(([, t]) => `\nImportant: ${t}`).join('');
  const r = await runLoop({ request: words, figma, style, taste, maxRounds: configOf('dez').rounds, expect: { texts: [], width: 1440, mobile: false }, rules: (l) => [...copyRules(request)(l), ...neatRules(l), ...pageRules(plan, i)(l)] });
  for (const x of r.rounds) if (x.problems.length) console.log(`   round ${x.n}: ${x.problems.join(' ; ').slice(0, 260)}`);
  console.log(`Section ${i + 1}, ${s.name}: ${r.status}, ${r.rounds.length} round(s), ${Math.round(r.seconds)} s (${clock()} so far)`);
  if (!r.rootId) { open.push(`${s.name} is missing`); continue; }
  if (r.status !== 'passed') open.push(`${s.name}, desktop: ${r.report!.issues.filter((x) => x.level === 'error').map((x) => `${x.layer} ${x.message}`).join(' ; ')}`);
  save(`${f}.txt`, r.source); save(`${f}.json`, r); ids.desktop.push(r.rootId);
  for (const z of SIZES) rmSync(join(dir, `${f}.${z.name}.txt`), { force: true }); // made from the old section
  await picture(r.rootId, `${f}.png`);
}
for (const z of SIZES) {
  ids[z.name] = [];
  const small = styleOf(look, fonts, z.width < 600 ? true : 'tablet');
  for (const [i, s] of plan.sections.entries()) {
    const f = fileOf(i, s), kept = `${f}.${z.name}.txt`;
    if (!has(`${f}.txt`)) continue;
    if (has(kept) && !o.sizes) { ids[z.name].push((await figma.call('build', { layout: compile(text(kept), small) })).rootId); continue; }
    const r = await sizeSection({ source: text(`${f}.txt`), width: z.width, from: style, style: small, figma, taste });
    if (r.rootId) { save(kept, r.source); ids[z.name].push(r.rootId); }
    if (r.errors.length) open.push(`${s.name}, ${z.name}: ${r.errors.slice(0, 4).join(' ; ')}`);
    console.log(`${z.name} ${i + 1}, ${s.name}: ${{ rules: 'fits', model: 'repaired by the model', open: `needs a look: ${r.errors.slice(0, 3).join(' ; ')}` }[r.fixed]}`);
  }
}
const made: Record<string, string> = {}, states: Record<string, unknown> = {};
for (const [name, list] of Object.entries(ids)) if (list.length) {
  const width = SIZES.find((z) => z.name === name)?.width ?? 1440;
  const p = await figma.call('stack', { ids: list, name: `Home, ${plan.name}, ${name} ${width}` });
  made[name] = p.rootId; states[name] = p.state; await picture(p.rootId, `${name}.png`);
  const bad = check(p.state, { width, mobile: width < 600 }).issues.filter((x) => x.level === 'error');
  console.log(`${name}: ${list.length} sections, ${bad.length} problem(s)${bad.length ? `: ${bad.slice(0, 5).map((x) => `${x.layer} ${x.message}`).join(' ; ')}` : ''}`);
}
save('state.json', states);
save('page.json', { request, name: plan.name, frames: made, open, minutes: Math.round((performance.now() - t0) / 60000) });
console.log(`${open.length ? `Still open:\n  ${open.join('\n  ')}` : 'Everything passed'}\nSaved in ${dir} (${clock()})`);
figma.close(); process.exitCode = open.length ? 2 : 0;
