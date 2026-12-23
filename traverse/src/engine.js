// Analysis engine. Pure functions, no DOM and no network, so the same code runs in the
// browser worker and in the test suite that compares it with GDAL, PROJ, Shapely and SciPy.

// ---------- Earth ----------
export const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
const D = Math.PI / 180;
const E = Math.sqrt(E2);
const qOf = (s) => (1 - E2) * (s / (1 - E2 * s * s) - Math.log((1 - E * s) / (1 + E * s)) / (2 * E));
const QP = qOf(1);
const R_AUTH2 = (A * A * QP) / 2;
const sinAuth = (lat) => qOf(Math.sin(lat * D)) / QP;

// Ground size in metres of one unit of longitude and latitude (radians) at a latitude.
export function scaleAt(lat) {
  const s = Math.sin(lat * D), w = 1 - E2 * s * s;
  return { mx: (A * Math.cos(lat * D)) / Math.sqrt(w), my: (A * (1 - E2)) / Math.pow(w, 1.5) };
}

// Ellipsoidal area of a ring in square metres (WGS84), signed.
function ringArea(r) {
  let sum = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n];
    let dl = (b[0] - a[0]) * D;
    if (dl > Math.PI) dl -= 2 * Math.PI; else if (dl < -Math.PI) dl += 2 * Math.PI;
    // Edges as straight lines in lon/lat; Simpson keeps long edges accurate.
    const fa = sinAuth(a[1]), fb = sinAuth(b[1]), fm = sinAuth((a[1] + b[1]) / 2);
    sum += (dl * (fa + 4 * fm + fb)) / 6;
  }
  return -sum * R_AUTH2;
}
export function areaOf(g) {
  if (!g) return 0;
  if (g.type === "Polygon") return g.coordinates.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(ringArea(r)), 0);
  if (g.type === "MultiPolygon") return g.coordinates.reduce((s, p) => s + areaOf({ type: "Polygon", coordinates: p }), 0);
  if (g.type === "GeometryCollection") return g.geometries.reduce((s, x) => s + areaOf(x), 0);
  return 0;
}

// Vincenty inverse: distance in metres on WGS84. Falls back to a sphere for near-antipodal pairs.
export function distance(p, q) {
  if (p[0] === q[0] && p[1] === q[1]) return 0;
  const b = A * (1 - F), L = (q[0] - p[0]) * D;
  const U1 = Math.atan((1 - F) * Math.tan(p[1] * D)), U2 = Math.atan((1 - F) * Math.tan(q[1] * D));
  const s1 = Math.sin(U1), c1 = Math.cos(U1), s2 = Math.sin(U2), c2 = Math.cos(U2);
  let l = L, i = 0, ss, cs, sg, c2a, c2m;
  for (; i < 100; i++) {
    const sl = Math.sin(l), cl = Math.cos(l);
    ss = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl);
    if (ss === 0) return 0;
    cs = s1 * s2 + c1 * c2 * cl; sg = Math.atan2(ss, cs);
    const sa = (c1 * c2 * sl) / ss; c2a = 1 - sa * sa;
    c2m = c2a ? cs - (2 * s1 * s2) / c2a : 0;
    const C = (F / 16) * c2a * (4 + F * (4 - 3 * c2a)), l0 = l;
    l = L + (1 - C) * F * sa * (sg + C * ss * (c2m + C * cs * (2 * c2m * c2m - 1)));
    if (Math.abs(l - l0) < 1e-12) break;
  }
  if (i === 100) {
    const h = Math.sin((q[1] - p[1]) * D / 2) ** 2 + Math.cos(p[1] * D) * Math.cos(q[1] * D) * Math.sin(L / 2) ** 2;
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const u2 = (c2a * (A * A - b * b)) / (b * b);
  const AA = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const ds = B * ss * (c2m + (B / 4) * (cs * (2 * c2m * c2m - 1) - (B / 6) * c2m * (4 * ss * ss - 3) * (4 * c2m * c2m - 3)));
  return b * AA * (sg - ds);
}
export function lengthOf(g) {
  if (!g) return 0;
  const L = (c) => { let s = 0; for (let i = 1; i < c.length; i++) s += distance(c[i - 1], c[i]); return s; };
  if (g.type === "LineString") return L(g.coordinates);
  if (g.type === "MultiLineString") return g.coordinates.reduce((s, c) => s + L(c), 0);
  return 0;
}

// ---------- Grids: Web Mercator pixels at a zoom level, addressed on the ground in metres ----------
export const lonToX = (lon, z) => ((lon + 180) / 360) * 256 * 2 ** z;
export const latToY = (lat, z) => {
  const s = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * D);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z;
};
export const xToLon = (x, z) => (x / (256 * 2 ** z)) * 360 - 180;
export const yToLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (256 * 2 ** z)))) / D;

