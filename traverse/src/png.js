// Minimal PNG reader for elevation tiles (8-bit RGB or RGBA, not interlaced). Reading the file ourselves, rather
// than drawing it to a canvas, keeps heights exact in browsers that add noise to canvas reads for privacy.
import { unzlibSync } from "fflate";
export function decodePng(buf) {
  const b = new Uint8Array(buf), v = new DataView(buf); if (v.getUint32(0) !== 0x89504e47) throw new Error("not a PNG");
  let p = 8, w = 0, h = 0, ch = 3; const id = [];
  while (p < b.length) {
    const n = v.getUint32(p), t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    if (t === "IHDR") { w = v.getUint32(p + 8); h = v.getUint32(p + 12); if (b[p + 16] !== 8 || b[p + 20] || (b[p + 17] !== 2 && b[p + 17] !== 6)) throw new Error("unsupported PNG"); ch = b[p + 17] === 6 ? 4 : 3; }
    else if (t === "IDAT") id.push(b.subarray(p + 8, p + 8 + n)); else if (t === "IEND") break;
    p += n + 12;
  }
  let len = 0; for (const c of id) len += c.length; const z = new Uint8Array(len); len = 0; for (const c of id) { z.set(c, len); len += c.length; }
  const r = unzlibSync(z), S = w * ch, out = new Uint8Array(S * h);
  for (let y = 0; y < h; y++) {
    const f = r[y * (S + 1)], o = y * S, i0 = y * (S + 1) + 1;
    for (let x = 0; x < S; x++) {
      const a = x >= ch ? out[o + x - ch] : 0, u = y ? out[o + x - S] : 0, c = x >= ch && y ? out[o + x - S - ch] : 0; let q = 0;
      if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      out[o + x] = r[i0 + x] + q;
    }
  }
  return { w, h, ch, data: out };
}
// Terrarium encoding: height in metres = R * 256 + G + B / 256 - 32768
export function terrariumHeights(buf) {
  const { w, h, ch, data } = decodePng(buf), z = new Float32Array(w * h);
  for (let i = 0, k = 0; i < z.length; i++, k += ch) z[i] = data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768;
  return z;
}
