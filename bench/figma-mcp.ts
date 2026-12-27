// Gives other agents plain Figma access for a fair comparison: run code, read a layer, take a screenshot. No Prose rules or layout format.
import { createInterface } from 'node:readline';
import { Figma } from '../packs/figma/bridge.ts';

const tools = [
  { name: 'run', description: 'Run Figma Plugin API JavaScript on the current page. `figma` is available, await works, return a value to see it. Load fonts with figma.loadFontAsync before setting text.', inputSchema: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] } },
  { name: 'read', description: 'Read a layer and everything in it: type, name, position, size, layout, fill, text.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'layers', description: 'List the top-level layers on the current page.', inputSchema: { type: 'object', properties: {} } },
  { name: 'screenshot', description: 'Take a PNG screenshot of a layer.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
];
const send = (m: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
let figma: Figma | undefined;
for await (const line of createInterface({ input: process.stdin })) {
  let m: any;
  try { m = JSON.parse(line); } catch { continue; }
  if (m.id === undefined) continue;
  if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'figma', version: '0.0.1' } } });
  else if (m.method === 'tools/list') send({ id: m.id, result: { tools } });
  else if (m.method === 'ping') send({ id: m.id, result: {} });
  else if (m.method === 'tools/call') {
    try {
      if (!tools.some((t) => t.name === m.params.name)) throw new Error('Unknown tool');
      figma ??= await Figma.connect();
      const r = await figma.call(m.params.name, m.params.arguments ?? {});
      const content = m.params.name === 'screenshot' ? [{ type: 'image', data: r.png, mimeType: 'image/png' }] : [{ type: 'text', text: JSON.stringify(r).slice(0, 12000) }];
      send({ id: m.id, result: { content } });
    } catch (e) { send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: String((e as Error).message) }] } }); }
  } else send({ id: m.id, error: { code: -32601, message: 'Method not found' } });
}
figma?.close();