export function makeGrid(bbox, z) {
  const x0 = Math.floor(lonToX(bbox[0], z)), x1 = Math.ceil(lonToX(bbox[2], z));
  const y0 = Math.floor(latToY(bbox[3], z)), y1 = Math.ceil(latToY(bbox[1], z));
  const g = { z, x0, y0, w: x1 - x0, h: y1 - y0 };
  g.dx = new Float64Array(g.h); g.dy = new Float64Array(g.h);
  const res = (2 * Math.PI) / (256 * 2 ** z);
  for (let j = 0; j < g.h; j++) {
    const lat = yToLat(y0 + j + 0.5, z), s = scaleAt(lat);
    g.dx[j] = s.mx * res;                       // east-west ground size of a cell
    g.dy[j] = s.my * res * Math.cos(lat * D);   // north-south ground size
  }
  return g;
}
// Finest zoom that keeps the grid under a cell budget.
export function pickZoom(bbox, maxCells = 2.6e6, maxZ = 14) {
  for (let z = maxZ; z > 5; z--) {
    const w = lonToX(bbox[2], z) - lonToX(bbox[0], z), h = latToY(bbox[1], z) - latToY(bbox[3], z);
    if (w * h <= maxCells) return z;
  }
  return 5;
}
export const cellOf = (g, lon, lat) => {
  const i = Math.floor(lonToX(lon, g.z) - g.x0), j = Math.floor(latToY(lat, g.z) - g.y0);
  return i >= 0 && j >= 0 && i < g.w && j < g.h ? j * g.w + i : -1;
};
export const cellCentre = (g, k) => [xToLon(g.x0 + (k % g.w) + 0.5, g.z), yToLat(g.y0 + Math.floor(k / g.w) + 0.5, g.z)];
export const gridBbox = (g) => [xToLon(g.x0, g.z), yToLat(g.y0 + g.h, g.z), xToLon(g.x0 + g.w, g.z), yToLat(g.y0, g.z)];
export function bilinear(g, a, lon, lat) {
  const x = lonToX(lon, g.z) - g.x0 - 0.5, y = latToY(lat, g.z) - g.y0 - 0.5;
  if (x < -0.5 || y < -0.5 || x > g.w - 0.5 || y > g.h - 0.5) return NaN;
  const i = Math.max(0, Math.min(g.w - 2, Math.floor(x))), j = Math.max(0, Math.min(g.h - 2, Math.floor(y)));
  const u = Math.max(0, Math.min(1, x - i)), v = Math.max(0, Math.min(1, y - j)), k = j * g.w + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + g.w] * (1 - u) + a[k + g.w + 1] * u) * v;
}
export function maskArea(g, m) {
  let s = 0;
  for (let j = 0; j < g.h; j++) { let n = 0; for (let i = 0, k = j * g.w; i < g.w; i++, k++) if (m[k]) n++; s += n * g.dx[j] * g.dy[j]; }
  return s;
}

// ---------- Terrain ----------
// Horn (1981), the method behind gdaldem and ArcGIS. kind: slope (deg), aspect (deg, -1 flat), shade (0-1).
export function terrain(g, dem, kind) {
  const { w, h } = g, out = new Float32Array(w * h).fill(NaN);
  const az = 315 * D, alt = 45 * D;
  for (let j = 1; j < h - 1; j++) {
    const ix = 1 / (8 * g.dx[j]), iy = 1 / (8 * g.dy[j]);
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      const a = dem[k - w - 1], b = dem[k - w], c = dem[k - w + 1], d = dem[k - 1], f = dem[k + 1], p = dem[k + w - 1], q = dem[k + w], r = dem[k + w + 1];
      const zx = (c + 2 * f + r - a - 2 * d - p) * ix, zy = (p + 2 * q + r - a - 2 * b - c) * iy;
      if (kind === "slope") out[k] = Math.atan(Math.hypot(zx, zy)) / D;
      else if (kind === "aspect") out[k] = zx === 0 && zy === 0 ? -1 : (Math.atan2(-zx, zy) / D + 360) % 360;
      else {
        const s = Math.atan(Math.hypot(zx, zy)), as = Math.atan2(-zx, zy);
        out[k] = Math.max(0, Math.sin(alt) * Math.cos(s) + Math.cos(alt) * Math.sin(s) * Math.cos(az - as));
      }
    }
  }
  return out;
}

// ---------- Water ----------
class Heap { // min-heap on (key, insertion order)
  constructor(n) { this.k = new Float64Array(n + 1); this.o = new Uint32Array(n + 1); this.v = new Int32Array(n + 1); this.n = 0; this.c = 0; }
  push(key, val) {
    const { k, o, v } = this; let i = ++this.n; const c = this.c++;
    while (i > 1) { const p = i >> 1; if (k[p] <= key) break; k[i] = k[p]; o[i] = o[p]; v[i] = v[p]; i = p; }
    k[i] = key; o[i] = c; v[i] = val;
  }
  pop() {
    const { k, o, v } = this, top = v[1], key = k[this.n], c = o[this.n], val = v[this.n]; this.n--;
    let i = 1;
    for (;;) {
      let q = 2 * i; if (q > this.n) break;
      if (q < this.n && (k[q + 1] < k[q] || (k[q + 1] === k[q] && o[q + 1] < o[q]))) q++;
      if (k[q] < key || (k[q] === key && o[q] < c)) { k[i] = k[q]; o[i] = o[q]; v[i] = v[q]; i = q; } else break;
    }
    k[i] = key; o[i] = c; v[i] = val; return top;
  }
}

