// Opens a finished site in an own, empty Chrome and checks it like a visitor: three sizes against the design, links, menu, photos.
import { readFileSync } from 'node:fs';
import { errorOf, withPage } from './chrome.ts';
import { readPng } from '../../src/png.ts';

export type Seen = { size: string; width: number; height: number; design?: number; same?: number; off?: { y: number; difference: number }[]; problems: string[] };

/** How much of two pictures is the same, in blocks of 16 px, so slightly other letter edges do not count. */
export function compare(a: ReturnType<typeof readPng>, b: ReturnType<typeof readPng>, block = 16): { same: number; off: { y: number; difference: number }[] } {
  const w = Math.min(a.w, b.w), h = Math.max(a.h, b.h), low = Math.min(a.h, b.h), bands = new Map<number, number>(); let all = 0, good = 0;
  const mean = (p: typeof a, x: number, y: number) => { const s = [0, 0, 0]; let n = 0; for (let j = y; j < Math.min(y + block, p.h); j += 2) for (let i = x; i < Math.min(x + block, p.w); i += 2) { const c = p.at(i, j); for (let k = 0; k < 3; k++) s[k] += parseInt(c.slice(1 + k * 2, 3 + k * 2), 16); n++; } return s.map((v) => v / n); };
  for (let y = 0; y < h; y += block) for (let x = 0; x < w; x += block) { all++; const d = y >= low ? 255 : (() => { const p = mean(a, x, y), q = mean(b, x, y); return Math.max(...p.map((v, k) => Math.abs(v - q[k]))); })(); if (d <= 20) good++; else { const band = Math.floor(y / 200) * 200; bands.set(band, (bands.get(band) ?? 0) + 1); } }
  const row = (w / block) * (200 / block);
  return { same: Math.round((good / all) * 1000) / 10, off: [...bands].map(([y, n]) => ({ y, difference: Math.round((n / row) * 1000) / 10 })).filter((x) => x.difference >= 5).sort((p, q) => q.difference - p.difference) };
}

const PAGE = `(async () => {
  const out = [], shown = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 0, said = (e) => (e.getAttribute('aria-label') || e.textContent).trim();
  document.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; }); await Promise.all([...document.images].map((i) => i.decode().catch(() => out.push('Photo does not load: ' + i.getAttribute('src'))))); await document.fonts.ready;
  const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth; if (wide > 0) out.push('The page is ' + wide + ' px too wide');
  for (const e of document.querySelectorAll('h1,h2,h3,p,span,a,button')) if (shown(e) && e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push('Words are cut: "' + said(e).slice(0, 40) + '"');
  for (const a of [...document.querySelectorAll('a[href]')].filter((e) => shown(e) && !e.classList.contains('skip'))) {
    const h = a.getAttribute('href'); if (/^(mailto|tel):./.test(h)) continue;
    const t = h.startsWith('#') && document.getElementById(h.slice(1)); if (h.startsWith('#') && !t) { out.push('Link "' + said(a) + '" goes nowhere: ' + h); continue; }
    if (t && t.id !== 'top' && t.contains(a)) out.push('Link "' + said(a) + '" goes to the section it is already in');
    if (t) { a.click(); await new Promise((r) => setTimeout(r, 30)); const y = t.getBoundingClientRect().top, end = innerHeight + scrollY >= document.documentElement.scrollHeight - 2; if (Math.abs(y) > 2 && !end) out.push('Link "' + said(a) + '" does not arrive at ' + h); scrollTo(0, 0); }
  }
  const m = [...document.querySelectorAll('[data-menu]')].find(shown), nav = document.getElementById('site-links');
  if (m) { m.click(); const l = [...nav.querySelectorAll('a')]; if (m.getAttribute('aria-expanded') !== 'true' || !l.length || !l.every(shown)) out.push('The menu does not open');
    else { const small = l.filter((a) => a.getBoundingClientRect().height < 44); if (small.length) out.push('Menu links are too small to tap'); const r = nav.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth) out.push('The open menu runs off the screen'); const at = document.elementFromPoint(r.left + 30, l.at(-1).getBoundingClientRect().top + 10); if (!nav.contains(at)) out.push('Something covers the open menu'); }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); if (m.getAttribute('aria-expanded') !== 'false' || shown(nav)) out.push('Escape does not close the menu');
  } else if (nav && !shown(nav)) out.push('The menu links cannot be reached');
  scrollTo(0, 0); return { problems: [...new Set(out)], height: Math.ceil(document.documentElement.scrollHeight) };
})()`;

export async function lookAt(dir: string, designs: { size: string; width: number; picture?: string }[], save: (name: string, png: Buffer) => void = () => {}): Promise<Seen[]> {
  return withPage(dir, async ({ on, run, open, events }) => {
    const errors: string[] = [], seen: Seen[] = []; events((m) => { const e = errorOf(m); if (e) errors.push(e); });
    for (const d of designs) {
      errors.length = 0;
      await on('Emulation.setDeviceMetricsOverride', { width: d.width, height: d.width < 600 ? 800 : 900, deviceScaleFactor: 1, mobile: false });
      await on('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await open();
      const { problems, height } = await run(PAGE) as { problems: string[]; height: number }, one: Seen = { size: d.size, width: d.width, height, problems: [...problems, ...errors.map((e) => `The page has an error: ${e}`)] };
      if (d.picture) {
        const shot = Buffer.from((await on('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: d.width, height, scale: 1 } })).data, 'base64'), a = readPng(shot), b = readPng(readFileSync(d.picture)); save(d.size, shot);
        Object.assign(one, { design: b.h, ...compare(a, b) }); if (Math.abs(b.h - height) > b.h * 0.01) one.problems.push(`The page is ${height} px high, the design ${b.h}`); if (one.same! < 95) one.problems.push(`Only ${one.same} percent looks like the design. Most different: ${one.off!.slice(0, 3).map((x) => `${x.y} px down`).join(', ')}`);
      }
      seen.push(one);
    }
    return seen;
  }, true);
}
