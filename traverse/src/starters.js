// The questions on the first screen.
import { PLACES } from "./sources.js";
const src = (s, q = {}) => ({ op: "source", params: { src: s, ...q } });
export const STARTERS = [
  { ask: "If the river rose as high as it did in Helene, who would be cut off?", note: "Asheville, North Carolina. Flood, buildings, roads and hospital access.", title: "Helene-level flood, Asheville", scene: "Helene-level flood", place: PLACES.asheville,
    make: () => [src("rivers"), { op: "flood", params: { water: "@0", rise: 7.19 } }, { ...src("buildings") }, { op: "keep", params: { what: "@2", how: "touching", dist: 500, of: "@1" } }, src("roads"), { op: "close", params: { roads: "@4", water: "@1", depth: 0.3, bridges: "open" } }, src("hospitals"), { op: "reach", params: { from: "@6", roads: "@5" }, hidden: true }, { op: "access", params: { what: "@2", reach: "@7", state: "lost", minutes: 15 } }, { ...src("blocks"), hidden: true }, { op: "people", params: { what: "@8", blocks: "@9", all: "@2" }, hidden: true }] },
  { ask: "What could 8 feet of storm surge reach in Charleston?", note: "Low ground, buildings and roads the sea could get to.", title: "Storm surge, Charleston", scene: "Storm surge", place: PLACES.charleston,
    make: () => [{ op: "surge", params: { rise: 2.44 } }, src("buildings"), { op: "keep", params: { what: "@1", how: "touching", dist: 500, of: "@0" } }, src("roads"), { op: "close", params: { roads: "@3", water: "@0", depth: 0.3, bridges: "open" } }, { ...src("blocks"), hidden: true }, { op: "people", params: { what: "@2", blocks: "@5", all: "@1" }, hidden: true }] },
  { ask: "Where could a helicopter land that stays dry?", note: "Flat, treeless ground near a road, above the water.", title: "Dry landing sites, Asheville", scene: "Dry landing sites", place: PLACES.asheville,
    make: () => [src("rivers"), { op: "flood", params: { water: "@0", rise: 7.19 } }, src("roads"), src("buildings"), { op: "sites", params: { slope: 5, road: 150, roads: "@2", avoid: "@1", clear: "@3", wide: 50, woods: "skip" } }] },
  { ask: "What did Helene do to the River Arts District?", note: "Drag between older photos and NOAA survey flights days after the storm.", title: "After Helene, Asheville", place: { name: "River Arts District, Asheville", bbox: [-82.576, 35.573, -82.556, 35.591] },
    compare: true, make: () => [src("aerial_helene")] },
  { ask: "What shook the world this week?", note: "Live earthquakes from the U.S. Geological Survey.", title: "Earthquakes this week", world: true, make: () => [src("quakes", { days: 7, minmag: 4 })] },
];