// Height above nearest drainage. Every cell is traced downhill to the river cell it drains to,
// and compared with the river's own level there. Cells that drain off the edge get NaN.
// river: Uint8 mask of mapped river cells.
export function hand(g, dem, river, snap = 2) {
  const { w, h } = g, N = w * h, NB = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  // River level: lowest ground within `snap` cells of the mapped river, so a line drawn on the bank still reads the channel.
  const level = new Float32Array(N).fill(NaN);
  for (let k = 0; k < N; k++) if (river[k]) {
    const x = k % w, y = (k / w) | 0; let m = Infinity;
    for (let b = Math.max(0, y - snap); b <= Math.min(h - 1, y + snap); b++) for (let a = Math.max(0, x - snap); a <= Math.min(w - 1, x + snap); a++) m = Math.min(m, dem[b * w + a]);
    level[k] = m;
  }
  const fill = new Float32Array(N), done = new Uint8Array(N), ptr = new Int32Array(N).fill(-1), order = new Int32Array(N);
  const heap = new Heap(N + 8); let n = 0;
  for (let k = 0; k < N; k++) {
    const x = k % w, y = (k / w) | 0;
    if (river[k]) { fill[k] = level[k]; done[k] = 2; heap.push(level[k], k); }
    else if (!x || !y || x === w - 1 || y === h - 1) { fill[k] = dem[k]; done[k] = 1; heap.push(dem[k], k); }
  }
  while (heap.n) { // priority-flood (Barnes et al. 2014)
    const k = heap.pop(), x = k % w, y = (k / w) | 0; order[n++] = k;
    for (let d = 0; d < 8; d++) {
      const xx = x + (d === 0 || d === 4 || d === 6 ? -1 : d === 1 || d === 5 || d === 7 ? 1 : 0), yy = y + (d === 2 || d === 4 || d === 5 ? -1 : d === 3 || d > 5 ? 1 : 0);
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = k + NB[d]; if (done[q]) continue;
      done[q] = 3; fill[q] = Math.max(dem[q], fill[k]); ptr[q] = k; heap.push(fill[q], q);
    }
  }
  const drain = new Float32Array(N).fill(NaN), out = new Float32Array(N).fill(NaN);
  for (let t = 0; t < n; t++) {
    const k = order[t];
    if (river[k]) { drain[k] = level[k]; out[k] = 0; continue; }
    // Steepest descent where the ground slopes; the flood order only decides flats.
    const x = k % w, y = (k / w) | 0; let best = ptr[k], sl = 0;
    if (!x || !y || x === w - 1 || y === h - 1) continue; // the edge is an exit: what lies beyond is unknown
    for (let d = 0; d < 8; d++) {
      const xx = x + (d === 0 || d === 4 || d === 6 ? -1 : d === 1 || d === 5 || d === 7 ? 1 : 0), yy = y + (d === 2 || d === 4 || d === 5 ? -1 : d === 3 || d > 5 ? 1 : 0);
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const q = k + NB[d], len = d < 2 ? g.dx[y] : d < 4 ? g.dy[y] : Math.hypot(g.dx[y], g.dy[y]), s = (fill[k] - fill[q]) / len;
      if (s > sl) { sl = s; best = q; }
    }
    if (best >= 0) { drain[k] = drain[best]; if (drain[k] === drain[k]) out[k] = Math.max(0, fill[k] - drain[k]); }
  }
  return { hand: out, drain };
}
// Water depth when every river rises by `rise` metres. 0 = dry.
export function floodDepth(H, dem, rise) {
  const n = dem.length, d = new Float32Array(n);
  for (let k = 0; k < n; k++) if (H.hand[k] <= rise) d[k] = Math.max(0.01, rise - (dem[k] - H.drain[k]));
  return d;
}

// Water depth when the sea stands `rise` metres above average sea level. Only low ground with an unbroken
// low path back to the sea floods; a low spot behind high ground stays dry.
export function seaDepth(g, dem, sea, rise) {
  const { w, h } = g, d = new Float32Array(w * h), q = new Int32Array(w * h); let n = 0; const seen = new Uint8Array(w * h);
  for (let k = 0; k < sea.length; k++) if (sea[k]) { seen[k] = 1; q[n++] = k; }
  for (let t = 0; t < n; t++) { const k = q[t], x = k % w, y = (k / w) | 0; for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { const c = b * w + a; if (seen[c] || !(dem[c] <= rise)) continue; seen[c] = 1; d[c] = Math.max(0.01, rise - dem[c]); q[n++] = c; } }
  return d;
}

// Burn features into a mask: lines touch every cell they cross; polygons fill cell centres.
export function burn(g, feats, opt = {}) {
  const m = new Uint8Array(g.w * g.h);
  const px = (c) => [lonToX(c[0], g.z) - g.x0, latToY(c[1], g.z) - g.y0];
  const seg = (a, b) => {
    const n = Math.max(1, Math.ceil(2 * Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))));
    if (Math.max(a[0], b[0]) < 0 || Math.max(a[1], b[1]) < 0 || Math.min(a[0], b[0]) > g.w || Math.min(a[1], b[1]) > g.h) return;
    for (let t = 0; t <= n; t++) { const i = Math.floor(a[0] + ((b[0] - a[0]) * t) / n), j = Math.floor(a[1] + ((b[1] - a[1]) * t) / n); if (i >= 0 && j >= 0 && i < g.w && j < g.h) m[j * g.w + i] = 1; }
  };
  const line = (c) => { for (let i = 1; i < c.length; i++) seg(px(c[i - 1]), px(c[i])); };
  const poly = (rings) => {
    const R = rings.map((r) => r.map(px)); let y0 = Infinity, y1 = -Infinity;
    for (const p of R[0]) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let j = Math.max(0, Math.floor(y0)); j <= Math.min(g.h - 1, Math.ceil(y1)); j++) {
      const y = j + 0.5, xs = [];
      for (const r of R) for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); }
      xs.sort((a, b) => a - b);
      for (let t = 0; t + 1 < xs.length; t += 2) for (let i = Math.max(0, Math.ceil(xs[t] - 0.5)); i <= Math.min(g.w - 1, Math.floor(xs[t + 1] - 0.5)); i++) m[j * g.w + i] = 1;
    }
    if (opt.touch) R.forEach((r) => { for (let i = 1; i < r.length; i++) seg(r[i - 1], r[i]); });
  };
  for (const f of feats) each(f.geometry, { point: (c) => { const k = cellOf(g, c[0], c[1]); if (k >= 0) m[k] = 1; }, line, poly });
  return m;
}
export function each(geom, v) {
  if (!geom) return; const c = geom.coordinates;
  switch (geom.type) {
    case "Point": v.point?.(c); break;
    case "MultiPoint": c.forEach((p) => v.point?.(p)); break;
    case "LineString": v.line?.(c); break;
    case "MultiLineString": c.forEach((l) => v.line?.(l)); break;
    case "Polygon": v.poly?.(c); break;
    case "MultiPolygon": c.forEach((p) => v.poly?.(p)); break;
    case "GeometryCollection": geom.geometries.forEach((x) => each(x, v));
  }
}

