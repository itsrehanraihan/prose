// Runs inside Figma. Adds designs, reads them back, takes screenshots and undoes its own work.
// It never changes layers it did not create, except through `run`, which only works on a "Prose Bench" page.
figma.showUI(__html__, { width: 260, height: 96, themeColors: true });

var history = []; // newest last: { id, nodes, variables, collections, styles, print }
var ALIGN = { start: 'MIN', center: 'CENTER', end: 'MAX', between: 'SPACE_BETWEEN' };

function rgb(hex) {
  return { r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255 };
}
function hex(c) {
  return '#' + [c.r, c.g, c.b].map(function (v) { return ('0' + Math.round(v * 255).toString(16)).slice(-2); }).join('').toUpperCase();
}
function solid(variable, value) {
  return figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: rgb(value) }, 'color', variable);
}

async function prepareStyle(style, tx) {
  var folder = 'Prose/' + style.name;
  var collections = await figma.variables.getLocalVariableCollectionsAsync();
  var collection = collections.find(function (c) { return c.name === folder; });
  if (!collection) {
    collection = figma.variables.createVariableCollection(folder);
    tx.collections.push(collection.id);
  }
  var mode = collection.modes[0].modeId;
  var existing = (await figma.variables.getLocalVariablesAsync('COLOR')).filter(function (v) { return v.variableCollectionId === collection.id; });
  var colors = {};
  for (var name of Object.keys(style.colors)) {
    var variable = existing.find(function (v) { return v.name === name; });
    if (variable) {
      var now = variable.valuesByMode[mode];
      if (!now || now.r === undefined || hex(now) !== style.colors[name].toUpperCase()) throw new Error('Color "' + name + '" in ' + folder + ' has another value. Use a new style name so existing designs stay unchanged.');
    } else {
      variable = figma.variables.createVariable(name, collection, 'COLOR');
      tx.variables.push(variable.id);
      variable.setValueForMode(mode, rgb(style.colors[name]));
    }
    colors[name] = variable;
  }
  var local = await figma.getLocalTextStylesAsync();
  var texts = {};
  for (var key of Object.keys(style.text)) {
    var spec = style.text[key];
    var font = { family: spec.font || style.font, style: spec.weight };
    await figma.loadFontAsync(font);
    var full = folder + '/' + key;
    var ts = local.find(function (s) { return s.name === full; });
    if (ts && (ts.fontSize !== spec.size || ts.fontName.family !== font.family || ts.fontName.style !== font.style)) throw new Error('Text style "' + full + '" has other settings. Use a new style name.');
    if (!ts) {
      ts = figma.createTextStyle();
      tx.styles.push(ts.id);
      ts.name = full;
      ts.fontName = font;
      ts.fontSize = spec.size;
      ts.lineHeight = { unit: 'PIXELS', value: spec.line };
      if (spec.track) ts.letterSpacing = { unit: 'PERCENT', value: spec.track };
    }
    texts[key] = { style: ts, font: font };
  }
  return { colors: colors, texts: texts, values: style.colors, made: [], later: [] };
}

function setSize(node, w, h) {
  if (typeof w === 'number' || typeof h === 'number') node.resize(typeof w === 'number' ? w : node.width, typeof h === 'number' ? h : node.height);
  node.layoutSizingHorizontal = w === 'fill' ? 'FILL' : w === 'hug' ? 'HUG' : 'FIXED';
  node.layoutSizingVertical = h === 'fill' ? 'FILL' : h === 'hug' ? 'HUG' : 'FIXED';
}

