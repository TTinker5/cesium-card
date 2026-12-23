// Turns catalog entries into features. Runs in the worker.
import { VectorTile } from "@mapbox/vector-tile"; import Pbf from "pbf";
import * as X from "./engine.js"; import { terrariumHeights, pngColors } from "./png.js"; import { SOURCES } from "./sources.js";

export class Trouble extends Error {} // an error written for the person using the app
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function get(url, as = "json", who = "The service", opt = {}) {
  let last;
  for (let t = 0; t < 3; t++) {
    const c = new AbortController(), id = setTimeout(() => c.abort(), opt.timeout || 30000);
    try {
      const r = await fetch(url, { signal: c.signal, headers: opt.headers });
      if (r.status === 404 && opt.empty) return null;
      if (r.status === 401 || r.status === 403) throw new Trouble(`${who} refused access (${r.status}). It may need a login or key.`);
      if (!r.ok) throw new Error(`${r.status}`);
      return as === "json" ? await r.json() : await r.arrayBuffer();
    } catch (e) { if (e instanceof Trouble) throw e; last = e; if (t < 2) await sleep(500 * 3 ** t); } finally { clearTimeout(id); }
  }
  throw new Trouble(`${who} didn't answer${/^\d+$/.test(last.message) ? ` (error ${last.message})` : ""}. Try again in a minute.`);
}
async function pool(list, n, fn) { const out = new Array(list.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k], k); } })); return out; }

// ---------- Elevation ----------
export const padBox = (b, f = 0.06) => { const x = (b[2] - b[0]) * f, y = (b[3] - b[1]) * f; return [b[0] - x, b[1] - y, b[2] + x, b[3] + y]; };
const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/";
export async function loadDem(bbox, onStep) {
  const box = padBox(bbox), z = X.pickZoom(box, 2.4e6, 14), g = X.makeGrid(box, z), dem = new Float32Array(g.w * g.h), jobs = [];
  for (let ty = Math.floor(g.y0 / 256); ty <= Math.floor((g.y0 + g.h - 1) / 256); ty++) for (let tx = Math.floor(g.x0 / 256); tx <= Math.floor((g.x0 + g.w - 1) / 256); tx++) jobs.push([tx, ty]);
  let n = 0;
  await pool(jobs, 8, async ([tx, ty]) => {
    const t = terrariumHeights(await get(`${DEM}${z}/${((tx % 2 ** z) + 2 ** z) % 2 ** z}/${ty}.png`, "bin", "The elevation service"));
    const ox = tx * 256 - g.x0, oy = ty * 256 - g.y0;
    for (let y = Math.max(0, -oy); y < Math.min(256, g.h - oy); y++) { const a = Math.max(0, -ox), b = Math.min(256, g.w - ox); if (b > a) dem.set(t.subarray(y * 256 + a, y * 256 + b), (y + oy) * g.w + a + ox); }
    onStep?.(++n / jobs.length);
  });
  X.fillHoles(dem, g.w, g.h); return { g, dem, cell: g.dy[g.h >> 1] };
}

// Woods, marsh and open water from the National Land Cover Database (30 m), read from its map colors. null outside the lower 48.
const WOODS = [0x68aa63, 0x1c6330, 0xb5c98e, 0xbad8ea, 0x70a3ba, 0x476ba0]; // deciduous, evergreen, mixed forest, woody wetland, marsh, open water
const COVER = [...WOODS, 0xddc9c9, 0xd89382, 0xed0000, 0xaa0000, 0xb2ada3, 0xccba7c, 0xe2e2c1, 0xdbd83d, 0xaa7028, 0xd1ddf9];
// Nearest color in the legend, or -1. If the service ever changes its colors the step must say it couldn't check, not quietly pass everything.
const coverOf = (c, seen) => { let v = seen.get(c); if (v === undefined) { v = -1; let best = 200; COVER.forEach((k, i) => { const d = ((k >> 16) - (c >> 16)) ** 2 + (((k >> 8) & 255) - ((c >> 8) & 255)) ** 2 + ((k & 255) - (c & 255)) ** 2; if (d < best) { best = d; v = i; } }); seen.set(c, v); } return v; };
export async function loadWoods(g) {
  const b = X.gridBbox(g); if (b[0] < -124.7 || b[2] > -67 || b[1] < 24.6 || b[3] > 49.3) return null; const M = Math.PI * X.A, res = (2 * M) / (256 * 2 ** g.z), k = Math.max(1, Math.round(30 / (res * Math.cos((b[1] * Math.PI) / 180)))), w = Math.ceil(g.w / k), h = Math.ceil(g.h / k), x0 = g.x0 * res - M, y1 = M - g.y0 * res;
  const u = `https://www.mrlc.gov/geoserver/mrlc_display/NLCD_2021_Land_Cover_L48/wms?service=WMS&version=1.1.1&request=GetMap&layers=NLCD_2021_Land_Cover_L48&srs=EPSG:3857&bbox=${x0},${y1 - h * k * res},${x0 + w * k * res},${y1}&width=${w}&height=${h}&format=image/png`;
  const p = pngColors(await get(u, "bin", "The land cover service", { timeout: 9000 })), m = new Uint8Array(g.w * g.h); const seen = new Map(), cls = Array.from(p.colors, (c) => (c < 0 || c === 0xffffff ? -1 : coverOf(c, seen))); let known = 0; for (const c of cls) if (c >= 0) known++; if (known < p.colors.length * 0.9) return null;
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { const q = cls[Math.floor(j / k) * p.w + Math.floor(i / k)]; if (q >= 0 && q < WOODS.length) m[j * g.w + i] = 1; } return m;
}

