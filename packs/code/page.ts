// Uses a finished page like a visitor. First what every page must do, without any instructions, then the steps in test/page.json.
import { errorOf, withPage, type Page } from './chrome.ts';
import type { Files } from './files.ts';

export type Step = (string | number)[];
export type Visit = { name: string; page?: string; do: Step[]; skip?: string };
const plain = (k: unknown) => String(k).toLowerCase().replace(/[_-]/g, ' ').replace(/^(see|hide|fill|choose|press|focus|count|key|value) .*$/, '$1').replace(/^notsent$/, 'not sent'); // "see text" means see
export const STEPS: Record<string, number> = { fill: 2, choose: 2, press: 1, key: 1, reload: 0, see: 1, hide: 1, sent: 0, 'not sent': 0, focus: 1, value: 2, count: 2 };

/** The steps in test/page.json, and what is wrong with them. */
/** `good`: the checks that can be used, also when others cannot. */
export function readVisits(text: string): { visits: Visit[]; problems: string[]; good?: Visit[] } {
  let v: unknown; try { v = JSON.parse(text); } catch (e) { return { visits: [], problems: [`test/page.json is not correct JSON: ${(e as Error).message}`] }; }
  if (!Array.isArray(v)) return { visits: [], problems: ['test/page.json must be a list of checks'] };
  const problems: string[] = [], good: Visit[] = [];
  for (const [i, c] of (v as Visit[]).entries()) {
    if (typeof c?.name !== 'string' || !Array.isArray(c?.do)) { problems.push(`Check ${i + 1} in test/page.json needs "name" and "do"`); continue; }
    const before = problems.length; c.do = c.do.map((s) => (Array.isArray(s) && STEPS[s[0]] === undefined ? [plain(s[0]), ...s.slice(1)] : s));
    for (const s of c.do) if (!Array.isArray(s) || STEPS[s[0]] === undefined || s.length !== STEPS[s[0]] + 1) problems.push(`"${c.name}" in test/page.json has an unknown step ${JSON.stringify(s)?.slice(0, 80)}. Steps: ${Object.entries(STEPS).map(([k, n]) => [k, ...Array(n).fill('…')].join(' ')).join(', ')}`);
    if (problems.length === before) good.push(c);
  }
  return { visits: problems.length ? [] : good, problems, good };
}

