// The craft of Dez: how the shared loop in core.ts reads, builds, checks and undoes a design in Figma.
import { Invalid, work, type Round } from './core.ts';
import { check, type Expect, type Issue, type Report, type State } from '../packs/figma/checks.ts';
import { defaultFormat, formats, type Format } from '../packs/figma/formats.ts';
import { LayoutError, wordsOf as words, type Layout } from '../packs/figma/layout.ts';
import type { Style } from '../packs/figma/style.ts';
import { mend } from './mend.ts';
import { chat, withPictures, type Message, type Reply } from './models/openai.ts';
import { expectFrom, lostTexts } from './request.ts';

export type Tools = { call(cmd: string, args?: object): Promise<any> };
export type { Round } from './core.ts';
export type Outcome = {
  status: 'passed' | 'best-effort' | 'nothing'; reason: string; rootId?: string; tx?: string; source: string; report?: Report;
  rounds: Round[]; undone: number; seconds: number; inputTokens: number; outputTokens: number;
};
export type Options = {
  request: string; figma: Tools; start?: string; expect?: Expect; format?: Format; maxRounds?: number;
  style?: Style; taste?: string; rules?: (layout: Layout) => string[]; // a design style, written taste that goes before the format guide, and extra checks for it
  guide?: string; // words after the format guide, for a design that is not a website
  pictures?: string[]; inspect?: (state: State) => string[]; // what the design looks like now, and extra checks on what Figma really built
  ask?: (messages: Message[], options: { temperature: number }) => Promise<Reply>; onRound?: (r: Round) => void; signal?: AbortSignal;
};

const HINTS: Record<string, string> = {
  overflow: 'Use w=fill, a smaller gap, shorter items or fewer items in the row',
  contrast: 'Use color=text on light fills and color=onPrimary on fill=primary. An image without a fill is light: put fill=primary on the image line when words lie on it',
  table: 'Give every row of the table, also the header, the same pad, the same number of texts and the same w on each text. Put an extra word such as lowest in the first text, for example "Gull, lowest"',
  floating: 'Use align=start on that col, or make it a row with fixed widths: number w=60, name w=200, text w=fill, price w=100',
  'small-photos': 'Show two or three of them large, at least 400 wide and 280 high, or make a grid of cards with the photo on top at w=fill h=280',
  frames: 'Put exactly that many cols directly under the first line, each with the asked w and h',
  empty: 'Use justify=between, or give a picture, drawing or part h=fill, or make the main words larger',
  edge: 'Set pad on the first line, or on the part that holds it',
  'hidden-image': 'If the words belong on the photo, remove the colored part around it and indent the words under the image line itself, so the image holds them. If not, give the image another fill',
  faint: 'Use a color token that is lighter on dark and darker on light',
  tight: 'Set pad=8 or more on that colored part',
  columns: 'Use align=start on the row that holds the columns',
  spacing: 'gap= on a col sets the space between its items, pad= sets the space inside it. Change only the col or row that holds the two parts named',
  'on-photo': 'Use color=onPrimary for all words on a photo',
  hierarchy: 'Use style=title above and style=heading inside',
  'missing-text': 'Add it exactly as written',
  width: 'Set w on the first line',
  touching: 'Give the longer text w=fill so it wraps, and the row gap=12',
};
const describe = (issues: Issue[]) => {
  const errors = issues.filter((i) => i.level === 'error');
  const lines = errors.slice(0, 8).map((i) => `${i.layer === '-' ? '' : `"${i.layer}" `}${i.message}`);
  const hints = [...new Set(errors.map((i) => HINTS[i.check]).filter(Boolean))];
  return { lines, hints };
};
type Built = { tx: string; rootId: string; state: State };
export async function runLoop(o: Options): Promise<Outcome> {
  const format = formats[o.format ?? defaultFormat], read = (source: string) => format.read(source, o.style), guide = (o.taste ? `${o.taste}\n\n` : '') + format.guide(o.style) + (o.guide ?? '');
  const expect = { ...expectFrom(o.request, !!o.start), ...o.expect };
  const before = o.start ? words(read(o.start).root) : [];
  const task = o.start ? `Current layout:\n${o.start}\n\nChange request: ${o.request}\nOutput the full new layout.` : o.request;
  const r = await work<Layout, Built, Report>({
    base: [{ role: 'system', content: guide }, { role: 'user', content: withPictures(task, o.pictures ?? []) }],
    again: 'Fix these problems and output the full layout again',
    ask: o.ask ?? ((m, opt) => chat(m, opt)),
    read: (source) => { try { return read(source); } catch (e) { throw e instanceof LayoutError ? new Invalid(e.problems.map((p) => `line ${p.line}: ${p.message}`)) : e; } },
    build: (layout) => o.figma.call('build', { layout }),
    undo: (b) => o.figma.call('undo', { tx: b.tx }),
    judge: (layout, { state }) => {
      const lost = lostTexts(before, words(layout.root), o.request);
      return check(state, { onPhoto: [layout.style.colors.text, layout.style.colors.onPrimary].filter(Boolean), ...expect, failedActions: [...(lost.length ? [`these words disappeared: ${lost.map((x) => `"${x}"`).join(', ')}. Keep everything that was not asked to change`] : []), ...(o.rules?.(layout) ?? []), ...(o.inspect?.(state) ?? [])] });
    },
    describe: (report) => describe(report.issues), mend: (source, report) => mend(source, report.issues),
  }, o);
  const { built, ...rest } = r;
  return { ...rest, rootId: built?.rootId, tx: built?.tx };
}