// ---------- Street-level world tiles ----------
let tileUrl; const tileCache = new Map();
export async function tilesFor(bbox, onStep) {
  tileUrl ||= get("https://tiles.openfreemap.org/planet", "json", "The street data service").then((j) => j.tiles[0]).catch((e) => { tileUrl = null; throw e; });
  const url = await tileUrl, Z = 14, T = (lon, lat) => [Math.floor(X.lonToX(lon, Z) / 256), Math.floor(X.latToY(lat, Z) / 256)], [x0, y1] = T(bbox[0], bbox[1]), [x1, y0] = T(bbox[2], bbox[3]), list = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) list.push([x, y]);
  if (list.length > 340) throw new Trouble("The study area is too big for street-level data. Zoom in to about 25 km (15 miles) across or less and set the area again.");
  let n = 0;
  return pool(list, 8, async ([x, y]) => {
    const k = x + "/" + y; if (!tileCache.has(k)) { tileCache.set(k, get(url.replace("{z}", Z).replace("{x}", x).replace("{y}", y), "bin", "The street data service", { empty: true }).catch((e) => { tileCache.delete(k); throw e; })); if (tileCache.size > 400) tileCache.delete(tileCache.keys().next().value); }
    const b = await tileCache.get(k); onStep?.(++n / list.length); return { x, y, t: b && b.byteLength ? new VectorTile(new Pbf(new Uint8Array(b))) : { layers: {} } };
  });
}
// Towns and neighborhoods to label the photo with, biggest first and kept apart.
export async function loadNames(b) {
  tileUrl ||= get("https://tiles.openfreemap.org/planet", "json", "The street data service").then((j) => j.tiles[0]).catch((e) => { tileUrl = null; throw e; }); const url = await tileUrl, wide = b[2] - b[0], tilesAt = (z) => (Math.floor(X.lonToX(b[2], z) / 256) - Math.floor(X.lonToX(b[0], z) / 256) + 1) * (Math.floor(X.latToY(b[1], z) / 256) - Math.floor(X.latToY(b[3], z) / 256) + 1), Z = (() => { let z = Math.max(3, Math.min(12, Math.round(Math.log2(360 / wide)) + 1)); while (z > 3 && tilesAt(z) > 16) z--; return z; })(), n = 2 ** Z, out = [], seen = new Set();
  const rank = { city: 0, town: 1, village: 2, suburb: 3, hamlet: 4, quarter: 4, neighbourhood: 5, island: 3 }; const list = []; for (let x = Math.floor(X.lonToX(b[0], Z) / 256); x <= Math.min(n - 1, Math.floor(X.lonToX(b[2], Z) / 256)); x++) for (let y = Math.floor(X.latToY(b[3], Z) / 256); y <= Math.floor(X.latToY(b[1], Z) / 256); y++) list.push([x, y]);
  await pool(list.slice(0, 16), 6, async ([x, y]) => { const q = await get(url.replace("{z}", Z).replace("{x}", x).replace("{y}", y), "bin", "The street data service", { empty: true }); if (!q?.byteLength) return; const L = new VectorTile(new Pbf(new Uint8Array(q))).layers.place; if (!L) return; for (let i = 0; i < L.length; i++) { const f = L.feature(i), p = f.properties, name = p["name:en"] || p.name, r = rank[p.class]; if (!name || r === undefined || f.type !== 1) continue; const c = raw(f)[0][0], lon = X.xToLon(x * 256 + (c[0] * 256) / L.extent, Z), lat = X.yToLat(y * 256 + (c[1] * 256) / L.extent, Z); if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3] || seen.has(name)) continue; seen.add(name); out.push({ name, lon, lat, r: r + (p.rank || 9) / 100 }); } });
  const tall = b[3] - b[1], keep = []; for (const p of out.sort((a, c) => a.r - c.r)) if (keep.length < 16 && !keep.some((k) => Math.abs(k.lon - p.lon) < Math.max(wide, (b[3] - b[1]) * 0.9) / 5 && Math.abs(k.lat - p.lat) < tall / 12)) keep.push(p); return keep;
}
// Clip a line to a box; returns pieces.
export function clipLine(p, x0, y0, x1, y1) {
  const out = []; let cur = null;
  for (let i = 1; i < p.length; i++) {
    let [ax, ay] = p[i - 1], [bx, by] = p[i], t0 = 0, t1 = 1, dx = bx - ax, dy = by - ay, ok = true;
    for (const [q, r] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) { if (q === 0) { if (r < 0) ok = false; } else { const t = r / q; if (q < 0) { if (t > t1) ok = false; else if (t > t0) t0 = t; } else { if (t < t0) ok = false; else if (t < t1) t1 = t; } } }
    if (!ok) { cur = null; continue; }
    const a = t0 > 0 ? [ax + t0 * dx, ay + t0 * dy] : p[i - 1], b = t1 < 1 ? [ax + t1 * dx, ay + t1 * dy] : p[i];
    if (!cur || t0 > 0) { cur = [a]; out.push(cur); } cur.push(b); if (t1 < 1) cur = null;
  }
  return out.filter((l) => l.length > 1);
}
export function clipRing(r, x0, y0, x1, y1) {
  let p = r; for (const [ax, lim, s] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) { const o = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], ia = s * (a[ax] - lim) >= 0, ib = s * (b[ax] - lim) >= 0; if (ia) o.push(a); if (ia !== ib) { const t = (lim - a[ax]) / (b[ax] - a[ax]); o.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); } } p = o; if (!p.length) return null; }
  p.push(p[0]); return p.length > 3 ? p : null;
}
const ringArea2 = (r) => { let s = 0; for (let i = 1; i < r.length; i++) s += r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1]; return s; };
const raw = (f) => f.loadGeometry().map((l) => l.map((p) => [p.x, p.y]));
const polys = (rings) => { const out = []; for (const r of rings) { if (r.length < 4) continue; if (ringArea2(r) > 0 || !out.length) out.push([r]); else out[out.length - 1].push(r); } return out; };
const ROADS = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "track"]);

