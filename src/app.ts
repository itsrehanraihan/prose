// npm run app: a small window for Prose at http://127.0.0.1:3878. This computer only, one job at a time.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer, type Server, type IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { Figma, startBridge } from '../packs/figma/bridge.ts';
import { agents, team } from './agents.ts';
import { CHECKS, change as changeConfig, changed, configOf, original, reset } from './config.ts';
import { approved, planFor, questionsFor, wrongText, type Question } from './ask.ts';
import { loadedFor, optional } from './context.ts';
import { editsBetween, forGood, learn, lessonsFrom, measured, recall, store, taught, type Size } from './memory.ts';
import { plainFor, type Plain } from './plain.ts';
import { answerFor } from './answer.ts';
import { connections, foundText, type Found } from './apps.ts';
import { clone, create, open, pick, place as homeOfProjects, put, read, type Project } from './projects.ts';
import { install, nearby, nearbyFolder, remove, skills, turnOn } from './skills.ts';
import { localModel, switchTo } from './models/openai.ts';
import { PROVIDERS, checkModel, checked, forget, isLocal, publicChoice, saveChoice, savedChoice } from './models/provider.ts';
import { clearLog, rows as usageRows, summary as usageSummary } from './models/usage.ts';

const root = join(import.meta.dirname, '..');
/** What was checked, in words for the person. */
export function checksOf(kind: string, info: any): { name: string; ok: boolean }[] {
  const wrong = (l: unknown) => ((l ?? []) as unknown[]).map((x) => ({ name: String((x as any)?.name ?? x), ok: false }));
  if (kind === 'code') return [...[...String(info.report?.tested?.out ?? '').matchAll(/^ok \d+ - (.+?)(?: # (SKIP|TODO).*)?$/gm)].filter((m) => !m[2]).map((m) => ({ name: m[1], ok: true })), ...wrong(info.report?.lines)];
  if (kind === 'sites') return [...(info.tests?.passed ? [{ name: `${info.tests.passed} tests of the links, pictures and headings`, ok: true }] : []), ...wrong(info.tests?.failed), ...((info.seen ?? []) as any[]).map((x) => ({ name: `At ${x.width} px wide ${x.problems?.length ? x.problems[0] : 'everything fits'}`, ok: !x.problems?.length }))];
  if (kind === 'pages') return info.open?.length ? wrong(info.open) : info.frames ? [{ name: 'Space, contrast and text at three sizes', ok: true }] : [];
  return info.status === 'passed' ? [{ name: 'Space, contrast and text', ok: true }] : wrong(info.rounds?.at(-1)?.problems);
}
/** One message and what came of it. `parent` is the version it goes on from, so a session is a tree and nothing is ever lost. */
export type Turn = { id: number; parent?: number; agent: string; job: string; request: string; section?: number; lines: string[]; state: 'asking' | 'questions' | 'planning' | 'plan' | 'running' | 'stopping' | 'done' | 'open' | 'stopped' | 'failed'; started: number; ended?: number; result?: string;
  questions?: Question[]; answers?: string[]; plans?: string[]; approved?: number; learn?: string; mode?: string; found?: Found[]; plain?: (Plain | null)[]; text?: string; start?: string; put?: string[] }; // `learn`: words that may hold a lesson, looked at when the model is free. Also: every draft of the plan is kept, `approved` is the one that was built
/** `start` on a turn: the copy of the project's files it began with. `text`: an answer in words. `temp`: only in memory, gone when Prose closes. */
export type Session = { id: string; title: string; turns: Turn[]; project?: Project; temp?: boolean };
type Options = { port?: number; data?: string; start?: (args: string[]) => ChildProcess | Promise<ChildProcess>; explain?: typeof plainFor; brief?: { questionsFor: typeof questionsFor; planFor: typeof planFor; lessonsFrom?: typeof lessonsFrom }; layers?: (ids: string[]) => Promise<any[]>; reveal?: (dir: string) => void; pick?: (say: string) => Promise<string | undefined>; home?: string; answer?: typeof answerFor; decide?: Parameters<ReturnType<typeof connections>['lookUp']>[0]['ask']; free?: (signal: AbortSignal, waiting: () => void) => Promise<void>; status?: () => Promise<{ model: string; figma: string }> };

const soon = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('late')), ms).unref())]);
async function modelState(): Promise<'ready' | 'busy' | 'off'> {
  try {
    if (!isLocal(localModel.baseUrl)) return (await checkModel(localModel, 2500)).ok ? 'ready' : 'off'; // someone else's server: no /metrics, and the key goes along
    const base = new URL(localModel.baseUrl), m = await fetch(new URL('/metrics', base), { signal: AbortSignal.timeout(2000) }).then((r) => (r.ok ? r.text() : '')).catch(() => '');
    const lanes = m.match(/^splash_state_active_lanes (\d+)/m)?.[1];
    if (lanes !== undefined) return lanes === '0' ? 'ready' : 'busy';
    return (await fetch(`${localModel.baseUrl}/models`, { signal: AbortSignal.timeout(2000) })).ok ? 'ready' : 'off';
  } catch { return 'off'; }
}
async function figmaState(): Promise<string> {
  let f: Figma | undefined;
  try { f = await soon(Figma.connect(), 2000); return `ready: ${(await soon(f.call('ping'), 2500)).file}`; } catch (e) { return /not open/.test(String(e)) ? 'plugin closed' : /late/.test(String(e)) && f ? 'asleep' : 'off'; } finally { f?.close(); }
}
// Waits for the model when something else uses it, and keeps the Mac awake for the job.
const run = async (args: string[]) => {
  // Figma has one open page, so a design run started from a terminal must finish first.
  if (spawnSync('pgrep', ['-f', 'src/(cli|page-cli|photos-cli|code-cli|site-cli)\\.ts']).stdout.toString().trim()) throw new Error('Prose is already working on something outside this window. Try again when it is finished');
  return spawn(...((await modelState()) === 'busy' ? ['bench/when-idle.sh', ['caffeinate', '-di', process.execPath, ...args]] : ['caffeinate', ['-di', process.execPath, ...args]]) as [string, string[]], { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
};

const layersNow = async (ids: string[]) => { const f = await soon(Figma.connect(), 3000); try { return await Promise.all(ids.map((id) => soon(f.call('read', { id }), 60_000).catch((e) => { if (/was not found/.test(String(e))) return undefined; throw e; }))); } finally { f.close(); } };
// Questions and plans need the model alone, so they wait their turn like a design does.
const modelFree = async (signal: AbortSignal, waiting: () => void) => {
  for (let idle = 0, told = false; idle < 1; ) {
    signal.throwIfAborted(); const s = await modelState();
    if (s === 'off') throw new Error('The local model is off. Start it and send this again');
    if (s === 'ready') idle++; else { if (!told) waiting(); told = true; await new Promise((ok) => setTimeout(ok, 3000)); }
  }
};

/** The same tasks for designs and websites: what goes before the person's words. Programs have their own in Cod's config. */
const TASKS: Record<string, string> = { debug: 'Repair this fault in the version you have, and keep everything else as it is. The fault: ', refactor: 'Make this version simpler and calmer. Every fact, name, price and button stays. The wish: ' };

/** The page to open when a small program has one: index.html before others, and the shortest path first. */
const pageOf = (files: Record<string, string> = {}) => Object.keys(files).filter((f) => /^(?:[\w-]+\/)*[\w-]+\.html$/.test(f) && !/^tests?\//.test(f)).sort((a, b) => Number(/(^|\/)index\.html$/.test(b)) - Number(/(^|\/)index\.html$/.test(a)) || a.length - b.length)[0];

/** Opens on the wanted port, or on any free one when it is taken. */
export const listenOn = async (s: Server, wanted: number): Promise<number> => { const on = (p: number) => new Promise<number>((ok, no) => { s.once('error', no); s.listen(p, '127.0.0.1', () => { s.off('error', no); ok((s.address() as { port: number }).port); }); }); return on(wanted).catch((e) => { if (e.code !== 'EADDRINUSE') throw e; return on(0); }); };
export async function startApp({ port = 3878, sitesPort = port ? 3876 : 0, data = join(root, '.prose'), start = run, brief = { questionsFor, planFor, lessonsFrom }, free = modelFree, layers = layersNow, pick: choose = pick, home = homeOfProjects, answer = answerFor, explain = plainFor, decide, reveal = (dir) => void spawn('open', [dir], { stdio: 'ignore' }), status = async () => ({ model: await modelState(), figma: await figmaState() }) }: Options = {}) {
  let live: { session: Session; turn: Turn } | undefined, child: ChildProcess | undefined, thinking: AbortController | undefined, studying: AbortController | undefined, saying: AbortController | undefined, sitePort = 0;
  const minds = join(data, 'memory'), conf = join(data, 'config'), know = join(data, 'skills'), apps = connections(join(data, 'apps.json')), temp = new Map<string, Session>();
  const shelf = join(data, 'sessions'), waits = (t?: Turn) => t?.state === 'questions' || t?.state === 'plan', busy = () => !!live && !live.turn.ended && !waits(live.turn);
  const PICTURES: [string, string][] = [['Design', 'design-photos.png'], ['Design', 'design.png'], ['Desktop', 'desktop-photos.png'], ['Desktop', 'desktop.png'], ['Tablet', 'tablet-photos.png'], ['Tablet', 'tablet.png'], ['Phone', 'phone-photos.png'], ['Phone', 'phone.png']];
  const show = (kind: string, id: string) => {
    const dir = join(data, kind, id), read = (f: string) => { try { return JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { return undefined; } };
    const info = read(kind === 'pages' ? 'page.json' : 'receipt.json'); if (!info) return undefined;
    const pictures = PICTURES.filter(([n, f], i) => existsSync(join(dir, f)) && !PICTURES.slice(0, i).some(([m, g]) => m === n && existsSync(join(dir, g)))).map(([name, f]) => ({ name, url: `/work/${kind}/${id}/${f}` }));
    const passed = kind === 'pages' ? !!info.frames && !info.open?.length : info.status === 'passed';
    return { id: `${kind}/${id}`, kind, passed, checks: checksOf(kind, info), request: String(info.request), name: read('plan.json')?.name ?? read('look.json')?.name ?? info.name, sections: (read('plan.json')?.sections ?? []).map((x: any) => String(x.name)), pictures, ...(kind === 'sites' && { site: `http://127.0.0.1:${sitePort}/${id}/` }),
      ...(kind === 'code' && pageOf(info.files) && { site: `http://127.0.0.1:${sitePort}/code/${id}/${pageOf(info.files)}` }), ...(kind === 'code' && { files: Object.entries((info.files ?? {}) as Record<string, string>).map(([name, text]) => ({ name, text, changed: !!info.changed?.includes(name) })), tests: Number(info.report?.tested?.passed ?? 0), questions: ((info.questions ?? []) as { text: string; want: string; got: string }[]).map((x) => ({ text: x.text, test: x.want || 'The test is right', code: x.got || 'The code is right' })), note: [passed ? '' : String((info.report?.lines ?? [])[0] ?? ''), info.report?.alone ? 'Not compared with a second version, so look at the edges yourself' : '', ...((info.report?.aside ?? []) as string[]).map((x) => `Test set aside, please look: ${x}`)].filter(Boolean).join('\n') }) };
  };
  const file = (id: string) => join(shelf, `${id}.json`), stamp = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 23).replaceAll(':', '-').replace('.', '-');
  const unused = () => { let ms = Date.now(); while (existsSync(file(stamp(ms)))) ms++; return stamp(ms); }; // two sessions started at once keep their own files
  const keep = (x: Session) => { if (x.temp) { temp.set(x.id, x); return; } mkdirSync(shelf, { recursive: true }); writeFileSync(`${file(x.id)}.new`, JSON.stringify(x, null, 1)); renameSync(`${file(x.id)}.new`, file(x.id)); };
  const load = (id: unknown): Session | undefined => { if (live?.session.id === id) return live!.session; if (temp.has(String(id))) return temp.get(String(id)); if (typeof id !== 'string' || !/^[\dT-]+$/.test(id) || !existsSync(file(id))) return undefined; return JSON.parse(readFileSync(file(id), 'utf8')); };
  const all = () => readdirSync(shelf).filter((f) => /^[\dT-]+\.json$/.test(f)).sort().reverse().map((f) => load(f.slice(0, -5))!);
  const path = (x: Session, t: Turn) => { const o: Turn[] = []; for (let y: Turn | undefined = t; y; y = x.turns.find((k) => k.id === y!.parent)) o.unshift(y); return o; };
  /** True when the person gave an answer to this very question on the way to this version. Nobody is asked the same thing twice. */
  const answered = (x: Session, t: Turn, text: string) => path(x, t).some((y) => y.request.startsWith(`${text} My answer:`));
  /** A result as this session sees it: with the questions that were answered before marked, and said plainly when the answer did not help. */
  const seen = (x: Session, t: Turn) => {
    const w = t.result && t.ended ? show(...(t.result.split('/') as [string, string])) : undefined; if (!w || !('questions' in w) || !w.questions) return w;
    const questions = w.questions.map((q) => (answered(x, t, q.text) ? { ...q, answered: true } : q)), again = questions.filter((q) => 'answered' in q);
    return again.length ? { ...w, questions, note: [...again.map((q) => `You answered this, but Cod could not make it work: ${q.text}`), w.note].filter(Boolean).join('\n') } : w;
  };
  /** What the list of projects shows: the newest result, and what waits for the person. A question is answered once a version grows from it. */
  const card = (x: Session) => {
    const of = (t: Turn) => seen(x, t), known = new Set<string>(), t = x.turns.findLast((y) => y.result && y.ended), w = t && of(t), l = x.turns.at(-1), j = l && agents.find((a) => a.id === (t ?? l).agent)?.jobs.find((y) => y.id === (t ?? l).job);
    const open = (y: Turn) => { // the same question in two versions is one question, at the newest of them
      const l = ((of(y)?.questions ?? []) as { text: string; answered?: boolean }[]).filter((q) => !q.answered && !known.has(q.text)); for (const q of l) known.add(q.text);
      return l.length ? [{ turn: y.id, text: l.length === 1 ? y.plain?.find((q, i) => q && of(y)?.questions?.[i]?.text === l[0].text)?.ask ?? 'Cod has a question' : `Cod has ${l.length} questions` }] : [];
    };
    const needs = x.turns.toReversed().flatMap((y): { turn: number; text: string }[] => (y.state === 'questions' ? [{ turn: y.id, text: 'A few short questions before the plan' }] : y.state === 'plan' ? [{ turn: y.id, text: 'A plan waits for your yes' }] : y.agent === 'cod' && y.ended && !x.turns.some((k) => k.parent === y.id && (k.result || !k.ended)) ? open(y) : [])).reverse();
    return { project: x.project?.name, kind: j?.name ?? '', last: w ? (w.kind === 'sites' ? 'built' : w.passed ? (w.kind === 'code' ? 'tested' : 'designed') : 'some checks open') : l?.text ? 'answered' : l?.ended ? 'nothing kept' : 'new', picture: w?.pictures[0]?.url, code: w && 'site' in w ? undefined : w?.files?.find((f) => f.changed && !/^test\//.test(f.name))?.text.slice(0, 700), needs };
  };
  const title = (r: string) => (r.length > 60 ? `${r.slice(0, 58).replace(/\s+\S*$/, '')}...` : r);
  if (!existsSync(shelf)) { // the first time, earlier work becomes sessions
    mkdirSync(shelf, { recursive: true });
    const found = ['pages', 'runs'].flatMap((k) => (existsSync(join(data, k)) ? readdirSync(join(data, k)).map((id) => ({ k, id })) : [])).filter((x) => /^[\d-]+T[\d-]+$/.test(x.id)).sort((a, b) => b.id.localeCompare(a.id));
    for (const { x, w } of found.map((x) => ({ x, w: show(x.k, x.id) })).filter((y) => y.w?.pictures.length).slice(0, 8)) {
      const at = Date.parse(x.id.replace(/T(\d+)-(\d+)-(\d+).*/, 'T$1:$2:$3Z')) || 0;
      keep({ id: x.id, title: title(w!.name && x.k === 'pages' ? w!.name : w!.request), turns: [{ id: 1, agent: 'dez', job: x.k === 'pages' ? 'page' : 'design', request: w!.request, lines: [], state: w!.passed ? 'done' : 'open', started: at, ended: at, result: `${x.k}/${x.id}` }] });
    }
  }
  for (const x of all()) if (x.turns.some((t) => !t.ended && !waits(t))) { for (const t of x.turns) if (!t.ended && !waits(t)) { t.state = 'stopped'; t.ended = Date.now(); t.lines.push('Prose was closed while this ran'); } keep(x); }
  // A version that gave nothing cannot be continued, so its nearest ancestor with a result counts.
  const base = (x: Session, id?: number): Turn | undefined => { const t = x.turns.find((y) => y.id === id); return !t || t.result ? t : base(x, t.parent); };
  const end = (session: Session, turn: Turn, state: Turn['state'], line?: string) => { if (turn.ended) return; if (line) turn.lines.push(line); turn.state = state; turn.ended = Date.now(); child = undefined; keep(session); if (turn.learn && (state === 'done' || state === 'open')) void study(session, turn).catch(() => {}); if (state === 'done' || state === 'open') void sayPlainly(session, turn).catch(() => {}); };
  /** What Cod is not sure of is put into daily words before the person reads it. It waits for the model and gives way to the next job. */
  const sayPlainly = async (session: Session, turn: Turn) => {
    const w = seen(session, turn), open = ((w && 'questions' in w && w.questions) || []) as { text: string; test: string; code: string; answered?: boolean }[]; if (!open.some((q) => !q.answered)) return;
    const c = saying = new AbortController(); let l: (Plain | undefined)[] = [];
    try { await free(c.signal, () => {}); l = await explain({ request: path(session, turn)[0].request, questions: open, signal: c.signal }); } catch { /* the window has its own words for this */ }
    const x = load(session.id), t = x?.turns.find((y) => y.id === turn.id); if (!x || !t) return; t.plain = open.map((_, i) => l[i] ?? null); keep(x);
  };
  const shelfOf = join(data, 'projects.json'), made = new Map<string, Project>((existsSync(shelfOf) ? (JSON.parse(readFileSync(shelfOf, 'utf8')) as Project[]) : []).map((p) => [p.path, p])), begin = (t: Turn, words: string) => (t.start ? jobOf(t).change(words, join(data, t.start)) : jobOf(t).make(words));
  const jobOf = (t: Turn) => agents.find((x) => x.id === t.agent)!.jobs.find((x) => x.id === t.job)!;

  /** Looks for a lasting preference in a correction. New work goes first: then this one is skipped. */
  const study = async (session: Session, turn: Turn, edits?: string[], sure: { text: string; size?: Size }[] = []) => {
    const c = studying = new AbortController(), words = turn.learn, source = `${session.id}/${turn.id}`; turn.learn = undefined;
    const put = (l: { text: string; size?: Size }, state: 'on' | 'new') => learn(turn.agent, { ...l, from: edits ? 'your edit in Figma' : 'your words', state, source }, minds), known = sure.map((l) => put(l, 'new')).filter(Boolean).length;
    if (edits && !edits.length) return known; // the rest needs no judgement
    await free(c.signal, () => {});
    const found = await (brief.lessonsFrom ?? lessonsFrom)({ request: turn.request, words: edits ? undefined : words, edits, known: recall(turn.agent, minds).lessons.map((l) => l.text), signal: c.signal }); c.signal.throwIfAborted();
    const good = !edits && !!words && forGood(words); // "always" and "never" need no second question
    return known + found.map((text) => put({ text }, good ? 'on' : 'new')).filter(Boolean).length;
  };
  const build = async (session: Session, turn: Turn, args: () => string[]) => {
    studying?.abort(); saying?.abort(); live = { session, turn }; turn.state = 'running'; keep(session);
    try {
      const c = child = await start(args()); let rest = '';
      const take = (d: Buffer) => { const l = (rest + d).split('\n'); rest = l.pop()!; for (const x of l) { turn.lines.push(x); const r = x.match(/(?:Saved in|Receipt:) .*?(pages|runs|sites|code)\/([\d-]+T[\d-]+)/), w = r && show(r[1], r[2]); if (r && w && (w.pictures.length || w.files?.length)) turn.result = `${r[1]}/${r[2]}`; } if (turn.lines.length > 300) turn.lines.splice(0, turn.lines.length - 300); };
      c.stdout?.on('data', take); c.stderr?.on('data', take);
      c.on('error', (e) => end(session, turn, 'failed', e.message));
      c.on('close', (code) => { if (rest) take(Buffer.from('\n')); end(session, turn, (turn.state as string) === 'stopping' ? 'stopped' : code === 0 ? 'done' : code === 2 ? 'open' : 'failed'); });
      if ((turn.state as string) === 'stopping') halt();
    } catch (e) { end(session, turn, 'failed', String((e as Error).message ?? e)); }
  };
  const modeOf = (t: Turn) => team(conf).find((x) => x.id === t.agent)?.modes.find((m) => m.id === t.mode), filesIn = (dir: string): Record<string, string> => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => { const p = join(f.parentPath, f.name); return [relative(dir, p), readFileSync(p, 'utf8')]; }));
  /** The request as the agent reads it: the mode, the words, the names of the files, and what was looked up. */
  const ordered = (session: Session, t: Turn) => `${modeOf(t)?.before ?? ''}${t.request}${t.start ? `\n\nThis is for the project "${session.project?.name}", which has these files: ${Object.keys(filesIn(join(data, t.start, 'work'))).slice(0, 40).join(', ')}` : ''}${foundText(t.found)}`;
  /** Looks things up in the apps of this agent. When that fails the work goes on without it. */
  const look = async (session: Session, turn: Turn, signal: AbortSignal) => { try { turn.found = await apps.lookUp({ agent: turn.agent, request: `${modeOf(turn)?.before ?? ''}${turn.request}`, signal, ask: decide }); } catch (e) { if (signal.aborted) throw e; turn.lines.push(`Nothing was looked up: ${(e as Error).message}`); } if (turn.found?.length) { turn.lines.push(...turn.found.map((f) => `Asked ${f.app}: ${f.asked}${f.text ? '' : ' (no answer)'}`)); keep(session); } };
  /** A copy of the project's files that matter for this request. */
  const copyOf = (p: Project, request: string): string | undefined => {
    if (!existsSync(p.path)) throw new Error(`The folder ${p.path} is gone`); const r = read(p.path, request); if (!Object.keys(r.files).some((f) => /\.(m?js|html|css)$/.test(f))) { if (r.other.length) throw new Error(`Cod writes JavaScript, HTML and CSS for now, and this project is in ${r.other.slice(0, 2).join(' and ')}. You can still ask about it with Learn`); if (!Object.keys(r.files).length) return undefined; }
    const at = `start/${stamp()}`; for (const [f, text] of Object.entries(r.files)) { const to = join(data, at, 'work', f); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, text); } return at;
  };
  /** A question: an answer in words. */
  const reply = async (session: Session, turn: Turn, from?: Turn) => {
    const c = thinking = new AbortController(); studying?.abort(); saying?.abort(); live = { session, turn }; turn.state = 'running'; keep(session);
    try {
      await free(c.signal, () => { turn.lines.push('Waiting, something else uses the local model'); }); if (!session.temp) await look(session, turn, c.signal);
      const made = from?.result?.startsWith('code/') ? show('code', from.result.slice(5))?.files : undefined, files = made ? Object.fromEntries(made.map((f) => [f.name, f.text])) : turn.agent === 'cod' && session.project ? read(session.project.path, turn.request, 60_000, true).files : undefined, before: { request: string; text: string }[] = [];
      for (let t = session.turns.find((x) => x.id === turn.parent); t; t = session.turns.find((x) => x.id === t!.parent)) if (t.text) before.unshift({ request: t.request, text: t.text });
      const text = await answer({ agent: turn.agent, request: turn.request, files, found: foundText(turn.found), before, memory: session.temp ? '' : taught(turn.agent, minds), signal: c.signal }); c.signal.throwIfAborted(); turn.text = text; end(session, turn, 'done');
    } catch (e) { end(session, turn, c.signal.aborted ? 'stopped' : 'failed', c.signal.aborted ? undefined : String((e as Error).message ?? e)); }
  };
  /** Questions first, then a plan. Nothing is built here. A failed change to a plan leaves the plan as it was. */
  const think = async (session: Session, turn: Turn, step: 'asking' | 'planning', note?: string) => {
    const c = thinking = new AbortController(), before = turn.plans?.at(-1); studying?.abort(); saying?.abort(); live = { session, turn }; turn.state = step; keep(session);
    const o = { agent: turn.agent, job: turn.job, config: configOf(turn.agent, conf), request: ordered(session, turn), memory: taught(turn.agent, minds), signal: c.signal, onTry: (what: string, n: number, p: string[], s: number) => { turn.lines.push(`${what} ${n}: ${p.length ? p.join(' ; ') : 'ok'}, ${s.toFixed(0)} s`); } };
    try {
      await free(c.signal, () => { turn.lines.push('Waiting, something else uses the local model'); });
      if (step === 'asking') { await look(session, turn, c.signal); o.request = ordered(session, turn); turn.questions = await brief.questionsFor(o); c.signal.throwIfAborted(); if (turn.questions.length) { turn.state = 'questions'; return keep(session); } turn.state = 'planning'; }
      const text = await brief.planFor({ ...o, questions: turn.questions, answers: turn.answers, before, note }); c.signal.throwIfAborted();
      turn.plans = [...(turn.plans ?? []), text]; turn.state = 'plan'; keep(session);
    } catch (e) {
      if (c.signal.aborted) return end(session, turn, 'stopped');
      if (before) { turn.lines.push(`The plan was not changed: ${(e as Error).message}`); turn.state = 'plan'; return keep(session); }
      end(session, turn, 'failed', String((e as Error).message ?? e));
    }
  };

  const body = async (req: IncomingMessage) => { let s = ''; for await (const c of req) { s += c; if (s.length > 20_000) throw new Error('too long'); } return JSON.parse(s || '{}'); };
  const server = createServer(async (req, res) => {
    const send = (code: number, v: unknown, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src http://127.0.0.1:${sitePort}; frame-ancestors 'none'` }); res.end(Buffer.isBuffer(v) || type !== 'application/json' ? (v as string) : JSON.stringify(v)); };
    try {
      const own = [`127.0.0.1:${actual}`, `localhost:${actual}`], path = new URL(req.url ?? '/', 'http://x').pathname;
      // Other websites in the browser must not be able to start jobs or read results here.
      if (!own.includes(req.headers.host ?? '')) return send(403, { error: 'Only this computer' });
      if (req.method === 'POST' && (!own.map((h) => `http://${h}`).includes(req.headers.origin ?? '') || !String(req.headers['content-type']).startsWith('application/json'))) return send(403, { error: 'Only the Prose window' });
      if (req.method === 'GET' && path === '/') return send(200, readFileSync(join(root, 'app/index.html')), 'text/html; charset=utf-8');
      if (req.method === 'GET' && path === '/api/agents') return send(200, { model: localModel.model, agents: team(conf) });
      if (req.method === 'GET' && path === '/api/model') return send(200, { providers: PROVIDERS, current: publicChoice(localModel), saved: !!savedChoice() });
      if (req.method === 'POST' && path === '/api/model') { // the person's own server or API key; the key is never sent back
        const b = await body(req); if (busy()) return send(409, { error: 'Wait until the job is done, then change the model' });
        if (b.do === 'reset') { forget(); switchTo({ baseUrl: 'http://127.0.0.1:8080/v1', model: process.env.PROSE_MODEL ?? 'claude-qwen4-local' }); return send(200, { current: publicChoice(localModel), saved: false }); }
        let c; try { c = checked(b, savedChoice()); } catch (e: any) { return send(400, { error: e.message }); }
        const r = await checkModel(c); if (!r.ok) return send(400, { error: r.message });
        if (b.do === 'list') return send(200, { models: r.models });
        if (r.models.length && !r.models.includes(c.model)) return send(400, { error: `This provider has no model called "${c.model}". Press "Find models" to see its names` });
        saveChoice(c); switchTo(c); return send(200, { current: publicChoice(localModel), saved: true, models: r.models });
      }
      if (req.method === 'GET' && path === '/api/usage') { const all = usageRows(), day = Date.now() - 86_400_000, log = new URL(req.url!, 'http://x').searchParams.get('log') === '1'; return send(200, { day: usageSummary(all, day), all: usageSummary(all), logging: publicChoice(localModel).logging, ...(log ? { log: all.slice(-100).reverse() } : {}) }); }
      if (req.method === 'POST' && path === '/api/usage') { const b = await body(req); if (b.do === 'clear') { clearLog(); return send(200, { day: [], all: [] }); } if (b.do === 'logging') { const c = savedChoice() ?? { provider: 'local', baseUrl: localModel.baseUrl, model: localModel.model }; saveChoice({ ...c, logging: !!b.on }); localModel.logging = !!b.on; return send(200, { logging: !!b.on }); } return send(400, { error: 'Unknown' }); }
      if (req.method === 'GET' && path === '/api/status') { const where = isLocal(localModel.baseUrl) ? '' : (PROVIDERS.find((x) => x.id === localModel.provider)?.name ?? 'Another provider'); return send(200, { ...(busy() ? { model: 'working', figma: 'working' } : await status()), where }); }
      if (req.method === 'GET' && path === '/api/sessions') return send(200, all().map((x) => ({ id: x.id, title: x.title, versions: x.turns.length, working: busy() && live!.session.id === x.id, waiting: x.turns.some(waits), ...card(x) })));
      if (req.method === 'GET' && path === '/api/session') { const x = load(new URL(req.url!, 'http://x').searchParams.get('id')); return x ? send(200, { ...x, busy: busy(), turns: x.turns.map((t) => ({ ...t, show: seen(x, t) })) }) : send(404, { error: 'This session is gone' }); }
      const pic = path.match(/^\/work\/(pages|runs|sites)\/([\dT-]+)\/([a-z-]+\.png)$/);
      if (req.method === 'GET' && pic && existsSync(join(data, pic[1], pic[2], pic[3]))) return send(200, readFileSync(join(data, pic[1], pic[2], pic[3])), 'image/png');
      if (req.method === 'POST' && path === '/api/send') {
        const b = await body(req), a = team(conf).find((x) => x.id === b.agent), request = String(b.request ?? '').trim();
        if (!a?.ready) return send(400, { error: `${a?.name ?? 'This agent'} cannot work yet` });
        const right = b.right === 'test' || b.right === 'code' ? (b.right as string) : undefined, question = Number(b.question ?? 1);
        if (request.length < 4) return send(400, { error: 'Say a little more about what you want' });
        const mode = a.modes.find((m) => m.id === b.mode), old = b.session === undefined ? undefined : load(b.session);
        if (b.session !== undefined && !old) return send(404, { error: 'This session is gone' });
        const project: Project | undefined = old ? old.project : b.project ? open(String(b.project)) : undefined; if (project && !old) { const same = all().find((x) => x.project?.path === project.path)?.project ?? made.get(project.path); if (same) Object.assign(project, same); }
        const parent = old?.turns.some((t) => t.id === b.parent) ? (b.parent as number) : undefined, fresh = () => ({ id: unused(), title: title(request), turns: [], project, ...(b.temp && { temp: true }) }) as Session, number = Math.max(0, ...(old?.turns ?? []).map((t) => t.id)) + 1;
        if (b.job === 'ask' || (!b.job && mode?.job === 'ask')) { if (busy()) return send(409, { error: 'One job at a time. Wait for this one or stop it' }); const session = old ?? fresh(), turn: Turn = { id: number, parent, agent: a.id, job: 'ask', request, lines: [], state: 'running', started: Date.now() }; session.turns.push(turn); void reply(session, turn, old && base(old, parent)); return send(200, { session: session.id, turn: turn.id }); }
        if (b.temp || old?.temp) return send(400, { error: 'A temporary chat only answers questions' });
        const from = old && base(old, b.parent), next = a.jobs.find((x) => x.id === b.job && x.from && from?.result?.startsWith(`${x.from.kind}/`)), j = next ?? a.jobs.find((x) => x.id === (from?.job ?? b.job) && (from || !x.from)), dir = from?.result && join(data, from.result);
        if (!j) return send(400, { error: 'Pick what to make' });
        const sections = dir ? show(...(from!.result!.split('/') as [string, string]))?.sections ?? [] : [], section = j.copy && dir && !next ? Number(b.section) : undefined;
        if (dir && !existsSync(dir)) return send(400, { error: 'The files of that version are gone' });
        if (section !== undefined && !(Number.isInteger(section) && section >= 1 && section <= sections.length)) return send(400, { error: 'Pick the section to change' });
        if (right && !(from?.result?.startsWith('code/') && show('code', from.result.slice(5))?.questions?.[question - 1])) return send(409, { error: 'This question is answered already. Reload the window' });
        if (busy()) return send(409, { error: 'One job at a time. Wait for this one or stop it' });
        const start = !dir && project && a.id === 'cod' ? copyOf(project, `${mode?.before ?? ''}${request}`) : undefined; if (!dir && mode?.direct && !start && !/[;{}<>]|=>/.test(request)) return send(400, { error: `Open the folder with the code first, or paste the code. ${mode.name} works on code that is there` });
        const session: Session = old ?? fresh();
        const turn: Turn = { id: number, parent, agent: a.id, job: j.id, mode: mode?.id, start, request, section, lines: [], state: 'asking', started: Date.now(), learn: dir && !next && !right ? request : undefined };
        session.turns.push(turn);
        if (!dir && mode?.direct) await build(session, turn, () => begin(turn, ordered(session, turn)));
        else if (!dir) void think(session, turn, 'asking'); // something new: ask and plan first
        else await build(session, turn, () => { // a change to a version says what it wants already
          if (next) return next.make(dir); // the design is approved already
          if (right) return ['src/code-cli.ts', '--in', dir, '--question', String(question), '--right', right]; // an answer to Cod's question
          let place = dir;
          if (j.copy) { // the earlier version stays as it was
            place = join(data, 'pages', stamp().slice(0, 19)); mkdirSync(place, { recursive: true });
            for (const f of readdirSync(dir, { withFileTypes: true })) if (f.isFile() && !/^(desktop|tablet|phone)(-photos)?\.png$/.test(f.name)) copyFileSync(join(dir, f.name), join(place, f.name));
          }
          return j.change(`${mode && mode.job === j.id && mode.direct ? mode.before ?? '' : j.id !== 'program' && !next ? TASKS[b.mode] ?? '' : ''}${request}`, place, section);
        });
        return send(200, { session: session.id, turn: turn.id });
      }
      // What the person says to a question or a plan: answers, a note for the plan, their own edit, or yes.
      const step = path.match(/^\/api\/(answer|note|edit|approve|drop)$/)?.[1];
      if (req.method === 'POST' && step) {
        const b = await body(req), session = load(b.session), turn = session?.turns.find((t) => t.id === b.turn), text = String(b.text ?? '').replaceAll('\r\n', '\n').trim();
        if (!session || !turn || !waits(turn)) return send(409, { error: 'This step is over. Reload the window' });
        if (step === 'drop') { end(session, turn, 'stopped'); return send(200, { ok: true }); }
        if ((step === 'answer') !== (turn.state === 'questions')) return send(409, { error: turn.state === 'plan' ? 'There is a plan already. Say what to change in it' : 'Answer the questions first, or skip them' });
        if (step === 'answer' || step === 'note') {
          if (step === 'note' && text.length < 4) return send(400, { error: 'Say what to change in the plan' });
          if (busy()) return send(409, { error: 'One job at a time. Wait for this one or stop it' });
          if (step === 'answer') turn.answers = turn.questions!.map((_, i) => String(b.answers?.[i] ?? '').trim().slice(0, 500));
          if (step === 'note' && forGood(text)) turn.learn = text;
          void think(session, turn, 'planning', step === 'note' ? text : undefined);
          return send(200, { ok: true });
        }
        const wrong = text.length > 6000 ? 'The plan is too long' : wrongText(text, turn.job === 'page'); if (wrong) return send(400, { error: wrong });
        if (step === 'approve' && busy()) return send(409, { error: 'One job at a time. Wait for this one or stop it' });
        if (text !== turn.plans!.at(-1)) turn.plans!.push(text);
        if (step === 'edit') { keep(session); return send(200, { ok: true }); }
        turn.approved = turn.plans!.length - 1; await build(session, turn, () => begin(turn, approved(text, turn.job === 'program')));
        return send(200, { ok: true });
      }
      if (req.method === 'GET' && path === '/api/memory') { const id = new URL(req.url!, 'http://x').searchParams.get('agent') ?? ''; if (!team(conf).find((x) => x.id === id)?.ready) return send(200, { lessons: [], loaded: [], room: 0 }); return send(200, { lessons: recall(id, minds).lessons, loaded: loadedFor(id, minds), room: 65536 }); }
      if (req.method === 'POST' && (path === '/api/lesson' || path === '/api/load')) {
        const b = await body(req); if (!agents.find((x) => x.id === b.agent)?.ready) return send(400, { error: 'This agent has no memory yet' });
        const m = recall(b.agent, minds);
        if (path === '/api/load') { if (!optional.includes(b.file)) return send(400, { error: 'This is always loaded' }); m.off = b.on ? m.off.filter((f) => f !== b.file) : [...new Set([...m.off, b.file])]; store(b.agent, m, minds); return send(200, { ok: true }); }
        if (b.do === 'add') return learn(b.agent, { text: String(b.text ?? ''), from: 'written by you', state: 'on' }, minds) ? send(200, { ok: true }) : send(400, { error: 'This lesson is too short, or it is there already' });
        const l = m.lessons.find((x) => x.id === b.id); if (!l) return send(404, { error: 'This lesson is gone' });
        if (b.do === 'delete') m.lessons = m.lessons.filter((x) => x !== l); else if (b.do === 'on' || b.do === 'off') l.state = b.do; else return send(400, { error: 'Unknown step' });
        store(b.agent, m, minds); return send(200, { ok: true });
      }
      if (req.method === 'POST' && path === '/api/edits') { // what was changed by hand in Figma since Prose built it
        const b = await body(req), session = load(b.session), turn = session?.turns.find((t) => t.id === b.turn); if (!session || !turn?.result || !turn.ended) return send(404, { error: 'This version has no design' });
        if (busy()) return send(409, { error: 'One job at a time. Wait for this one or stop it' });
        const f = join(data, turn.result, 'state.json'); if (!existsSync(f)) return send(400, { error: 'This design was made before Prose could compare edits' });
        const was = Object.values(JSON.parse(readFileSync(f, 'utf8'))) as any[], now = await layers(was.map((x) => x.id)); if (now.every((x) => !x)) return send(400, { error: 'This design is not in the open Figma file' });
        const edits = [...new Set(was.flatMap((x, i) => (now[i] ? editsBetween(x, now[i]) : [])))].slice(0, 20);
        return send(200, { edits, lessons: edits.length ? await study(session, turn, edits.filter((e) => /now says|was (added|removed|moved)|bold/.test(e)), was.flatMap((x, i) => (now[i] ? measured(x, now[i]) : []))) : 0 });
      }
      if (req.method === 'GET' && path === '/oauth') { // an app sends the person back here after signing in
        const page = (say: string) => send(200, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Prose</title><body style="font:16px/1.5 system-ui;margin:20vh auto;max-width:420px;padding:0 24px;background:#EEEDE9;color:#1B1C1A"><p>${say.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</p></body></html>`, 'text/html; charset=utf-8');
        try { return page(`${await apps.back(new URL(req.url!, 'http://x').searchParams)} is connected. You can close this page and go back to Prose.`); } catch (e) { return page((e as Error).message); }
      }
      if (path === '/api/config') { // every agent has one, and the person may change all of it
        const b = req.method === 'POST' ? await body(req) : { agent: new URL(req.url!, 'http://x').searchParams.get('agent') }, a = agents.find((x) => x.id === b.agent); if (!a) return send(400, { error: 'No such agent' });
        if (req.method === 'POST') { try { if (b.do === 'reset') reset(a.id, conf); else changeConfig(a.id, b.config ?? {}, conf); } catch (e) { return send(400, { error: (e as Error).message }); } }
        const now = team(conf).find((x) => x.id === a.id)!; return send(200, { agent: a.id, config: now.mistake ? original(a.id) : configOf(a.id, conf), changed: now.mistake ? [] : changed(a.id, conf), mistake: now.mistake, checks: CHECKS[a.id] ?? [], jobs: a.jobs.filter((j) => original(a.id).modes.some((m) => m.job === j.id)).map((j) => ({ id: j.id, name: j.name })), file: join(conf, `${a.id}.json`) });
      }
      if (req.method === 'GET' && path === '/api/setup') { const seen = new Map<string, Project>(); for (const p of [...[...made.values()].reverse(), ...all().flatMap((x) => (x.project ? [x.project] : []))]) if (!seen.has(p.path) && existsSync(p.path)) seen.set(p.path, p); return send(200, { skills: skills(know), nearby: nearby(know), apps: apps.list(), projects: [...seen.values()].slice(0, 8) }); }
      if (req.method === 'POST' && path === '/api/project') {
        const b = await body(req); let p: Project | undefined;
        if (b.do === 'new') p = create(String(b.name ?? ''), home); else if (b.do === 'github') p = await clone(String(b.name ?? ''), home); else { const at = await choose('Choose the folder of your project'); p = at ? open(at) : undefined; }
        if (!p) return send(200, {}); p = open(p.path) && { ...p, path: open(p.path).path }; made.delete(p.path); made.set(p.path, p); writeFileSync(shelfOf, JSON.stringify([...made.values()].slice(-30), null, 1)); const r = read(p.path, ''); return send(200, { project: p, files: Object.keys(r.files).length + r.left, other: r.other });
      }
      if (req.method === 'POST' && (path === '/api/skill' || path === '/api/app')) {
        const b = await body(req), id = String(b.id ?? ''); if (!agents.find((x) => x.id === b.agent)?.ready) return send(400, { error: 'This agent cannot work yet' });
        if (path === '/api/app') { if (b.do === 'connect') { const r = await apps.connect({ id: id || undefined, url: b.url, agent: b.agent, back: `http://127.0.0.1:${actual}/oauth` }); if (r.go) reveal(r.go); return send(200, { signIn: !!r.go }); } if (b.do === 'remove') apps.remove(id); else apps.set(id, b.agent, b.do === 'on'); return send(200, { ok: true }); }
        if (b.do === 'delete') remove(id, know); else if (b.do === 'on' || b.do === 'off') turnOn(id, b.agent, b.do === 'on', know);
        else { let from: string | undefined; if (b.do === 'nearby') from = nearbyFolder(id); else if (b.do === 'github') { const at = mkdtempSync(join(tmpdir(), 'prose-skill-')); try { return send(200, { added: install((await clone(String(b.name ?? ''), at)).path, know) }); } finally { rmSync(at, { recursive: true, force: true }); } } else from = await choose('Choose the folder of a skill'); if (!from) return send(200, {}); const added = install(from, know); if (added.length === 1) turnOn(added[0], b.agent, true, know); return send(200, { added }); }
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && path === '/api/put') { // Cod's files go into the project, only by this button
        const b = await body(req), x = load(b.session), t = x?.turns.find((y) => y.id === b.turn); if (!x?.project || !t?.result?.startsWith('code/') || !t.ended) return send(404, { error: 'There is nothing to put into a folder' });
        let root: Turn | undefined = t; while (root && !root.start && root.parent !== undefined) root = x.turns.find((y) => y.id === root!.parent);
        const files = (y: Turn) => Object.fromEntries((show('code', y.result!.slice(5))?.files ?? []).map((f) => [f.name, f.text])); t.put = put(x.project.path, root?.start ? filesIn(join(data, root.start, 'work')) : {}, files(t), x.turns.filter((y) => y.result?.startsWith('code/')).map(files)); keep(x); return send(200, { files: t.put });
      }
      if (req.method === 'POST' && path === '/api/folder') { // shows a finished website or program in the Finder
        const b = await body(req), t = load(b.session)?.turns.find((y) => y.id === b.turn), dir = t?.ended && /^(sites|code)\/[\dT-]+$/.test(t.result ?? '') ? join(data, t.result!, t.result!.startsWith('sites') ? 'site' : 'work') : '';
        if (!dir || !existsSync(dir)) return send(404, { error: 'There is no folder for this version' }); reveal(dir); return send(200, { ok: true });
      }
      if (req.method === 'POST' && path === '/api/stop') { if (busy()) { if (['asking', 'planning'].includes(live!.turn.state) || live!.turn.job === 'ask') thinking?.abort(); else halt(); live!.turn.state = 'stopping'; } return send(200, { ok: true }); }
      send(404, { error: 'Not here' });
    } catch (e) { send(400, { error: String((e as Error).message ?? e) }); }
  });
  // The job runs in its own group, so stopping reaches the design run itself and lets it undo unfinished work.
  const halt = () => { if (child?.pid) try { process.kill(-child.pid, 'SIGINT'); } catch { child.kill('SIGINT'); } };
  let actual = port;
  await new Promise<void>((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  actual = (server.address() as any).port;
  // Finished websites open at an address of their own, so their code cannot reach this window.
  const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mjs': 'text/javascript', '.json': 'application/json', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  // A page the model wrote may use its own files and nothing else: it cannot send anything out, and only this window may show it inside.
  const shut = `default-src 'self' 'unsafe-inline' data: blob:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'; frame-ancestors http://127.0.0.1:${actual} http://localhost:${actual}`;
  const sites = createServer((q, r) => { const m = new URL(q.url ?? '/', 'http://x').pathname.match(/^\/(code\/)?([\d-]+T[\d-]+)\/((?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.[a-z\d]+)?$/), f = m && join(data, m[1] ? 'code' : 'sites', m[2], m[1] ? 'work' : 'site', m[3] ?? 'index.html'); if (q.headers.host !== `127.0.0.1:${sitePort}` || !f || !TYPES[extname(f)] || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[extname(f)], 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...(m[1] && { 'content-security-policy': shut }) }).end(readFileSync(f)); });
  sitePort = await listenOn(sites, sitesPort); // always the same address, because what a page saves in the browser belongs to it
  return { port: actual, close: () => { thinking?.abort(); studying?.abort(); saying?.abort(); halt(); server.close(); server.closeAllConnections(); sites.close(); sites.closeAllConnections(); } };
}

if (import.meta.main) {
  const bridge = await startBridge().catch((e) => { if (e.code !== 'EADDRINUSE') throw e; return undefined; }); // somebody already runs it
  const app = await startApp().catch((e) => { console.error(e.code === 'EADDRINUSE' ? 'Prose is already open at http://127.0.0.1:3878' : e.message); process.exit(1); });
  console.log(`Prose is open at http://127.0.0.1:${app.port}${bridge ? '' : ' (using the Figma link that already runs)'}`);
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => { app.close(); bridge?.close(); process.exit(0); });
}