// ---------- Visibility ----------
// Every cell gets its own sight line from the observer (R3), with Earth curvature and standard refraction.
export const CURVE = 0.85714; // 1 - 1/7, as in gdal_viewshed
export function viewshed(g, dem, lon, lat, eye, target, radius) {
  const { w, h } = g, k0 = cellOf(g, lon, lat), out = new Uint8Array(w * h);
  if (k0 < 0) return out;
  const cx = k0 % w, cy = (k0 / w) | 0, dx = g.dx[cy], dy = g.dy[cy], z0 = dem[k0] + eye, C = CURVE / (2 * A);
  const rx = Math.ceil(radius / dx), ry = Math.ceil(radius / dy); out[k0] = 1;
  for (let j = Math.max(0, cy - ry); j <= Math.min(h - 1, cy + ry); j++) for (let i = Math.max(0, cx - rx); i <= Math.min(w - 1, cx + rx); i++) {
    const X = (i - cx) * dx, Y = (j - cy) * dy, d2 = X * X + Y * Y; if (d2 > radius * radius || !d2) continue;
    const di = i - cx, dj = j - cy, n = Math.max(Math.abs(di), Math.abs(dj)), dist = Math.sqrt(d2);
    const tz = dem[j * w + i] + target - d2 * C - z0, need = tz / dist; let ok = 1;
    const sx = di / n, sy = dj / n, st = dist / n, major = Math.abs(di) >= Math.abs(dj);
    for (let t = 1; t < n; t++) {
      const x = cx + sx * t, y = cy + sy * t, d = st * t; let e;
      if (major) { const yy = Math.floor(y), f = y - yy, k = yy * w + Math.round(x); e = f < 1e-9 ? dem[k] : dem[k] * (1 - f) + dem[k + w] * f; }
      else { const xx = Math.floor(x), f = x - xx, k = Math.round(y) * w + xx; e = f < 1e-9 ? dem[k] : dem[k] * (1 - f) + dem[k + 1] * f; }
      if ((e - d * d * C - z0) / d > need) { ok = 0; break; }
    }
    out[j * w + i] = ok;
  }
  return out;
}
// Elevation profile along a line, sampled evenly by ground distance.
export function profile(g, dem, coords, n = 256) {
  const seg = [0]; for (let i = 1; i < coords.length; i++) seg.push(seg[i - 1] + distance(coords[i - 1], coords[i]));
  const L = seg[seg.length - 1], out = []; let s = 0;
  for (let t = 0; t < n; t++) {
    const d = (L * t) / (n - 1); while (s < seg.length - 2 && seg[s + 1] < d) s++;
    const f = seg[s + 1] > seg[s] ? (d - seg[s]) / (seg[s + 1] - seg[s]) : 0, a = coords[s], b = coords[s + 1];
    const lon = a[0] + (b[0] - a[0]) * f, lat = a[1] + (b[1] - a[1]) * f; out.push({ d, lon, lat, z: bilinear(g, dem, lon, lat) });
  }
  return out;
}
export function sightLine(g, dem, a, b, eye, target) {
  const p = profile(g, dem, [a, b], Math.min(2000, Math.max(64, Math.ceil(distance(a, b) / g.dx[0])))), L = p[p.length - 1].d, C = CURVE / (2 * A);
  const z0 = p[0].z + eye, zt = p[p.length - 1].z + target - L * L * C; let block = null, worst = Infinity;
  for (let i = 1; i < p.length - 1; i++) {
    const line = z0 + ((zt - z0) * p[i].d) / L, clear = line - (p[i].z - p[i].d * p[i].d * C);
    p[i].line = line + p[i].d * p[i].d * C; if (clear < worst) worst = clear; if (clear < 0 && !block) block = p[i];
  }
  p[0].line = z0; p[p.length - 1].line = p[p.length - 1].z + target;
  return { visible: !block, block, clearance: worst, profile: p, length: L };
}

