// Runs one step. Used by the worker, and directly by the test suite.
import * as X from "./engine.js"; import { loadWoods, loadWater, loadDem, loadSource, arcgis, get, gaugeMarks, Trouble } from "./fetchers.js"; import { SOURCES, plural } from "./sources.js";
import { contours as d3contours } from "d3-contour"; import buffer from "@turf/buffer"; import intersect from "@turf/intersect";
export { gaugeMarks, Trouble };
const store = new Map(), dems = new Map(), hands = new Map(), waters = new Map();
// Mapped water on the elevation grid: 1 inland, 2 sea, 0 land.
async function waterMask(area) { const k = area.join(); if (!waters.has(k)) { while (waters.size > 2) waters.delete(waters.keys().next().value); waters.set(k, (async () => { const T = await dem(area), f = await loadWater(area), m = X.burn(T.g, f.filter((x) => x.properties.class !== "ocean")), o = X.burn(T.g, f.filter((x) => x.properties.class === "ocean")); let sea = false; for (let i = 0; i < m.length; i++) if (o[i]) { m[i] = 2; sea = true; } return { m, sea }; })().catch((e) => { waters.delete(k); throw e; })); } return waters.get(k); }
export const put = (key, r) => store.set(key, r);
export const retain = (keys) => { const k = new Set(keys); for (const q of store.keys()) if (!k.has(q)) store.delete(q); while (dems.size > 2) dems.delete(dems.keys().next().value); while (hands.size > 2) hands.delete(hands.keys().next().value); };
export const has = (k) => store.has(k);
const D = Math.PI / 180, nf = (n) => n;

export async function dem(area, tick) { const k = area.join(); if (!dems.has(k)) dems.set(k, loadDem(area, tick).catch((e) => { dems.delete(k); throw e; })); return dems.get(k); }
export async function heightsAt(area, pts) { const { g, dem: z } = await dem(area); return Float32Array.from(pts, (p) => X.bilinear(g, z, p[0], p[1])); }

const feat = (geometry, properties) => ({ type: "Feature", geometry, properties });
const vec = (features, say, extra = {}) => ({ kind: "vector", features, say, ...extra });
const gridMeta = (g) => ({ z: g.z, x0: g.x0, y0: g.y0, w: g.w, h: g.h });
function clipTo(g, a, area, blank) { // blank everything outside the study area; the grid carries a margin so edges compute correctly
  const x0 = X.lonToX(area[0], g.z) - g.x0, x1 = X.lonToX(area[2], g.z) - g.x0, y0 = X.latToY(area[3], g.z) - g.y0, y1 = X.latToY(area[1], g.z) - g.y0, o = a.slice();
  for (let j = 0, k = 0; j < g.h; j++) for (let i = 0; i < g.w; i++, k++) if (i + 0.5 < x0 || i + 0.5 > x1 || j + 0.5 < y0 || j + 0.5 > y1) o[k] = blank; return o;
}
const stats = (g, a) => { let lo = Infinity, hi = -Infinity, s = 0, n = 0; for (const v of a) if (v === v) { if (v < lo) lo = v; if (v > hi) hi = v; s += v; n++; } return { min: lo, max: hi, mean: s / n }; };
// Value of a mask layer at a feature: deepest water, or 1 where the mask is on.
function maskAt(R, geom) {
  const { grid: g, values: a } = R; let m = 0; const at = (c) => { const k = X.cellOf(g, c[0], c[1]); if (k >= 0 && a[k] > m) m = a[k]; };
  const line = (l) => { at(l[0]); for (let i = 1; i < l.length; i++) { const p = l[i - 1], q = l[i], n = Math.max(1, Math.ceil(2 * Math.hypot(X.lonToX(q[0], g.z) - X.lonToX(p[0], g.z), X.latToY(q[1], g.z) - X.latToY(p[1], g.z)))); for (let t = 1; t <= n; t++) at([p[0] + ((q[0] - p[0]) * t) / n, p[1] + ((q[1] - p[1]) * t) / n]); } };
  X.each(geom, { point: at, line, poly: (r) => { r.forEach(line); eachCell(g, r, (k) => { if (a[k] > m) m = a[k]; }); } }); return m;
}
function eachCell(g, rings, fn) { let b = [Infinity, Infinity, -Infinity, -Infinity]; const R = rings.map((r) => r.map((c) => [X.lonToX(c[0], g.z) - g.x0, X.latToY(c[1], g.z) - g.y0])); for (const p of R[0]) b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])];
  for (let j = Math.max(0, Math.floor(b[1])); j <= Math.min(g.h - 1, Math.floor(b[3])); j++) { const y = j + 0.5, xs = []; for (const r of R) for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; if ((p[1] <= y) !== (q[1] <= y)) xs.push(p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])); } xs.sort((p, q) => p - q); for (let t = 0; t + 1 < xs.length; t += 2) for (let i = Math.max(0, Math.ceil(xs[t] - 0.5)); i <= Math.min(g.w - 1, Math.floor(xs[t + 1] - 0.5)); i++) fn(j * g.w + i, j); } }
