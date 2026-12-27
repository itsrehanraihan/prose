// Real Figma test: build a fixed layout, check it, undo it, and confirm the page is exactly as before. 20 times.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Figma } from '../packs/figma/bridge.ts';
import { check } from '../packs/figma/checks.ts';
import { compile } from '../packs/figma/layout.ts';
import { flag, resultsDir } from './common.ts';

const layout = compile(`screen "Banking home" h=844
  row "Top bar" as=header w=fill justify=between pad=20
    text "Hi, Sara" style=heading
    image "Avatar" w=40 h=40 radius=20
  col "Content" as=main gap=20 pad=0,20,20,20
    col "Balance" as=section w=fill fill=surface radius=20 pad=20 gap=8
      text "Total balance" style=label color=muted
      text "$12,480.50" style=title
      row "Actions" w=fill gap=12
        button "Send" w=fill
        button "Request" w=fill variant=secondary
    input "Search activity" placeholder="Name or amount"
    col "Recent activity" as=list w=fill
      text "Recent activity" style=heading
      row "Groceries" as=item w=fill justify=between
        row "Shop"
          icon "folder" size=20 color=primary
          text "Groceries"
        text "-$64.20"`);
const expect = { texts: ['Hi, Sara', 'Total balance', '$12,480.50', 'Send', 'Request', 'Groceries', '-$64.20'], width: 390, mobile: true };
const times = Number(flag('times', '20')), figma = await Figma.connect();
console.log(await figma.call('ping'));
const before = (await figma.call('fingerprint')).print;
let clean = 0;
const t = performance.now();
for (let i = 1; i <= times; i++) {
  const b = await figma.call('build', { layout });
  const r = check(b.state, expect);
  if (i === 1) {
    const s = await figma.call('screenshot', { id: b.rootId, scale: 2 });
    writeFileSync(join(resultsDir, 'plugin-check.png'), Buffer.from(s.png, 'base64'));
    writeFileSync(join(resultsDir, 'plugin-check.json'), JSON.stringify(b.state, null, 1));
    console.log(r);
  }
  await figma.call('undo', { tx: b.tx });
  const same = (await figma.call('fingerprint')).print === before;
  if (r.pass && same) clean++; else console.log(`round ${i}: checks ${r.pass ? 'passed' : 'failed'}, page ${same ? 'restored' : 'NOT restored'}`);
}
console.log(`${clean} of ${times} rounds clean, ${((performance.now() - t) / 1000 / times).toFixed(2)} s per round`);
figma.close();
process.exit(clean === times ? 0 : 1);
