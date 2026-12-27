// A whole Home page: the model plans the sections, designs each one in the same look, and Prose makes the tablet and phone sizes.
import { check, type State } from '../packs/figma/checks.ts';
import { compile, LayoutError, wordsOf, type FrameNode, type Layout, type LayoutNode } from '../packs/figma/layout.ts';
import { resize } from '../packs/figma/resize.ts';
import type { Style } from '../packs/figma/style.ts';
import { partsOf } from './ask.ts';
import { runLoop, type Tools } from './loop.ts';
import { chat, type Message, type Reply } from './models/openai.ts';
import type { Look } from './taste.ts';

export type Section = { name: string; move: string; question: string; plate: 'light' | 'dark'; content: string };
export type Plan = { name: string; visitor: string; action: string; setPiece: string; menu: string[]; sections: Section[] };
export const SIZES = [{ name: 'tablet', width: 810 }, { name: 'phone', width: 360 }] as const;
export const fileOf = (i: number, s: Section) => `${i + 1}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

export function wrongPlan(d: Plan, approved: string[] = []): string[] {
  const p: string[] = [];
  for (const k of ['name', 'visitor', 'action', 'setPiece'] as const) if (!d[k]) p.push(`"${k}" is missing`);
  if (!Array.isArray(d.menu) || d.menu.length < 3 || d.menu.length > 5) p.push('menu needs 3 to 5 short link names');
  if (approved.length) { if (!Array.isArray(d.sections) || d.sections.length !== approved.length || d.sections.some((s, i) => String(s?.name).toLowerCase() !== approved[i].toLowerCase())) return [...p, `the person approved exactly these sections in this order: ${approved.join(', ')}. Use these names`]; }
  else if (!Array.isArray(d.sections) || d.sections.length < 6 || d.sections.length > 8) return [...p, 'sections must have 6 to 8 items'];
  d.sections.forEach((s, i) => {
    if (!s.name || !s.move || !s.question || !s.content) p.push(`section ${i + 1} needs name, move, question and content`);
    if (!['light', 'dark'].includes(s.plate)) p.push(`section ${i + 1} plate must be light or dark`);
  });
  const names = d.sections.map((s) => String(s.name).toLowerCase()); if (new Set(names).size < names.length) p.push('every section needs its own name');
  const dark = d.sections.filter((s) => s.plate === 'dark').length; if (dark > 3) p.push(`${dark} sections are dark. Keep it to one or two`);
  if (/[\u2013\u2014]/.test(JSON.stringify(d))) p.push('no en dashes or em dashes anywhere');
  return p;
}

type Ask = (messages: Message[], options: { temperature: number; maxTokens: number; timeoutMs: number }) => Promise<Reply>;
/** The main action is the button in the menu, so it is not a link next to it as well. */
export const withoutAction = (menu: string[], action: string): string[] => { const plain = (t: string) => t.toLowerCase().replace(/[^a-z\d]+/g, ' ').trim(), left = menu.filter((m) => plain(m) !== plain(action)); return left.length > 1 ? left : menu; };
/** The approved parts as sections. The menu belongs to the opening section, so a first part that is only the menu joins the one after it. */
export const pageParts = (request: string): string[] => { const p = partsOf(request); return p.length > 2 && /^(?:the\s+|site\s+|sticky\s+|top\s+)*(?:header|nav(?:igation)?(?:\s+bar)?|navbar|menu(?:\s+bar)?)(?:\s*(?:and|&|with|,|\/)\s*(?:the\s+)?(?:header|nav(?:igation)?(?:\s+bar)?|navbar|menu|logo))*$/i.test(p[0]) ? p.slice(1) : p; };
export async function planPage(o: { request: string; skill: string; look: Look; ask?: Ask; onTry?: (n: number, problems: string[], seconds: number) => void }): Promise<Plan> {
  const parts = pageParts(o.request); const messages: Message[] = [
    { role: 'system', content: `You are the designer. This is the taste you design with. Follow it.\n\n${o.skill}` },
    { role: 'user', content: `Plan a Home page. Request: ${o.request}