async function create(spec, parent, kit) {
  var node;
  if (spec.type === 'frame') {
    node = figma.createFrame();
    kit.made.push(node);
    node.name = spec.name;
    parent.appendChild(node);
    node.layoutMode = spec.dir === 'row' ? 'HORIZONTAL' : 'VERTICAL';
    node.itemSpacing = spec.gap;
    node.paddingTop = spec.pad[0]; node.paddingRight = spec.pad[1]; node.paddingBottom = spec.pad[2]; node.paddingLeft = spec.pad[3];
    node.primaryAxisAlignItems = ALIGN[spec.justify];
    node.counterAxisAlignItems = ALIGN[spec.align];
    node.fills = spec.fill ? [solid(kit.colors[spec.fill], kit.values[spec.fill])] : [];
    if (spec.stroke) { node.strokes = [solid(kit.colors[spec.stroke], kit.values[spec.stroke])]; node.strokeWeight = 1; }
    node.cornerRadius = spec.radius;
    node.clipsContent = false;
    setSize(node, spec.w, spec.h);
    for (var child of spec.children) await create(child, node, kit);
  } else if (spec.type === 'text') {
    node = figma.createText();
    kit.made.push(node);
    var t = kit.texts[spec.style];
    node.fontName = t.font;
    node.characters = spec.text;
    await node.setTextStyleIdAsync(t.style.id);
    node.name = spec.name;
    node.fills = [solid(kit.colors[spec.color], kit.values[spec.color])];
    node.textAlignHorizontal = spec.align.toUpperCase();
    parent.appendChild(node);
    if (spec.w === 'hug') node.textAutoResize = 'WIDTH_AND_HEIGHT';
    else {
      node.textAutoResize = 'HEIGHT';
      if (typeof spec.w === 'number') node.resize(spec.w, node.height);
      else node.layoutSizingHorizontal = 'FILL';
    }
  } else if (spec.type === 'icon') {
    node = figma.createNodeFromSvg(spec.svg);
    kit.made.push(node);
    node.name = spec.name;
    parent.appendChild(node);
    node.fills = [];
    node.rescale(spec.size / 24);
    node.findAll(function () { return true; }).forEach(function (part) {
      if (part.strokes && part.strokes.length) part.strokes = [solid(kit.colors[spec.color], kit.values[spec.color])];
      part.name = 'shape';
    });
  } else if (spec.type === 'drawing') {
    node = figma.createFrame();
    kit.made.push(node);
    node.name = spec.name;
    parent.appendChild(node);
    node.fills = [];
    node.clipsContent = false;
    setSize(node, spec.w, spec.h);
    kit.later.push(function () { return draw(spec, node, kit); }); // its real width is known when everything else is in place
  } else {
    node = figma.createRectangle();
    kit.made.push(node);
    node.name = spec.name;
    parent.appendChild(node);
    node.fills = [solid(kit.colors[spec.fill], kit.values[spec.fill])];
    node.cornerRadius = spec.radius;
    setSize(node, spec.w, spec.h);
  }
  return node;
}

