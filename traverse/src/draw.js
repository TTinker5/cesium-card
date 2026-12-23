// Paints analysis layers. The same painter feeds the globe (as tiles) and the flat map (straight to screen).
import * as X from "./engine.js";
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
export const RAMPS = {
  water: ["#bfe0f2", "#7dbce3", "#3f8fcb", "#1b5fa3", "#0d3566"], slope: ["#f3f1e4", "#f0d9a0", "#e2a558", "#b9602f", "#6e2a1c"], land: ["#5c8f63", "#a9c48a", "#e8dfae", "#c49a63", "#8c5a3a", "#f4f1ee"], compass: ["#4b7fb5", "#8fb88a", "#e6c65a", "#c9693c", "#4b7fb5"], shade: ["#141a18", "#ffffff"], seen: ["#e8a200", "#e8a200"],
  purple: ["#efe6f6", "#c9b0e0", "#9c74c4", "#6e3fa3", "#3f1d68"], heat: ["#fbe6b8", "#f3b562", "#e0743a", "#b23a2a", "#661a26"], minutes: ["#2f7d4a", "#9bb84a", "#efc84a", "#e0803a", "#a8322b"], blue: ["#dcebf5", "#9cc6e2", "#4f95c9", "#1f6fb2", "#0f3f70"],
};
export const CATS = ["#1f6fb2", "#d1480c", "#2f7d4a", "#6e3fa3", "#b38600", "#0b7a75", "#a8325f", "#5b5f66"];
const FIXED = { status: { open: "#ffffff", closed: "#c8102e", reachable: "#2f7d4a", "cut off": "#e0803a", "not connected": "#9aa0a6" }, result: { clear: "#2f7d4a", blocked: "#c8102e", "first obstruction": "#c8102e" }, meaning: { Floodway: "#0d3566", "1% chance each year": "#3f8fcb", "0.2% chance each year": "#e2a558" }, severity: { Extreme: "#7a0f2b", Severe: "#c8102e", Moderate: "#e0803a", Minor: "#e6c65a", Unknown: "#9aa0a6" }, alert: { Red: "#c8102e", Orange: "#e0803a", Green: "#2f7d4a" } };
export function ramp(name, t) { const s = RAMPS[name] || RAMPS.purple, x = Math.max(0, Math.min(1, t)) * (s.length - 1), i = Math.min(s.length - 2, Math.floor(x)), a = hex(s[i]), b = hex(s[i + 1]), f = x - i; return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)); }
const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

// ----- styling: value -> color, plus the legend that explains it -----
export function columns(features) { const m = new Map(); const step = Math.max(1, Math.floor(features.length / 400)); for (let i = 0; i < features.length; i += step) for (const [k, v] of Object.entries(features[i].properties || {})) { const o = m.get(k) || { num: 0, all: 0 }; if (v !== null && v !== undefined && v !== "") { o.all++; if (typeof v === "number") o.num++; } m.set(k, o); } return [...m].map(([name, o]) => ({ name, numeric: o.all > 0 && o.num / o.all > 0.9, empty: !o.all })); }
export function styler(features, st) {
  const f = st.by; if (!f || !features.length) return { color: () => st.color, legend: null };
  const vals = features.map((x) => x.properties[f]).filter((v) => v !== null && v !== undefined && v !== ""), numeric = vals.length && vals.every((v) => typeof v === "number");
  if (numeric && new Set(vals).size > 2) { const s = [...vals].sort((a, b) => a - b), lo = s[Math.floor(s.length * 0.02)], hi = s[Math.floor(s.length * 0.98)], q = hi > lo ? hi : lo + 1, name = st.ramp || (f === "minutes" ? "minutes" : /depth|water|rain/.test(f) ? "blue" : /risk|magnitude|acres|power|temp/.test(f) ? "heat" : "purple"); return { color: (x) => { const v = x.properties[f]; return v === null || v === undefined ? "#9aa0a6" : css(ramp(name, (v - lo) / (q - lo))); }, legend: { type: "ramp", ramp: name, lo, hi: q, over: s[s.length - 1] > q, field: f, blank: vals.length < features.length } }; }
  const n = new Map(); for (const v of vals) n.set(String(v), (n.get(String(v)) || 0) + 1); const top = [...n].sort((a, b) => b[1] - a[1]), fixed = FIXED[f] || {}, m = new Map(); let i = 0; for (const [k] of top.slice(0, 8)) m.set(k, fixed[k] || CATS[i++ % CATS.length]);
  return { color: (x) => m.get(String(x.properties[f])) || "#9aa0a6", legend: { type: "cats", items: [...m].map(([k, c]) => [k, c, n.get(k)]), more: top.length - m.size, field: f } };
}

