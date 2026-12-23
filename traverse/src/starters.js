// The questions on the first screen.
import { PLACES } from "./sources.js";
const src = (s, q = {}) => ({ op: "source", params: { src: s, ...q } });
export const STARTERS = [
  { ask: "If the river rose as high as it did in Helene, who would be cut off?", note: "Asheville, North Carolina. Flood, buildings, roads and hospital access.", title: "Helene-level flood, Asheville", place: PLACES.asheville,
    make: () => [src("rivers"), { op: "flood", params: { water: "@0", rise: 6.97 } }, { ...src("buildings") }, { op: "keep", params: { what: "@2", how: "touching", dist: 500, of: "@1" } }, src("roads"), { op: "close", params: { roads: "@4", water: "@1", depth: 0.3, bridges: "open" } }, src("hospitals"), { op: "reach", params: { from: "@6", roads: "@5" }, hidden: true }, { op: "access", params: { what: "@2", reach: "@7", state: "lost", minutes: 15 } }] },
  { ask: "Where could a helicopter land that stays dry?", note: "Flat, open ground near a road, above the water.", title: "Dry landing sites, Asheville", place: PLACES.asheville,
    make: () => [src("rivers"), { op: "flood", params: { water: "@0", rise: 6.97 } }, src("roads"), src("buildings"), { op: "sites", params: { slope: 5, road: 150, roads: "@2", avoid: "@1", clear: "@3", size: 2500 } }] },
  { ask: "What did the damage look like from the air?", note: "NOAA survey photos from the days after the storm.", title: "After Helene, Asheville", place: { name: "River Arts District, Asheville", bbox: [-82.585, 35.565, -82.545, 35.6] },
    make: () => [src("aerial_helene"), src("femaflood")] },
  { ask: "What shook the world this week?", note: "Live earthquakes from the U.S. Geological Survey.", title: "Earthquakes this week", world: true, make: () => [src("quakes", { days: 7, minmag: 4 })] },
];