const HELP = `(() => { if (window.__p) return; const p = window.__p = {};
  p.shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && (e.getBoundingClientRect().width > 0 || e.type === 'checkbox' || e.type === 'radio');
  const n = (s) => String(s ?? '').replace(/\\s+/g, ' ').trim().toLowerCase(), css = (s) => { if (!/^[#.\\[]|^[a-z]+[#.\\[]/.test(s)) return []; try { return [...document.querySelectorAll(s)]; } catch { return []; } };
  const labels = (e) => [...(e.labels ?? [])].map((l) => { const c = l.cloneNode(true); c.querySelectorAll('input,select,textarea,button').forEach((x) => x.remove()); return c.textContent; }), by = (e) => (e.getAttribute('aria-labelledby') ?? '').split(' ').map((i) => document.getElementById(i)?.textContent).filter(Boolean);
  const pick = (list, names, w) => { for (const same of [(a) => a === n(w), (a) => a.replace(/[*:]+$/, '').trim() === n(w).replace(/[*:]+$/, '').trim(), (a) => a && n(w) && a.includes(n(w))]) { const f = list.find((e) => names(e).some((x) => same(n(x)))); if (f) return f; } };
  p.field = (w) => { const a = css(w)[0]; if (a) return a; const l = [...document.querySelectorAll('input:not([type=hidden]),select,textarea,[contenteditable]')].filter(p.shown); return pick(l, (e) => [e.id, e.name, ...labels(e), ...by(e), e.getAttribute('aria-label'), e.placeholder, e.type === 'radio' ? e.value : ''], w) ?? pick(l.filter((e) => e.type === 'radio'), (e) => { const g = e.closest('[role=radiogroup]'); return [e.closest('fieldset')?.querySelector('legend')?.textContent, ...(g ? [g.getAttribute('aria-label'), ...by(g)] : [])]; }, w); };
  p.chosen = (e, v) => { const o = p.group(e).find((x) => x.checked); if (['true', 'false'].includes(n(v))) return String(e.checked); return !o ? '' : pick([o], (x) => [x.getAttribute('value'), x.id, ...labels(x)], v) && n(v) ? v : o.getAttribute('value') ?? labels(o)[0] ?? 'on'; };
  p.group = (e) => (e.name ? [...document.querySelectorAll('input[type=radio]')].filter((x) => x.name === e.name && x.form === e.form) : [e]); // the choices that belong together
  p.button = (w) => { const a = css(w).filter(p.shown)[0]; if (a) return a; const l = [...document.querySelectorAll('button,a,summary,input[type=submit],input[type=button],[role=button],[role=tab],[role=menuitem],input[type=checkbox],input[type=radio]')].filter(p.shown); return pick(l, (e) => [e.getAttribute('aria-label'), ...by(e), e.textContent, ['submit', 'button'].includes(e.type) && e.tagName === 'INPUT' ? e.value : '', ...labels(e), e.id], w); };
  p.set = (e, v) => { if (e.type === 'radio') { const x = n(v) && pick(p.group(e).filter(p.shown), (o) => [o.getAttribute('value'), o.id, ...labels(o), ...by(o), o.getAttribute('aria-label')], v), none = ['', 'false', 'off', 'no'].includes(n(v)); if (!x && !none && !['true', 'on', 'yes', 'checked', 'selected'].includes(n(v))) return 'has no choice "' + v + '"'; const o = x || e; if (o.disabled) return 'has the choice "' + v + '", but it is disabled'; o.focus(); if (!o.checked && (x || !none)) o.click(); return; } e.focus(); if (e.type === 'checkbox' || e.type === 'radio') { if (e.checked !== !['', 'false', 'off', 'no'].includes(n(v))) e.click(); return; } if (e.isContentEditable) e.textContent = v; else if (e.tagName === 'SELECT') { const o = [...e.options].find((x) => n(x.value) === n(v) || n(x.textContent) === n(v)); if (!o) return 'has no choice "' + v + '"'; e.value = o.value; } else Object.getOwnPropertyDescriptor(e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
  p.text = () => n(document.body.innerText + ' ' + [...document.querySelectorAll('input[type=submit],input[type=button]')].filter(p.shown).map((e) => e.value).join(' ')); p.has = (w) => { const a = css(w); return a.length ? a.some(p.shown) : p.text().includes(n(w)); };
  p.gone = (w) => { if (css(w).length) return !p.has(w); const b = [...document.querySelectorAll('button,a,[role=button],[role=tab],label')].filter((e) => n(e.textContent) === n(w)); if (b.length) return !b.some(p.shown); const t = p.text(), x = n(w), letter = (c) => !!c && /[\\p{L}\\p{N}]/u.test(c); for (let i = t.indexOf(x); x && i >= 0; i = t.indexOf(x, i + 1)) if (!(letter(x[0]) && letter(t[i - 1])) && !(letter(x.at(-1)) && letter(t[i + x.length]))) return false; return true; };
  p.now = () => { const b = [...document.querySelectorAll('button,[role=button],[role=tab],input[type=submit]')].filter(p.shown), t = document.body.innerText.replace(/\\s+/g, ' ').trim(); return 'The page shows: ' + (t ? JSON.stringify(t.slice(0, 220)) : 'nothing') + (b.length ? '. Buttons: ' + b.slice(0, 14).map((e) => (e.getAttribute('aria-label') || e.textContent.trim() || e.value) + (e.disabled ? ' (disabled)' : '')).join(', ') : ''); };
  p.count = (w) => { w = w.replace(/\\[([\\w-]+)([~|^$*]?=)([^"'\\]]+)\\]/g, '[$1$2"$3"]'); try { return [...document.querySelectorAll(w)].filter((e) => p.shown(e) || e.matches('head *,script')).length; } catch { return -1; } };
  p.state = () => JSON.stringify([location.href, document.body.innerHTML, document.body.innerText, [...document.querySelectorAll('input,select,textarea,dialog,details')].map((e) => [e.value, e.checked, e.open])]);
  p.good = (e) => { const k = n(e.type + ' ' + e.name + ' ' + e.id + ' ' + labels(e).join(' ')); if (e.tagName === 'SELECT') { const o = [...e.options].filter((x) => x.value && !x.disabled).at(-1); return o ? o.value : ''; } if (e.type === 'checkbox') return 'yes'; if (e.type === 'radio') return 'yes';
    if (e.type === 'date') return e.min && e.min > '2031-05-14' ? e.min : e.max && e.max < '2031-05-14' ? e.max : '2031-05-14'; if (e.type === 'time') return e.min || '12:00'; if (e.type === 'datetime-local') return '2031-05-14T12:00'; if (e.type === 'month') return '2031-05'; if (e.type === 'color') return '#336699'; if (e.type === 'number' || e.type === 'range') return String(e.min || 2); if (/mail/.test(k)) return 'ana@example.com'; if (/phone|tel|mobile/.test(k)) return '020 7946 0123'; if (e.type === 'url' || /website/.test(k)) return 'https://example.com'; if (/password/.test(k)) return 'Correct-horse-42'; if (/name/.test(k)) return 'Ana Silva'; if (e.tagName === 'TEXTAREA') return 'Hello, is there a free place on Tuesday evening?'; return 'Example 12'; };
})()`;
const LOOKS = `(() => { const p = window.__p, out = [], wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (wide > 1) out.push('is ' + wide + ' px too wide at ' + innerWidth + ' px');
  for (const e of document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]),select,textarea')) if (p.shown(e) && !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title) out.push('has a field without a label: ' + e.outerHTML.slice(0, 70));
  for (const e of document.querySelectorAll('button,a[href]')) if (p.shown(e) && !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.title || e.textContent.trim() || e.querySelector('img[alt]:not([alt=""]),svg title'))) out.push('has a button or link without words: ' + e.outerHTML.slice(0, 70));
  for (const e of document.querySelectorAll('img:not([alt])')) out.push('has a picture without alt text: ' + (e.getAttribute('src') ?? ''));
  if (!document.title.trim()) out.push('has no title'); if (!document.documentElement.lang) out.push('has no language on <html>');
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id), two = ids.find((x, i) => ids.indexOf(x) !== i); if (two) out.push('uses the id "' + two + '" twice'); return [...new Set(out)]; })()`;