// Every mapped water body near the area, so the sea, lakes and wide rivers are never mistaken for dry or flooded land.
export async function loadWater(bbox) {
  const out = [], N = 256 * 2 ** 14; for (const { x, y, t } of await tilesFor(padBox(bbox))) { const a = t.layers.water; if (!a) continue; const k = 256 / a.extent; for (let i = 0; i < a.length; i++) { const f = a.feature(i), c = f.properties.class; if (c === "swimming_pool") continue; for (const poly of polys(raw(f))) out.push({ geometry: { type: "Polygon", coordinates: poly.map((r) => r.map((q) => [((x * 256 + q[0] * k) / N) * 360 - 180, X.yToLat(y * 256 + q[1] * k, 14)])) }, properties: { class: c } }); } } return out;
}
const MAIN = new Set(["motorway", "trunk", "primary", "secondary"]);
async function exitsOf(bbox, onStep) { // where main roads cross the edge of the area
  const out = [], e = 2e-6, on = (c) => Math.abs(c[0] - bbox[0]) < e || Math.abs(c[0] - bbox[2]) < e || Math.abs(c[1] - bbox[1]) < e || Math.abs(c[1] - bbox[3]) < e;
  for (const f of await streets("roads", bbox, onStep)) if (MAIN.has(f.properties.class)) { const c = f.geometry.coordinates; for (const q of [c[0], c[c.length - 1]]) if (on(q) && !out.some((o) => Math.hypot(o.geometry.coordinates[0] - q[0], o.geometry.coordinates[1] - q[1]) < 3e-4)) out.push({ type: "Feature", geometry: { type: "Point", coordinates: q }, properties: { name: f.properties.name, class: f.properties.class } }); } return out;
}

