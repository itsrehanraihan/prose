// node src/cli.ts "A login card 360 wide with ..." [--from layout.txt] [--look look.json] [--plain]
// Uses the taste in .prose/settings.json ({"taste": "folder of the skill"}) unless --plain is given.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { oldPlugin } from '../packs/figma/token.ts';
import { Figma } from '../packs/figma/bridge.ts';
import type { Layout } from '../packs/figma/layout.ts';
import { formats, defaultFormat } from '../packs/figma/formats.ts';
import { defaultStyle, type Style } from '../packs/figma/style.ts';
import { canvasFrom, canvasGuide, canvasRules, expectOf, fitted, type Canvas } from './canvas.ts';
import { skipChecks } from '../packs/figma/checks.ts';
import { configOf } from './config.ts';
import { runLoop } from './loop.ts';
import { recall, taught, taughtSizes } from './memory.ts';
import { expectFrom, iconNotes, requestRules } from './request.ts';
import { chooseLook, copyRules, designWith, fontsIn, neatRules, readSkill, resized, styleOf, titleRule, upgrade, wrongLook, type Look } from './taste.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { from: { type: 'string' }, look: { type: 'string' }, plain: { type: 'boolean' }, 'no-memory': { type: 'boolean' } } });
const home = join(import.meta.dirname, '../.prose'), json = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined);
const start = o.from ? readFileSync(o.from, 'utf8') : undefined;
const request = positionals.join(' ').trim();
if (!request) { console.error('Say what to design, for example: npm start -- "A login card 360 wide with a \'Sign in\' button"'); process.exit(1); }
if (o.look && !existsSync(o.look)) { console.error(`No look at ${o.look}`); process.exit(1); }
// Any kind of design: its size and use come from the plan, or from the words of the request and the sizes in the config.
const config = configOf('dez'), canvas: Canvas | undefined = o.from ? json(join(dirname(o.from), 'canvas.json')) : canvasFrom(request, config.sizes); skipChecks(config.checksOff);
if (canvas) console.log(`${canvas.kind}, ${canvas.w}${canvas.h ? ` x ${canvas.h}` : ' wide'}${canvas.frames > 1 ? `, ${canvas.frames} frames` : ''}`);
// A change to an earlier design keeps the look it was made with, saved next to its layout.
const lookFile = o.look ?? (o.from ? join(dirname(o.from), 'look.json') : undefined), saved: Look | undefined = lookFile && json(lookFile), kept = saved && upgrade(saved);
const folder: string | undefined = o.plain || (o.from && !kept) ? undefined : process.env.PROSE_TASTE ?? json(join(home, 'settings.json'))?.taste;
const lessons = o.plain || o['no-memory'] ? '' : taught('dez'), off = o['no-memory'] ? [] : recall('dez').off;
const skill = folder && readSkill(folder, undefined, off) + lessons; // stops here when the folder is wrong, before anything is built
const stop = new AbortController();
process.once('SIGINT', () => { console.log('\nStopping after this step. Unfinished work will be undone.'); stop.abort(); });
const figma = await Figma.connect();
const where = await figma.call('ping'), old = oldPlugin(where); if (old) { console.error(old); process.exit(1); }
console.log(`Working in "${where.file}", page "${where.page}"`);
const asked = (l: Layout) => (start ? [] : requestRules(request)(l));
let look = kept, tasteful: { style?: Style; taste?: string; rules: (l: Layout) => string[] } = { rules: asked };
if (skill) {
  const fonts = await fontsIn(figma);
  if (!look) {
    console.log('Choosing a look for this business');
    look = await chooseLook({ request, skill, fonts, last: json(join(home, 'last-look.json')), onTry: (n, p, s) => console.log(`Look ${n}: ${p.length ? p.join(' ; ') : 'ok'}, ${s.toFixed(0)} s`) });
  } else { const p = wrongLook(look, fonts, true); if (p.length) throw new Error(`The saved look cannot be used: ${p.join(' ; ')}`); }
  if (lessons) console.log(`Using ${lessons.split('\n- ').length - 1} lesson(s) you taught`);
  console.log(`Look: ${look.name}. ${look.idea} Fonts ${look.displayFont} and ${look.textFont}, ground ${look.colors.ground}, panels ${look.colors.plate}`);
  const width = expectFrom(request, !!start).width ?? Number(start?.match(/\bw=(\d+)/)?.[1] ?? 0);
  tasteful = { style: width > 0 && width < 1000 || o['no-memory'] || o.from ? styleOf(look, fonts, width > 0 && width < 700) : resized(styleOf(look, fonts), taughtSizes('dez')), rules: (l: Layout) => [...copyRules(request)(l), ...neatRules(l), ...(start ? [] : titleRule(look!)(l)), ...asked(l)], taste: `${designWith(readSkill(folder!, ['SKILL.md', 'references/foundations.md', 'references/moves.md'], off), look, look.corners.panel)}\nDesign only what the request asks for. Use its words exactly and add no other facts, sections or buttons. When it gives no business name, write "Logo" where the name would go.${lessons}` };
} else console.log('No taste is used');
if (canvas) {
  const style = fitted(skill && look ? styleOf(look, await fontsIn(figma)) : defaultStyle, canvas), before = tasteful;
  tasteful = { style, rules: (l: Layout) => [...before.rules(l), ...canvasRules(canvas)(l)], ...(skill && look && { taste: `${designWith(readSkill(folder!, ['SKILL.md'], off), look, look.corners.panel)}\nDesign only what the request asks for. Use its words exactly and add no other facts. Never invent a name.${lessons}` }) };
}
const r = await runLoop({ request, start, figma, signal: stop.signal, maxRounds: config.rounds, ...tasteful, ...(canvas && { expect: expectOf(canvas), guide: canvasGuide(canvas, tasteful.style!) }), onRound: (x) => {
  console.log(`Round ${x.n}: ${x.result}, ${x.seconds.toFixed(0)} s${x.mended ? ', Prose fixed a gap itself' : ''}`);
  for (const p of x.problems) console.log(`  - ${p}`);
} });
const dir = join(home, 'runs', new Date().toISOString().slice(0, 19).replaceAll(':', '-'));
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'layout.txt'), r.source); if (canvas) writeFileSync(join(dir, 'canvas.json'), JSON.stringify(canvas));
if (skill && look) for (const f of [join(dir, 'look.json'), join(home, 'last-look.json')]) writeFileSync(f, JSON.stringify(look, null, 1));
writeFileSync(join(dir, 'receipt.json'), JSON.stringify({ request, ...r }, null, 1));
if (r.rootId) writeFileSync(join(dir, 'state.json'), JSON.stringify({ design: await figma.call('read', { id: r.rootId }) })); // to see later what was edited by hand
if (r.rootId) writeFileSync(join(dir, 'design.png'), Buffer.from((await figma.call('screenshot', { id: r.rootId, scale: 2 })).png, 'base64'));
console.log(`${{ passed: 'Done', 'best-effort': 'Unfinished, best attempt kept', nothing: 'Nothing was added' }[r.status]}: ${r.reason}. ${r.rounds.length} round(s), ${r.seconds.toFixed(0)} s, ${r.inputTokens + r.outputTokens} tokens.`);
if (r.status === 'best-effort') for (const x of r.report!.issues.filter((x) => x.level === 'error')) console.log(`  open: ${x.layer} ${x.message}`);
if (canvas && canvas.use !== 'screen' && r.rootId) console.log('Posters, logos, slides and the like are experimental. The checks miss things here, so look at the result closely.');
const notes = r.source && !start && canvas?.use !== 'mark' ? iconNotes(request, formats[defaultFormat].read(r.source, tasteful.style)) : [];
for (const n of notes) console.log(`  note: ${n}`);
console.log(`Receipt: ${dir}`);
if (r.rootId && /^\s*image "/m.test(r.source)) console.log(`Photos for the empty pictures: npm run photos -- ${dir}`);
figma.close();
process.exitCode = r.status === 'passed' ? 0 : 2;
