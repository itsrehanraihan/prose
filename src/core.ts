// The loop every agent shares: draft, read, build, check, then keep, fix or undo.
// It knows nothing about Figma or code. An agent brings its craft: how to read a draft, build it, judge it and take it back.
// At most one result is ever in place, and a failed one never replaces a better one.
import type { Message, Reply } from './models/openai.ts';

/** A draft that cannot be built. The problems go back to the model. */
export class Invalid extends Error { problems: string[]; constructor(problems: string[]) { super(problems.join('\n')); this.problems = problems; } }
export type Verdict = { pass: boolean; errors: number };
export type Round = { n: number; source: string; result: 'passed' | 'issues' | 'invalid' | 'failed'; problems: string[]; errors: number; seconds: number; mended?: boolean };
export type Craft<Draft, Built, Report extends Verdict> = {
  base: Message[]; again: string; // `again`: how to ask for a repaired draft
  ask: (messages: Message[], options: { temperature: number }) => Promise<Reply>;
  read: (source: string) => Draft; // throws Invalid
  build: (draft: Draft) => Promise<Built>;
  undo: (built: Built) => Promise<unknown>;
  judge: (draft: Draft, built: Built) => Report | Promise<Report>;
  describe: (report: Report) => { lines: string[]; hints: string[] };
  mend?: (source: string, report: Report) => string | undefined; // a repair that needs no model
};
export type Result<Built, Report> = { status: 'passed' | 'best-effort' | 'nothing'; reason: string; source: string; report?: Report; built?: Built; rounds: Round[]; undone: number; seconds: number; inputTokens: number; outputTokens: number };

// Two rounds with the same kinds of problem on the same parts count as no progress, even if a number moved.
const signature = (r: Round) => r.problems.map((p) => p.replace(/\d+(\.\d+)?/g, '#')).sort().join('|');

export async function work<D, B, R extends Verdict>(c: Craft<D, B, R>, o: { maxRounds?: number; onRound?: (r: Round) => void; signal?: AbortSignal } = {}): Promise<Result<B, R>> {
  const t0 = performance.now(), rounds: Round[] = [], total = { inputTokens: 0, outputTokens: 0 };
  let best: { draft: D; source: string; report: R } | undefined;
  let undone = 0, stuck = 0, feedback: Message[] = [], temperature = 0.2;
  const done = (status: Result<B, R>['status'], reason: string, built?: B): Result<B, R> => ({ status, reason, source: best?.source ?? '', report: best?.report, built, rounds, undone, ...total, seconds: (performance.now() - t0) / 1000 });

  for (let n = 1; n <= (o.maxRounds ?? 4) && !o.signal?.aborted; n++) {
    const t = performance.now(), round: Round = { n, source: '', result: 'failed', problems: [], errors: 0, seconds: 0 };
    let hints: string[] = [], built: { it: B } | undefined;
    try {
      const r = await c.ask([...c.base, ...feedback], { temperature });
      total.inputTokens += r.inputTokens; total.outputTokens += r.outputTokens; round.source = r.text;
    } catch (e) { round.problems = [String((e as Error).message ?? e)]; }

    if (round.source) {
      let draft: { it: D } | undefined;
      try { draft = { it: c.read(round.source) }; } catch (e) { if (!(e instanceof Invalid)) throw e; round.result = 'invalid'; round.problems = e.problems.slice(0, 8); }
      if (draft) {
        built = { it: await c.build(draft.it) };
        let report = await c.judge(draft.it, built.it);
        // A simple fault is repaired here in seconds. The mended draft is kept only when it has fewer problems.
        for (let k = 0; k < 3 && c.mend && !report.pass && !o.signal?.aborted; k++) {
          const source = c.mend(round.source, report); if (!source) break;
          let next: D; try { next = c.read(source); } catch { break; }
          await c.undo(built!.it); built = undefined;
          const b = await c.build(next), r = await c.judge(next, b); built = { it: b };
          if (r.errors >= report.errors) { await c.undo(b); built = { it: await c.build(draft.it) }; break; }
          draft = { it: next }; report = r; round.source = source; round.mended = true;
        }
        const d = c.describe(report);
        round.result = report.pass ? 'passed' : 'issues'; round.problems = d.lines; round.errors = report.errors; hints = d.hints;
        if (!best || report.errors < best.report.errors) best = { draft: draft.it, source: round.source, report };
      }
    }
    round.seconds = (performance.now() - t) / 1000; rounds.push(round);
    if (round.result === 'passed' && !o.signal?.aborted) { o.onRound?.(round); return done('passed', 'every check passed', built!.it); }
    if (built) { await c.undo(built.it); undone++; }
    o.onRound?.(round);

    // The stuck rule: the first repeat starts over with fresh wording, the second one stops and reports.
    if (rounds.slice(0, -1).some((r) => signature(r) === signature(round))) stuck++;
    if (stuck >= 2) break;
    const from = stuck ? best?.source ?? round.source : round.source; temperature = stuck ? 0.6 : 0.2;
    feedback = !from ? [] : [
      { role: 'assistant', content: from },
      { role: 'user', content: `${stuck ? 'The same problem came back. Change the structure of that part instead of its numbers.\n' : ''}${c.again}:\n${(stuck && best ? c.describe(best.report).lines : round.problems).join('\n')}${hints.length ? `\nHow: ${hints.join('. ')}.` : ''}` },
    ];
  }
  if (o.signal?.aborted) return done('nothing', 'stopped by you');
  const why = stuck >= 2 ? 'the same problem kept coming back' : `not solved in ${rounds.length} rounds`;
  if (!best) return done('nothing', why);
  return done('best-effort', why, await c.build(best.draft)); // the best attempt, clearly reported as unfinished
}
