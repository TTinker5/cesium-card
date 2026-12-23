// Minimal PNG reader for elevation tiles (8-bit RGB or RGBA, not interlaced). Reading the file ourselves, rather
// than drawing it to a canvas, keeps heights exact in browsers that add noise to canvas reads for privacy.
import { unzlibSync } from "fflate";
export function decodePng(buf, gray) {
  const b = new Uint8Array(buf), v = new DataView(buf); if (v.getUint32(0) !== 0x89504e47) throw new Error("not a PNG");
  let p = 8, w = 0, h = 0, ch = 3; const id = [];
  while (p < b.length) {
    const n = v.getUint32(p), t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    if (t === "IHDR") { w = v.getUint32(p + 8); h = v.getUint32(p + 12); const t = b[p + 17]; if (b[p + 16] !== 8 || b[p + 20] || !(t === 2 || t === 6 || (gray && (t === 0 || t === 4)))) throw new Error("unsupported PNG"); ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[t]; }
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
// Indexed or RGB(A) PNG to packed RGB values, for map pictures whose colors stand for classes.
export function pngColors(buf) {
  const b = new Uint8Array(buf), v = new DataView(buf); let p = 8, w, h, depth, type, plte = null, trns = null; const id = [];
  while (p < b.length) { const n = v.getUint32(p), t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]), d = b.subarray(p + 8, p + 8 + n); if (t === "IHDR") { w = v.getUint32(p + 8); h = v.getUint32(p + 12); depth = b[p + 16]; type = b[p + 17]; if (b[p + 20]) throw new Error("interlaced PNG"); } else if (t === "PLTE") plte = d; else if (t === "tRNS") trns = d; else if (t === "IDAT") id.push(d); else if (t === "IEND") break; p += n + 12; }
  if (type !== 3) { const r = decodePng(buf), o = new Int32Array(r.w * r.h); for (let i = 0, k = 0; i < o.length; i++, k += r.ch) o[i] = r.ch === 4 && !r.data[k + 3] ? -1 : (r.data[k] << 16) | (r.data[k + 1] << 8) | r.data[k + 2]; return { w: r.w, h: r.h, colors: o }; }
  let len = 0; for (const c of id) len += c.length; const z = new Uint8Array(len); len = 0; for (const c of id) { z.set(c, len); len += c.length; } const r = unzlibSync(z), S = Math.ceil((w * depth) / 8), line = new Uint8Array(S), prev = new Uint8Array(S), o = new Int32Array(w * h);
  for (let y = 0; y < h; y++) { const f = r[y * (S + 1)]; for (let x = 0; x < S; x++) { const a = x ? line[x - 1] : 0, u = prev[x], c = x ? prev[x - 1] : 0; let q = 0; if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; } line[x] = r[y * (S + 1) + 1 + x] + q; } for (let x = 0; x < w; x++) { const i = (line[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1); o[y * w + x] = trns && i < trns.length && !trns[i] ? -1 : (plte[i * 3] << 16) | (plte[i * 3 + 1] << 8) | plte[i * 3 + 2]; } prev.set(line); }
  return { w, h, colors: o };
}
// Terrarium encoding: height in metres = R * 256 + G + B / 256 - 32768
export function terrariumHeights(buf) {
  const { w, h, ch, data } = decodePng(buf), z = new Float32Array(w * h);
  for (let i = 0, k = 0; i < z.length; i++, k += ch) z[i] = data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768;
  return z;
}

// One-channel PNG (gray, gray with transparency, or a gray palette) to plain values. a is the transparency, if there is any.
export function pngGray(buf) {
  const b = new Uint8Array(buf), v = new DataView(buf), type = b[25], depth = b[24]; if (v.getUint32(0) !== 0x89504e47) throw new Error("not a PNG"); if (type === 3) { const r = pngColors(buf), o = new Uint8Array(r.colors.length), a = new Uint8Array(o.length); r.colors.forEach((c, i) => { o[i] = c < 0 ? 0 : c & 255; a[i] = c < 0 ? 0 : 1; }); return { w: r.w, h: r.h, v: o, a }; }
  if (depth !== 8) throw new Error("unsupported PNG"); const r = decodePng(buf, true), n = r.w * r.h, o = new Uint8Array(n), a = r.ch % 2 ? null : new Uint8Array(n); for (let i = 0, k = 0; i < n; i++, k += r.ch) { o[i] = r.data[k]; if (a) a[i] = r.data[k + r.ch - 1]; } return { w: r.w, h: r.h, v: o, a };
}
