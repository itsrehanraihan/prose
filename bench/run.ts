// Runs benchmark tasks in the open Figma file and checks each result.
//   node bench/run.ts --tool prose|lines|html|opencode|official [--tasks card,messages] [--repeat 1]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Figma } from '../packs/figma/bridge.ts';
import { check } from '../packs/figma/checks.ts';
import { compile } from '../packs/figma/layout.ts';
import { runLoop } from '../src/loop.ts';
import { localModel } from '../src/models/openai.ts';
import { runAgent, runOfficial } from './adapters/agents.ts';
import { draft, flag, pickTasks, resultsDir, type Task } from './common.ts';

const tool = flag('tool', 'prose'), repeat = Number(flag('repeat', '1')), first = Number(flag('first', '1')), limit = Number(flag('limit', '900')) * 1000;
if (!['prose', 'lines', 'html', 'opencode', 'official'].includes(tool)) throw new Error('--tool must be prose, lines, html, opencode or official');
// Two runs at once would share the model and clear each other's designs.
const lock = join(resultsDir, 'running.pid');
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
if (existsSync(lock) && alive(Number(readFileSync(lock, 'utf8')))) throw new Error('Another benchmark is running. Wait for it to finish.');
writeFileSync(lock, String(process.pid));
process.on('exit', () => rmSync(lock, { force: true }));
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(1));
const figma = await Figma.connect();
const lost = (e: unknown) => /plugin (is not open|was closed)/.test(String(e));
async function waitForPlugin(minutes = 20) {
  console.log(`Paused: open the Prose plugin on the Prose Bench page. Waiting up to ${minutes} minutes.`);
  for (let i = 0; i < minutes * 30; i++) {
    try {
      const now = await figma.call('ping');
      if (now.fileKey === where.fileKey && now.page === where.page) return console.log('Plugin is back.');
    } catch (e) { if (!lost(e)) throw e; }
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  throw new Error('The Prose plugin did not come back');
}
if (flag('page')) await figma.call('page', { name: flag('page') }); // a page of its own, for example "Prose Bench 8"
const where = await figma.call('ping');
if (!where.page.startsWith('Prose Bench')) throw new Error(`Open a page named "Prose Bench" first. The open page is "${where.page}".`);
// Steps made before this run belong to earlier designs. They are never undone here.
if (where.layers) throw new Error(`The page "${where.page}" must be empty. It has ${where.layers} layers.`);

const empty = await figma.call('mark'); // the page as it was before any task
const dir = join(resultsDir, `${flag('set') ? `${flag('set')}-` : ''}figma-${tool}-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}`);
mkdirSync(dir, { recursive: true });
const rows: object[] = [];

async function one(task: Task, i: number) {
  const failedActions: string[] = [];
  let rootId = '', seconds = 0, tokens: number | undefined, attempts: number | undefined;
  const start = task.start ? await figma.call('build', { layout: compile(task.start) }) : null;
  if (tool === 'prose') { // the real loop. It sees only the request; the task's own list is used for the final check below
    const r = await runLoop({ request: task.prompt, start: task.start, figma });
    writeFileSync(join(dir, `${task.id}-${i}.txt`), r.source);
    writeFileSync(join(dir, `${task.id}-${i}.json`), JSON.stringify(r, null, 1));
    seconds = r.seconds; tokens = r.inputTokens + r.outputTokens; attempts = r.rounds.length;
    if (r.rootId) rootId = r.rootId; else failedActions.push(r.reason);
  } else if (tool === 'lines' || tool === 'html') { // first draft only, to compare writing formats
    const d = await draft(task, tool);
    writeFileSync(join(dir, `${task.id}-${i}.${tool === 'html' ? 'html' : 'txt'}`), d.source);
    seconds = d.seconds; tokens = d.inputTokens + d.outputTokens; attempts = d.attempts;
    if (d.layout) {
      const t = performance.now();
      try { rootId = (await figma.call('build', { layout: d.layout })).rootId; } catch (e) { failedActions.push(String(e)); }
      seconds += (performance.now() - t) / 1000;
    } else failedActions.push(d.error ?? 'no layout');
  } else {
    const prompt = `Use the figma tools to work on ${tool === 'official' ? `the page "${where.page}" of the Figma file with fileKey ${where.fileKey}. Work only on this page` : 'the current Figma page'}. ${start ? `Edit the existing layer with id ${start.rootId}. ` : 'Create one top-level frame. '}${task.prompt} Use auto layout and clear layer names. ${flag('styles') ? 'Use variables for colors and text styles. ' : ''}Check the result, then stop.`;
    if (tool === 'official' && !where.fileKey) throw new Error('The plugin did not report the file ID');
    if (tool === 'official') await figma.call('mark');
    const r = tool === 'official' ? await runOfficial(prompt, limit) : await runAgent('opencode', prompt, { baseUrl: localModel.baseUrl, model: localModel.model, figma: true, timeoutMs: limit });
    // A request already sent to Figma's servers can still arrive after the time limit, so wait longer then.
    if (tool === 'official') { await new Promise((ok) => setTimeout(ok, r.timedOut ? 30_000 : 3000)); await figma.call('adopt'); }
    seconds = r.seconds;
    writeFileSync(join(dir, `${task.id}-${i}.log`), r.output);
    if (r.timedOut) failedActions.push(`stopped after ${limit / 1000} s`);
    const layers = (await figma.call('layers')).filter((l: any) => l.id !== start?.rootId);
    if (!start && layers.length > 1) failedActions.push(`left ${layers.length} top-level layers instead of one`);
    rootId = layers.at(-1)?.id ?? start?.rootId ?? '';
  }
  const state = rootId ? await figma.call('read', { id: rootId }) : null;
  const report = check(state, { texts: task.texts, absent: task.absent, width: task.width, mobile: task.mobile, failedActions });
  if (rootId) writeFileSync(join(dir, `${task.id}-${i}.png`), Buffer.from((await figma.call('screenshot', { id: rootId, scale: task.width > 1000 ? 1 : 2 })).png, 'base64'));
  return { tool, task: task.id, kind: task.kind, run: i, seconds: +seconds.toFixed(1), tokens, attempts, ...report };
}
for (const task of pickTasks()) for (let i = first; i < first + repeat; i++) {
  let row: any;
  for (let attempt = 1; !row; attempt++) {
    try {
      if ((await figma.call('ping')).layers) await cleanUp(); // something arrived late from the task before
      row = await one(task, i);
    } catch (e) {
      if (lost(e) && attempt < 4) { await waitForPlugin(); await cleanUp(); continue; }
      row = { tool, task: task.id, kind: task.kind, run: i, pass: false, failure: String(e) };
    }
  }
  rows.push(row);
  writeFileSync(join(dir, 'rows.json'), JSON.stringify({ model: localModel.model, tool, rows }, null, 1));
  console.log(`${row.pass ? 'PASS' : 'FAIL'} ${task.id.padEnd(16)} ${row.seconds ?? '-'}s  errors ${row.errors ?? '-'}  warnings ${row.warnings ?? '-'}  ${row.failure ?? (row.issues ?? []).filter((x: any) => x.level === 'error').map((x: any) => `${x.check}: ${x.layer} ${x.message}`).slice(0, 3).join(' | ')}`);
  try { await cleanUp(); } catch (e) { if (!lost(e)) throw e; await waitForPlugin(); await cleanUp(); }
}
// Removes only what appeared after the benchmark started. The page had to be empty then.
async function cleanUp() {
  while ((await figma.call('ping')).undoSteps > where.undoSteps) await figma.call('undo', { force: true });
  if ((await figma.call('adopt', { since: empty })).created.length || (await figma.call('ping')).undoSteps > where.undoSteps) await figma.call('undo', { force: true });
}
figma.close();