// ---------- Distance on a grid: exact Euclidean transform (Felzenszwalb & Huttenlocher) in metres ----------
export function gridDistance(g, mask) {
  const { w, h } = g, mid = h >> 1, dx = g.dx[mid], dy = g.dy[mid], INF = 1e20, f = new Float64Array(w * h);
  for (let k = 0; k < f.length; k++) f[k] = mask[k] ? 0 : INF;
  const run = (n, off, st, s) => {
    const v = new Int32Array(n), z = new Float64Array(n + 1), d = new Float64Array(n), s2 = s * s; let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let x; const fq = f[off + q * st] / s2;
      do { const p = v[k]; x = (fq + q * q - (f[off + p * st] / s2 + p * p)) / (2 * q - 2 * p); } while (x <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = x; z[k + 1] = INF;
    }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 * s2 + f[off + v[k] * st]; }
    for (let q = 0; q < n; q++) f[off + q * st] = d[q];
  };
  for (let i = 0; i < w; i++) run(h, i, w, dy);
  for (let j = 0; j < h; j++) run(w, j * w, 1, dx);
  const out = new Float32Array(w * h); for (let k = 0; k < f.length; k++) out[k] = f[k] >= INF / 2 ? Infinity : Math.sqrt(f[k]);
  return out;
}
// Connected patches (4-neighbour) of a mask. Returns ids per cell and stats per patch.
export function patches(g, mask) {
  const { w, h } = g, id = new Int32Array(w * h), out = [], st = [];
  for (let k = 0; k < id.length; k++) if (mask[k] && !id[k]) {
    const p = { id: out.length + 1, cells: 0, area: 0, sx: 0, sy: 0, first: k }; out.push(p); st.push(k); id[k] = p.id;
    while (st.length) {
      const q = st.pop(), x = q % w, y = (q / w) | 0; p.cells++; p.area += g.dx[y] * g.dy[y]; p.sx += x; p.sy += y;
      if (x && mask[q - 1] && !id[q - 1]) { id[q - 1] = p.id; st.push(q - 1); } if (x < w - 1 && mask[q + 1] && !id[q + 1]) { id[q + 1] = p.id; st.push(q + 1); }
      if (y && mask[q - w] && !id[q - w]) { id[q - w] = p.id; st.push(q - w); } if (y < h - 1 && mask[q + w] && !id[q + w]) { id[q + w] = p.id; st.push(q + w); }
    }
  }
  return { id, list: out };
}

