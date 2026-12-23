// STS-135, July 8 to 10, 2011: where Atlantis and the Space Station were, second by second.
// Times and orbits come from NASA's mission report (JSC 37461). The climb between its event times uses a typical shuttle ascent.
// Carrying those orbits forward for two days, with nothing adjusted, puts the docking over the South Pacific east of New Zealand, where it happened.
const mu = 398600.4418, Re = 6378.137, J2 = 1.08262668e-3, W = 7.2921159e-5, D = Math.PI / 180, inc = 51.6 * D, nm = 1.852;
export const LIFTOFF = Date.UTC(2011, 6, 8, 15, 29, 4), T = { srb: 125, meco: 504, tank: 525, oms2: 2265, dock: 47 * 3600 + 38 * 60 + 12 };
const PAD = { lat: 28.608 * D, lon: -80.604 * D }, gc = (f) => Math.atan(0.993305620 * Math.tan(f)), pad = gc(PAD.lat);
// Seconds since liftoff, then the low and high points of the orbit in nautical miles.
const BURNS = [[525, 33, 123.9], [2265, 85.2, 123.9], [13174, 120.9, 168.7], [67743, 121.2, 172.8], [101877, 121.7, 173.5], [153542, 122.5, 207.4], [156383, 203.2, 207.9], [162000, 206.8, 210.6]];
const rate = (p, q) => { const a = Re + ((p + q) / 2) * nm, e = ((q - p) * nm) / 2 / a, n = Math.sqrt(mu / a ** 3), k = 1.5 * J2 * (Re / (a * (1 - e * e))) ** 2 * n, s2 = Math.sin(inc) ** 2; return { u: n + k * (2 - 2.5 * s2) + k * Math.sqrt(1 - e * e) * (1 - 1.5 * s2), node: -k * Math.cos(inc) }; };
const CLIMB = [[0, 0, 0], [15, 0.8, 0.05], [30, 3.2, 0.6], [60, 11, 4.5], [90, 25, 17], [125, 46, 46], [180, 74, 128], [240, 94, 262], [300, 104, 455], [360, 108, 730], [420, 107, 1080], [504, 105, 1652], [525, 105.5, 1806]];
const tween = (L, k, t) => { let i = 1; while (i < L.length - 1 && t > L[i][0]) i++; const [a, b] = [L[i - 1], L[i]], h = b[0] - a[0], sl = (m) => { const p = L[Math.max(0, m - 1)], q = L[Math.min(L.length - 1, m + 1)]; return (q[k] - p[k]) / (q[0] - p[0]); }, x = Math.max(0, Math.min(1, (t - a[0]) / h)), x2 = x * x, x3 = x2 * x; return (2 * x3 - 3 * x2 + 1) * a[k] + (x3 - 2 * x2 + x) * h * sl(i - 1) + (3 * x2 - 2 * x3) * b[k] + (x3 - x2) * h * sl(i); };
const u0 = Math.asin(Math.sin(pad) / Math.sin(inc)), l0 = Math.atan2(Math.cos(inc) * Math.sin(u0), Math.cos(u0)), REACH = 1806 / Re, last = rate(206.8, 210.6);
// How far round its orbit each one is, in radians.
export const angle = (t) => { let u = u0 + REACH; for (let i = 0; i < BURNS.length; i++) { const end = Math.min(t, BURNS[i + 1]?.[0] ?? Infinity); if (end <= BURNS[i][0]) break; u += rate(BURNS[i][1], BURNS[i][2]).u * (end - BURNS[i][0]); } return u; };
const uDock = angle(T.dock); export const stationAngle = (t) => uDock + last.u * (t - T.dock), STATION_KM = ((206.8 + 210.6) / 2) * nm;
export const turn = (t) => (last.node - W) * t; // how far the orbit's plane has swung against the turning Earth
export function onPlane(u, t) { const x = Math.cos(u), y = Math.sin(u) * Math.cos(inc), z = Math.sin(u) * Math.sin(inc), a = PAD.lon - l0 + turn(t), c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c, z]; }
const lift = (d, km) => { const r = 1 / Math.sqrt((d[0] ** 2 + d[1] ** 2) / 6378137 ** 2 + d[2] ** 2 / 6356752.314 ** 2) + km * 1000; return [d[0] * r, d[1] * r, d[2] * r]; };
const HEIGHTS = [[525, 105.5], [2265, 229], [5400, 158], [13174, 229], [16000, 270], [153542, 275], [156383, 382], [162000, STATION_KM]];
const kmAt = (t) => { if (t >= 162000) return STATION_KM; let i = 1; while (t > HEIGHTS[i][0]) i++; const a = HEIGHTS[i - 1], b = HEIGHTS[i], x = (t - a[0]) / (b[0] - a[0]), f = (1 - Math.cos(Math.PI * x)) / 2; return a[1] + (b[1] - a[1]) * f; };
const start = onPlane(u0, 0), end = onPlane(u0 + REACH, 525), dotA = Math.acos(start[0] * end[0] + start[1] * end[1] + start[2] * end[2]);
export function shuttle(t) { if (t < 525) { const f = tween(CLIMB, 2, Math.max(0, t)) / 1806, a = Math.sin((1 - f) * dotA) / Math.sin(dotA), b = Math.sin(f * dotA) / Math.sin(dotA); return lift(start.map((v, i) => v * a + end[i] * b), tween(CLIMB, 1, Math.max(0, t))); } return lift(onPlane(angle(t), t), kmAt(t)); }
export const station = (t) => lift(onPlane(stationAngle(t), t), STATION_KM);
export const shuttleKm = (t) => (t < 525 ? tween(CLIMB, 1, Math.max(0, t)) : kmAt(t));
// The film: seconds on screen to seconds of the mission. Two days in under a minute, with one cut.
export const SHOW = { pad: 2.5, climb: 27, lap: 39, cut: 40, dock: 54 }, JUMP = T.dock - 4500;
const ease = (x) => x * x * (3 - 2 * x);
export function clock(s) { if (s < SHOW.pad) return 0; if (s < SHOW.climb) { const x = (s - SHOW.pad) / (SHOW.climb - SHOW.pad); return 540 * (0.55 * x + 0.45 * x * x); } if (s < SHOW.lap) { const x = (s - SHOW.climb) / (SHOW.lap - SHOW.climb); return 540 + 5700 * (0.09 * x + 0.91 * x * x * (1.6 - 0.6 * x)); } if (s < SHOW.dock) { const x = Math.max(0, (s - SHOW.cut) / (SHOW.dock - SHOW.cut)); return JUMP + 4500 * (1 - (1 - x) ** 1.8); } return T.dock + (s - SHOW.dock) * 40; }
export const near = (s) => ease(Math.max(0, Math.min(1, (s - SHOW.cut) / (SHOW.dock - SHOW.cut))));
