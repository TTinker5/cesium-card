// node tools/counties.mjs <us-atlas dir> > counties.csv : id|name|w|s|e|n for every U.S. county. Fetched only when someone asks for a county.
import { feature } from "topojson-client"; import { readFileSync } from "node:fs";
const U = JSON.parse(readFileSync(process.argv[2] + "/counties-10m.json", "utf8"));
console.log(feature(U, U.objects.counties).features.filter((f) => f.geometry).map((f) => { const b = [180, 90, -180, -90]; for (const p of f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) for (const [x, y] of p[0]) { if (f.id === "02016" && x > 0) continue; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return [f.id, f.properties.name, ...b.map((v) => v.toFixed(2))].join("|"); }).join("\n"));