// ---------- Vector ----------
export function bboxOf(geom, b = [Infinity, Infinity, -Infinity, -Infinity]) {
  const p = (c) => { if (c[0] < b[0]) b[0] = c[0]; if (c[1] < b[1]) b[1] = c[1]; if (c[0] > b[2]) b[2] = c[0]; if (c[1] > b[3]) b[3] = c[1]; };
  each(geom, { point: p, line: (l) => l.forEach(p), poly: (r) => r[0].forEach(p) }); return b;
}
export const bboxAll = (feats) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const f of feats) bboxOf(f.geometry, b); return b; };
const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const inPolygon = (x, y, rings) => { if (!inRing(x, y, rings[0])) return false; for (let i = 1; i < rings.length; i++) if (inRing(x, y, rings[i])) return false; return true; };
export function centre(geom) { // point that stands for a feature: area centroid for polygons, midpoint for lines
  let best = null, size = -1;
  each(geom, {
    point: (c) => { if (size < 0) { best = c; size = 0; } },
    line: (l) => { const m = l[l.length >> 1]; if (l.length > size) { size = l.length; best = m; } },
    poly: (p) => { const r = p[0], o = r[0]; let a = 0, x = 0, y = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = r[j][0] - o[0], ay = r[j][1] - o[1], bx = r[i][0] - o[0], by = r[i][1] - o[1], c = ax * by - bx * ay; a += c; x += (ax + bx) * c; y += (ay + by) * c; } if (Math.abs(a) > size) { size = Math.abs(a); best = a ? [o[0] + x / (3 * a), o[1] + y / (3 * a)] : o; } },
  });
  return best;
}
// Uniform grid over bounding boxes; enough for tens of thousands of features.
export function index(boxes) {
  const n = boxes.length, B = [Infinity, Infinity, -Infinity, -Infinity];
  for (const b of boxes) { B[0] = Math.min(B[0], b[0]); B[1] = Math.min(B[1], b[1]); B[2] = Math.max(B[2], b[2]); B[3] = Math.max(B[3], b[3]); }
  const c = Math.max(1, Math.min(400, Math.ceil(Math.sqrt(n)))), W = (B[2] - B[0]) / c || 1, H = (B[3] - B[1]) / c || 1, cells = new Map(), seen = new Uint32Array(n); let tick = 0;
  const cl = (v) => Math.max(0, Math.min(c - 1, v));
  boxes.forEach((b, i) => { if (!(b[0] <= b[2])) return; for (let y = cl(Math.floor((b[1] - B[1]) / H)); y <= cl(Math.floor((b[3] - B[1]) / H)); y++) for (let x = cl(Math.floor((b[0] - B[0]) / W)); x <= cl(Math.floor((b[2] - B[0]) / W)); x++) { const k = y * c + x; let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(i); } });
  return (q) => {
    const out = []; if (!n || q[2] < B[0] || q[3] < B[1] || q[0] > B[2] || q[1] > B[3]) return out; tick++;
    for (let y = cl(Math.floor((q[1] - B[1]) / H)); y <= cl(Math.floor((q[3] - B[1]) / H)); y++) for (let x = cl(Math.floor((q[0] - B[0]) / W)); x <= cl(Math.floor((q[2] - B[0]) / W)); x++) for (const i of cells.get(y * c + x) || []) if (seen[i] !== tick) { seen[i] = tick; const b = boxes[i]; if (b[0] <= q[2] && b[2] >= q[0] && b[1] <= q[3] && b[3] >= q[1]) out.push(i); }
    return out;
  };
}
const parts = (geom) => { const p = [], l = [], a = []; each(geom, { point: (c) => p.push(c), line: (c) => l.push(c), poly: (r) => { a.push(r); r.forEach((x) => l.push(x)); } }); return { p, l, a }; };
function segDist(ax, ay, bx, by, px, py) { const dx = bx - ax, dy = by - ay, t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0; return Math.hypot(ax + t * dx - px, ay + t * dy - py); }
const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); const s = o(a, b, c), t = o(a, b, d), u = o(c, d, a), v = o(c, d, b); return ((s > 0) !== (t > 0) || !s || !t) && ((u > 0) !== (v > 0) || !u || !v) && !(s === 0 && t === 0 && (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1]))); };
// Shortest ground distance between two geometries in metres; 0 when they touch or overlap.
export function gap(P, Q, lat, limit = Infinity) {
  const s = scaleAt(lat), mx = s.mx * D, my = s.my * D;
  for (const a of Q.a) for (const l of [...P.p.map((c) => [c]), ...P.l]) if (inPolygon(l[0][0], l[0][1], a)) return 0;
  for (const a of P.a) for (const l of [...Q.p.map((c) => [c]), ...Q.l]) if (inPolygon(l[0][0], l[0][1], a)) return 0;
  let best = Infinity; const o = P.p[0] || P.l[0][0], T = (c) => [(c[0] - o[0]) * mx, (c[1] - o[1]) * my];
  const pl = P.l.map((l) => l.map(T)), ql = Q.l.map((l) => l.map(T)), pp = P.p.map(T), qp = Q.p.map(T);
  for (const p of pp) { for (const q of qp) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1])); for (const l of ql) for (let i = 1; i < l.length; i++) best = Math.min(best, segDist(...l[i - 1], ...l[i], ...p)); }
  for (const q of qp) for (const l of pl) for (let i = 1; i < l.length; i++) best = Math.min(best, segDist(...l[i - 1], ...l[i], ...q));
  for (const a of pl) for (const b of ql) for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    if (Math.max(a[i - 1][0], a[i][0]) + Math.min(best, limit) < Math.min(b[j - 1][0], b[j][0]) || Math.min(a[i - 1][0], a[i][0]) - Math.min(best, limit) > Math.max(b[j - 1][0], b[j][0])) continue;
    if (cross(a[i - 1], a[i], b[j - 1], b[j])) return 0;
    best = Math.min(best, segDist(...a[i - 1], ...a[i], ...b[j]), segDist(...a[i - 1], ...a[i], ...b[j - 1]), segDist(...b[j - 1], ...b[j], ...a[i]), segDist(...b[j - 1], ...b[j], ...a[i - 1]));
  }
  return best;
}
// For each feature of A: distance to the nearest feature of B, up to `max` metres (Infinity when farther), and which one.
export function nearest(A_, B_, max) {
  const bx = B_.map((f) => bboxOf(f.geometry)), q = index(bx), BP = new Array(B_.length), d = new Float32Array(A_.length).fill(Infinity), who = new Int32Array(A_.length).fill(-1);
  A_.forEach((f, i) => {
    if (!f.geometry) return; const b = bboxOf(f.geometry), lat = (b[1] + b[3]) / 2, s = scaleAt(lat), P = parts(f.geometry);
    let r = Math.min(max, 200);
    for (;;) {
      const ex = r / (s.mx * D), ey = r / (s.my * D);
      for (const j of q([b[0] - ex, b[1] - ey, b[2] + ex, b[3] + ey])) { const v = gap(P, (BP[j] ||= parts(B_[j].geometry)), lat, d[i]); if (v < d[i]) { d[i] = v; who[i] = j; } }
      if (d[i] <= r || r >= max) break; r = Math.min(max, r * 6);
    }
    if (d[i] > max) { d[i] = Infinity; who[i] = -1; }
  });
  return { d, who };
}

// Across countries and oceans: true distance over the Earth, between the closest points of each shape.
export function nearestFar(A_, B_) {
  const pts = (g, cap) => { const o = []; each(g, { point: (c) => o.push(c), line: (l) => { const s = Math.max(1, Math.ceil(l.length / cap)); l.forEach((c, i) => i % s || o.push(c)); }, poly: (r) => { const s = Math.max(1, Math.ceil(r[0].length / cap)); r[0].forEach((c, i) => i % s || o.push(c)); } }); return o; }, D3 = Math.PI / 180, xyz = (c) => { const k = Math.cos(c[1] * D3); return [k * Math.cos(c[0] * D3), k * Math.sin(c[0] * D3), Math.sin(c[1] * D3)]; };
  const B = B_.flatMap((f, j) => pts(f.geometry, 60).map((c) => [xyz(c), j, c])), d = new Float32Array(A_.length).fill(Infinity), who = new Int32Array(A_.length).fill(-1);
  A_.forEach((f, i) => { let best = -2, hit = null, from = null; for (const c of pts(f.geometry, 24)) { const a = xyz(c); for (const b of B) { const v = a[0] * b[0][0] + a[1] * b[0][1] + a[2] * b[0][2]; if (v > best) { best = v; hit = b; from = c; } } } if (hit) { d[i] = distance(from, hit[2]); who[i] = hit[1]; } }); return { d, who };
}