// ----- vector layers -----
const mx = (lon) => (lon + 180) / 360, my = (lat) => X.latToY(lat, 0) / 256;
export function vectorLayer(features) { // project once, index once; styles can change freely after that
  const geo = features.map((f) => { const o = { p: [], l: [], a: [], b: [Infinity, Infinity, -Infinity, -Infinity] }, add = (c) => { const r = new Float64Array(c.length * 2); c.forEach((q, i) => { const x = mx(q[0]), y = my(q[1]); r[i * 2] = x; r[i * 2 + 1] = y; if (x < o.b[0]) o.b[0] = x; if (y < o.b[1]) o.b[1] = y; if (x > o.b[2]) o.b[2] = x; if (y > o.b[3]) o.b[3] = y; }); return r; }; X.each(f.geometry, { point: (c) => o.p.push(add([c])), line: (c) => o.l.push(add(c)), poly: (r) => o.a.push(r.map(add)) }); return o; });
  return { kind: "vector", features, geo, query: X.index(geo.map((g) => g.b)), bbox: features.length ? X.bboxAll(features) : null };
}
const light = (c) => /^#f/i.test(c); // pale lines get a dark edge so they read on any base map
const WIDTH = { motorway: 3.4, trunk: 3, primary: 2.6, secondary: 2.1, tertiary: 1.7, minor: 1.1, service: 0.7, track: 0.7 };
// scale: pixels across the whole world; (ox, oy): pixel offset of the canvas; w,h: canvas size; k: pixel density
export function paintVector(ctx, L, st, color, scale, ox, oy, w, h, k = 1, opt = {}) {
  const few = L.features.length < 1500 ? 5 : 1.6, pad = 14 / scale, ids = L.query([ox / scale - pad, oy / scale - pad, (ox + w) / scale + pad, (oy + h) / scale + pad]); if (!ids.length) return; ids.sort((a, b) => a - b); const zoom = Math.log2(scale / 256 / k), size = (st.size || 1) * k;
  const path = (r, close) => { let px = NaN, py = NaN; for (let i = 0; i < r.length; i += 2) { const x = r[i] * scale - ox, y = r[i + 1] * scale - oy; if (i && i < r.length - 2 && Math.abs(x - px) < 0.6 && Math.abs(y - py) < 0.6) continue; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); px = x; py = y; } if (close) ctx.closePath(); };
  ctx.lineJoin = ctx.lineCap = "round"; const groups = new Map();
  for (const i of ids) { if (opt.show && !opt.show(i)) continue; const f = L.features[i], c = color(f), g = L.geo[i]; let q = groups.get(c); if (!q) groups.set(c, (q = [])); q.push(i); }
  for (const [c, list] of groups) {
    ctx.fillStyle = c; ctx.strokeStyle = c;
    ctx.beginPath(); let any = false, tiny = [];
    for (const i of list) { const g = L.geo[i]; if (!g.a.length) continue; if ((g.b[2] - g.b[0]) * scale < few * k && (g.b[3] - g.b[1]) * scale < few * k) { tiny.push(g); continue; } any = true; for (const p of g.a) for (const r of p) path(r, true); }
    if (any) { ctx.globalAlpha = st.fill ?? 0.55; ctx.fill("evenodd"); ctx.globalAlpha = 1; if (zoom > (L.features.length > 4000 ? 14 : 11.5) || list.length < 400) { ctx.lineWidth = Math.max(0.6, zoom > 15 ? 1.6 : 1) * size; ctx.stroke(); } }
    if (tiny.length) { const s = Math.max(1.5, few - 1) * k; for (const g of tiny) ctx.fillRect(g.b[0] * scale - ox, g.b[1] * scale - oy, s, s); }
    const byW = new Map(); for (const i of list) { const g = L.geo[i]; if (!g.l.length) continue; const p = L.features[i].properties, b = p.class && WIDTH[p.class] ? WIDTH[p.class] : p.index === 0 ? 0.7 : p.elevation_m !== undefined ? 1.3 : 2.4; if (p.class && ((zoom < 12 && b < 1.5) || (zoom < 10 && b < 2.2)) && p.status !== "closed" && !opt.all) continue; const open = p.status === "open"; if (open && zoom < 13 && b < 1.5) continue; const ww = b * size * (open ? 0.6 : 1) * (p.class ? Math.max(0.6, Math.min(2, (zoom - 9) / 3.4)) : 1); if (!byW.has(ww)) byW.set(ww, []); byW.get(ww).push(g); }
    for (const [ww, gs] of byW) { if (light(c)) { ctx.lineWidth = ww + 1.6 * k; ctx.strokeStyle = "rgba(23,32,28,.75)"; ctx.beginPath(); for (const g of gs) for (const l of g.l) path(l); ctx.stroke(); ctx.strokeStyle = c; } ctx.lineWidth = ww; ctx.beginPath(); for (const g of gs) for (const l of g.l) path(l); ctx.stroke(); }
    if (opt.points !== false) for (const i of list) { const g = L.geo[i]; if (!g.p.length) continue; const r = (opt.radius ? opt.radius(L.features[i]) : 5) * size; for (const p of g.p) { ctx.beginPath(); ctx.arc(p[0] * scale - ox, p[1] * scale - oy, r, 0, 7); ctx.fill(); ctx.lineWidth = 1.4 * k; ctx.strokeStyle = "#fff"; ctx.stroke(); ctx.strokeStyle = c; } }
  }
}
export const radiusBy = (features, field) => { if (!field) return null; const v = features.map((f) => +f.properties[field]).filter((x) => x === x), lo = Math.min(...v), hi = Math.max(...v); return (f) => { const x = +f.properties[field]; return x === x && hi > lo ? 4 + 13 * Math.pow((x - lo) / (hi - lo), field === "magnitude" ? 2 : 0.5) : 4; }; };
// Which feature is under a point? tol in metres.
export function hit(L, lon, lat, tol, show) {
  const s = X.scaleAt(lat), dx = tol / (s.mx * Math.PI / 180), dy = tol / (s.my * Math.PI / 180), ids = L.query([mx(lon - dx), my(lat + dy), mx(lon + dx), my(lat - dy)]); let best = -1, bd = Infinity; const P = { p: [[lon, lat]], l: [], a: [] };
  for (const i of ids) { if (show && !show(i)) continue; const Q = { p: [], l: [], a: [] }; X.each(L.features[i].geometry, { point: (c) => Q.p.push(c), line: (l) => Q.l.push(l), poly: (r) => { Q.a.push(r); r.forEach((q) => Q.l.push(q)); } }); const d = X.gap(P, Q, lat), a = Q.a.length ? (L.geo[i].b[2] - L.geo[i].b[0]) : 0, score = d + a * 1e-3; if (d <= tol && score < bd) { bd = score; best = i; } }
  return best;
}