// The street map misses whole subdivisions in places. FEMA's map has nearly every U.S. building over 450 sq ft, so use both and count each building once.
const STRUCT = "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query?";
const inUS = (b) => [[-125, 24.3, -66.8, 49.5], [-179.2, 51, -129.9, 71.5], [-160.5, 18.8, -154.7, 22.3], [-67.4, 17.6, -64.5, 18.6]].some((u) => b[2] > u[0] && b[0] < u[2] && b[3] > u[1] && b[1] < u[3]);
async function structures(b) {
  const q = { where: "1=1", geometryType: "esriGeometryEnvelope", inSR: "4326", outSR: "4326", spatialRel: "esriSpatialRelIntersects" }, who = "FEMA's building map", ask = async (x) => { const j = await get(STRUCT + new URLSearchParams({ ...q, ...x }), "json", who, { timeout: 20000 }); if (j.error) throw new Trouble(who + " said: " + j.error.message); return j; };
  const n = (await ask({ returnCountOnly: "true", geometry: b.join(","), f: "json" })).count || 0, k = Math.max(1, Math.min(9, Math.ceil(Math.sqrt(n / 900)))), W = (b[2] - b[0]) / k, H = (b[3] - b[1]) / k, by = new Map(); let left = 160, cut = false;
  // Small boxes answer far faster than paging through one big one. A box that is too full is split in four.
  const grab = async (x) => { if (left-- <= 0) { cut = true; return; } const j = await ask({ geometry: x.map((v) => v.toFixed(6)).join(","), outFields: "OBJECTID,OCC_CLS,HEIGHT", resultRecordCount: "2000", geometryPrecision: "6", f: "geojson" }); if (j.properties?.exceededTransferLimit || j.exceededTransferLimit) { const mx = (x[0] + x[2]) / 2, my = (x[1] + x[3]) / 2; await Promise.all([[x[0], x[1], mx, my], [mx, x[1], x[2], my], [x[0], my, mx, x[3]], [mx, my, x[2], x[3]]].map(grab)); } else for (const f of j.features) by.set(f.properties.OBJECTID, f); };
  const boxes = []; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) boxes.push([b[0] + i * W, b[1] + j * H, b[0] + (i + 1) * W, b[1] + (j + 1) * H]); if (n) await pool(boxes, 10, grab); return { features: [...by.values()], cut };
}
// Towers are often mapped as an outline plus a stack of 3D pieces. Count the building once, at the height of its tallest piece.
export function onePerBuilding(L) {
  const hosts = L.filter((f) => f.whole || !f.properties.base_m), q = X.index(hosts.map((f) => X.bboxOf(f.geometry))), gone = new Set(), has = (g, c) => { let hit = false; X.each(g, { poly: (r) => { if (X.inPolygon(c[0], c[1], r)) hit = true; } }); return hit; };
  for (const f of L) { if (f.whole) continue; const c = X.centre(f.geometry); let best = null; for (const i of q([c[0], c[1], c[0], c[1]])) { const h = hosts[i]; if (h === f || gone.has(h) || !(h.whole || f.properties.base_m) || h.properties.footprint_m2 < f.properties.footprint_m2 * 0.95 || !has(h.geometry, c)) continue; if (!best || h.whole > (best.whole || false) || h.properties.footprint_m2 > best.properties.footprint_m2) best = h; } if (best) { best.properties.height_m = Math.max(best.properties.height_m || 0, f.properties.height_m || 0) || null; gone.add(f); } }
  const out = L.filter((f) => !gone.has(f)); for (const f of out) { delete f.whole; if (f.properties.base_m && f.properties.base_m < 4) delete f.properties.base_m; } return out;
}
async function allBuildings(bbox, onStep) {
  const [osm, S] = await Promise.all([streets("buildings", bbox, onStep).then(onePerBuilding), inUS(bbox) ? structures(bbox).catch(() => "miss") : null]); if (!S) return { features: osm }; if (S === "miss") return { features: osm, note: "FEMA's building map didn't answer, so houses the street map lacks are missing here" };
  const q = X.index(osm.map((f) => X.bboxOf(f.geometry))), boxes = osm.map((f) => X.bboxOf(f.geometry)), more = [], use = (v) => (v && v !== "Unclassified" ? v.toLowerCase() : null); for (const f of osm) f.properties.use = null;
  for (const f of S.features) { const g = f.geometry; if (!g) continue; const c = X.centre(g); if (!c || c[0] < bbox[0] || c[0] > bbox[2] || c[1] < bbox[1] || c[1] > bbox[3]) continue; const b = X.bboxOf(g), a = (b[2] - b[0]) * (b[3] - b[1]), u = use(f.properties.OCC_CLS); let same = false;
    for (const i of q(b)) { const o = boxes[i], w = Math.min(b[2], o[2]) - Math.max(b[0], o[0]), h = Math.min(b[3], o[3]) - Math.max(b[1], o[1]); if (w > 0 && h > 0 && w * h > 0.25 * Math.min(a, (o[2] - o[0]) * (o[3] - o[1]))) { same = true; osm[i].properties.use ??= u; } }
    if (!same) { const h = +f.properties.HEIGHT; more.push({ type: "Feature", geometry: g, properties: { height_m: h > 1 && h < 600 ? +h.toFixed(1) : null, footprint_m2: Math.round(X.areaOf(g)), use: u } }); } }
  return { features: osm.concat(more), cut: S.cut, note: more.length ? `${more.length.toLocaleString("en-US")} are added from FEMA records` : "" };
}

