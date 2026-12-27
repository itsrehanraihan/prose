// Safety mistakes that can be seen in the code itself. Only what is nearly always wrong is listed, each with how to repair it.
import { isTest, type Files } from './files.ts';

export function unsafe(files: Files, start: Files = {}): string[] {
  const out: string[] = [];
  for (const [f, text] of Object.entries(files)) {
    if (!/\.m?js$/.test(f) || isTest(f) || start[f] === text) continue;
    const code = text.replace(/^\s*(\/\/|\*|\/\*).*$/gm, ''), line = (re: RegExp) => { const m = code.match(re); return m ? `${f}, "${m[0].trim().slice(0, 60)}"` : ''; };
    for (const l of code.split('\n')) if (/(startsWith|indexOf|includes)\(\s*['"`]javascript:/.test(l) && !/toLowerCase|toUpperCase/.test(code)) { out.push(`${f}: the check for javascript: misses capitals and spaces before it. Trim the address and make it small letters first, or allow only http:, https:, mailto: and addresses without a scheme`); break; }
    if (/<\w+[^<>\n]*\s[\w-]+=\\?"(\$\{|['"`]\s*\+)/.test(code) && !/&quot;|&#34;|&#x22;/i.test(code)) out.push(`${line(/<\w+[^<>\n]*\s[\w-]+=\\?"(\$\{|['"`]\s*\+)[^\n]{0,30}/)}: text goes into an HTML attribute, but a " in it can end the attribute. Turn " into &quot; there`);
    if (/(\.(innerHTML|outerHTML)\s*\+?=|insertAdjacentHTML\()[^;]*(\$\{|\+\s*\w)/.test(code) && !/&lt;/.test(code)) out.push(`${line(/(\.(innerHTML|outerHTML)\s*\+?=|insertAdjacentHTML\()[^\n]{0,30}/)}: text becomes HTML without escaping. Use textContent and createElement`);
    if (/\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/.test(code)) out.push(`${line(/\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/)}: this runs text as code. Do it another way`);
  }
  return out;
}