// ----- raster layers -----
export function rasterLayer(R, st = {}) {
  const { grid: g, values: v } = R, c = canvas(g.w, g.h), x = c.getContext("2d"), im = x.createImageData(g.w, g.h), d = im.data, lut = new Uint8Array(1024 * 3); for (let i = 0; i < 1024; i++) lut.set(ramp(st.ramp || R.ramp, i / 1023), i * 3);
  const span = R.hi - R.lo || 1; for (let k = 0, o = 0; k < v.length; k++, o += 4) { const q = v[k]; if (q !== q || (R.mask && !(q > 0))) continue; const i = Math.max(0, Math.min(1023, Math.floor(((q - R.lo) / span) * 1023))) * 3; d[o] = lut[i]; d[o + 1] = lut[i + 1]; d[o + 2] = lut[i + 2]; d[o + 3] = R.ramp === "seen" ? 150 : 255; } x.putImageData(im, 0, 0);
  return { kind: "raster", canvas: c, g, bbox: X.gridBbox(g), R };
}
export function paintRaster(ctx, L, scale, ox, oy, w, h) { const s = scale / (256 * 2 ** L.g.z); ctx.imageSmoothingEnabled = s < 3; ctx.drawImage(L.canvas, L.g.x0 * s - ox, L.g.y0 * s - oy, L.g.w * s, L.g.h * s); }
export const valueAt = (L, lon, lat) => { const k = X.cellOf(L.g, lon, lat); return k < 0 ? NaN : L.R.values[k]; };
export function tile(L, st, color, z, x, y, size, opt) { const c = canvas(size, size), ctx = c.getContext("2d"), scale = size * 2 ** z; if (L.kind === "raster") paintRaster(ctx, L, scale, x * size, y * size, size, size); else paintVector(ctx, L, st, color, scale, x * size, y * size, size, size, size / 256, opt); return c; }
