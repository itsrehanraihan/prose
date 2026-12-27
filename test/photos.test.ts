import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../packs/figma/layout.ts';
import { candidates, choose, picture, place, previews, search, slotsOf, wishes } from '../src/photos.ts';

const page = compile('section "S"\n  image "Shelf" h=480\n  row "Three" w=fill\n    image "Rye" w=fill h=320\n    image "Rye" w=fill h=320\n  image "Oven" h=500 fill=primary pad=40\n    text "Hello" color=onPrimary');
const says = (...r: object[]) => { const seen: any[] = []; return { seen, ask: async (m: any) => { seen.push(m); return { text: JSON.stringify(r[Math.min(seen.length, r.length) - 1]), inputTokens: 1, outputTokens: 1, seconds: 0 }; } }; };
const reply = (body: any, type = 'application/json') => new Response(type === 'application/json' ? JSON.stringify(body) : body, { headers: { 'content-type': type } });
const wish = { photo: 'rye', places: ['Rye'], search: 'rye bread loaf', simple: 'bread', mustShow: 'a loaf' };
const hit = (n: number, w = 3000, h = 2000) => ({ title: `T${n}`, creator: 'A', source: 'stocksnap', license: 'cc0', foreign_landing_url: 'https://x.test/p', thumbnail: 'https://x.test/t', url: `https://x.test/${n}.jpg`, width: w, height: h });

test('finds every empty picture once, and knows which hold words', () => assert.deepEqual(slotsOf(page).map((s) => [s.name, s.holdsText]), [['Shelf', false], ['Rye', false], ['Oven', true]]));
test('every place needs a photo, and mistakes go back to the model', async () => {
  const full = [{ photo: 'a', places: [1], search: 'bread shelf', simple: 'bread', mustShow: 'x' }, { photo: 'b', places: [2, 3], search: 'rye', simple: 'bread', mustShow: 'y' }], s = says(full.slice(0, 1), full);
  const w = await wishes(slotsOf(page), 'A bakery', s.ask); assert.deepEqual(w[1].places, ['Rye', 'Oven']); assert.match(s.seen[1].at(-1).content, /place 2 has no photo/);
});
test('searches without a key in public domain photos, with a key in Pexels, and sends only the search words', async () => {
  const urls: string[] = [], get = async (u: string) => { urls.push(u); return u.includes('pexels') ? reply({ photos: [{ alt: 'P', photographer: 'B', url: 'https://p', src: { medium: 'https://m', original: 'https://o' }, width: 4000, height: 3000 }] }) : reply({ results: [hit(1)] }); };
  assert.equal((await search('rye bread', get, '')).at(0)!.license, 'CC0'); assert.match(urls[0], /openverse.*q=rye%20bread&license=cc0,pdm&source=stocksnap/); assert.equal((await search('rye', get, 'k')).at(0)!.site, 'Pexels');
  await assert.rejects(search('x', async () => new Response('', { status: 429 }), ''), /allows no more searches for 1 hour/);
});
test('few results widen the search, small and used photos are left out, upright ones come last', async () => {
  const get = async (u: string) => reply({ results: u.includes('q=rye') ? [hit(1, 2000, 3000), hit(2, 500, 400), hit(3)] : [hit(3), hit(4), hit(5)] });
  assert.deepEqual((await candidates(wish, true, ['https://x.test/5.jpg'], get, '')).map((c) => c.title), ['T3', 'T4', 'T1']);
});
test('the model sees the pictures and may refuse all of them', async () => {
  const list = [{ c: { title: 'One', url: 'u' } as any, data: 'data:image/jpeg;base64,AA' }], s = says({ pick: 9 }, { pick: 1, why: 'fits' });
  assert.equal((await choose(wish, list, '', [], '', s.ask))!.why, 'fits'); assert.equal(s.seen[0][0].content[0].type, 'image_url'); assert.equal(await choose(wish, list, '', [], '', says({ pick: 0 }).ask), undefined);
});
test('only real photos from safe addresses are loaded', async () => {
  await assert.rejects(picture('http://x.test/a.jpg'), /safe/); await assert.rejects(picture('https://x.test/a', async () => reply('<html>', 'text/html')), /No photo/);
  assert.equal((await picture('https://x.test/a', async () => reply('abc', 'image/jpeg'))).data.length, 3);
});
test('a photo without words on it is placed once, without a shade', async () => {
  const calls: any[] = [], f = { call: async (c: string, a: any) => { calls.push([c, a.shade]); return { placed: ['x'] }; } };
  assert.deepEqual(await place(f, 'i', { id: 'r', name: 's', type: 'FRAME', visible: true, x: 0, y: 0, w: 9, h: 9, children: [{ id: 'a', name: 'image/Rye', type: 'RECTANGLE', visible: true, x: 0, y: 0, w: 9, h: 9 }] } as any, ['Rye'], Buffer.from('a'), '#000000'), { places: 1, shade: 0, weak: [] }); assert.deepEqual(calls, [['photos', 0]]);
});
test('previews that fail once are loaded again, and the reason is kept', async () => {
  let n = 0; const c = (i: number) => ({ title: `${i}`, by: '', site: '', license: '', page: '', preview: `https://x.test/${i}.jpg`, url: `https://x.test/${i}`, w: 1, h: 1 });
  const flaky = (async () => { if (n++ < 2) throw new Error('fetch failed'); return new Response('jpg', { headers: { 'content-type': 'image/jpeg' } }); }) as any;
  assert.equal((await previews([c(1), c(2)], flaky, 1)).shown.length, 2);
  const dead = await previews([c(1)], (async () => new Response('', { status: 429 })) as any, 1); assert.equal(dead.shown.length, 0); assert.match(dead.why!, /429/);
});
