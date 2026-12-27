import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const PORT = 3877;
const dir = join(import.meta.dirname, '../../.prose');
/** Names the plugin code that belongs to this Prose, so an older copy still open in Figma is noticed. */
export const pluginBuild = (): string => createHash('sha256').update(readFileSync(join(import.meta.dirname, 'plugin/code.js'))).digest('hex').slice(0, 12);
export const oldPlugin = (where: { build?: string }): string | undefined => (where.build === pluginBuild() ? undefined : 'Figma still runs an older copy of the Prose plugin. Run "npm run plugin", then close the Prose plugin in Figma and open it again');
export function token(): string {
  const file = join(dir, 'bridge-token');
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, randomBytes(24).toString('hex'), { mode: 0o600 });
  }
  return readFileSync(file, 'utf8').trim();
}
