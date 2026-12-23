// The questions on the first screen.
import { PLACES } from "./sources.js";
const src = (s, q = {}) => ({ op: "source", params: { src: s, ...q } });
const box = (lon, lat, w, h) => [lon - w, lat - h, lon + w, lat + h].map((v) => +v.toFixed(5));
// Grouped by what you'd want from a map. Each one runs as is; "at" is where its pin sits on the opening globe.
export const STARTERS = [
  { id: "helene", tab: "if", pin: "Flood", at: [-82.55, 35.59], ask: "If the river rose as high as it did in Helene, who would be cut off?", note: "Asheville, North Carolina", title: "Helene-level flood, Asheville", scene: "Helene-level flood", place: PLACES.asheville,
    make: () => [src("rivers"), { op: "flood", params: { water: "@0", rise: 7.19 } }, { ...src("buildings") }, { op: "keep", params: { what: "@2", how: "touching", dist: 500, of: "@1" } }, src("roads"), { op: "close", params: { roads: "@4", water: "@1", depth: 0.3, bridges: "open" } }, src("hospitals"), { op: "reach", params: { from: "@6", roads: "@5" }, hidden: true }, { op: "access", params: { what: "@2", reach: "@7", state: "lost", minutes: 15 } }, { ...src("blocks"), hidden: true }, { op: "people", params: { what: "@8", blocks: "@9", all: "@2" }, hidden: true }] },
  { id: "surge", tab: "if", pin: "Storm surge", at: [-79.93, 32.78], ask: "What could 8 feet of storm surge reach in Charleston?", note: "Buildings, roads and people in reach", title: "Storm surge, Charleston", scene: "Storm surge", place: PLACES.charleston,
    make: () => [{ op: "surge", params: { rise: 2.44 } }, src("buildings"), { op: "keep", params: { what: "@1", how: "touching", dist: 500, of: "@0" } }, src("roads"), { op: "close", params: { roads: "@3", water: "@0", depth: 0.3, bridges: "open" } }, { ...src("blocks"), hidden: true }, { op: "people", params: { what: "@2", blocks: "@5", all: "@1" }, hidden: true }] },
  { id: "land", tab: "find", pin: "Landing sites", at: [-82.55, 35.59], ask: "Where could a helicopter land that stays dry?", note: "Flat, open ground in Asheville during a flood", title: "Dry landing sites, Asheville", scene: "Dry landing sites", place: PLACES.asheville,
    make: () => [src("rivers"), { op: "flood", params: { water: "@0", rise: 7.19 } }, src("roads"), src("buildings"), { op: "sites", params: { slope: 5, road: 150, roads: "@2", avoid: "@1", clear: "@3", wide: 50, woods: "skip" } }] },
  { id: "quakes", tab: "live", ask: "What shook the world this week?", note: "Every quake above magnitude 4", title: "Earthquakes this week", world: true, make: () => [src("quakes", { days: 7, minmag: 4 })] },
  { id: "tokyo", tab: "see", pin: "Tokyo in 3D", at: [139.76, 35.68], ask: "Fly into Tokyo, building by building", note: "Textured 3D city", title: "Tokyo in 3D", world: true, stay: true, make: () => [src("tokyo")] },
  { id: "alps", tab: "see", pin: "The Matterhorn", at: [7.75, 46.02], ask: "Stand in Zermatt, under the Matterhorn", note: "Real terrain and every building", title: "Zermatt in 3D", world: true, stay: true, make: () => [src("swiss")] },
  { id: "earth", tab: "see", ask: "See the whole Earth, two days ago", note: "Clouds and storms from orbit", title: "The whole Earth", world: true, make: () => [src("daily", { date: "-2" })] },
  { id: "after", tab: "see", pin: "Before and after", at: [-82.56, 35.58], ask: "What did Helene do to the River Arts District?", note: "Slide between before and after", title: "After Helene, Asheville", place: { name: "River Arts District, Asheville", bbox: [-82.576, 35.573, -82.556, 35.591] },
    compare: true, make: () => [src("aerial_helene")] },
  { id: "rain", tab: "live", ask: "Where is it raining right now?", note: "U.S. radar, latest scan", title: "Rain right now", world: true, us: true, make: () => [src("radar")] },
  { id: "fires", tab: "live", ask: "Which wildfires are burning in the U.S.?", note: "Active fires and how big they are", title: "Wildfires now", world: true, us: true, make: () => [src("fires")] },
  { id: "disasters", tab: "live", ask: "What disasters are unfolding worldwide?", note: "Cyclones, floods, volcanoes, droughts", title: "Disasters now", world: true, make: () => [src("disasters")] },
  { id: "miami", tab: "if", pin: "Sea level", at: [-80.135, 25.79], ask: "What if the sea stood 3 feet higher in Miami Beach?", note: "Drag the slider to go higher", title: "Higher seas, Miami Beach", scene: "Higher seas", place: { name: "Miami Beach, Florida", bbox: box(-80.14, 25.79, 0.035, 0.032) },
    make: () => [{ op: "surge", params: { rise: 0.91 } }, src("buildings"), { op: "keep", params: { what: "@1", how: "touching", dist: 500, of: "@0" } }, { ...src("blocks"), hidden: true }, { op: "people", params: { what: "@2", blocks: "@3", all: "@1" }, hidden: true }] },
  { id: "boone", tab: "if", pin: "Road closures", at: [-81.67, 36.22], ask: "Which roads close if Boone's rivers rise 12 feet?", note: "Mountain town, few ways out", title: "River flood, Boone", scene: "River flood", place: { name: "Boone, North Carolina", bbox: box(-81.6746, 36.2168, 0.055, 0.045) },
    make: () => [src("rivers"), { op: "flood", params: { water: "@0", rise: 3.66 } }, src("roads"), { op: "close", params: { roads: "@2", water: "@1", depth: 0.3, bridges: "open" } }] },
  { id: "lookout", tab: "find", pin: "Lookout", at: [-105.24, 39.73], ask: "What can you see from Lookout Mountain?", note: "Line of sight above Golden, Colorado", title: "View from Lookout Mountain", place: { name: "Lookout Mountain, Colorado", bbox: box(-105.2388, 39.7327, 0.07, 0.054) },
    make: () => [{ op: "view", params: { at: [-105.2388, 39.7327], eye: 2, radius: 5000 } }] },
  { id: "schools", tab: "find", pin: "Distances", at: [-105.26, 40.02], ask: "Which Boulder schools are farthest from a hospital?", note: "Measures every school, ranks them", title: "Schools to hospitals, Boulder", place: { name: "Boulder, Colorado", bbox: box(-105.255, 40.02, 0.065, 0.05) },
    make: () => [src("schools"), src("hospitals"), { op: "nearest", params: { what: "@0", to: "@1" } }] },
  { id: "canyon", tab: "find", pin: "Steepness", at: [-112.1, 36.07], ask: "How steep is the Grand Canyon?", note: "Slope of every patch of ground", title: "Slopes, Grand Canyon", place: { name: "Grand Canyon, Arizona", bbox: box(-112.11, 36.08, 0.06, 0.048) },
    make: () => [{ op: "terrain", params: { measure: "slope" } }] },
];
export const TABS = [["see", "See it"], ["live", "Live now"], ["if", "What if"], ["find", "Find and measure"]];
// Once a place is chosen but nothing has run yet.
export const HERE = [["Who gets cut off if the rivers rise 20 feet?", "Flood, roads and hospitals"], ["Where could a helicopter land?", "Flat, open ground near a road"], ["How far is each school from a hospital?", "Measured and ranked"], ["Steep slopes", "The shape of the ground"], ["Rain forecast", "The next three days"], ["FEMA flood zones", "The official map, U.S. only"]];
