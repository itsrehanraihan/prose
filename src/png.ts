import { inflateSync } from 'node:zlib';

/** Reads an 8-bit RGB or RGBA picture, the only kinds Figma exports. */
export function readPng(b: Buffer) {
  let w = 0, h = 0, n = 0; const data: Buffer[] = [];
  for (let i = 8; i < b.length;) {
    const len = b.readUInt32BE(i), kind = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + len);
    if (kind === 'IHDR') {
      w = d.readUInt32BE(0); h = d.readUInt32BE(4); n = d[9] === 6 ? 4 : d[9] === 2 ? 3 : 0;
      if (!n || d[8] !== 8 || d[12]) throw new Error('Unsupported PNG');
    } else if (kind === 'IDAT') data.push(d);
    i += len + 12;
  }
  const raw = inflateSync(Buffer.concat(data)), row = w * n, px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) for (let x = 0, f = raw[y * (row + 1)]; x < row; x++) {
    const at = y * row + x, l = x >= n ? px[at - n] : 0, u = y ? px[at - row] : 0, c = x >= n && y ? px[at - row - n] : 0;
    const p = l + u - c, a1 = Math.abs(p - l), a2 = Math.abs(p - u), a3 = Math.abs(p - c);
    px[at] = raw[y * (row + 1) + 1 + x] + [0, l, u, (l + u) >> 1, a1 <= a2 && a1 <= a3 ? l : a2 <= a3 ? u : c][f];
  }
  return { w, h, at: (x: number, y: number) => '#' + px.toString('hex', y * row + x * n, y * row + x * n + 3) };
}