The look is chosen already: ${o.look.idea}
Use every fact in the request exactly. Where the page needs a fact the request does not give, write a believable sample and never a rating, award or known client. About the real world, such as towns, stations, ferries, roads and travel times, say only what the request says.
Answer with one JSON object only, no other text:
{"name":"the business","visitor":"who arrives and what they need","action":"the one action, two or three words","setPiece":"the one original moment, made from this business's own material","menu":["short link","short link","short link"],"sections":[{"name":"","move":"a shape from moves.md","question":"the visitor's question it answers","plate":"light or dark","content":"what is in it: the real words, facts, prices, names and hours, and what each photo shows"}]}
${parts.length ? `The person approved the sections. Use exactly these names in this order: ${parts.join(', ')}. Keep their facts.${parts.length < partsOf(o.request).length ? ` The header of the approved plan is no section of its own, its menu goes into ${parts[0]}.` : ''}` : 'Six or seven sections.'} First the hero with the menu in it, last the closing with the footer. One or two are dark. The set piece belongs to one section. Each section has another shape than the one before it, and no fact is told twice.` },
  ];
  let more: Message[] = [], p: string[] = [];
  for (let n = 1; n <= 4; n++) {
    const r = await (o.ask ?? chat)([...messages, ...more], { maxTokens: 3500, temperature: 0.4, timeoutMs: 400_000 });
    let d: Plan | undefined;
    try { d = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)); p = wrongPlan(d!, parts); } catch (e) { p = [`not valid JSON: ${(e as Error).message}`]; }
    o.onTry?.(n, p, r.seconds);
    if (!p.length) return { ...d!, menu: withoutAction(d!.menu, d!.action) };
    more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix these problems and answer with the full JSON again:\n${p.join('\n')}` }];
  }
  throw new Error(`No usable plan after 4 tries: ${p.join(' ; ')}`);
}

/** What the designer reads for one section. It sees the rest of the page as a list, so nothing is told twice. */
export const sectionRequest = (plan: Plan, i: number) => {
  const s = plan.sections[i], last = i === plan.sections.length - 1;
  return `Design section ${i + 1} of ${plan.sections.length} of the Home page of ${plan.name}, desktop, w=1440, first line: section "${s.name}". Only this section.
Shape: ${s.move}. It answers: ${s.question}. ${s.plate === 'dark' ? `It is a dark plate, inset 4 from the page edge: pad=4 on the first line and ${i ? 'pad=112,44 on the plate' : 'pad=24,44,48,44 h=760 justify=between on the plate, so the menu is at the top and the words are at the bottom. One headline in style=display, a second line in style=statement'}.` : `It is open, on the ground of the page: pad=${i ? 112 : 0},48,112,48 on the first line.`}
Content: ${s.content}${i ? '' : `\nThe menu is at the very top: row "Site menu" as=header w=fill justify=between pad=16,0, with ${plan.name} as text, the links ${plan.menu.join(', ')} and the button ${plan.action}.`}${last ? `\nIt ends with the footer: the name, the links and one line saying that names and figures are samples. Its words must agree with the rest of the page, so use only names, prices and hours from here:\n${plan.sections.slice(1, -1).map((x) => `${x.name}: ${x.content}`).join('\n')}` : ''}
The other sections, so leave their content out: ${plan.sections.filter((_, k) => k !== i).map((x) => x.name).join(', ')}.`;
};

