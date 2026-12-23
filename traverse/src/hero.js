// The opening globe: sunlight and city lights as they are this minute, and the past day's earthquakes replayed on top.
const gibs = (layer, w, time) => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}${time ? "&TIME=" + time : ""}&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=${w}&HEIGHT=${w / 2}&FORMAT=image/jpeg`;
export const heroUrls = (w) => ({ day: gibs("BlueMarble_ShadedRelief_Bathymetry", w), night: gibs("VIIRS_Black_Marble", w, "2016-01-01") });
const D = Math.PI / 180;
// Where the sun is overhead, good to a fraction of a degree.
export function subsolar(t = Date.now()) { const n = t / 864e5 + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * n) * D, l = (280.459 + 0.98564736 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, e = 23.439 * D, dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), gmst = ((18.697374558 + 24.06570982441908 * n) % 24) * 15 * D; let lon = (ra - gmst) / D; lon = ((((lon + 180) % 360) + 360) % 360) - 180; return { lon, lat: dec / D }; }
// Open where dusk or dawn crosses land with cities, so both sides of the line show.
export function openAt(t) { const s = subsolar(t).lon, wrap = (x) => ((((x + 180) % 360) + 360) % 360) - 180, C = [s + 72, s - 72].map(wrap), good = (x) => Math.min(...[-88, -60, 12, 45, 78, 115].map((c) => Math.abs(wrap(x - c)))); return [good(C[0]) <= good(C[1]) + 8 ? C[0] : C[1], 20]; }
// The map tiles stop at 85 degrees. These two small caps close the holes at the poles, lit the same way as the rest.
export function capCanvas(south, img, night, lit) {
  const W = 512, HH = 32, c = document.createElement("canvas"); c.width = W; c.height = HH; const g = c.getContext("2d", { willReadFrequently: true }), read = (I) => { const e = document.createElement("canvas"); e.width = W; e.height = HH; const k = e.getContext("2d", { willReadFrequently: true }), n = (I.height * 5) / 180; k.drawImage(I, 0, south ? I.height - n : 0, I.width, n, 0, 0, W, HH); return k.getImageData(0, 0, W, HH).data; };
  const a = read(img), b = night && read(night), out = g.createImageData(W, HH), s = subsolar(), sl = Math.sin(s.lat * D), cl = Math.cos(s.lat * D);
  for (let j = 0; j < HH; j++) for (let i = 0; i < W; i++) { const o = (j * W + i) * 4, lat = (south ? -85 - (5 * j) / HH : 90 - (5 * j) / HH) * D, lon = ((i / W) * 360 - 180 - s.lon) * D, L = Math.max(0, Math.sin(lat) * sl + Math.cos(lat) * cl * Math.cos(lon)), n = lit ? 1 - Math.min(1, L * 5) : 0, k = lit ? Math.min(1, L * 5 + 0.3) : 1; for (let q = 0; q < 3; q++) out.data[o + q] = Math.min(255, (a[o + q] * (1 - n) + (b ? b[o + q] * 3 : 0) * n) * k); out.data[o + 3] = 255; }
  g.putImageData(out, 0, 0); return c;
}
export async function dayQuakes() { const r = await fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson"); if (!r.ok) throw new Error("feed"); return (await r.json()).features.filter((f) => f.geometry && f.properties.mag != null).map((f) => ({ lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], mag: f.properties.mag, place: f.properties.place || "at sea", t: f.properties.time })).sort((a, b) => a.t - b.t); }
export const LOOP = 26000, HOLD = 5000;
// How each quake looks at a moment of the replay: 24 hours pass in 26 seconds, then the whole day holds before it starts again.
export function pulse(q, ms, t0, now) { const at = Math.max(0, Math.min(1, (q.t - t0) / (now - t0))) * LOOP, age = ms % (LOOP + HOLD) - at, life = 1500 + q.mag * 350; if (age < 0) return { dot: 0.16, ring: 0, k: 0 }; const k = Math.min(1, age / life); return { dot: 0.62 + 0.38 * Math.max(0, 1 - age / 2500), ring: k < 1 ? (1 - k) ** 1.3 : 0, k: 1 - (1 - k) ** 2 }; }