var round = function (v) { return Math.round(v * 100) / 100; };
// Straight lines, or a smooth curve through every point that never leaves the drawing.
function pathOf(p, curve, w, h) {
  var d = 'M ' + round(p[0][0]) + ' ' + round(p[0][1]);
  var inside = function (v, max) { return round(Math.min(max, Math.max(0, v))); };
  for (var i = 1; i < p.length; i++) {
    var a = p[i - 1], b = p[i], before = p[i - 2] || a, after = p[i + 1] || b;
    if (!curve || p.length < 3) { d += ' L ' + round(b[0]) + ' ' + round(b[1]); continue; }
    d += ' C ' + inside(a[0] + (b[0] - before[0]) / 6, w) + ' ' + inside(a[1] + (b[1] - before[1]) / 6, h) + ' ' + inside(b[0] - (after[0] - a[0]) / 6, w) + ' ' + inside(b[1] - (after[1] - a[1]) / 6, h) + ' ' + round(b[0]) + ' ' + round(b[1]);
  }
  return d;
}
async function draw(spec, frame, kit) {
  var w = frame.width, h = frame.height;
  var place = function (at) { return [at[0] / 100 * w, at[1] / 100 * h]; };
  var keep = function (v, size, max) { return Math.max(0, Math.min(max - size, v)); };
  for (var m of spec.marks) {
    var node, paint = [solid(kit.colors[m.color], kit.values[m.color])];
    if (m.kind === 'line') {
      node = figma.createVector();
      frame.appendChild(node);
      var points = m.points.map(place);
      node.vectorPaths = [{ windingRule: 'NONE', data: pathOf(points, m.curve, w, h) }];
      node.fills = [];
      node.strokes = paint;
      node.strokeWeight = m.size;
      node.strokeCap = 'ROUND';
      node.strokeJoin = 'ROUND';
    } else if (m.kind === 'shape') {
      node = figma.createVector();
      frame.appendChild(node);
      var corners = m.points.map(place);
      node.vectorPaths = [{ windingRule: 'NONZERO', data: pathOf(corners.concat([corners[0]]), m.curve, w, h) + ' Z' }];
      node.fills = paint;
      node.strokes = [];
    } else if (m.kind === 'circle') {
      node = figma.createEllipse();
      frame.appendChild(node);
      var d = Math.max(0.02, m.size / 100 * Math.min(w, h)), o = place(m.at), turn = Math.PI * 2;
      node.resize(d, d);
      node.x = keep(o[0] - d / 2, d, w); node.y = keep(o[1] - d / 2, d, h);
      if (m.line) { node.fills = []; node.strokes = paint; node.strokeWeight = m.line; node.strokeAlign = 'INSIDE'; } else { node.fills = paint; node.strokes = []; }
      if (m.from > 0 || m.to < 100) node.arcData = { startingAngle: turn * (m.from / 100 - 0.25), endingAngle: turn * (m.to / 100 - 0.25), innerRadius: 0 };
    } else if (m.kind === 'dot') {
      node = figma.createEllipse();
      frame.appendChild(node);
      node.resize(m.size, m.size);
      var c = place(m.at);
      node.x = keep(c[0] - m.size / 2, m.size, w); node.y = keep(c[1] - m.size / 2, m.size, h);
      node.fills = paint;
    } else {
      node = figma.createText();
      frame.appendChild(node);
      var t = kit.texts[m.style], l = place(m.at);
      node.fontName = t.font;
      node.characters = m.text;
      await node.setTextStyleIdAsync(t.style.id);
      node.fills = paint;
      node.textAutoResize = 'WIDTH_AND_HEIGHT';
      node.x = keep(l[0] - node.width / 2, node.width, w); node.y = keep(l[1] - node.height / 2, node.height, h); // centered on its point, always inside
    }
    node.name = m.name;
    if ('constraints' in node) node.constraints = { horizontal: 'SCALE', vertical: 'SCALE' };
  }
}

function freeSpot(except) {
  var right = null;
  figma.currentPage.children.forEach(function (n) {
    if (n.id !== except && n.width !== undefined) right = Math.max(right === null ? -Infinity : right, n.x + n.width);
  });
  return right === null ? 0 : Math.round(right + 80);
}

