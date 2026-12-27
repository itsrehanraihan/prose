// A small stand-in for Figma's Plugin API. It enforces the API rules that usually break plugins, not real layout.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

export function fakeFigma() {
  let n = 0;
  const nodes = new Map<string, any>(), vars = new Map<string, any>(), cols = new Map<string, any>(), styles = new Map<string, any>(), fonts = new Set<string>();
  const page: any = { type: 'PAGE', name: 'Page 1', children: [], appendChild(c: any) { attach(c, page); } };
  const attach = (c: any, p: any) => { if (c.parent) c.parent.children = c.parent.children.filter((x: any) => x !== c); c.parent = p; p.children.push(c); };
  class Node {
    [k: string]: any;
    constructor(type: string) {
      Object.assign(this, { id: `1:${++n}`, type, name: type, x: 0, y: 0, width: 100, height: 100, visible: true, opacity: 1, removed: false, parent: null, fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }], strokes: [], _h: 'FIXED', _v: 'FIXED' });
      if (type === 'FRAME') Object.assign(this, { children: [], layoutMode: 'NONE' });
      if (type === 'TEXT') Object.assign(this, { _chars: '', fontName: { family: 'Inter', style: 'Regular' }, fontSize: 12, textStyleId: '', textAutoResize: 'WIDTH_AND_HEIGHT' });
      nodes.set(this.id, this);
      attach(this, page);
    }
    get absoluteTransform() { let x = this.x, y = this.y, p = this.parent; while (p && p.type !== 'PAGE') { x += p.x; y += p.y; p = p.parent; } return [[1, 0, x], [0, 1, y]]; }
    get characters() { return this._chars; }
    set characters(v: string) { if (!fonts.has(JSON.stringify(this.fontName))) throw new Error('unloaded font'); this._chars = v; }
    set layoutSizingHorizontal(v: string) { this.size('_h', v); }
    set layoutSizingVertical(v: string) { this.size('_v', v); }
    size(k: string, v: string) {
      if (v === 'FILL' && (!this.parent || !this.parent.layoutMode || this.parent.layoutMode === 'NONE')) throw new Error('FILL can only be set on children of auto-layout frames');
      if (v === 'HUG' && this.type !== 'TEXT' && this.layoutMode === 'NONE') throw new Error('HUG can only be set on auto-layout frames');
      if (v === 'HUG' && this.type === 'RECTANGLE') throw new Error('HUG is not valid on a rectangle');
      this[k] = v;
    }
    appendChild(c: any) { attach(c, this); }
    resize(w: number, h: number) { if (w < 0.01 || h < 0.01) throw new Error('size too small'); this.width = w; this.height = h; }
    rescale(s: number) { this.width *= s; this.height *= s; }
    remove() { this.removed = true; nodes.delete(this.id); if (this.parent) this.parent.children = this.parent.children.filter((x: any) => x !== this); (this.children ?? []).slice().forEach((c: any) => c.remove()); }
    findAll(f: any): any[] { return (this.children ?? []).flatMap((c: any) => [...(f(c) ? [c] : []), ...(c.findAll ? c.findAll(f) : [])]); }
    async setTextStyleIdAsync(id: string) { const s = styles.get(id); if (!s) throw new Error('no style'); this.textStyleId = id; this.fontSize = s.fontSize; this.fontName = s.fontName; }
    setPluginData() {}
    async exportAsync() { return new Uint8Array([1, 2, 3]); }
  }
  const replies: any[] = [];
  const figma: any = {
    mixed: Symbol('mixed'), root: { name: 'Test file' }, currentPage: page, showUI() {}, commitUndo() {},
    ui: { postMessage: (m: any) => replies.push(m), onmessage: null },
    createFrame: () => new Node('FRAME'), createText: () => new Node('TEXT'), createRectangle: () => new Node('RECTANGLE'), createEllipse: () => new Node('ELLIPSE'), createVector: () => new Node('VECTOR'),
    createNodeFromSvg(svg: string) { if (!svg.startsWith('<svg')) throw new Error('bad svg'); const f = new Node('FRAME'); f.width = f.height = 24; const v = new Node('VECTOR'); v.strokes = [{ type: 'SOLID' }]; f.appendChild(v); return f; },
    loadFontAsync: async (f: any) => { fonts.add(JSON.stringify(f)); },
    getNodeByIdAsync: async (id: string) => nodes.get(id) ?? null,
    getStyleByIdAsync: async (id: string) => styles.get(id) ?? null,
    createTextStyle() { const id = `S:${++n}`; const s: any = { id, name: '', fontSize: 12, fontName: { family: 'Inter', style: 'Regular' }, remove: () => styles.delete(id) }; styles.set(id, s); return s; },
    getLocalTextStylesAsync: async () => [...styles.values()], getLocalPaintStylesAsync: async () => [], getLocalEffectStylesAsync: async () => [],
    base64Encode: (b: Uint8Array) => Buffer.from(b).toString('base64'),
    variables: {
      getLocalVariableCollectionsAsync: async () => [...cols.values()], getLocalVariablesAsync: async () => [...vars.values()],
      createVariableCollection(name: string) { const id = `C:${++n}`; const c = { id, name, modes: [{ modeId: 'm1' }], remove: () => cols.delete(id) }; cols.set(id, c); return c; },
      createVariable(name: string, c: any) { const id = `V:${++n}`; const v: any = { id, name, variableCollectionId: c.id, valuesByMode: {}, setValueForMode(m: string, x: any) { v.valuesByMode[m] = x; }, remove: () => vars.delete(id) }; vars.set(id, v); return v; },
      getVariableByIdAsync: async (id: string) => vars.get(id) ?? null, getVariableCollectionByIdAsync: async (id: string) => cols.get(id) ?? null,
      setBoundVariableForPaint: (p: any, _f: string, v: any) => ({ ...p, boundVariables: { color: { id: v.id } } }),
    },
  };
  const code = readFileSync(join(import.meta.dirname, '../packs/figma/plugin/code.js'), 'utf8');
  vm.runInNewContext(code, { figma, __html__: '', Promise, console });
  const send = async (cmd: string, args: object = {}) => {
    const id = ++n;
    await figma.ui.onmessage({ id, cmd, args });
    return replies.find((r) => r.id === id);
  };
  return { figma, page, send, vars, cols, styles, nodes };
}
