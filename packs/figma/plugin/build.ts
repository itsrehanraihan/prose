// Makes plugin/dist, the folder Figma imports. It carries this computer's private bridge token, so git ignores it.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pluginBuild, token } from '../token.ts';

const here = import.meta.dirname, dist = join(here, 'dist');
mkdirSync(dist, { recursive: true });
copyFileSync(join(here, 'manifest.json'), join(dist, 'manifest.json'));
writeFileSync(join(dist, 'code.js'), readFileSync(join(here, 'code.js'), 'utf8').replace('__BUILD__', pluginBuild()));
writeFileSync(join(dist, 'ui.html'), readFileSync(join(here, 'ui.html'), 'utf8').replace('__TOKEN__', token()), { mode: 0o600 });
console.log(`Plugin ready. In Figma: Plugins > Development > Import plugin from manifest\n${join(dist, 'manifest.json')}`);