// Holes in the elevation data read as deep pits. A real sea floor slopes down to its depth; a hole starts at a cliff on dry land.
export function fillHoles(dem, w, h) {
  const seen = new Uint8Array(dem.length), LOW = -430; let filled = 0;
  for (let s = 0; s < dem.length; s++) { if (seen[s] || dem[s] > LOW) continue; const C = [s], rim = new Map(); seen[s] = 1; for (let q = 0; q < C.length; q++) { const k = C[q], x = k % w, y = (k / w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = x + dx, j = y + dy; if (i < 0 || j < 0 || i >= w || j >= h) continue; const n = j * w + i; if (dem[n] <= LOW) { if (!seen[n]) { seen[n] = 1; C.push(n); } } else rim.set(n, dem[n]); } }
    if (!rim.size) continue; const R = [...rim.values()].sort((a, b) => a - b); if (R[R.length >> 1] < -150) continue; let todo = C; filled += C.length; const hole = new Set(C); while (todo.length) { const next = [], put = []; for (const k of todo) { const x = k % w, y = (k / w) | 0; let a = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = x + dx, j = y + dy; if (i < 0 || j < 0 || i >= w || j >= h) continue; const m = j * w + i; if (!hole.has(m)) { a += dem[m]; n++; } } if (n) put.push([k, a / n]); else next.push(k); } if (!put.length) break; for (const [k, v] of put) { dem[k] = v; hole.delete(k); } todo = next; } }
  return filled;
}

// ---------- Roads ----------
// Average speeds in km/h by road class, set so times match OSRM's routing engine around Asheville. No traffic, turns, one-way rules or ramps.
export const SPEED = { motorway: 85, trunk: 64, primary: 50, secondary: 43, tertiary: 35, minor: 26, service: 14, track: 9 };
// Build a routable network from line features. Lines join where one ends on another, or where two cross at
// the same level. A bridge or tunnel only joins at its ends, never with what it passes over or under.
export function buildNetwork(feats, snap = 1.6) {
  const c0 = feats.length ? firstCoord(feats) : [0, 0], s = scaleAt(c0[1]), mx = s.mx * D, my = s.my * D;
  const lines = [];
  feats.forEach((f, fi) => each(f.geometry, { line: (c) => { const p = []; for (const q of c) { const v = [(q[0] - c0[0]) * mx, (q[1] - c0[1]) * my], u = p[p.length - 1]; if (!u || Math.hypot(u[0] - v[0], u[1] - v[1]) > 0.05) p.push(v); } if (p.length > 1) lines.push({ fi, p, lvl: f.properties.bridge ? 1 : f.properties.tunnel ? -1 : 0, cuts: [] }); } }));
  // grid of segments
  const G = 60, grid = new Map(), key = (x, y) => x * 73856093 + y;
  lines.forEach((l, li) => { for (let i = 1; i < l.p.length; i++) { const a = l.p[i - 1], b = l.p[i]; for (let x = Math.floor((Math.min(a[0], b[0]) - snap) / G); x <= Math.floor((Math.max(a[0], b[0]) + snap) / G); x++) for (let y = Math.floor((Math.min(a[1], b[1]) - snap) / G); y <= Math.floor((Math.max(a[1], b[1]) + snap) / G); y++) { const k = key(x, y); let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(li, i); } } });
  // 1. ends that land on another line
  lines.forEach((l, li) => { for (const e of [l.p[0], l.p[l.p.length - 1]]) {
    const c = grid.get(key(Math.floor(e[0] / G), Math.floor(e[1] / G))) || [];
    for (let t = 0; t < c.length; t += 2) { const m = lines[c[t]], i = c[t + 1]; if (c[t] === li) continue; const a = m.p[i - 1], b = m.p[i], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, u = Math.max(0, Math.min(1, ((e[0] - a[0]) * dx + (e[1] - a[1]) * dy) / L2)), qx = a[0] + u * dx, qy = a[1] + u * dy; if (Math.hypot(qx - e[0], qy - e[1]) <= snap) { if (m.lvl && l.lvl !== m.lvl && !nearEnd(m, qx, qy, snap)) continue; m.cuts.push([i - 1 + u, e[0], e[1]]); } }
  } });
  // 2. crossings at the same level
  for (const c of grid.values()) for (let s1 = 0; s1 < c.length; s1 += 2) for (let s2 = s1 + 2; s2 < c.length; s2 += 2) {
    const l = lines[c[s1]], m = lines[c[s2]]; if (l === m || l.lvl || m.lvl) continue; const i = c[s1 + 1], j = c[s2 + 1], a = l.p[i - 1], b = l.p[i], e = m.p[j - 1], f = m.p[j];
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = f[0] - e[0], sy = f[1] - e[1], den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) continue;
    const t = ((e[0] - a[0]) * sy - (e[1] - a[1]) * sx) / den, u = ((e[0] - a[0]) * ry - (e[1] - a[1]) * rx) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue;
    const x = a[0] + t * rx, y = a[1] + t * ry; l.cuts.push([i - 1 + t, x, y]); m.cuts.push([j - 1 + u, x, y]);
  }
  // 3. nodes and edges
  const nx = [], ny = [], ng = new Map();
  const node = (x, y) => { const gx = Math.floor(x / snap), gy = Math.floor(y / snap); for (let a = gx - 1; a <= gx + 1; a++) for (let b = gy - 1; b <= gy + 1; b++) for (const n of ng.get(key(a, b)) || []) if (Math.hypot(nx[n] - x, ny[n] - y) <= snap) return n; const n = nx.length; nx.push(x); ny.push(y); const k = key(gx, gy); if (!ng.has(k)) ng.set(k, []); ng.get(k).push(n); return n; };
  const edges = [];
  for (const l of lines) {
    const n = l.p.length - 1, cuts = [[0, ...l.p[0]], ...l.cuts, [n, ...l.p[n]]].sort((a, b) => a[0] - b[0]); let prev = null;
    for (const c of cuts) {
      if (prev && c[0] - prev[0] > 1e-9) {
        const pts = [[prev[1], prev[2]]]; for (let i = Math.floor(prev[0]) + 1; i < c[0]; i++) pts.push(l.p[i]); pts.push([c[1], c[2]]);
        let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const a = node(prev[1], prev[2]), b = node(c[1], c[2]);
        if (a !== b || L > 3 * snap) { edges.push({ a, b, L, f: l.fi, lvl: l.lvl, c: pts.map((p) => [c0[0] + p[0] / mx, c0[1] + p[1] / my]) }); prev = c; }
      } else if (!prev) prev = c;
    }
  }
  return { n: nx.length, nx, ny, edges, c0, mx, my };
}
const firstCoord = (feats) => { for (const f of feats) { const b = bboxOf(f.geometry); if (b[0] <= b[2]) return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; } return [0, 0]; };
const nearEnd = (l, x, y, s) => { const a = l.p[0], b = l.p[l.p.length - 1]; return Math.hypot(a[0] - x, a[1] - y) <= 2 * s || Math.hypot(b[0] - x, b[1] - y) <= 2 * s; };

