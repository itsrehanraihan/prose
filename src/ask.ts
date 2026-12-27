// Ask, then plan. Every agent uses this: short questions about what only the person knows, then a plan they can change and approve.
import { bodyOf, canvasFrom, isWeb, sizeLines, wrongSize, type Canvas } from './canvas.ts';
import { configOf, MOST_FRAMES, USES, type Config, type Use } from './config.ts';
import { chat, type Message, type Reply } from './models/openai.ts';
import { expectFrom } from './request.ts';

export type Question = { question: string; options: string[] };
export type Brief = { agent: string; job: string; request: string; memory?: string; config?: Config; signal?: AbortSignal; ask?: Ask; onTry?: (what: string, n: number, problems: string[], seconds: number) => void };
type Ask = (messages: Message[], options: { temperature: number; maxTokens: number; timeoutMs: number; signal?: AbortSignal }) => Promise<Reply>;
type Draft = { title: string; name: string; visitor: string; action: string; width?: number; height?: number; frames?: number; kind?: string; use?: Use; parts: { name: string; content: string }[]; samples: string[] };

const TASTE = /\b(colou?rs?|palette|fonts?|typeface|visual style|style do|mood|vibe|aesthetic|layout|columns?)\b/i;
export const briefOf = (agent: string): string => configOf(agent).brief;
const isText = (x: unknown, max: number): x is string => typeof x === 'string' && !!x.trim() && x.length <= max;
// Long dashes are taken out here, that is not worth another try: 8 to 11 for ranges, a comma elsewhere.
const DAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?s?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
/** No long dashes in any text. A range of numbers, days or months keeps its meaning: "Mon to Fri", not "Mon, Fri". */
export const plainDashes = (s: string) => s.replace(new RegExp(`\\b(${DAY})\\.?\\s*[\\u2013\\u2014]\\s*(?=(?:${DAY})\\b)`, 'gi'), '$1 to ').replace(/(\d(?:\s?[ap]m)?)\s*[\u2013\u2014]\s*(?=[$£€]?\d)/gi, '$1 to ').replace(/([.,:;?])\s*[\u2013\u2014]\s*/g, '$1 ').replace(/\s*[\u2013\u2014]\s*/g, ', ');
const PASS = /\b(i('| wi)ll|let me|i want to) (type|write|enter|fill|add|tell)\b|^(other|something else|custom)\b/i;

export function wrongQuestions(d: { questions: Question[] }): string[] {
  if (!Array.isArray(d.questions)) return ['"questions" must be a list'];
  const p: string[] = []; if (d.questions.length > 4) p.push('ask at most 4 questions, only the most important ones');
  d.questions.forEach((q, i) => {
    if (!isText(q?.question, 120)) p.push(`question ${i + 1} must be one sentence of at most 120 characters`);
    else if (TASTE.test(q.question)) p.push(`question ${i + 1} asks about looks. You decide that yourself, so ask about the business or leave it out`);
    if (!Array.isArray(q?.options) || q.options.length === 1 || q.options.length > 4 || !q.options.every((x) => isText(x, 60))) p.push(`question ${i + 1} needs 2 to 4 options of at most 60 characters, or none`);
    else if (q.options.length && /\b(called|the name|business name|your name|address|phone number)\b/i.test(q.question)) p.push(`question ${i + 1} asks for a name or address, which you cannot guess. Give it an empty options list`);
  });
  return p;
}

// Prices, times and shares: the facts that must be right. Written one way, so "$45.00" and "$45" are the same.
const facts = (s: string) => [...new Set([...s.matchAll(/[$£€]\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?\s?%|\b\d{1,2}(?:[:.]\d{2})?\s?(?:am|pm)\b/gi)].map((m) => m[0].toLowerCase().replace(/[\s,]/g, '').replace(/\.00$/, '')))];

export function wrongPlan(d: Draft, known: string, page: boolean, code = false, free?: Free): string[] {
  const p: string[] = [];
  if (free) {
    if (d.action && !isText(d.action, 200)) p.push('"action" is longer than 200 characters');
    if (!free.canvas) {
      if (!isText(d.kind, 40) || /[,\n]/.test(d.kind)) p.push('"kind" must say what it is in one to three words, like Poster'); if (!USES.includes(d.use!)) p.push(`"use" must be one of ${USES.join(', ')}`);
      if (!(Number.isInteger(d.width) && d.width! >= 16 && d.width! <= 6000) || !(d.height === 0 || (Number.isInteger(d.height) && d.height! >= 16 && d.height! <= 6000))) p.push('"width" and "height" must be whole numbers from 16 to 6000. Height 0 means as tall as the content');
      if (!(Number.isInteger(d.frames) && d.frames! >= 1 && d.frames! <= MOST_FRAMES)) p.push(`"frames" must be 1 to ${MOST_FRAMES}`);
    }
    const n = free.canvas?.frames ?? d.frames ?? 1; if (n > 1 && Array.isArray(d.parts) && d.parts.length !== n) p.push(`there are ${n} frames, so parts must have ${n} items, one for each frame`);
  }
  for (const k of code ? ['title'] as const : free ? ['title', 'visitor'] as const : ['title', 'name', 'visitor', 'action'] as const) if (!isText(d[k], 200)) p.push(`"${k}" is missing or longer than 200 characters`);
  const [min, max] = page ? [6, 7] : [1, 6];
  if (!Array.isArray(d.parts) || d.parts.length < min || d.parts.length > max) return [...p, `parts must have ${min} to ${max} items`];
  d.parts.forEach((x, i) => { if (!isText(x?.name, 40) || /[:\n]/.test(x.name) || !isText(x?.content, 700)) p.push(`part ${i + 1} needs a short name without a colon, and content of at most 700 characters`); });
  if (new Set(d.parts.map((x) => String(x?.name).toLowerCase())).size < d.parts.length) p.push('every part needs its own name');
  if (!Array.isArray(d.samples) || !d.samples.every((x) => isText(x, 200))) p.push('samples must be a list of short texts');
  const all = JSON.stringify(d), said = facts(all);
  if (!code && isText(d.name, 200) && !/^(your )?logo$/i.test(d.name.trim()) && !JSON.stringify(d.parts).toLowerCase().includes(JSON.stringify(d.name.trim()).slice(1, -1).toLowerCase())) p.push(`the name ${d.name} is in no part, so nobody would see it. Put it in the part where it belongs`);
  for (const f of facts(known)) if (!said.includes(f)) p.push(`the person said ${f}, and the plan leaves it out`);
  for (const t of expectFrom(known).texts ?? []) if (!JSON.stringify(d.parts).includes(JSON.stringify(t).slice(1, -1))) p.push(`the words '${t}' must be in a part exactly as written`);
  return p;
}

/** A design that is no website section, phone screen or card. The size is known, or the plan chooses it. */
export type Free = { canvas?: Canvas };
export const freeOf = (o: { agent: string; job: string; request: string; config?: Config }, known = o.request): Free | undefined => { if (o.agent !== 'dez' || o.job !== 'design') return undefined; const rows = (o.config ?? configOf(o.agent)).sizes, canvas = canvasFrom(o.request, rows) ?? (isWeb(o.request, rows) ? undefined : canvasFrom(known, rows)); return canvas ? { canvas } : isWeb(o.request, rows) ? undefined : {}; };
// Quoted words in a request must appear exactly, so only the person's own quotes stay. The model quotes its samples too.
const unquoted = (s: string, keep: string[]) => s.replace(/(?<!\w)'([^'\n]+(?:'\w[^'\n]*)*)'(?!\w)|"([^"\n]+)"|\u201C([^\u201D\n]+)\u201D/g, (all, a, b, c) => (keep.includes((a ?? b ?? c).trim()) ? all : (a ?? b ?? c)));
const TITLE = 'Parts, in order:';
/** The plan as the person reads and edits it. This text is also exactly what the agent works from. */
export function planText(d: Draft, known: string, page: boolean, code = false, free?: Free): string {
  const asked = expectFrom(known), width = asked.width ?? d.width ?? (asked.mobile ? 390 : 1440), one = (s: string) => unquoted(s.trim().replace(/\s*\n\s*/g, ' '), asked.texts ?? []);
  const listed = d.samples.map(one).filter(Boolean), real = facts(known), own = facts(d.parts.map((x) => x.content).join(' ')).filter((f) => !real.includes(f) && !facts(listed.join(' ')).includes(f)); // what the model made up but did not say
  if (own.length) listed.push(`these figures: ${own.join(', ')}`);
  if (code) return [one(d.title), '', TITLE, ...d.parts.map((x, i) => `${i + 1}. ${one(x.name)}: ${one(x.content)}`), ...(listed.length ? ['', 'Made up, change what is wrong:', ...listed.map((x) => `* ${x}`)] : [])].join('\n');
  if (free) {
    const c: Canvas = free.canvas ?? { kind: one(d.kind!), use: d.use!, w: d.width!, h: d.height!, frames: d.frames! };
    return [one(d.title), '', ...sizeLines(c), ...(d.name?.trim() ? [`Name: ${one(d.name)}`] : []), `For: ${one(d.visitor)}`, ...(d.action?.trim() ? [`Main action: ${one(d.action)}`] : []), '', TITLE, ...d.parts.map((x, i) => `${i + 1}. ${one(x.name)}: ${one(x.content)}`),
      ...(asked.texts?.length ? ['', `Exact words: ${asked.texts.map((t) => `"${t}"`).join(', ')}`] : []), ...(listed.length || c.asked ? ['', 'Made up, change what is wrong:', ...(c.asked ? [`only ${c.frames} of the ${c.asked} you asked for, because that is the most in one go. Ask for the rest after this`] : []), ...listed].map((x) => (/^$|:$/.test(x) ? x : `* ${x}`)) : [])].join('\n');
  }
  return [one(d.title), '', `Name: ${one(d.name)}`, `For: ${one(d.visitor)}`, `Main action: ${one(d.action)}`, `Size: ${page ? 'desktop, tablet and phone' : `${width} wide`}`, '', TITLE, ...d.parts.map((x, i) => `${i + 1}. ${one(x.name)}: ${one(x.content)}`),
    ...(asked.texts?.length ? ['', `Exact words: ${asked.texts.map((t) => `"${t}"`).join(', ')}`] : []), ...(listed.length ? ['', 'Made up, change what is wrong:', ...listed.map((x) => `* ${x}`)] : [])].join('\n');
}
/** The part names of an approved plan, or nothing when the text is a plain request. */
export const partsOf = (text: string): string[] => (text.includes(TITLE) ? [...text.slice(text.indexOf(TITLE) + TITLE.length).split(/\n\s*\n(?=\S)(?!\d+\.)/)[0].matchAll(/^\s*\d+\.\s*([^:\n]+)/gm)].map((m) => m[1].trim()) : []);
/** What is wrong with a plan the person has edited. */
export const wrongText = (text: string, page: boolean): string | undefined => {
  const n = partsOf(text).length, size = wrongSize(text); if (size) return size;
  if (!n) return `Keep the line "${TITLE}" and at least one numbered part under it, like "1. Hero: the menu and the headline"`;
  return page && (n < 3 || n > 8) ? 'A home page needs 3 to 8 parts' : undefined;
};
export const approved = (text: string, code = false) => {
  const plan = text.replace(/\n\nMade up, change what is wrong:[\s\S]*$/, ''), name = plan.match(/^Name:[ \t]*(.+)$/m)?.[1].trim().replace(/["\u201C\u201D]/g, '') ?? '', page = /^Size:.*tablet/m.test(plan);
  // A name the person typed only in the name line would never be seen. Quoted words are checked in the design.
  const lost = name && !page && !/^(your )?logo$/i.test(name) && !plan.slice(plan.indexOf(TITLE)).toLowerCase().includes(name.toLowerCase());
  if (code) return `Build this approved plan. Do what it says and add nothing else.\n${plan}`;
  return `Design this approved plan. Use its facts and add no others.\n${plan}${lost ? `\n\nShow the name "${name}" once, small, above the headline.` : ''}`;
};

async function json<T>(o: Brief, what: string, task: string, wrong: (d: T) => string[], maxTokens: number): Promise<T> {
  const base: Message[] = [{ role: 'system', content: (o.config?.brief ?? briefOf(o.agent)) + (o.memory ?? '') }, { role: 'user', content: task }]; let more: Message[] = [], p: string[] = [];
  for (let n = 1; n <= 3; n++) {
    const r = await (o.ask ?? chat)([...base, ...more], { temperature: 0.3, maxTokens, timeoutMs: 240_000, signal: o.signal });
    let d: T | undefined; try { d = JSON.parse(plainDashes(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1))); p = wrong(d!); } catch (e) { p = [`not valid JSON: ${(e as Error).message}`]; }
    o.onTry?.(what, n, p, r.seconds);
    if (!p.length) return d!;
    more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix these problems and answer with the full JSON again:\n${p.join('\n')}` }];
  }
  throw new Error(`No usable ${what.toLowerCase()} after 3 tries: ${p.join(' ; ')}`);
}
const words = (o: Brief) => (o.job === 'page' ? 'a home page' : o.job === 'program' ? 'a small program' : freeOf(o) ? ((c) => (c ? `a design: ${c.kind.toLowerCase()}, ${c.w}${c.h ? ` x ${c.h}` : ' wide'}${c.frames > 1 ? `, ${c.frames} frames` : ''}` : 'a design'))(freeOf(o)!.canvas) : 'one section or screen');

/** Up to four questions. An empty list means the request says enough. */
export const questionsFor = async (o: Brief): Promise<Question[]> => (!(o.config ?? configOf(o.agent)).questions ? [] : (await json<{ questions: Question[] }>(o, 'Questions', `The person wants ${words(o)}. Their request:
${o.request}

Before you plan, ask what is missing. Ask only what changes the result and only the person can know. One to four short questions, the most important first. Never ask what the request already says. When it already gives the offer, the facts and the action, ask nothing and return an empty list.
Give each question 2 to 4 short, likely answers that differ from each other. They can also write their own, so never offer an option like "I will type it". Names, addresses and prices cannot be guessed: ask for them with an empty options list, and in the question say what to write.
Answer with one JSON object only: {"questions":[{"question":"","options":["",""]}]}`, wrongQuestions, 900)).questions.map((q) => { const options = q.options.filter((x) => !PASS.test(x.trim())); return { ...q, options: options.length > 1 ? options : [] }; }));

const CODE = `Use every rule and number they gave exactly. Where the request leaves a case open, choose the most usual answer and list it in "samples", so they can correct it. Add no features.
Answer with one JSON object only:
{"title":"what this is, in a few words","parts":[{"name":"short name","content":"one behaviour: what goes in, what comes out, and what happens at the edges"}],"samples":["each rule you chose yourself"]}
2 to 6 parts, in plain words the person can check. No code.`;
// Any other kind of design. The size comes from the config, or the plan chooses one.
const FREE = ({ canvas: c }: Free) => `Use every fact they gave exactly. Where a fact is missing, write a believable sample and list it in "samples", so they can correct it. Leave "name" empty when they gave no name: never invent one. Never invent ratings, awards, clients or facts about real places.
Answer with one JSON object only:
{"title":"what this is, in a few words",${c ? '' : '"kind":"one to three words, like Poster","use":"display","width":1080,"height":1350,"frames":1,'}"name":"the name to show, or empty","visitor":"who sees it, where, and what they should take from it","action":"the button, if there is something to press, or empty","parts":[{"name":"short name","content":"the real words and facts in it, or what is drawn"}],"samples":["each fact you made up"]}
${c ? '' : `"use" is screen for something people click, print for paper, with sizes in points, 72 to an inch, display for something people look at, and mark for a logo, icon or drawing. Give the usual size for this kind of design. "height" 0 means as tall as its content. "frames" is how many separate sheets, slides or screens it needs, at most ${MOST_FRAMES}.
`}"parts" are what it holds, the most important first, ${c && c.frames > 1 ? `exactly ${c.frames} of them, one for each frame, in order` : c?.use === 'mark' ? '1 or 2 of them: the idea of the form, and the name if it has one' : c ? '1 to 5 of them' : '1 to 5 of them, or exactly one for each frame'}. Say what each holds, not how it looks.${c && c.use !== 'screen' && c.use !== 'mark' ? ` Few words: this is ${c.use === 'print' ? 'paper' : 'seen for a few seconds'}, with ${Math.round(bodyOf(c))} px as plain text.` : ''} Write its real words, and keep the word "sample" out of the parts.`;
export type Answered = { questions: Question[]; answers: string[] };
/** A plan as text. With `before` and `note` it changes an earlier draft. */
export async function planFor(o: Brief & Partial<Answered> & { before?: string; note?: string }): Promise<string> {
  const qa = (o.questions ?? []).map((q, i) => `${q.question} ${o.answers?.[i]?.trim() || 'No answer, you decide'}`).join('\n'), page = o.job === 'page', code = o.job === 'program';
  const known = [o.request, ...(o.answers ?? []), o.note ?? ''].join('\n'), must = o.before ? o.note ?? '' : known; // when a draft is changed, the person may also take facts out
  const rows = (o.config ?? configOf(o.agent)).sizes, said = o.before && o.note ? canvasFrom(o.note, rows) : undefined; // a change keeps the kind and size of the plan, unless the person names another
  const free = !o.before ? freeOf(o, known) : o.agent !== 'dez' || o.job !== 'design' ? undefined : said ? { canvas: said } : /^Kind:/m.test(o.before) ? {} : undefined;
  const d = await json<Draft>(o, 'Plan', `Plan ${words(o)}. The request:
${o.request}
${qa ? `\nTheir answers:\n${qa}\n` : ''}${o.before ? `\nThe plan so far:\n${o.before}\n\nThey want this changed: ${o.note}\nChange only that and keep everything else${free && !free.canvas ? ', also the kind, use, width, height and number of frames' : ''}.\n` : ''}
${code ? CODE : free ? FREE(free) : `Use every fact they gave exactly. Where a fact is missing, write a believable sample and list it in "samples", so they can correct it. Never invent a business name: write Logo when they gave none. Never invent ratings, awards, clients, free offers, how many places are left, or facts about real places.
Answer with one JSON object only:
{"title":"what this is, in a few words","name":"the business name or Logo","visitor":"who arrives and what they need","action":"the button, two or three words",${page ? '' : '"width":1440,'}"parts":[{"name":"short name","content":"the real words, items, prices and times in it"}],"samples":["each fact you made up"]}
"parts" are what the visitor sees from top to bottom, ${page ? '6 or 7' : '2 to 5'} of them. Say what each holds, not how it looks. Write its real words, and keep the word "sample" out of the parts: samples are only named in "samples".${page ? '' : ' "width" is 1440 for a website section and 390 for a phone screen.'}`}`, (x) => wrongPlan(x, must, page, code, free), 2200);
  return planText(d, known, page, code, free);
}