async function streets(id, bbox, onStep) {
  const S = SOURCES[id], work = id === "rivers" || id === "streams" ? padBox(bbox) : bbox, tiles = await tilesFor(work, onStep), out = [], seen = new Set(), N = 256 * 2 ** 14;
  const inBox = (c) => c[0] >= bbox[0] && c[0] <= bbox[2] && c[1] >= bbox[1] && c[1] <= bbox[3];
  for (const { x, y, t } of tiles) {
    const layer = (n) => t.layers[n], E = (l) => l.extent, ll = (l) => { const k = 256 / l.extent; return (c) => [((x * 256 + c[0] * k) / N) * 360 - 180, X.yToLat(y * 256 + c[1] * k, 14)]; };
    if (id === "buildings") { const l = layer("building"); if (!l) continue; const g = ll(l), e = E(l);
      for (let i = 0; i < l.length; i++) { const f = l.feature(i), p = f.properties; for (const poly of polys(raw(f))) { // a building sits in the tile that holds its center, so shared edges don't double count
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of poly[0]) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } const mx = (a + c) / 2, my = (b + d) / 2; if (mx < 0 || my < 0 || mx >= e || my >= e) continue;
        const geometry = { type: "Polygon", coordinates: poly.map((r) => r.map(g)) }; if (!inBox(X.centre(geometry))) continue; const h = +p.render_height || 0;
        out.push({ type: "Feature", geometry, properties: { height_m: h || null, ...(+p.render_min_height ? { base_m: +p.render_min_height } : {}), footprint_m2: Math.round(X.areaOf(geometry)) }, ...(p.hide_3d ? { whole: true } : {}) }); } } }
    else if (id === "roads") { const l = layer("transportation"); if (!l) continue; const g = ll(l), e = E(l), names = new Map(), nl = layer("transportation_name");
      if (nl) for (let i = 0; i < nl.length; i++) { const f = nl.feature(i), nm = f.properties.name || f.properties.ref; if (nm) for (const s of raw(f)) for (const q of s) names.set(q[0] * 65536 + q[1], nm); }
      for (let i = 0; i < l.length; i++) { const f = l.feature(i), p = f.properties; if (f.type !== 2 || !ROADS.has(p.class)) continue; for (const s of raw(f)) { let nm = null, hits = 0; for (const q of s) { const v = names.get(q[0] * 65536 + q[1]); if (v) { nm = v; hits++; if (hits > 1) break; } } if (hits < 2 && s.length > 1) nm = null;
        for (const c of clipLine(s, 0, 0, e, e)) for (const c2 of clipLine(c.map(g), ...bbox)) out.push({ type: "Feature", geometry: { type: "LineString", coordinates: c2 }, properties: { name: nm, class: p.class, ramp: p.ramp ? 1 : 0, bridge: p.brunnel === "bridge" ? 1 : 0, tunnel: p.brunnel === "tunnel" ? 1 : 0, surface: p.surface || null } }); } } }
    else if (S.poi) { const l = layer("poi"); if (!l) continue; const g = ll(l), e = E(l); for (let i = 0; i < l.length; i++) { const f = l.feature(i), p = f.properties; if (!S.poi.includes(p.class) && !S.poi.includes(p.subclass)) continue; if (id === "hospitals" && p.subclass && p.subclass !== "hospital") continue; for (const s of raw(f)) for (const q of s) { if (q[0] < 0 || q[1] < 0 || q[0] >= e || q[1] >= e) continue; const c = g(q), k = (p.name || "") + c[0].toFixed(3) + c[1].toFixed(3); if (!inBox(c) || seen.has(k)) continue; seen.add(k); out.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { name: p.name || null, type: String(p.subclass || p.class).replace(/_/g, " ") } }); } } }
    else { const ok = id === "rivers" ? new Set(["river", "canal"]) : new Set(["river", "canal", "stream", "ditch", "drain"]);
      const w = layer("waterway"); if (w) { const g = ll(w), e = E(w); for (let i = 0; i < w.length; i++) { const f = w.feature(i), p = f.properties; if (!ok.has(p.class) || p.brunnel === "tunnel") continue; for (const s of raw(f)) for (const c of clipLine(s, 0, 0, e, e)) for (const c2 of clipLine(c.map(g), ...work)) out.push({ type: "Feature", geometry: { type: "LineString", coordinates: c2 }, properties: { name: p.name || null, type: p.class } }); } }
      const a = layer("water"); if (a) { const g = ll(a), e = E(a); for (let i = 0; i < a.length; i++) { const f = a.feature(i), p = f.properties; if (p.class !== "river") continue; for (const poly of polys(raw(f))) { const r = poly.map((q) => clipRing(q, 0, 0, e, e)).filter(Boolean); if (r.length) out.push({ type: "Feature", geometry: { type: "Polygon", coordinates: r.map((q) => q.map(g)) }, properties: { name: null, type: "river channel" } }); } } } }
  }
  return out;
}