function readNode(n, origin) {
  var box = n.absoluteTransform;
  var s = { id: n.id, type: n.type, name: n.name, x: box[0][2] - origin.x, y: box[1][2] - origin.y, w: n.width, h: n.height, visible: n.visible };
  if ('opacity' in n && n.opacity !== 1) s.opacity = n.opacity;
  if ('layoutMode' in n) s.layout = n.layoutMode;
  if (n.layoutPositioning === 'ABSOLUTE') s.absolute = true;
  if ('fills' in n) {
    var fills = n.fills === figma.mixed ? null : n.fills.filter(function (f) { return f.visible !== false && f.opacity !== 0; });
    if (!fills) s.paint = 'other';
    else if (!fills.length) s.paint = 'none';
    else {
      var top = fills[fills.length - 1];
      var plain = top.type === 'SOLID' && (top.opacity === undefined || top.opacity === 1);
      s.paint = plain ? 'solid' : 'other';
      if (plain) { s.fill = hex(top.color); s.fillBound = !!(top.boundVariables && top.boundVariables.color) || (typeof n.fillStyleId === 'string' && n.fillStyleId !== ''); }
    }
  }
  if ((n.type === 'VECTOR' || n.type === 'ELLIPSE') && n.strokes && n.strokes.length && n.strokes[0].type === 'SOLID') s.line = hex(n.strokes[0].color);
  if (n.type === 'TEXT') {
    s.text = n.characters;
    if (n.fontSize !== figma.mixed) s.fontSize = n.fontSize;
    s.bold = n.fontName !== figma.mixed && /bold|black|heavy/i.test(n.fontName.style);
    s.textStyled = typeof n.textStyleId === 'string' && n.textStyleId !== '';
    s.resize = n.textAutoResize;
  }
  if (n.children) s.children = n.children.map(function (c) { return readNode(c, origin); });
  return s;
}
function read(n) {
  var m = n.absoluteTransform;
  return readNode(n, { x: m[0][2], y: m[1][2] });
}
function hash(text) {
  var h = 2166136261;
  for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16) + ':' + text.length;
}
function printOf(nodes) {
  return hash(JSON.stringify(nodes.map(function (n) { return [n.x, n.y, read(n)]; })));
}
async function inventory() {
  return {
    nodes: figma.currentPage.children.map(function (n) { return n.id; }),
    collections: (await figma.variables.getLocalVariableCollectionsAsync()).map(function (c) { return c.id; }),
    variables: (await figma.variables.getLocalVariablesAsync()).map(function (v) { return v.id; }),
    styles: (await figma.getLocalTextStylesAsync()).concat(await figma.getLocalPaintStylesAsync(), await figma.getLocalEffectStylesAsync()).map(function (s) { return s.id; }),
  };
}
async function getNode(id) {
  var n = await figma.getNodeByIdAsync(id);
  if (!n || n.removed) throw new Error('Layer ' + id + ' was not found');
  return n;
}
async function removeAll(tx) {
  for (var id of tx.nodes) { var n = await figma.getNodeByIdAsync(id); if (n && !n.removed) n.remove(); }
  for (var sid of tx.styles) { var s = await figma.getStyleByIdAsync(sid); if (s) s.remove(); }
  for (var vid of tx.variables) { var v = await figma.variables.getVariableByIdAsync(vid); if (v) v.remove(); }
  for (var cid of tx.collections) { var c = await figma.variables.getVariableCollectionByIdAsync(cid); if (c) c.remove(); }
}

var marked = null;
function benchOnly() {
  if (figma.currentPage.name.indexOf('Prose Bench') !== 0) throw new Error('This only works on a page named "Prose Bench"');
}
function newSince(before, after) {
  var tx = { id: 'tx' + Date.now() + '-' + history.length };
  ['nodes', 'variables', 'collections', 'styles'].forEach(function (k) { tx[k] = after[k].filter(function (id) { return before[k].indexOf(id) < 0; }); });
  if (tx.nodes.length + tx.variables.length + tx.collections.length + tx.styles.length) history.push(tx);
  return tx;
}

