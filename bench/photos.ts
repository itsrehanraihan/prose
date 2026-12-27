// The local model decides which photos its page needs and picks them by eye from contact sheets.
// node bench/photos.ts queries <page folder>   |   node bench/photos.ts pick <page folder>
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chat, withPictures, type Message } from '../src/models/openai.ts';

const [step, dir, only, note] = process.argv.slice(2); // pick <folder> <photo> "what was wrong": choose one photo again
const json = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const d = json('direction.json');
const slots = globSync(join(dir, '[1-9]-*.txt')).sort().flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/image "([^"]+)"(.*)/g)].map((m) => ({ section: d.sections[Number(f.split('/').at(-1)![0]) - 1].name, name: m[1], size: m[2].replace(/(fill=\w+|pad=\S+|justify=\w+|radius=\d+)/g, '').trim() })));
const about = `You are the designer of this website: ${d.name}. ${d.idea}
Taste for photos: one subject and room to breathe, natural light, real texture, close-ups of material, calm people at work or looking at us, large dark or empty areas where text can sit. The page is quiet and nearly colorless on warm stone, so the photos must share one calm, warm, natural mood. No bright colored backgrounds, no toys, no neon.`;
async function askJson(messages: Message[], wrong: (v: any) => string[], maxTokens = 2500) {
  let more: Message[] = [];
  for (let n = 1; n <= 3; n++) {
    const r = await chat([...messages, ...more], { maxTokens, temperature: 0.3, timeoutMs: 400_000 });
    let v: any, p: string[];
    try { v = JSON.parse(r.text.slice(r.text.search(/[[{]/), Math.max(r.text.lastIndexOf('}'), r.text.lastIndexOf(']')) + 1)); p = wrong(v); } catch (e) { p = [`not valid JSON: ${(e as Error).message}`]; }
    console.log(`try ${n}: ${p.length ? p.join(' ; ') : 'ok'} (${r.seconds.toFixed(0)} s)`);
    if (!p.length) return v;
    more = [{ role: 'assistant', content: r.text }, { role: 'user', content: `Fix this and answer with the full JSON again:\n${p.join('\n')}` }];
  }
  throw new Error('no usable answer after 3 tries');
}

if (step === 'queries') {
  const names = slots.map((s) => s.name);
  const list = await askJson([{ role: 'user', content: `${about}\n\nThese are the ${slots.length} picture places on your page:\n${slots.map((s, i) => `${i + 1}. ${s.section}: "${s.name}" (${s.size})`).join('\n')}

Decide which photos you need from free stock sites. The same person or object in two places uses one photo. For each photo write one short search of 2 to 4 common words that a stock site will really have results for.
Answer with JSON only: [{"photo":"short id","places":[numbers],"search":"words","mustShow":"what has to be visible"}]` }], (v) => {
    if (!Array.isArray(v)) return ['answer with a list'];
    const used = v.flatMap((x) => x.places ?? []);
    return [...names.map((_, i) => i + 1).filter((i) => !used.includes(i)).map((i) => `place ${i} has no photo`), ...used.filter((x, i) => used.indexOf(x) !== i).map((x) => `place ${x} is used twice`), ...names.flatMap((a, i) => names.flatMap((b, j) => { // "Tom Hartley" and "Tom Hartley at the bench" are the same person
        const at = (k: number) => v.find((x) => x.places?.includes(k + 1))?.photo; return i !== j && b.startsWith(a) && at(i) !== at(j) ? [`places ${i + 1} and ${j + 1} show the same person or thing ("${a}"), so they need the same photo`] : []; })), ...v.filter((x) => !x.search || x.search.split(/\s+/).length > 5).map((x) => `"${x.photo}" needs a search of 2 to 4 words`)];
  });
  writeFileSync(join(dir, 'photos.json'), JSON.stringify(list.map((x: any) => ({ ...x, places: x.places.map((i: number) => slots[i - 1]) })), null, 1));
  for (const x of list) console.log(`${x.photo}: "${x.search}" for ${x.places.map((i: number) => names[i - 1]).join(' + ')}`);
}
if (step === 'pick') { // candidates.json: { photoId: { sheet: "file.jpg", items: [{ n, title, site, page, src }] } }
  const photos = json('photos.json'), all = json('candidates.json'), picks: any[] = only ? json('picks.json').filter((x: any) => x.photo !== only) : [];
  for (const p of photos.filter((x: any) => !only || x.photo === only)) {
    const c = all[p.photo]; if (!c?.items.length) { console.log(`${p.photo}: no candidates`); continue; }
    const taken = picks.map((x) => x.src);
    const v = await askJson([{ role: 'user', content: withPictures(`${about}\n\nThis sheet shows numbered stock photos. Pick the one for "${p.photo}". It must show: ${p.mustShow}. It is used for: ${p.places.map((s: any) => `${s.section}, "${s.name}" (${s.size})`).join('; ')}.
Titles: ${c.items.map((x: any) => `${x.n} ${x.title}`).join('; ')}
${picks.length ? `Already chosen: ${picks.map((x) => x.title).join('; ')}.` : ''}
${note ? `Your last pick was rejected: ${note}\n` : ''}Look at the pictures, not only the titles. Answer with JSON only: {"pick":number,"second":number,"why":"one short line"}`, [`data:image/jpeg;base64,${readFileSync(join(dir, c.sheet)).toString('base64')}`]) }], (v) => (c.items.some((x: any) => x.n === v.pick && !taken.includes(x.src)) ? [] : ['pick must be one of the numbers on the sheet and not already chosen']), 400);
    const it = c.items.find((x: any) => x.n === v.pick);
    picks.push({ photo: p.photo, places: p.places.map((s: any) => s.name), ...it, why: v.why, second: v.second });
    console.log(`${p.photo}: ${it.n} "${it.title}" (${it.site}). ${v.why}`);
  }
  writeFileSync(join(dir, 'picks.json'), JSON.stringify(picks, null, 1));
}