const noun = (R, n) => (n === 1 ? R.noun || "feature" : R.nouns || (R.noun ? R.noun + "s" : "features"));
const inherit = (R) => ({ noun: R.noun, nouns: R.nouns });
const need = (R, what) => { if (!R) throw new Trouble(`This step needs ${what}. Pick one in the step above.`); return R; };
// Metres from a feature to the nearest side of the study area.
const edgeM = (b, geom) => { const c = X.centre(geom), s = X.scaleAt(c[1]); return Math.max(0, Math.min((c[0] - b[0]) * s.mx, (b[2] - c[0]) * s.mx, (c[1] - b[1]) * s.my, (b[3] - c[1]) * s.my) * D); };
const clean = (p) => { const { _i, ...q } = p; return q; };

export async function run(op, p, { area, key, tick, tokens = {}, features: given }) {
  const L = (k) => { if (!p[k]) return null; if (!store.has(p[k])) throw Object.assign(new Trouble("An earlier step's data was dropped."), { lost: true }); return store.get(p[k]); }; let R;
  switch (op) {
    case "source": {
      const S = SOURCES[p.src]; if (S.kind !== "vector") { R = { kind: S.kind, say: [S.need === "world" ? "Streaming" : "On the map"] }; break; }
      const r = await loadSource(p.src, { bbox: area, params: p, tokens, onStep: tick }), n = r.features.length; let say = [nf(n), " " + (n === 1 ? S.noun : plural(S))]; if (p.src === "roads") say = [{ len: r.features.reduce((s, f) => s + X.lengthOf(f.geometry), 0) }, " of road"];
      if (p.src === "blocks") say.push(", ", r.features.reduce((t, f) => t + (f.properties.people || 0), 0), " people in blocks that touch the area"); if (p.src === "tracts") { const pop = r.features.reduce((s, f) => s + (f.properties.population || 0), 0); say.push(", ", pop, " people in tracts that touch the area"); }
      if (r.cut) say.push(" (the service stopped at its limit, so some are missing)"); if (r.note) say.push(". " + r.note);
      R = vec(r.features, say, { noun: S.noun, nouns: plural(S), srcId: p.src, empty: !n && (S.live ? `No ${plural(S)} here right now.` : `No ${plural(S)} mapped in this area.`) }); break;
    }
    case "file": R = vec(given, [given.length, given.length === 1 ? " feature" : " features"]); break;
    case "service": {
      const t = p.auth ? tokens[p.auth] : null; if (p.kind === "arcgis") { const r = await arcgis([p.url], { bbox: area, token: t, who: p.label, onStep: tick }); R = vec(r.features.filter((f) => f.geometry), [r.features.length, " features", r.cut ? " (limited to 12,000)" : ""]); }
      else if (p.kind === "geojson") { const j = await get(p.url, "json", p.label, { headers: t ? { Authorization: "Bearer " + t } : undefined }), f = j.type === "FeatureCollection" ? j.features : j.type === "Feature" ? [j] : j.coordinates ? [feat(j, {})] : null; if (!f) throw new Trouble("That address didn't return GeoJSON."); R = vec(f.filter((x) => x.geometry).map((x) => ({ ...x, properties: x.properties || {} })), [f.length, " features"]); }
      else R = { kind: p.kind === "tiles3d" ? "tiles3d" : "image", say: ["Streaming"] }; break;
    }
    case "flood": {
      const W = need(L("water"), "a rivers layer"); if (!W.features?.length) throw new Trouble("There are no mapped rivers in this area, so there is nothing to raise. Try \u201crivers and streams\u201d.");
      const T = await dem(area, tick), hk = area.join() + p.water; if (!hands.has(hk)) { const riv = X.burn(T.g, W.features); if (!riv.some((v) => v)) throw new Trouble("The rivers are smaller than one elevation cell here."); hands.set(hk, { ...X.hand(T.g, T.dem, riv), riv }); }
      const H = hands.get(hk), M = await waterMask(area), wet = (e) => { for (let k = 0; k < e.length; k++) if (M.m[k] && !H.riv[k]) e[k] = 0; return e; }, d = wet(clipTo(T.g, X.floodDepth(H, T.dem, p.rise), area, 0)); if (p.rise <= 0) d.fill(0);
      let deep = 0, land = 0; for (let j = 0, k = 0; j < T.g.h; j++) for (let i = 0; i < T.g.w; i++, k++) if (d[k] > 0) { if (!H.riv[k] && !M.m[k]) land += T.g.dx[j] * T.g.dy[j]; if (d[k] > deep) deep = d[k]; }
      // How much the answer moves if heights are off by a metre either way, a fair error for this elevation data.
      const landAt = (r) => { const e = wet(clipTo(T.g, X.floodDepth(H, T.dem, r), area, 0)); let a = 0; for (let j = 0, k = 0; j < T.g.h; j++) for (let i = 0; i < T.g.w; i++, k++) if (e[k] > 0 && !H.riv[k] && !M.m[k]) a += T.g.dx[j] * T.g.dy[j]; return a; }, range = p.rise > 0 && !p._quick ? [landAt(Math.max(0, p.rise - 1)), landAt(p.rise + 1)] : null, loose = range && land > 0 && (range[1] - range[0]) / land > 0.5;
      R = { kind: "raster", range, loose, coast: M.sea, mask: true, grid: T.g, values: d, ramp: "water", unit: "m", label: "Water depth", lo: 0, hi: Math.max(1, Math.min(deep, 8)), cell: T.cell, say: [{ area: land }, " of land under water"], n: land, nk: "area" }; break;
    }
    case "surge": {
      const T = await dem(area, tick), M = await waterMask(area); if (!M.sea) throw new Trouble("There's no sea in this area. To raise a river, use the Flood step."); const sea = Uint8Array.from(M.m, (v) => (v === 2 ? 1 : 0)), shore = X.gridDistance(T.g, sea), /* the elevation data gives the seabed under piers and seawalls */ at = (r) => { const e = clipTo(T.g, X.seaDepth(T.g, T.dem, sea, r), area, 0); let a = 0; for (let j = 0, k = 0; j < T.g.h; j++) for (let i = 0; i < T.g.w; i++, k++) { if (M.m[k]) e[k] = 0; else if (e[k] > 0) { if (e[k] > r && shore[k] < 100) e[k] = r; a += T.g.dx[j] * T.g.dy[j]; } } return [e, a]; };
      const [d, land] = at(p.rise); let deep = 0; for (const v of d) if (v > deep) deep = v; const range = p._quick ? null : [at(Math.max(0, p.rise - 1))[1], at(p.rise + 1)[1]];
      R = { kind: "raster", range, loose: range && land > 0 && (range[1] - range[0]) / land > 0.5, mask: true, grid: T.g, values: d, ramp: "water", unit: "m", label: "Water depth", lo: 0, hi: Math.max(1, Math.min(deep, 8)), cell: T.cell, say: [{ area: land }, " of land the sea could reach"], n: land, nk: "area" }; break;
    }
    case "terrain": {
      const T = await dem(area, tick), v = clipTo(T.g, p.measure === "elevation" ? T.dem : X.terrain(T.g, T.dem, p.measure), area, NaN), s = stats(T.g, v);
      const M = { slope: ["slope", "\u00b0", "Slope", 0, 45, ["Average ", { deg: s.mean }, ", steepest ", { deg: s.max }]], elevation: ["land", "m", "Elevation", s.min, s.max, ["From ", { h: s.min }, " to ", { h: s.max }, " above sea level"]], aspect: ["compass", "\u00b0", "Facing", 0, 360, ["Direction each slope faces"]], shade: ["shade", "", "Shaded relief", 0, 1, ["Shaded relief, light from the northwest"]] }[p.measure];
      R = { kind: "raster", grid: T.g, values: v, ramp: M[0], unit: M[1], label: M[2], lo: M[3], hi: M[4], cell: T.cell, say: M[5] }; break;
    }
    case "contours": {
      const T = await dem(area, tick), g = T.g, s = stats(g, T.dem); let st = p.step; if ((s.max - s.min) / st > 150) throw new Trouble("That spacing would draw more than 150 levels here. Use a wider spacing.");
      const lv = []; for (let z = Math.ceil(s.min / st) * st; z <= s.max; z += st) lv.push(z); const f = []; const x0 = X.lonToX(area[0], g.z) - g.x0, x1 = X.lonToX(area[2], g.z) - g.x0, y0 = X.latToY(area[3], g.z) - g.y0, y1 = X.latToY(area[1], g.z) - g.y0;
      for (const c of d3contours().size([g.w, g.h]).thresholds(lv)(T.dem)) { const lines = []; for (const poly of c.coordinates) for (const r of poly) { let cur = []; for (const q of r) { if (q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1) cur.push([X.xToLon(g.x0 + q[0], g.z), X.yToLat(g.y0 + q[1], g.z)]); else { if (cur.length > 4) lines.push(cur); cur = []; } } if (cur.length > 4) lines.push(cur); } if (lines.length) f.push(feat({ type: "MultiLineString", coordinates: lines }, { elevation_m: c.value, index: Math.round(c.value / st) % 5 === 0 ? 1 : 0 })); }
      R = vec(f, [f.length, " levels from ", { h: lv[0] }, " to ", { h: lv[lv.length - 1] }], { noun: "contour" }); break;
    }
    case "sites": {
      const T = await dem(area, tick), g = T.g, roads = need(L("roads"), "a roads layer"), sl = X.terrain(g, T.dem, "slope"), rd = X.gridDistance(g, X.burn(g, roads.features.filter((f) => !f.properties.tunnel && !f.properties.bridge && f.properties.class !== "motorway"))), m = new Float32Array(g.w * g.h);
      for (let k = 0; k < m.length; k++) m[k] = sl[k] <= p.slope && rd[k] <= p.road ? 1 : 0;
      const block = (B, pad) => { if (!B) return; const b = B.kind === "raster" ? Uint8Array.from(B.values, (v) => (v > 0 ? 1 : 0)) : X.burn(g, B.features, { touch: true }); if (pad) { const d = X.gridDistance(g, b); for (let k = 0; k < m.length; k++) if (d[k] < pad) m[k] = 0; } else for (let k = 0; k < m.length; k++) if (b[k]) m[k] = 0; };
      block(L("avoid"), 0); block(L("clear"), 10); block({ features: roads.features }, 6); const wm = await waterMask(area); for (let k = 0; k < m.length; k++) if (wm.m[k]) m[k] = 0; let woods = null, woodNote = ""; if (p.woods !== "keep") { woods = await loadWoods(g).catch(() => null); if (woods) { for (let k = 0; k < m.length; k++) if (woods[k]) m[k] = 0; } else woodNote = ". Woods and marsh couldn't be checked here"; }
      const c = clipTo(g, m, area, 0), room = X.gridDistance(g, Uint8Array.from(c, (v) => (v ? 0 : 1))), out = [];
      // Keep only the parts that wide themselves. Without this, a string of back yards joined to a field counts as one huge site.
      if (p.wide > 0) { const half = (p.wide + g.dy[g.h >> 1]) / 2, core = Uint8Array.from(room, (v) => (v >= half ? 1 : 0)), near = X.gridDistance(g, core); for (let k = 0; k < c.length; k++) if (!(near[k] < half)) c[k] = 0; }
      for (const poly of d3contours().size([g.w, g.h]).thresholds([0.5]).smooth(false)(c)[0].coordinates) { const geometry = { type: "Polygon", coordinates: poly.map((r) => r.map((q) => [X.xToLon(g.x0 + q[0], g.z), X.yToLat(g.y0 + q[1], g.z)])) }, a = X.areaOf(geometry); if (a < p.wide * p.wide * 0.7) continue; let s = 0, z = 0, n = 0, near = Infinity, fit = 0; eachCell(g, geometry.coordinates, (k) => { if (room[k] > fit) fit = room[k]; s += sl[k]; z += T.dem[k]; near = Math.min(near, rd[k]); n++; }); fit = Math.max(0, 2 * fit - g.dy[g.h >> 1]); if (n && fit >= p.wide) out.push(feat(geometry, { clear_width_m: Math.round(fit), area_m2: Math.round(a), acres: +(a / 4046.856).toFixed(1), mean_slope_deg: +(s / n).toFixed(1), elevation_m: Math.round(z / n), road_m: Math.round(near) })); }
      out.sort((a, b) => b.properties.clear_width_m - a.properties.clear_width_m).forEach((f, i) => { f.properties = { rank: i + 1, ...f.properties }; });
      R = vec(out, out.length ? [out.length, out.length === 1 ? " site, " : " sites, widest ", { len: out[0].properties.clear_width_m }, " across", woodNote] : ["No ground passes every test", woodNote], { noun: "site" }); break;
    }
    case "view": {
      if (!p.at) throw new Trouble("Pick a point on the map to look from."); if (!inside(area, p.at)) throw new Trouble("That point is outside the study area.");
      const T = await dem(area, tick), v = Float32Array.from(X.viewshed(T.g, T.dem, p.at[0], p.at[1], p.eye, 0, p.radius)), c = clipTo(T.g, v, area, 0); let tot = 0, vis = 0; const g = T.g, k0 = X.cellOf(g, ...p.at), cx = k0 % g.w, cy = (k0 / g.w) | 0; for (let j = 0, k = 0; j < g.h; j++) for (let i = 0; i < g.w; i++, k++) { const a = g.dx[j] * g.dy[j]; if (c[k]) vis += a; if (Math.hypot((i - cx) * g.dx[j], (j - cy) * g.dy[j]) <= p.radius && inside(area, X.cellCentre(g, k))) tot += a; }
      R = { kind: "raster", mask: true, grid: g, values: c, ramp: "seen", unit: "", label: "Visible ground", lo: 0, hi: 1, cell: T.cell, marker: p.at, say: [{ area: vis }, " visible, ", { pct: vis / tot }, " of the ground in range"], n: vis, nk: "area" }; break;
    }
    case "sight": {
      if (!p.a || !p.b) throw new Trouble("Pick two points on the map."); if (!inside(area, p.a) || !inside(area, p.b)) throw new Trouble("Both points need to be inside the study area.");
      const T = await dem(area, tick), s = X.sightLine(T.g, T.dem, p.a, p.b, p.eye, p.eye), f = [];
      if (s.visible) f.push(feat({ type: "LineString", coordinates: [p.a, p.b] }, { result: "clear", length_m: Math.round(s.length), clearance_m: +s.clearance.toFixed(1) })); else { const q = [s.block.lon, s.block.lat]; f.push(feat({ type: "LineString", coordinates: [p.a, q] }, { result: "clear", length_m: Math.round(s.block.d) }), feat({ type: "LineString", coordinates: [q, p.b] }, { result: "blocked", length_m: Math.round(s.length - s.block.d) }), feat({ type: "Point", coordinates: q }, { result: "first obstruction", length_m: Math.round(s.block.d) })); }
      R = vec(f, s.visible ? ["Clear view over ", { len: s.length }, ", closest pass ", { h: s.clearance }] : ["Blocked ", { len: s.block.d }, " out. The ground is ", { h: -s.clearance }, " too high at worst"], { chart: { type: "profile", rows: s.profile.map((q) => [q.d, q.z, q.line]) }, noun: "segment" }); break;
    }
    case "profile": {
      if (!p.line || p.line.length < 2) throw new Trouble("Draw a line on the map."); if (!p.line.every((c) => inside(area, c))) throw new Trouble("The whole line needs to be inside the study area.");
      const T = await dem(area, tick), q = X.profile(T.g, T.dem, p.line, 400); let up = 0, dn = 0, ref = q[0].z, lo = Infinity, hi = -Infinity; for (const r of q) { lo = Math.min(lo, r.z); hi = Math.max(hi, r.z); if (r.z - ref > 3) { up += r.z - ref; ref = r.z; } else if (ref - r.z > 3) { dn += ref - r.z; ref = r.z; } }
      R = vec([feat({ type: "LineString", coordinates: p.line }, { length_m: Math.round(q[q.length - 1].d), low_m: +lo.toFixed(1), high_m: +hi.toFixed(1), climb_m: Math.round(up), drop_m: Math.round(dn) })], [{ len: q[q.length - 1].d }, " long, ", { h: lo }, " to ", { h: hi }, ", climbs ", { h: up }], { chart: { type: "profile", rows: q.map((r) => [r.d, r.z]) }, noun: "profile" }); break;
    }
    case "keep": {
      const A = need(L("what"), "a layer to filter"), B = need(L("of"), "a layer to compare with"); let out;
      if (B.kind === "raster") {
        if (p.how === "within" || p.how === "beyond") { const d = X.gridDistance(B.grid, Uint8Array.from(B.values, (v) => (v > 0 ? 1 : 0))), F = { grid: B.grid }; out = A.features.map((f) => { let m = Infinity; const at = (c) => { const k = X.cellOf(F.grid, c[0], c[1]); if (k >= 0) m = Math.min(m, d[k]); }; X.each(f.geometry, { point: at, line: (l) => l.forEach(at), poly: (r) => r[0].forEach(at) }); const far = p.how === "beyond"; return (far ? m > p.dist : m <= p.dist) ? feat(f.geometry, { ...f.properties, distance_m: isFinite(m) ? Math.round(m) : null }) : null; }).filter(Boolean); }
        else out = A.features.map((f) => { const m = maskAt(B, f.geometry); return p.how === "touching" ? (m > 0 ? feat(f.geometry, B.ramp === "water" ? { ...f.properties, water_depth_m: +m.toFixed(2) } : { ...f.properties }) : null) : m > 0 ? null : f; }).filter(Boolean);
      } else { const lim = p.how === "within" || p.how === "beyond" ? p.dist : 0.5, N = X.nearest(A.features, B.features, lim); out = A.features.map((f, i) => { const hit = p.how === "within" ? N.d[i] <= p.dist : N.d[i] === 0; if (p.how === "beyond") return N.d[i] <= p.dist ? null : feat(f.geometry, { ...f.properties, ...(edgeM(area, f.geometry) < p.dist ? { near_edge: "yes" } : {}) }); if (p.how === "clear") return hit ? null : f; if (!hit) return null; const o = B.features[N.who[i]]?.properties; return feat(f.geometry, { ...f.properties, ...(p.how === "within" ? { distance_m: Math.round(N.d[i]) } : {}), ...(o?.name ? { match: o.name } : o?.zone ? { match: o.zone } : {}) }); }).filter(Boolean); }
      const deep = B.ramp === "water" && p.how === "touching" ? out.reduce((m, f) => Math.max(m, f.properties.water_depth_m), 0) : 0;
      R = vec(out, [out.length, " of ", A.features.length, " ", noun(A, A.features.length), ...(deep ? [", deepest in ", { h: deep }] : []), ...(p.how === "beyond" && out.some((f) => f.properties.near_edge) ? [". ", out.filter((f) => f.properties.near_edge).length, " sit near the edge and could be close to something outside it"] : [])], inherit(A)); break;
    }
    case "where": {
      const A = need(L("what"), "a layer to filter"); if (!p.field) throw new Trouble("Pick a column to test."); const raw = String(p.value ?? "").trim(), num = raw !== "" && !isNaN(+raw), t = raw.toLowerCase();
      const T = { ">": (v) => +v > +raw, ">=": (v) => +v >= +raw, "<": (v) => +v < +raw, "<=": (v) => +v <= +raw, "=": (v) => (num && typeof v === "number" ? v === +raw : String(v).toLowerCase() === t), "!=": (v) => (num && typeof v === "number" ? v !== +raw : String(v).toLowerCase() !== t), has: (v) => String(v).toLowerCase().includes(t) }[p.cmp];
      if (/[<>]/.test(p.cmp) && !num) throw new Trouble("Type a number to compare with."); let blank = 0; const out = A.features.filter((f) => { const v = f.properties[p.field]; if (v === null || v === undefined || v === "") { blank++; return false; } return T(v); });
      R = vec(out, [out.length, " of ", A.features.length, " ", noun(A, A.features.length), ...(blank ? [" (", blank, " have no value and are left out)"] : [])], inherit(A)); break;
    }
    case "nearest": {
      const A = need(L("what"), "a layer"), B = need(L("to"), "a layer to measure to"); if (B.kind !== "vector") throw new Trouble("Pick a layer of points, lines or areas to measure to."); const N = X.nearest(A.features, B.features, 50000), out = A.features.map((f, i) => feat(f.geometry, { ...f.properties, distance_m: isFinite(N.d[i]) ? Math.round(N.d[i]) : null, nearest: B.features[N.who[i]]?.properties.name || (N.who[i] >= 0 ? `#${N.who[i] + 1}` : null), ...(edgeM(area, f.geometry) < N.d[i] ? { near_edge: "yes" } : {}) })), ne = out.filter((f) => f.properties.near_edge).length, v = [...N.d].filter(isFinite).sort((a, b) => a - b);
      R = vec(out, v.length ? ["Typical distance ", { len: v[v.length >> 1] }, ", farthest ", { len: v[v.length - 1] }, ...(ne ? [". ", ne, ne === 1 ? " is" : " are", " closer to the edge of the area than to the match, so something outside could be nearer"] : [])] : ["Nothing within ", { len: 50000 }], { ...inherit(A), color: "distance_m" }); break;
    }
    case "count": {
      const A = need(L("areas"), "a layer of areas"), B = need(L("what"), "something to count"); let out;
      if (B.kind === "raster") out = A.features.map((f) => { let on = 0, all = 0; X.each(f.geometry, { poly: (r) => eachCell(B.grid, r, (k, j) => { if (!inside(area, X.cellCentre(B.grid, k))) return; const a = B.grid.dx[j] * B.grid.dy[j]; all += a; if (B.values[k] > 0) on += a; }) }); return feat(f.geometry, { ...f.properties, covered_km2: +(on / 1e6).toFixed(3), covered_pct: all ? +((100 * on) / all).toFixed(1) : null, in_area_pct: Math.min(100, Math.round((100 * all) / X.areaOf(f.geometry))) }); });
      else { const bx = A.features.map((f) => X.bboxOf(f.geometry)), q = X.index(bx), n = new Int32Array(A.features.length); for (const f of B.features) { const c = X.centre(f.geometry); if (!c) continue; for (const i of q([c[0], c[1], c[0], c[1]])) { let hit = false; X.each(A.features[i].geometry, { poly: (r) => { if (!hit && X.inPolygon(c[0], c[1], r)) hit = true; } }); if (hit) { n[i]++; break; } } } out = A.features.map((f, i) => feat(f.geometry, { ...f.properties, count: n[i] })); }
      const col = B.kind === "raster" ? "covered_pct" : "count", top = [...out].sort((a, b) => b.properties[col] - a.properties[col])[0], nm = top?.properties.name || (top?.properties.tract ? `tract ${+String(top.properties.tract).slice(5, 9)}${String(top.properties.tract).slice(9) !== "00" ? "." + String(top.properties.tract).slice(9) : ""}` : null);
      R = vec(out, top ? ["Highest: ", ...(nm ? [String(nm), " with "] : []), top.properties[col], col === "count" ? " " + noun(B, 2) : "% covered"] : ["No areas"], { ...inherit(A), color: col }); break;
    }
    case "people": {
      const W = need(L("what"), "a set of buildings"), B = need(L("blocks"), "census blocks"), A = need(L("all"), "all buildings"); if (!B.features.length) throw new Trouble("The census has no residents recorded in this area, or it's outside the U.S.");
      const q = X.index(B.features.map((f) => X.bboxOf(f.geometry))), home = (f) => { const c = X.centre(f.geometry); if (!c) return -1; for (const i of q([c[0], c[1], c[0], c[1]])) { let hit = false; X.each(B.features[i].geometry, { poly: (r) => { if (!hit && X.inPolygon(c[0], c[1], r)) hit = true; } }); if (hit) return i; } return -1; }, size = (f) => f.properties.footprint_m2 || X.areaOf(f.geometry);
      const tot = new Float64Array(B.features.length), sel = new Float64Array(tot.length), n = new Int32Array(tot.length); const lives = (f) => !f.properties.use || f.properties.use === "residential", hm = new Uint8Array(tot.length); 
      // Where the building's use is known, people are put in homes only. A block with no known homes spreads them over everything in it.
      const put = A.features.map((f) => [f, home(f)]); for (const [f, i] of put) if (i >= 0 && lives(f)) hm[i] = 1; for (const [f, i] of put) if (i >= 0 && (!hm[i] || lives(f))) tot[i] += size(f); for (const f of W.features) { const i = home(f); if (i >= 0 && (!hm[i] || lives(f))) { sel[i] += size(f); n[i]++; } }
      let sum = 0; const out = []; B.features.forEach((f, i) => { if (!sel[i] || !tot[i]) return; const e = f.properties.people * Math.min(1, sel[i] / tot[i]); sum += e; out.push(feat(f.geometry, { people_estimate: +e.toFixed(1), people_in_block: f.properties.people, buildings: n[i], block_id: f.properties.block_id })); }); const near = sum < 100 ? Math.round(sum / 5) * 5 : sum < 1000 ? Math.round(sum / 10) * 10 : Math.round(sum / 100) * 100;
      R = vec(out.sort((a, b) => b.properties.people_estimate - a.properties.people_estimate), sum ? ["About ", near, " people, in ", out.length, out.length === 1 ? " block" : " blocks"] : ["Nobody lives in these, according to the 2020 census"], { noun: "block", color: "people_estimate", n: near, nk: "count" }); break;
    }
    case "hex": {
      const A = need(L("what"), "a layer to group"); if (!A.features.length) { R = vec([], ["Nothing to group"]); break; } const b = X.bboxAll(A.features), lat0 = (b[1] + b[3]) / 2, Z = 10, res = X.scaleAt(lat0).mx * D * (360 / (256 * 2 ** Z)), r = p.size / res / Math.sqrt(3), w = r * Math.sqrt(3), H = new Map();
      if (((X.lonToX(b[2], Z) - X.lonToX(b[0], Z)) / w) > 4000) throw new Trouble("Hexagons that small would be too many to draw. Use a bigger size.");
      for (const f of A.features) { const c = X.centre(f.geometry), x = X.lonToX(c[0], Z), y = X.latToY(c[1], Z), qf = (Math.sqrt(3) / 3 * x - y / 3) / r, rf = (2 / 3 * y) / r; let q = Math.round(qf), s = Math.round(-qf - rf), t = Math.round(rf); const dq = Math.abs(q - qf), dt = Math.abs(t - rf), ds = Math.abs(s + qf + rf); if (dq > dt && dq > ds) q = -t - s; else if (dt > ds) t = -q - s; const k = q + "," + t; H.set(k, (H.get(k) || 0) + 1); }
      const out = [...H].map(([k, n]) => { const [q, t] = k.split(",").map(Number), cx = r * Math.sqrt(3) * (q + t / 2), cy = r * 1.5 * t, ring = []; for (let i = 0; i <= 6; i++) { const a = ((60 * (i % 6) - 30) * Math.PI) / 180; ring.push([X.xToLon(cx + r * Math.cos(a), Z), X.yToLat(cy + r * Math.sin(a), Z)]); } return feat({ type: "Polygon", coordinates: [ring] }, { count: n }); }).sort((a, b) => b.properties.count - a.properties.count);
      R = vec(out, [out.length, " hexagons, busiest holds ", out[0].properties.count], { noun: "hexagon", color: "count" }); break;
    }
    case "ring": {
      const A = need(L("what"), "a layer"); if (A.features.length > 2000) throw new Trouble(`That's ${A.features.length.toLocaleString()} features; zones stop at 2,000. Filter first, or use Keep by location with \u201cclose to\u201d.`); const out = A.features.map((f) => { const b = buffer(f, p.dist / 1000, { units: "kilometers", steps: 16 }); return b?.geometry ? feat(b.geometry, { ...f.properties, zone_m: p.dist, zone_km2: +(X.areaOf(b.geometry) / 1e6).toFixed(3) }) : null; }).filter(Boolean);
      R = vec(out, [out.length, out.length === 1 ? " zone" : " zones"], { noun: "zone" }); break;
    }
    case "overlap": {
      const A = need(L("a"), "areas"), B = need(L("b"), "areas to compare"), bx = B.features.map((f) => X.bboxOf(f.geometry)), q = X.index(bx), out = []; let tot = 0;
      if (A.features.length * 1 > 20000) throw new Trouble("Too many shapes to overlap. Filter first."); for (const f of A.features) for (const i of q(X.bboxOf(f.geometry))) { const r = intersect({ type: "FeatureCollection", features: [f, B.features[i]].map((x) => feat(x.geometry, {})) }); if (!r) continue; const a = X.areaOf(r.geometry); if (a < 1) continue; tot += a; const o = B.features[i].properties; out.push(feat(r.geometry, { ...f.properties, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k in f.properties ? "other_" + k : k, v])), overlap_m2: Math.round(a) })); }
      R = vec(out, [{ area: tot }, " shared, in ", out.length, " pieces"], { noun: "piece" }); break;
    }
    case "close": {
      const A = need(L("roads"), "a roads layer"), W = need(L("water"), "a flood step"), N = (A.net ||= X.buildNetwork(A.features)), dep = X.edgeDepth(N, W.grid, W.values), bl = new Uint8Array(N.edges.length); let shut = 0, all = 0, br = 0;
      const out = N.edges.map((e, i) => { const q = A.features[e.f].properties, over = dep[i] > 0; bl[i] = q.tunnel ? 0 : q.bridge ? (p.bridges === "shut" && over ? 1 : 0) : dep[i] > p.depth ? 1 : 0; all += e.L; if (bl[i]) shut += e.L; if (q.bridge && over) br++; return feat({ type: "LineString", coordinates: e.c }, { name: q.name, class: q.class, status: bl[i] ? "closed" : "open", water_m: +dep[i].toFixed(2), bridge: q.bridge, length_m: Math.round(e.L) }); });
      R = vec(out, [{ len: shut }, " of ", { len: all }, " closed", ...(br ? [`. ${br} bridge piece${br === 1 ? " crosses" : "s cross"} the water`] : [])], { water: W, limit: p.depth, n: shut, nk: "len", net: N, src: A, blocked: bl, noun: "road piece", color: "status" }); break;
    }
    case "reach": {
      let F = need(L("from"), "starting points"); const A = need(L("roads"), "roads"), src = A.src || A, N = A.net || (A.net = X.buildNetwork(A.features)), bl = A.blocked; if (!A.features.length) throw new Trouble("There are no mapped roads in this area."); let swap = "";
      if (!F.features.length) { if (F.srcId !== "hospitals") throw new Trouble("There are no starting points in this area. Pick something else to start from, or make the area bigger."); const e = await loadSource("exits", { bbox: area }); if (!e.features.length) throw new Trouble("There's no hospital mapped here, and no main road out to use instead. Make the area bigger."); F = { features: e.features, noun: "way out", nouns: "ways out" }; swap = "No hospital is mapped here, so this starts from the main roads out. "; }
      const find = (N.find ||= X.edgeFinder(N, src.features)), S = [], S0 = [], tot = F.features.length; let miss = 0, under = 0;
      for (const f of F.features) { const c = X.centre(f.geometry), a = find(c[0], c[1], 400), wet = A.water ? maskAt(A.water, f.geometry) > Math.max(0.3, A.limit || 0) : false, b = wet ? null : bl ? find(c[0], c[1], 400, (e) => !bl[e]) : a; if (a) S0.push(a); if (b) S.push(b); else { miss++; if (wet) under++; } }
      if (!S0.length) throw new Trouble("None of the starting points sits within 400 m of a road in this area."); const now = X.travelTimes(N, src.features, S, bl), was = bl ? X.travelTimes(N, src.features, S0) : now; let cut = 0, far = 0; const names = noun(F, tot);
      const out = N.edges.map((e, i) => { const q = src.features[e.f].properties, t = bl?.[i] ? Infinity : Math.min(now.T[e.a], now.T[e.b]) + now.min[i] / 2, t0 = Math.min(was.T[e.a], was.T[e.b]); if (isFinite(t)) far = Math.max(far, t); else if (isFinite(t0) && !bl?.[i]) cut += e.L; return feat({ type: "LineString", coordinates: e.c }, { name: q.name, class: q.class, minutes: isFinite(t) ? +t.toFixed(1) : null, status: isFinite(t) ? "reachable" : bl?.[i] ? "closed" : isFinite(t0) ? "cut off" : "not connected", length_m: Math.round(e.L) }); });
      const lead = miss === tot ? [tot === 1 ? `The only ${noun(F, 1)} is flooded or has no open road` : `All ${tot} ${names} are flooded or have no open road`] : null;
      R = vec(out, [swap, ...(lead ? [...lead, ", so nowhere can reach one"] : [...(cut > 1 ? [{ len: cut }, " of dry road cut off. "] : []), "Farthest drive ", { min: far }, ...(miss ? [`. ${miss} of ${tot} ${names} ${miss === 1 ? "is" : "are"} flooded or ${miss === 1 ? "has" : "have"} no open road`] : [])])], { lead: lead?.[0], swap, n: cut, nk: "len", net: N, src, blocked: bl, now, was, reach: true, from: names, noun: "road piece", color: "minutes" }); break;
    }
    case "access": {
      const A = need(L("what"), "places to check"), Q = need(L("reach"), "a drive time step"), N = Q.net, find = N.find, val = (T, h) => { const e = N.edges[h.e], m = T.min[h.e]; return Math.min(T.T[e.a] + h.t * m, T.T[e.b] + (1 - h.t) * m); }, out = []; let none = 0, lostToo = 0;
      for (const f of A.features) { const c = X.centre(f.geometry), ok = (T, b) => (e) => !(b && b[e]) && (isFinite(T.T[N.edges[e].a]) || isFinite(T.T[N.edges[e].b])), h0 = find(c[0], c[1], 150, ok(Q.was)), t0 = h0 ? val(Q.was, h0) : Infinity, h = Q.blocked ? find(c[0], c[1], 150, ok(Q.now, Q.blocked)) : h0, t = h ? val(Q.now, h) : Infinity; if (!isFinite(t0)) none++; else if (!isFinite(t)) lostToo++;
        if (p.state === "lost" ? isFinite(t0) && !isFinite(t) : p.state === "far" ? isFinite(t) && t > p.minutes : isFinite(t)) out.push(feat(f.geometry, { ...f.properties, minutes: isFinite(t) ? +t.toFixed(1) : null, minutes_before: isFinite(t0) ? +t0.toFixed(1) : null })); }
      R = vec(out, [out.length, " of ", A.features.length, " ", noun(A, A.features.length), ...(p.state === "far" && lostToo ? [". ", lostToo, " more have no open route at all"] : []), ...(none ? [". ", none, " had no mapped road within ", { len: 150 }, " to begin with"] : [])], { ...inherit(A), lostToo: p.state === "far" ? lostToo : 0, swap: Q.swap }); break;
    }
    default: throw new Trouble(`This version doesn't know the step \u201c${op}\u201d.`);
  }
  if (R.kind === "vector" && R.n === undefined) { R.n = R.features.length; R.nk = "count"; }
  store.set(key, R); return R;
}
const inside = (b, c) => c[0] >= b[0] && c[0] <= b[2] && c[1] >= b[1] && c[1] <= b[3];
// What the page needs back: plain data without the engine's private structures.
export function publicView(R) { const { net, src, blocked, now, was, water, ...r } = R; if (r.grid) r.grid = gridMeta(r.grid); return r; }