var commands = {
  ping: async function () { return { build: '__BUILD__', file: figma.root.name, fileKey: figma.fileKey, page: figma.currentPage.name, layers: figma.currentPage.children.length, undoSteps: history.length }; },

  build: async function (args) {
    var tx = { id: 'tx' + Date.now() + '-' + history.length, nodes: [], variables: [], collections: [], styles: [] };
    var kit;
    try {
      kit = await prepareStyle(args.layout.style, tx);
      var spec = args.layout.root;
      var holder = { appendChild: function (n) { figma.currentPage.appendChild(n); tx.nodes.push(n.id); } };
      var root = await create(spec, holder, kit);
      for (var step of kit.later) await step();
      root.x = freeSpot(root.id);
      root.y = 0;
      root.setPluginData('prose', tx.id);
      tx.print = printOf([root]);
      history.push(tx);
      figma.commitUndo();
      return { tx: tx.id, rootId: root.id, state: read(root) };
    } catch (e) {
      if (kit) kit.made.forEach(function (n) { if (!n.removed) n.remove(); });
      await removeAll(tx); // a half-built design is never left behind
      throw e;
    }
  },

  // Opens the page with this name, or adds it.
  page: async function (args) {
    var page = figma.root.children.find(function (p) { return p.name === args.name; });
    if (!page) { page = figma.createPage(); page.name = args.name; }
    await figma.setCurrentPageAsync(page);
    return { page: page.name, layers: page.children.length };
  },
  // Which of these font families have a Regular, and which a Medium.
  fonts: async function (args) {
    var all = await figma.listAvailableFontsAsync(), found = {};
    all.forEach(function (f) { var n = f.fontName; if (args.names.indexOf(n.family) >= 0) (found[n.family] = found[n.family] || []).push(n.style); });
    return found;
  },
  // Puts finished designs under each other in one frame. Only designs made by Prose are accepted.
  stack: async function (args) {
    var nodes = [];
    for (var id of args.ids) { var n = await getNode(id); if (!n.getPluginData('prose')) throw new Error('Layer ' + id + ' was not made by Prose'); nodes.push(n); }
    var frame = figma.createFrame();
    figma.currentPage.appendChild(frame);
    frame.name = args.name;
    frame.layoutMode = 'VERTICAL';
    frame.itemSpacing = 0;
    frame.fills = nodes[0].fills;
    frame.layoutSizingHorizontal = 'HUG'; frame.layoutSizingVertical = 'HUG';
    frame.x = nodes[0].x; frame.y = 0;
    nodes.forEach(function (n) { frame.appendChild(n); });
    var tx = { id: 'tx' + Date.now() + '-' + history.length, nodes: [frame.id], variables: [], collections: [], styles: [] };
    history.push(tx);
    figma.commitUndo();
    return { tx: tx.id, rootId: frame.id, state: read(frame) };
  },

  // A copy of a page made by `stack`, with some sections replaced. The page itself is not changed.
  revise: async function (args) {
    var page = await getNode(args.id), fresh = {};
    if (page.type !== 'FRAME' || !page.children.length || !page.children.every(function (c) { return c.getPluginData('prose'); })) throw new Error('Layer ' + args.id + ' is not a page made by Prose');
    for (var key of Object.keys(args.swaps)) {
      var n = await getNode(args.swaps[key]);
      if (!n.getPluginData('prose') || n.parent !== figma.currentPage || !page.children[key]) throw new Error('Section ' + key + ' cannot be replaced');
      fresh[key] = n;
    }
    var copy = page.clone();
    figma.currentPage.appendChild(copy);
    copy.name = args.name;
    copy.y = page.y;
    for (var k of Object.keys(fresh)) { copy.children[k].remove(); copy.insertChild(Number(k), fresh[k]); }
    copy.x = freeSpot(copy.id);
    var tx = { id: 'tx' + Date.now() + '-' + history.length, nodes: [copy.id], variables: [], collections: [], styles: [] };
    history.push(tx);
    figma.commitUndo();
    return { tx: tx.id, rootId: copy.id, state: read(copy) };
  },

  // Real photos. Every picture place with the same name gets the photo. A photo that holds text also gets a soft shade, darker where `shade` says. `top` darkens the upper edge on its own, for a menu on a bright sky.
  photos: async function (args) {
    var root = await getNode(args.id), placed = [];
    if (!root.getPluginData('prose') && !(root.children || []).every(function (c) { return c.getPluginData('prose'); })) throw new Error('Layer ' + args.id + ' was not made by Prose');
    for (var p of args.photos) {
      var image = figma.createImage(figma.base64Decode(p.data)), size = await image.getSizeAsync(); // wait until the photo is loaded
      root.findAll(function (n) { return 'fills' in n && p.names.indexOf(n.name.replace(/^image\//, '')) >= 0 && /^image\//.test(n.name); }).forEach(function (n) {
        var fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: image.hash }];
        if (n.children && n.children.length) {
          var c = rgb(args.ink), dark = function (a) { return { r: c.r, g: c.g, b: c.b, a: a }; };
          fills.push({ type: 'GRADIENT_LINEAR', gradientTransform: [[0, -1, 1], [1, 0, 0]], gradientStops: [{ position: 0, color: dark(args.shade) }, { position: 0.65, color: dark(args.shade * 0.35) }].concat(args.top ? [{ position: 0.8, color: dark(args.shade * 0.3) }] : [], [{ position: 1, color: dark(args.top || args.shade * 0.15) }]) });
        }
        n.fills = fills;
        placed.push(n.name + ' ' + size.width + 'x' + size.height);
      });
    }
    figma.commitUndo();
    return { placed: placed };
  },
  // A picture of one layer without what it holds, to measure how readable the text on it is.
  bare: async function (args) {
    var n = await getNode(args.id), shown = n.children.filter(function (c) { return c.visible; });
    shown.forEach(function (c) { c.visible = false; });
    try { return { png: figma.base64Encode(await n.exportAsync({ format: 'PNG', constraint: { type: 'WIDTH', value: 480 } })) }; }
    finally { shown.forEach(function (c) { c.visible = true; }); }
  },

  layers: async function () { return figma.currentPage.children.map(function (n) { return { id: n.id, name: n.name, type: n.type }; }); },

  read: async function (args) { return read(await getNode(args.id)); },

  screenshot: async function (args) {
    var n = await getNode(args.id);
    var scale = Math.min(args.scale || 1, Math.min(args.max || 1600, 8000) / Math.max(n.width, n.height));
    var bytes = await n.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } });
    return { png: figma.base64Encode(bytes), w: Math.round(n.width * scale), h: Math.round(n.height * scale) };
  },

  undo: async function (args) {
    var tx = history[history.length - 1];
    if (!tx) throw new Error('Nothing to undo');
    if (args.tx && args.tx !== tx.id) throw new Error('Only the latest step can be undone');
    var nodes = [];
    for (var id of tx.nodes) { var n = await figma.getNodeByIdAsync(id); if (n && !n.removed) nodes.push(n); }
    if (tx.print && !args.force && nodes.length && printOf(nodes) !== tx.print) throw new Error('This design was edited after Prose made it. Undo would delete those edits.');
    await removeAll(tx);
    history.pop();
    figma.commitUndo();
    return { undone: tx.id };
  },

  // A short code for everything on the page, used to prove that undo restored it.
  fingerprint: async function () {
    var inv = await inventory();
    return { print: hash(JSON.stringify([printOf(figma.currentPage.children), inv])) };
  },

  // For benchmarks of agents that reach Figma another way: mark the page, then make everything new since then undoable.
  mark: async function () { benchOnly(); marked = await inventory(); return marked; },
  // `since` lets the runner continue after the plugin was closed and reopened.
  adopt: async function (args) {
    benchOnly();
    marked = args.since || marked;
    if (!marked) throw new Error('mark the page first');
    var tx = newSince(marked, await inventory());
    marked = null;
    return { created: tx.nodes };
  },

  // Free-form Plugin API code, for benchmarking other agents.
  run: async function (args) {
    benchOnly();
    var before = await inventory();
    var result, failure;
    try { result = await new Function('figma', 'return (async function () {' + args.code + '\n})()')(figma); } catch (e) { failure = e; }
    var tx = newSince(before, await inventory());
    if (failure) throw failure;
    var text;
    try { text = JSON.stringify(result === undefined ? null : result); } catch (e) { text = String(result); }
    return { result: text.slice(0, 4000), created: tx.nodes };
  },
};

var queue = Promise.resolve();
figma.ui.onmessage = function (msg) {
  queue = queue.then(async function () {
    try {
      if (!Object.prototype.hasOwnProperty.call(commands, msg.cmd)) throw new Error('Unknown command ' + msg.cmd);
      figma.ui.postMessage({ id: msg.id, ok: true, result: await commands[msg.cmd](msg.args || {}) });
    } catch (e) {
      figma.ui.postMessage({ id: msg.id, ok: false, error: String((e && e.message) || e) });
    }
  });
  return queue;
};