const nodes = (n: LayoutNode): LayoutNode[] => [n, ...('children' in n && n.children ? n.children.flatMap(nodes) : [])];
/** The empty space over the content of a layer that is the first thing on the page, or undefined when something stands above it. */
const spaceOver = (n: LayoutNode, to: LayoutNode): number | undefined => { if (n.type !== 'frame') return undefined; if (n === to) return n.pad[0]; const i = n.children.findIndex((c) => nodes(c).includes(to)); if (i < 0 || (i && n.dir !== 'row')) return undefined; const x = spaceOver(n.children[i], to); return x === undefined ? undefined : x + n.pad[0]; };
/** What every section of one page has in common. */
export const pageRules = (plan: Plan, i: number) => (l: Layout): string[] => {
  const out: string[] = [], [top, right, bottom, left] = l.root.pad, all = nodes(l.root);
  if (left > 8 && left !== 48) out.push(`the page margin is 48 on both sides, this section has ${left}. Write pad=${top},48,${bottom},48 on the first line`);
  if (left <= 8) for (const c of l.root.children) if (c.type === 'frame' && c.children.some((x) => x.type !== 'box') && (c.pad[3] < 40 || c.pad[3] > 48) && !c.children.some((x) => x.type === 'frame' && x.pad[3])) out.push(`the words in "${c.name}" start ${left + c.pad[3]} from the page edge. Give it 44 at the sides, for example pad=${c.pad[0] || 112},44`);
  if (top > 132 || bottom > 132) out.push('no more than 132 above or below a section');
  if (i && all.some((n) => n.type === 'text' && n.style === 'display')) out.push('style=display is only for the hero. Use style=title here');
  if (!all.some((n) => n.type === 'text' && ['display', 'title', 'statement', 'heading'].includes(n.style))) out.push('the section has no heading. Start its words with one short line in style=title');
  out.push(...crossed(l, 1000));
  if (!i) {
    if (all.filter((n) => n.type === 'text' && n.style === 'display').length > 1) out.push('the hero has two headlines of the same size. Keep the first in style=display and write the other in style=statement');
    const header = all.find((n) => /^(header|nav)\//.test(n.name)) as FrameNode | undefined, words = header ? wordsOf(header) : [];
    const above = header ? spaceOver(l.root, header) : undefined; if (above !== undefined && above < 12) out.push(`the site menu touches the top edge of the page. Write pad=16,${header!.pad[1]} on row "Site menu"`);
    if (!header || plan.menu.some((m) => !words.includes(m))) out.push(`the site menu is missing or not complete. Put row "Site menu" as=header w=fill justify=between first, with text "${plan.name}", a row with the links ${plan.menu.map((m) => `"${m}"`).join(', ')} as button variant=ghost, and button "${plan.action}"`);
  }
  return out;
};

/** Labels of a drawing that a line runs through, with a free place for them. `room` is how wide the drawing may become. */
export const crossed = (l: Layout, room: number): string[] => crossings(l, room).map((c) => `a line runs through the label "${c.text}"${c.at ? `. Put it at=${c.at}` : ', move it to an empty part of the drawing'}`);
const crossings = (l: Layout, room: number): { text: string; at?: string }[] => nodes(l.root).flatMap((d) => {
  if (d.type !== 'drawing') return [];
  const w = typeof d.w === 'number' ? Math.min(d.w, room) : room, h = typeof d.h === 'number' ? d.h : 160, out: { text: string; at?: string }[] = [];
  const lines = d.marks.flatMap((m) => (m.kind === 'line' ? [m.points.map(([x, y]) => [(x * w) / 100, (y * h) / 100])] : []));
  const hit = (cx: number, cy: number, half: number) => lines.some((p) => p.slice(1).some(([x2, y2], i) => {
    const [x1, y1] = p[i];
    for (let k = 0; k <= 40; k++) if (Math.abs(x1 + ((x2 - x1) * k) / 40 - cx) < half && Math.abs(y1 + ((y2 - y1) * k) / 40 - cy) < 10) return true;
    return false;
  }));
  for (const m of d.marks) if (m.kind === 'label') {
    const half = m.text.length * 3.3 + 3, cx = Math.min(Math.max((m.at[0] * w) / 100, half), w - half), cy = Math.min(Math.max((m.at[1] * h) / 100, 9), h - 9);
    if (!hit(cx, cy, half)) continue;
    const free = [16, -16, 24, -24, 36, -36, 50, -50, 70, -70].map((v) => cy + v).find((y) => y > 9 && y < h - 9 && !hit(cx, y, half));
    out.push({ text: m.text, at: free ? `${Math.round((cx / w) * 100)},${Math.round((free / h) * 100)}` : undefined });
  }
  return out;
});

export type Sized = { source: string; rootId?: string; errors: string[]; fixed: 'rules' | 'model' | 'open' };
/** One section at another width: the fixed rules first, and the model only when a check still fails. */
/** A drawing gets narrower on a phone, so a label that was free may now lie on a line. It moves to the nearest free place. */
export const clearLabels = (source: string, style: Style, room: number): string => {
  let list: { text: string; at?: string }[]; try { list = crossings(compile(source, style) as Layout, room); } catch { return source; }
  for (const { text, at } of list) if (at) source = source.split('\n').map((x) => (x.trimStart().startsWith(`label "${text}"`) ? x.replace(/\bat=[\d.]+,[\d.]+/, `at=${at}`) : x)).join('\n');
  return source;
};
export async function sizeSection(o: { source: string; width: number; from: Style; style: Style; figma: Tools; taste?: string; ask?: Parameters<typeof runLoop>[0]['ask'] }): Promise<Sized> {
  const expect = { texts: [], width: o.width, mobile: o.width < 600 }, onPhoto = [o.style.colors.text, o.style.colors.onPrimary].filter(Boolean);
  const source = clearLabels(resize(o.source, o.width, o.style), o.style, o.width - (o.width < 600 ? 48 : 96));
  let errors: string[], id: string | undefined, tx: string | undefined;
  try {
    const b = await o.figma.call('build', { layout: compile(source, o.style) }); id = b.rootId; tx = b.tx;
    errors = check(b.state as State, { ...expect, onPhoto }).issues.filter((x) => x.level === 'error').map((x) => `${x.layer === '-' ? '' : `"${x.layer}" `}${x.message}`);
  } catch (e) { if (!(e instanceof LayoutError)) throw e; errors = e.problems.map((p) => `line ${p.line}: ${p.message}`); return { source, errors, fixed: 'open' }; }
  if (!errors.length) return { source, rootId: id, errors, fixed: 'rules' };
  await o.figma.call('undo', { tx }); // only the latest step can be undone, so the first try goes before the repair starts
  const r = await runLoop({ request: `This is the ${o.width < 600 ? 'phone' : 'tablet'} version, w=${o.width}. Keep all words and the order, and repair only this:\n${errors.slice(0, 8).join('\n')}`, start: source, figma: o.figma, style: o.style, taste: o.taste, expect, maxRounds: 3, ask: o.ask });
  if (r.status === 'passed') return { source: r.source, rootId: r.rootId, errors: [], fixed: 'model' };
  if (r.tx) await o.figma.call('undo', { tx: r.tx });
  return { source, rootId: (await o.figma.call('build', { layout: compile(source, o.style) })).rootId, errors, fixed: 'open' };
}