const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms)), q = JSON.stringify;

/** `chain`: a check that cannot find its button from a fresh page is tried once more after the check before it, because testers often go on where they were. */
export async function visit(dir: string, files: Files, chain = false): Promise<{ problems: string[]; done: number }> {
  const pages = Object.keys(files).filter((f) => f.endsWith('.html')), problems: string[] = []; if (!pages.length) return { problems, done: 0 };
  const own = files['test/page.json'] ? readVisits(files['test/page.json']) : { visits: [], problems: [] }; problems.push(...own.problems); let done = 0;
  await withPage(dir, async (p) => {
    const errors: string[] = []; let requests: string[] = [], quiet = true;
    p.events((m) => { const e = errorOf(m); if (e) errors.push(e); if (m.method === 'Page.javascriptDialogOpening') p.on('Page.handleJavaScriptDialog', { accept: true, promptText: 'Example' }).catch(() => {});
      if (m.method === 'Network.requestWillBeSent' && !quiet && (m.params.request.method !== 'GET' || ['Document', 'Fetch', 'XHR', 'Ping'].includes(m.params.type))) requests.push(m.params.request.url);
      if (m.method === 'Page.frameRequestedNavigation' && !quiet && /^(mailto|tel|sms):/.test(m.params.url)) requests.push(m.params.url);
      if (m.method === 'Network.responseReceived' && m.params.response.status === 404 && !/favicon/.test(m.params.response.url) && m.params.type !== 'Fetch' && m.params.type !== 'XHR' && !problems.some((x) => x.includes(new URL(m.params.response.url).pathname))) problems.push(`The page asks for ${new URL(m.params.response.url).pathname}, but there is no such file`); });
    await p.on('Network.enable'); await p.on('Network.setCacheDisabled', { cacheDisabled: true });
    const size = (width: number) => p.on('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    const fresh = async (page: string, empty = true) => { quiet = true; if (empty) await p.on('Storage.clearDataForOrigin', { origin: p.url, storageTypes: 'all' }); await p.open(`/${page}`); await nap(60); await p.run(HELP); requests = []; quiet = false; };
    const settle = async () => { await nap(120); for (let i = 0; i < 40 && !(await p.run("document.readyState === 'complete' && !!document.body").catch(() => false)); i++) await nap(50); await p.run(HELP); };
    const say = (page: string, text: string) => { const line = `${page} ${text}`; if (!problems.includes(line)) problems.push(line); };

    for (const page of pages) {
      for (const w of [360, 1200]) { await size(w); await fresh(page); for (const t of await p.run(LOOKS)) say(page, t); }
      const forms: number = await p.run('document.forms.length');
      for (let i = 0; i < forms; i++) { // filled in correctly and sent, something has to happen
        await fresh(page);
        const r = await p.run(`(() => { const p = window.__p, f = document.forms[${i}]; if (!f || !p.shown(f)) return null; const seen = new Set(); for (const e of f.elements) { if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName) || ['hidden', 'submit', 'button', 'reset', 'file', 'image'].includes(e.type) || e.disabled || e.readOnly || !p.shown(e)) continue; if (e.type === 'radio') { if (seen.has(e.name)) continue; seen.add(e.name); } p.set(e, p.good(e)); }
          const b = [...f.elements].find((e) => e.type === 'submit' && p.shown(e)); if (!b || b.disabled || (!f.noValidate && !f.checkValidity())) return null; window.__was = p.state(); const name = f.id ? 'the form #' + f.id : 'the form'; b.click(); return name; })()`);
        if (!r) continue; let moved = false; for (let k = 0; k < 12 && !moved; k++) { await nap(100); moved = requests.length > 0 || await p.run('window.__p ? window.__p.state() !== window.__was : true').catch(() => true); }
        if (!moved) say(page, `does nothing when ${r} is filled in correctly and sent: nothing goes out and nothing on the page changes. With no mistakes it must really be sent`);
      }
      await fresh(page); // a button with nothing connected to it
      const count: number = await p.run("(window.__b = [...document.querySelectorAll('button,input[type=button]')].filter((e) => window.__p.shown(e) && !e.disabled && !(e.form && e.type !== 'button') && !e.popoverTargetElement && !e.getAttribute('commandfor') && !e.closest('summary'))).length");
      for (let i = 0; i < Math.min(count, 40); i++) {
        const chain = (await p.on('Runtime.evaluate', { expression: `(() => { const l = []; for (let e = window.__b[${i}]; e; e = e.parentNode) l.push(e); l.push(window); return l; })()` })).result, props = (await p.on('Runtime.getProperties', { objectId: chain.objectId, ownProperties: true })).result as any[]; let heard = false;
        for (const x of props) if (/^\d+$/.test(x.name) && x.value?.objectId && !heard) heard = ((await p.on('DOMDebugger.getEventListeners', { objectId: x.value.objectId })).listeners as any[]).some((l) => /^(click|pointer(down|up)|mouse(down|up)|touch(start|end))$/.test(l.type));
        if (!heard) say(page, `has a button that is not connected to anything: "${await p.run(`(window.__b[${i}].textContent.trim() || window.__b[${i}].getAttribute('aria-label') || window.__b[${i}].id).slice(0, 40)`)}"`);
      }
    }
    await size(1200);
    let path: Step[] = [];
    const steps = async (v: Visit, all: Step[]): Promise<string> => {
      await fresh((v.page ?? (pages.includes('index.html') ? 'index.html' : pages[0])).replace(/^\//, '')); let wrong = '';
      for (const [kind, a, b] of all) {
        const what = String(a ?? ''), more = String(b ?? '');
        const until = async (test: () => Promise<boolean>) => { for (let i = 0; i < 12; i++) { if (await test().catch(() => false)) return true; await nap(80); await p.run(HELP).catch(() => {}); } return false; };
        if (kind === 'fill' || kind === 'choose') { const e = await p.run(`(() => { const e = window.__p.field(${q(what)}); return e ? window.__p.set(e, ${q(more)}) || '' : 'is not on the page'; })()`); if (e) wrong = `the field "${what}" ${e}`; await nap(20); }
        else if (kind === 'press') { requests = []; const ok = await p.run(`(() => { const e = window.__p.button(${q(what)}); if (!e) return 'is not on the page'; if (e.disabled) return 'cannot be pressed'; e.focus(); setTimeout(() => e.click()); return ''; })()`); if (ok) wrong = `the button "${what}" ${ok}`; else await settle(); }
        else if (kind === 'key') { requests = []; if (chain && /^(Arrow|Home$|End$)/.test(what)) await p.run(`(() => { if (document.activeElement && document.activeElement !== document.body) return; const e = document.querySelector('[role=tab][aria-selected=true], [role=radio][aria-checked=true], [role=tab], [role=radio], [role=menuitem], [role=slider]'); e?.focus(); })()`); /* a tester forgets that a visitor gets there with the Tab key first */ const code = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Backspace: 8, Delete: 46, Home: 36, End: 35 }[what] ?? (what === 'Space' ? 32 : what.toUpperCase().charCodeAt(0)), k = what === 'Space' ? ' ' : what, text = what === 'Enter' ? '\r' : k.length === 1 ? k : undefined; await p.on('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: what, windowsVirtualKeyCode: code, text }); await p.on('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: what, windowsVirtualKeyCode: code }); await settle(); }
        else if (kind === 'reload') await fresh(new URL(await p.run('location.href')).pathname.slice(1) || 'index.html', false);
        else if (kind === 'see') { if (!(await until(() => p.run(`window.__p.has(${q(what)})`)))) wrong = `"${what}" is not visible`; }
        else if (kind === 'hide') { if (!(await until(async () => (await p.run(chain ? `window.__p.gone(${q(what)})` : `!window.__p.has(${q(what)})`))))) wrong = `"${what}" is still visible`; }
        else if (kind === 'sent') { if (!(await until(async () => requests.length > 0))) wrong = 'nothing was sent'; }
        else if (kind === 'not sent') { await nap(150); if (requests.length) wrong = 'it was sent'; }
        else if (kind === 'focus') { if (!(await until(() => p.run(`(() => { const e = window.__p.field(${q(what)}) ?? window.__p.button(${q(what)}); return !!e && (document.activeElement === e || (e.type === 'radio' && window.__p.group(e).includes(document.activeElement))); })()`)))) wrong = `the focus is on ${await p.run("document.activeElement?.id || document.activeElement?.name || document.activeElement?.tagName.toLowerCase()")}, not on "${what}"`; }
        else if (kind === 'value') { const get = `(() => { const e = window.__p.field(${q(what)}); if (e && e.type === 'radio') return window.__p.chosen(e, ${q(more)}); if (e && e.tagName !== 'BUTTON') return e.type === 'checkbox' ? String(e.checked) : String(/^(INPUT|SELECT|TEXTAREA|OUTPUT|METER|PROGRESS)$/.test(e.tagName) ? e.value : e.textContent.trim()); const b = e ?? window.__p.button(${q(what)}); return b ? ['aria-pressed', 'aria-checked', 'aria-selected', 'aria-expanded'].map((x) => b.getAttribute(x)).find((x) => x !== null) ?? b.textContent.trim() : null; })()`; if (!(await until(async () => (await p.run(get)) === more || (chain && !!more && (await p.run(`(() => { const e = window.__p.field(${q(what)}); return !!e && /^(LI|TR|TD|DIV|P|ARTICLE|SECTION)$/.test(e.tagName) && window.__p.shown(e) && (' ' + e.innerText.replace(/\\s+/g, ' ').trim() + ' ').includes(' ' + ${q(more)} + ' '); })()`))) || (chain && (await p.run(`window.__p.button(${q(what)})?.textContent.trim() ?? null`)) === more)))) wrong = `the field "${what}" holds ${q(await p.run(get))}, not ${q(more)}`; }
        else if (kind === 'count') { const get = `window.__p.count(${q(what)})`; if (!(await until(async () => (await p.run(get)) === Number(b)))) wrong = `there are ${await p.run(get)} visible "${what}", not ${b}`; }
        if (wrong) { wrong += ` (step ${q([kind, a, b].filter((x) => x !== undefined))})${chain ? `. ${await p.run('window.__p.now()').catch(() => '')}` : ''}`; break; }
      }
      return wrong;
    };
    for (const v of own.visits) {
      let all = v.do, wrong = v.skip ? '' : await steps(v, all);
      if (chain && path.length && !v.page && /^the (button|field) ".*" is not on the page/.test(wrong)) { const longer = [...path, ...v.do]; if (longer.length < 60 && !(await steps(v, longer))) { wrong = ''; all = longer; } }
      if (v.skip) continue; path = all;
      if (wrong) problems.push(`Page check "${v.name}" failed: ${wrong}`); else done++;
    }
    for (const e of new Set(errors)) problems.push(`The page has an error: ${e.slice(0, 200)}`);
  });
  return { problems, done };
}