// Minutes from the closest start to every node (Dijkstra). blocked[e] = 1 removes an edge.
export function travelTimes(net, feats, starts, blocked) {
  const { n, edges } = net, deg = new Int32Array(n + 1);
  const min = edges.map((e) => (e.L / 1000 / (SPEED[feats[e.f].properties.class] || 30)) * 60);
  edges.forEach((e, i) => { if (!blocked?.[i]) { deg[e.a]++; deg[e.b]++; } });
  const off = new Int32Array(n + 1); for (let i = 0; i < n; i++) off[i + 1] = off[i] + deg[i];
  const adj = new Int32Array(off[n]), at = off.slice(); edges.forEach((e, i) => { if (!blocked?.[i]) { adj[at[e.a]++] = i; adj[at[e.b]++] = i; } });
  const T = new Float64Array(n).fill(Infinity), heap = new Heap(edges.length * 2 + starts.length * 2 + 4);
  const relax = (v, t) => { if (t < T[v]) { T[v] = t; heap.push(t, v); } };
  for (const s of starts) if (!blocked?.[s.e]) { const e = edges[s.e]; relax(e.a, min[s.e] * s.t); relax(e.b, min[s.e] * (1 - s.t)); }
  const fin = new Uint8Array(n);
  while (heap.n) { const v = heap.pop(); if (fin[v]) continue; fin[v] = 1; for (let i = off[v]; i < off[v + 1]; i++) { const e = edges[adj[i]]; relax(e.a === v ? e.b : e.a, T[v] + min[adj[i]]); } }
  return { T, min };
}
// Closest network edges to a point: used to attach hospitals and buildings to the road they sit on.
export function edgeFinder(net, feats) {
  const G = 100, grid = new Map(), key = (x, y) => x * 73856093 + y, X = (c) => [(c[0] - net.c0[0]) * net.mx, (c[1] - net.c0[1]) * net.my];
  net.edges.forEach((e, i) => { if (feats[e.f].properties.class === "motorway" || e.lvl) return; for (let k = 1; k < e.c.length; k++) { const a = X(e.c[k - 1]), b = X(e.c[k]); for (let x = Math.floor(Math.min(a[0], b[0]) / G); x <= Math.floor(Math.max(a[0], b[0]) / G); x++) for (let y = Math.floor(Math.min(a[1], b[1]) / G); y <= Math.floor(Math.max(a[1], b[1]) / G); y++) { const q = key(x, y); let c = grid.get(q); if (!c) grid.set(q, (c = [])); if (c[c.length - 1] !== i) c.push(i); } } });
  return (lon, lat, max, ok) => { // -> {e, t (0-1 along the edge), d} for the closest edge that passes ok(e)
    const p = X([lon, lat]), r = Math.ceil(max / G), gx = Math.floor(p[0] / G), gy = Math.floor(p[1] / G); let best = null;
    for (let x = gx - r; x <= gx + r; x++) for (let y = gy - r; y <= gy + r; y++) for (const i of grid.get(key(x, y)) || []) {
      if (ok && !ok(i)) continue; const e = net.edges[i]; let run = 0;
      for (let k = 1; k < e.c.length; k++) { const a = X(e.c[k - 1]), b = X(e.c[k]), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), u = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L * L))) : 0, d = Math.hypot(a[0] + u * dx - p[0], a[1] + u * dy - p[1]); if (d <= max && (!best || d < best.d)) best = { e: i, t: Math.min(1, (run + u * L) / e.L), d }; run += L; }
    }
    return best;
  };
}
// Deepest water along each edge, sampled at half-cell steps.
export function edgeDepth(net, g, depth) {
  return Float32Array.from(net.edges, (e) => { let m = 0; for (let k = 1; k < e.c.length; k++) { const a = e.c[k - 1], b = e.c[k], n = Math.max(1, Math.ceil(2 * Math.hypot(lonToX(b[0], g.z) - lonToX(a[0], g.z), latToY(b[1], g.z) - latToY(a[1], g.z)))); for (let t = 0; t <= n; t++) { const c = cellOf(g, a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n); if (c >= 0 && depth[c] > m) m = depth[c]; } } return m; });
}
