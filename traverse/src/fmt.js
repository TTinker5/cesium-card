// Units and number formatting. Everything is stored in SI; only display changes.
let us = true; export const setUnits = (u) => { us = u === "us"; }; export const isUS = () => us;
const n = (v, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });
const auto = (v) => n(v, Math.abs(v) < 10 ? 1 : 0);
export const num = (v) => (typeof v === "number" ? n(v, Number.isInteger(v) ? 0 : 2) : v);
export const len = (m) => { if (us) { const f = m / 0.3048; return Math.abs(f) < 1000 ? n(f, Math.abs(f) < 20 ? 1 : 0) + " ft" : auto(m / 1609.344) + " mi"; } return Math.abs(m) < 1000 ? n(m, Math.abs(m) < 20 ? 1 : 0) + " m" : auto(m / 1000) + " km"; };
export const area = (a) => { if (us) { const ac = a / 4046.8564; return ac < 640 ? auto(ac) + (Math.abs(ac - 1) < 0.05 ? " acre" : " acres") : n(ac / 640, 1) + " sq mi"; } return a < 1e6 ? auto(a / 1e4) + " ha" : n(a / 1e6, 1) + " km\u00b2"; };
export const height = (m) => (us ? auto(m / 0.3048) + " ft" : auto(m) + " m");
export const say = (parts) => (parts || []).map((p) => (typeof p === "number" ? n(p, 2) : typeof p === "string" ? p : p.len !== undefined ? len(p.len) : p.area !== undefined ? area(p.area) : p.h !== undefined ? height(p.h) : p.deg !== undefined ? n(p.deg, 1) + "\u00b0" : p.pct !== undefined ? n(p.pct * 100, 1) + "%" : p.min !== undefined ? n(p.min, 0) + " min" : "")).join("");
export const metric = (v, k) => (k === "area" ? area(v) : k === "len" ? len(v) : n(v));
// Conversions for editors: value in the shown unit <-> SI
export const unitOf = (type, si) => (type === "area" ? (us ? ["acres", 4046.8564] : ["ha", 1e4]) : us ? (si > 1600 ? ["mi", 1609.344] : ["ft", 0.3048]) : si >= 1000 ? ["km", 1000] : ["m", 1]);
const LABEL = { height_m: "height", base_m: "base height", water_depth_m: "water depth", distance_m: "distance", length_m: "length", elevation_m: "elevation", footprint_m2: "footprint", area_m2: "area", overlap_m2: "shared area", water_m: "water depth", road_m: "to road", clear_width_m: "clear width", depth_km: "depth (km)", mean_slope_deg: "average slope (\u00b0)", zone_m: "zone distance", clearance_m: "clearance", low_m: "lowest", high_m: "highest", climb_m: "climb", drop_m: "drop" };
export const fieldName = (f) => LABEL[f] || f.replace(/_usd$/, " ($)").replace(/_pct$/, " (%)").replace(/_ft$/, " (ft)").replace(/_mm$/, " (mm)").replace(/_km2$/, " (km\u00b2)").replace(/_/g, " ");
export const cell = (f, v) => { if (v === null || v === undefined || v === "") return ""; if (typeof v !== "number") return typeof v === "object" ? JSON.stringify(v) : String(v); if (f in LABEL && /_m$/.test(f)) return /height|elev|depth|water|base|low|high|climb|drop|clearance/.test(f) ? height(v) : len(v); if (/_m2$/.test(f)) return us ? (v < 4000 ? n(v / 0.09290304) + " sq ft" : area(v)) : v < 1e4 ? n(v) + " m\u00b2" : area(v); if (/year|^id$|zip|code|tract/.test(f)) return String(v); return num(v); };