// ---------- ArcGIS feature services ----------
export async function arcgis(urls, { bbox, where = "1=1", fields, simplify, token, who, max = 12000, onStep }) {
  let err; for (const u of urls) try {
    const out = [], q = new URLSearchParams({ where, outFields: fields ? Object.keys(fields).join(",") : "*", outSR: "4326", f: "geojson", geometryPrecision: "6" });
    if (bbox) { q.set("geometry", bbox.join(",")); q.set("geometryType", "esriGeometryEnvelope"); q.set("inSR", "4326"); q.set("spatialRel", "esriSpatialRelIntersects"); }
    if (simplify) q.set("maxAllowableOffset", String(simplify)); if (token) q.set("token", token);
    for (let off = 0; ; ) { q.set("resultOffset", String(off)); const j = await get(`${u}/query?${q}`, "json", who, { timeout: 45000 }); if (j.error) throw new Trouble(`${who} said: ${j.error.message || "query failed"}`); if (!Array.isArray(j.features)) throw new Trouble(`${who} sent something unexpected.`);
      out.push(...j.features); onStep?.(0.5); const more = j.exceededTransferLimit || j.properties?.exceededTransferLimit; if (!more || !j.features.length || out.length >= max) return { features: out, cut: !!more }; off += j.features.length; }
  } catch (e) { err = e; }
  throw err;
}
const rename = (S) => (f) => { const p = {}; for (const [a, b] of Object.entries(S.fields)) { let v = f.properties[a]; if (v === undefined) v = f.properties[a.replace(/^[a-z]+_/, "")]; if (v === -9999 || v === "" || v === " " || v === undefined) v = null; if (S.dates?.includes(b) && typeof v === "number") v = new Date(v).toISOString().slice(0, 16).replace("T", " "); p[b] = v; } return { type: "Feature", geometry: f.geometry, properties: p }; };

