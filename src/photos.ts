// Real photos for a finished design. The model says what each empty picture needs and picks by eye from free stock photos.
// Nothing is saved or placed until the person approves it.
import { contrast, type State } from '../packs/figma/checks.ts';
import type { Layout, LayoutNode } from '../packs/figma/layout.ts';
import { chat, withPictures, type Message, type Reply } from './models/openai.ts';
import { readPng } from './png.ts';

export type Slot = { name: string; w: string; h: string; holdsText: boolean };
export type Wish = { photo: string; places: string[]; search: string; simple: string; mustShow: string };
export type Candidate = { title: string; by: string; site: string; license: string; page: string; preview: string; url: string; w: number; h: number };
export type Suggestion = Wish & { n: number; pick: Candidate; why: string; seen: string[] };
type Ask = (m: Message[], o: { maxTokens: number; temperature: number; timeoutMs: number }) => Promise<Reply>;
type Get = (url: string, init?: RequestInit) => Promise<Response>;

/** Every empty picture of a design. Pictures with the same name share one photo. */
export function slotsOf(...l: Layout[]): Slot[] {
  const walk = (n: LayoutNode): Slot[] => [...(/^image\//.test(n.name) && n.type !== 'text' ? [{ name: n.name.slice(6), w: String('w' in n ? n.w : ''), h: String('h' in n ? n.h : ''), holdsText: n.type === 'frame' }] : []), ...(n.type === 'frame' ? n.children.flatMap(walk) : [])];
  return [...new Map(l.flatMap((x) => walk(x.root)).map((s) => [s.name, s])).values()];
}
const TASTE = 'Taste for photos: one subject with room to breathe, natural light, real texture, close-ups of material, calm people at work. All photos of a design share one mood. No bright colored backgrounds, no neon, no drawings, no words or logos in the picture.';

async function askJson(ask: Ask, messages: Message[], wrong: (v: any) => string[], maxTokens: number) {
  let more: Message[] = [], p: string[] = [];
  for (let n = 1; n <= 3; n++) {
    const r = await ask([...messages, ...more], { maxTokens, temperature: 0.3, timeoutMs: 400_000 });
    let v: any;
    try { v = JSON.parse(r.text.slice(r.text.search(/[[{]/), Math.max(r.text.lastIndexOf('}'), r.text.lastIndexOf(']')) + 1)); p = wrong(v); } catch (e) { p = [`not valid JSON: ${(e as Error).message}`]; }
    if (!p.length) return v;
    more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix this and answer with the full JSON again:\n${p.join('\n')}` }];
  }
  throw new Error(`No usable answer after 3 tries: ${p.join(' ; ')}`);
}

export async function wishes(slots: Slot[], about: string, ask: Ask = chat): Promise<Wish[]> {
  const v = await askJson(ask, [{ role: 'user', content: `${about}\n${TASTE}\n\nThe design has these picture places:\n${slots.map((s, i) => `${i + 1}. "${s.name}" (width ${s.w}, height ${s.h}${s.holdsText ? ', words sit on it' : ''})`).join('\n')}

Decide which stock photo each place needs. Each place gets its own photo, unless two places show the very same thing.
Answer with JSON only: [{"photo":"short id","places":[numbers],"search":"2 or 3 common words","simple":"one word for the thing itself, such as croissant","mustShow":"what has to be visible"}]` }], (v) => {
    if (!Array.isArray(v)) return ['answer with a list'];
    const used = v.flatMap((x) => x.places ?? []);
    return [...slots.map((_, i) => i + 1).filter((i) => !used.includes(i)).map((i) => `place ${i} has no photo`), ...used.filter((x, i) => used.indexOf(x) !== i || !slots[x - 1]).map((x) => `place ${x} is used twice or does not exist`), ...v.filter((x) => !x.photo || !x.mustShow || !x.simple || !x.search || String(x.search).split(/\s+/).length > 4).map((x) => `"${x.photo}" needs photo, search of 2 or 3 words, simple and mustShow`)];
  }, 700 + slots.length * 130);
  return v.map((x: any) => ({ photo: x.photo, places: x.places.map((i: number) => slots[i - 1].name), search: x.search, simple: x.simple, mustShow: x.mustShow }));
}

/** Pexels with a free key in PEXELS_API_KEY, otherwise public domain photos through Openverse, which needs no account. */
export async function search(words: string, get: Get = fetch, key = process.env.PEXELS_API_KEY, source: 'stocksnap' | 'flickr' = 'stocksnap'): Promise<Candidate[]> {
  const q = encodeURIComponent(words), json = async (url: string, headers: Record<string, string>) => {
    const r = await get(url, { headers, signal: AbortSignal.timeout(20_000) });
    if (r.status === 429) throw new Error(`${new URL(url).host} allows no more searches for ${Math.ceil(Number(r.headers.get('retry-after') ?? 3600) / 3600)} hour(s). A free Pexels key in PEXELS_API_KEY allows far more`);
    if (!r.ok) throw new Error(`Photo search failed: ${r.status} from ${new URL(url).host}`);
    return r.json() as any;
  };
  if (key) return (await json(`https://api.pexels.com/v1/search?query=${q}&per_page=24`, { authorization: key })).photos.map((p: any): Candidate => ({ title: p.alt || words, by: p.photographer, site: 'Pexels', license: 'Pexels license', page: p.url, preview: p.src.medium, url: `${p.src.original}?auto=compress&cs=tinysrgb&w=2000`, w: p.width, h: p.height }));
  return (await json(`https://api.openverse.org/v1/images/?q=${q}&license=cc0,pdm&source=${source}&page_size=20&mature=false`, { 'user-agent': 'prose-local-agent/0.1' })).results
    .map((p: any): Candidate => ({ title: p.title ?? words, by: p.creator ?? 'unknown', site: p.source === 'stocksnap' ? 'StockSnap' : 'Flickr', license: p.license === 'cc0' ? 'CC0' : 'Public domain', page: p.foreign_landing_url, preview: p.source === 'stocksnap' ? p.url : p.thumbnail, url: p.url, w: p.width ?? 0, h: p.height ?? 0 }));
}

/** Loads one picture, and refuses anything that is not a photo of a normal size. */
export async function picture(url: string, get: Get = fetch): Promise<{ data: Buffer; type: string }> {
  if (!url.startsWith('https://')) throw new Error(`Not a safe address: ${url}`);
  const r = await get(url, { headers: { 'user-agent': 'prose-local-agent/0.1' }, signal: AbortSignal.timeout(60_000) }), type = (r.headers.get('content-type') ?? '').split(';')[0];
  if (!r.ok || !/^image\/(jpeg|png)$/.test(type)) throw new Error(`No photo at ${new URL(url).host}: ${r.status} ${type}`);
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length > 25e6) throw new Error(`The photo is ${Math.round(data.length / 1e6)} MB, the limit is 25`);
  return { data, type };
}

/** Loads previews, with two more tries after a pause for those that fail. `why` holds the last reason, so a network fault is never read as "nothing fits". */
export async function previews(list: Candidate[], get: Get = fetch, pause = 4000): Promise<{ shown: { c: Candidate; data: string; raw: Buffer }[]; why?: string }> {
  const got = new Map<Candidate, Buffer>(), types = new Map<Candidate, string>(); let why: string | undefined;
  for (let n = 0; n < 3; n++) {
    const left = list.filter((c) => !got.has(c)); if (!left.length || (n && got.size >= Math.ceil(list.length / 2))) break;
    if (n) await new Promise((ok) => setTimeout(ok, pause * n));
    await Promise.all(left.map(async (c) => { try { const p = await picture(c.preview, get); got.set(c, p.data); types.set(c, p.type); } catch (e) { why = `${(e as Error).message}${(e as any).cause ? ` (${(e as any).cause.code ?? (e as any).cause.message})` : ''}`; } }));
  }
  return { shown: list.filter((c) => got.has(c)).map((c) => ({ c, data: `data:${types.get(c)};base64,${got.get(c)!.toString('base64')}`, raw: got.get(c)! })), why };
}

/** Up to 24 photos to look at, best first: real stock photos, then the same with the simple word, then Flickr. */
export async function candidates(w: Wish, wide: boolean, skip: string[], get: Get = fetch, key = process.env.PEXELS_API_KEY): Promise<Candidate[]> {
  const found: Candidate[] = [];
  for (const [q, source] of [[w.search, 'stocksnap'], [w.simple, 'stocksnap'], ...(key ? [] : [[w.search, 'flickr']])] as [string, 'stocksnap' | 'flickr'][]) {
    for (const c of await search(q, get, key, source)) if (Math.max(c.w, c.h) >= 900 && !skip.includes(c.url) && !found.some((x) => x.url === c.url)) found.push(c);
    if (found.length >= 24) break;
  }
  return found.map((c, i) => ({ c, i: i + (wide && c.w < c.h ? 100 : 0) })).sort((a, b) => a.i - b.i).slice(0, 24).map((x) => x.c); // upright photos come last for wide places
}

export async function choose(w: Wish, list: { c: Candidate; data: string }[], about: string, chosen: string[], note = '', ask: Ask = chat): Promise<{ pick: Candidate; why: string } | undefined> {
  const v = await askJson(ask, [{ role: 'user', content: withPictures(`${about}\n${TASTE}\n\nYou see ${list.length} stock photos, numbered 1 to ${list.length} in this order: ${list.map((x, i) => `${i + 1} "${x.c.title.slice(0, 60)}"`).join(', ')}.
Pick the best one for: ${w.places.map((p) => `"${p}"`).join(' and ')}. It must show: ${w.mustShow}.
${chosen.length ? `Already chosen for this design, so match their mood: ${chosen.join('; ')}.\n` : ''}${note ? `Your last pick was rejected: ${note}\n` : ''}Look at the pictures, not only the titles. If none of them shows it, answer 0.
Answer with JSON only: {"pick":number,"why":"one short line"}`, list.map((x) => x.data)) }], (v) => (Number.isInteger(v.pick) && v.pick >= 0 && v.pick <= list.length ? [] : [`pick must be a number from 0 to ${list.length}`]), 300);
  return v.pick ? { pick: list[v.pick - 1].c, why: String(v.why ?? '') } : undefined;
}

/** The hardest place to read a line of words on a picture: the usual contrast in its worst 40 px stretch. */
export function worstStretch(at: (x: number, y: number) => string, box: { x: number; y: number; w: number; h: number }, color: string, step: number) {
  let worst = 99;
  for (let x0 = box.x; x0 < box.x + box.w - step / 2; x0 += step) {
    const c: number[] = [];
    for (let x = Math.ceil(x0); x < Math.min(x0 + step, box.x + box.w); x++) for (let y = Math.ceil(box.y); y < box.y + box.h; y++) c.push(contrast(color, at(x, y)));
    if (c.length) worst = Math.min(worst, c.sort((a, b) => a - b)[c.length >> 2]);
  }
  return worst;
}

type Tools = { call(cmd: string, args?: object): Promise<any> };
const words = (n: State): State[] => (!n.visible || (n.paint === 'solid' && n.type !== 'TEXT') ? [] : n.type === 'TEXT' ? [n] : (n.children ?? []).flatMap(words));
/** Puts one photo on its places. Where words sit on it, the shade gets darker until every word can be read. Returns what is still hard to read. */
export async function place(figma: Tools, id: string, root: State, names: string[], data: Buffer, ink: string): Promise<{ places: number; shade: number; top?: number; weak: string[] }> {
  const pictures = (n: State): State[] => (/^image\//.test(n.name) ? [n] : (n.children ?? []).flatMap(pictures));
  const text = pictures(root).filter((n) => names.includes(n.name.slice(6)) && (n.children ?? []).some((c) => words(c).length));
  const steps = [0.5, 0.6, 0.7, 0.8, 0.9, 0.97]; let last: { places: number; shade: number; top?: number; weak: string[] } = { places: 0, shade: 0, weak: [] }, low = 0, high = -1; // the lower part and the top edge get darker separately, each only as far as its own words need
  for (let n = 0; n < (text.length ? 14 : 1); n++) {
    const shade = text.length ? steps[low] : 0, top = high < 0 ? undefined : steps[high]; let up = false, down = false;
    const r = await figma.call('photos', { id, ink, shade, top, photos: [{ names, data: data.toString('base64') }] }), weak: string[] = [];
    for (const n of text) {
      const png = readPng(Buffer.from((await figma.call('bare', { id: n.id })).png, 'base64')), k = png.w / n.w;
      for (const t of (n.children ?? []).flatMap(words)) {
        const lines = Math.max(1, Math.round(t.h / ((t.fontSize ?? 16) * 1.4))), wide = lines > 1 ? t.w : Math.min(t.w, t.text!.length * (t.fontSize ?? 16) * 0.55); // a text layer can be wider than its words
        const x = Math.max(0, t.x - n.x) * k, y = Math.max(0, t.y - n.y) * k, light = worstStretch(png.at, { x, y, w: Math.min(png.w - x, wide * k), h: Math.min(png.h - y, t.h * k) }, t.fill!, 40 * k), need = (t.fontSize ?? 0) >= 24 ? 3 : 4.5;
        if (!(light >= need)) { weak.push(`"${t.text}" ${light.toFixed(1)}, needs ${need}`); if (t.y - n.y < n.h * 0.2) up = true; else down = true; }
      }
    }
    last = { places: r.placed.length, shade, ...(top && { top }), weak };
    if (!weak.length) break;
    const was = [low, high]; if (up) high = Math.min(high + 1, steps.length - 1); if (down) low = Math.min(low + 1, steps.length - 1);
    if (was[0] === low && was[1] === high) break;
  }
  return last;
}