const pt = (lon, lat, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties });
const iso = (t) => new Date(t).toISOString().slice(0, 16).replace("T", " ");
export async function loadSource(id, { bbox, params = {}, tokens = {}, onStep }) {
  const S = SOURCES[id]; if (!S) throw new Trouble("That dataset isn't in the catalog.");
  if (S.need === "area" && S.bounds && (bbox[2] < S.bounds[0] || bbox[0] > S.bounds[2] || bbox[3] < S.bounds[1] || bbox[1] > S.bounds[3])) throw new Trouble(`${S.name} doesn't cover this area. Source: ${S.by}.`);
  if (S.arc) {
    const r = await arcgis(S.arc, { bbox: S.need === "area" ? bbox : null, where: S.where, fields: S.fields, simplify: S.simplify, who: S.by, onStep, max: S.max }); let fs = r.features.filter((f) => f.geometry).map(rename(S));
    if (id === "bridges") { const st = { A: "open", B: "open, posting recommended", D: "open, temporary supports", E: "open, temporary structure", G: "new, not yet open", K: "closed", P: "posted for load", R: "posted for other limits" }; const u = new Map(); for (const f of fs) { const p = f.properties, k = p.structure_id; if (u.has(k)) continue; for (const c of ["name", "crosses"]) p[c] = p[c]?.trim() || null; u.set(k, f); p.status = st[p.status_code] || null; p.condition = { G: "good", F: "fair", P: "poor" }[String(p.condition || "").trim()[0]] || null; p.over_water = /RIVER|CREEK|\bCR\b|BRANCH|\bBR\b|STREAM|LAKE|FORK|SWANNANOA|FRENCH BROAD|WATER/i.test(p.crosses || "") ? 1 : 0; delete p.status_code; } fs = [...u.values()]; }
    if (id === "landslides") for (const f of fs) { const h = f.properties.hit; f.properties.hit = h === "NONE" ? "nothing built" : h === "UNCLEAR" ? "unclear" : h?.toLowerCase() || null; }
    if (id === "femaflood") for (const f of fs) f.properties.meaning = /FLOODWAY/i.test(f.properties.detail || "") ? "Floodway" : f.properties.special_hazard_area === "T" ? "1% chance each year" : "0.2% chance each year";
    return { features: fs, cut: r.cut };
  }
  if (id === "crashes") { const { loadCrashes } = await import("./hood.js"); return loadCrashes(bbox); }
  if (id === "exits") return { features: await exitsOf(bbox, onStep) };
  if (id === "buildings") return allBuildings(bbox, onStep);
  if (S.osm) return { features: await streets(id, bbox, onStep) };
  switch (id) {
    case "quakes": { const d = new Date(Date.now() - params.days * 864e5).toISOString(), j = await get(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&orderby=time&limit=20000&starttime=${d}&minmagnitude=${params.minmag}`, "json", S.by); return { features: j.features.filter((f) => f.geometry).map((f) => pt(f.geometry.coordinates[0], f.geometry.coordinates[1], { name: f.properties.place, magnitude: f.properties.mag, depth_km: f.geometry.coordinates[2], time: iso(f.properties.time), alert: f.properties.alert, felt_reports: f.properties.felt, tsunami_flag: f.properties.tsunami })), cut: j.features.length >= 20000 }; }
    case "alerts": { const j = await get("https://api.weather.gov/alerts/active?status=actual&message_type=alert,update", "json", S.by, { timeout: 60000 }), f = j.features.filter((x) => x.geometry); return { features: f.map((x) => ({ type: "Feature", geometry: x.geometry, properties: { name: x.properties.event, severity: x.properties.severity, urgency: x.properties.urgency, area: x.properties.areaDesc, starts: x.properties.onset, ends: x.properties.ends || x.properties.expires, headline: x.properties.headline } })), note: `${j.features.length - f.length} more active alerts cover whole counties or zones and have no drawn shape.` }; }
    case "events": { const j = await get("https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&days=60", "json", S.by), last = new Map(); for (const f of j.features) { const k = f.properties.id, o = last.get(k); if (!o || f.properties.date > o.properties.date) last.set(k, f); } return { features: [...last.values()].map((f) => ({ type: "Feature", geometry: f.geometry, properties: { name: f.properties.title, category: f.properties.categories?.[0]?.title || null, last_seen: f.properties.date?.slice(0, 16).replace("T", " "), size: f.properties.magnitudeValue ?? null, size_unit: f.properties.magnitudeUnit || null } })) }; }
    case "disasters": { const j = await get("https://www.gdacs.org/gdacsapi/api/events/geteventlist/EVENTS4APP", "json", S.by), ty = { EQ: "Earthquake", TC: "Cyclone", FL: "Flood", VO: "Volcano", DR: "Drought", WF: "Wildfire" }; return { features: j.features.filter((f) => f.geometry?.type === "Point").map((f) => { const p = f.properties; return pt(...f.geometry.coordinates, { name: p.name || p.htmldescription, type: ty[p.eventtype] || p.eventtype, alert: p.alertlevel, country: p.country, started: p.fromdate?.slice(0, 16).replace("T", " "), severity: p.severitydata?.severitytext || null }); }) }; }
    case "gauges": { const b = padBox(bbox, 0.15), j = await get(`https://api.water.noaa.gov/nwps/v1/gauges?bbox.xmin=${b[0]}&bbox.ymin=${b[1]}&bbox.xmax=${b[2]}&bbox.ymax=${b[3]}&srid=EPSG_4326`, "json", S.by), v = (o, k) => (o && o[k] > -900 ? o[k] : null); return { features: (j.gauges || []).map((q) => pt(q.longitude, q.latitude, { name: q.name, id: q.lid, stage_ft: v(q.status?.observed, "primary"), category: (q.status?.observed?.floodCategory || "").replace(/_/g, " ") || null, forecast_ft: v(q.status?.forecast, "primary"), forecast_category: (q.status?.forecast?.floodCategory || "").replace(/_/g, " ") || null, read_at: q.status?.observed?.validTime?.startsWith("0001") ? null : q.status?.observed?.validTime?.slice(0, 16).replace("T", " ") })) }; }
    case "rain": { const n = 7, la = [], lo = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { lo.push((bbox[0] + ((i + 0.5) / n) * (bbox[2] - bbox[0])).toFixed(4)); la.push((bbox[1] + ((j + 0.5) / n) * (bbox[3] - bbox[1])).toFixed(4)); } const j = await get(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&daily=precipitation_sum,wind_gusts_10m_max&forecast_days=3&timezone=UTC`, "json", S.by); return { features: j.map((r, i) => pt(+lo[i], +la[i], { rain_mm: +r.daily.precipitation_sum.reduce((a, b) => a + (b || 0), 0).toFixed(1), day1_mm: r.daily.precipitation_sum[0], day2_mm: r.daily.precipitation_sum[1], day3_mm: r.daily.precipitation_sum[2], top_gust_kmh: Math.max(...r.daily.wind_gusts_10m_max) })), note: "Forecast cells are 3 to 11 km wide, so close points can repeat." }; }
  }
  throw new Trouble(`${S.name} is a picture layer, not something to analyze.`);
}
// River gauges with their official flood levels. The rise for each level is measured from the river's typical
// height over the past year, not today's, so "Major flood" means the same thing on a dry day and mid-flood.
const middle = (a) => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
export async function gaugeMarks(bbox) {
  const { features } = await loadSource("gauges", { bbox }), day = (t) => new Date(t).toISOString().slice(0, 10), out = [];
  await Promise.all(features.filter((x) => x.properties.stage_ft != null).slice(0, 8).map(async (f) => {
    const j = await get(`https://api.water.noaa.gov/nwps/v1/gauges/${f.properties.id}`, "json", "NOAA").catch(() => null); if (!j) return; const now = f.properties.stage_ft, c = j.flood?.categories || {}, top = (j.flood?.crests?.historic || []).filter((h) => h.stage > 0 && !h.olddatum).sort((a, b) => b.stage - a.stage)[0];
    let typical = null; if (/^\d{8,15}$/.test(j.usgsId || "")) typical = await get(`https://api.waterdata.usgs.gov/ogcapi/v0/collections/daily/items?f=json&monitoring_location_id=USGS-${j.usgsId}&parameter_code=00065&statistic_id=00003&time=${day(Date.now() - 365 * 864e5)}/${day(Date.now())}&limit=500&skipGeometry=true&properties=value,time`, "json", "USGS").then((r) => { const v = r.features.map((q) => +q.properties.value).filter(isFinite); return v.length > 60 ? middle(v) : null; }).catch(() => null);
    if (typical === null) { if (/^no.flooding$/i.test(f.properties.category || "")) typical = now; else return; } // no safe baseline: offer nothing rather than a wrong number
    const m = [], add = (label, st) => { if (st > typical + 0.5) m.push({ label, stage: st, rise: (st - typical) * 0.3048 }); }; if (now > typical + 1.5) add("Right now", now); if (f.properties.forecast_ft > Math.max(now, typical) + 1.5) add("Forecast", f.properties.forecast_ft); add("Flood stage", c.minor?.stage); add("Major flood", c.major?.stage); if (top) add(`Record, ${top.occurredTime.slice(0, 4)}`, top.stage);
    if (m.length) out.push({ name: j.name, id: j.lid, now, typical, at: f.geometry.coordinates, marks: m, crest: top }); }));
  return out.sort((a, b) => (b.crest?.flow || 0) - (a.crest?.flow || 0)); // biggest river first
}
