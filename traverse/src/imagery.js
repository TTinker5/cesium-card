// Picture layers and base maps, described once and used by both the globe and the flat map.
import { SOURCES } from "./sources.js"; import { get, Trouble } from "./fetchers.js"; import { SEA, NOISE_TILES, TREE_TPL } from "./hood.js";
const arc = (s) => `https://basemap.nationalmap.gov/arcgis/rest/services/${s}/MapServer/tile/{z}/{y}/{x}`, CONUS = [-125, 24.4, -66.9, 49.4];
const s2 = { tpl: "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg", maxZ: 13, credit: "Sentinel-2 cloudless by EOX (Copernicus Sentinel data 2016 and 2017)" };
const usgs = { tpl: arc("USGSImageryOnly"), maxZ: 16, closeZ: 7, bbox: CONUS, credit: "Imagery: USGS The National Map" };
export const BASE = {
  photo: { name: "Aerial with names", names: true, specs: [s2, { ...usgs, credit: "Imagery: USGS The National Map. Names: (c) OpenStreetMap contributors, (c) OpenMapTiles" }] },
  plain: { name: "Aerial only", specs: [s2, usgs] },
  map: { name: "Street map", specs: [{ tpl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", maxZ: 19, credit: "(c) OpenStreetMap contributors", mute: true }] },
  topo: { name: "Topographic", specs: [s2, { tpl: arc("USGSTopo"), maxZ: 16, closeZ: 7, bbox: CONUS, credit: "USGS The National Map" }] },
  none: { name: "Blank", specs: [] },
};
const day = (d) => { if (/^-\d+$/.test(d)) return new Date(Date.now() + d * 864e5).toISOString().slice(0, 10); return d; };
export async function imageSpecs(st, area) { // -> { specs, note }
  const p = st.params, S = SOURCES[p.src], c = S?.by;
  if (st.op === "service") { let u = p.url; if (p.kind === "wms") u = p.url; return { specs: [{ tpl: u, maxZ: 20, credit: p.label }] }; }
  switch (p.src) {
    case "aerial_helene": { const j = await get("https://storms.ngs.noaa.gov/storms/helene/services/index.json", "json", S.by), hit = j.filter((t) => t.bounds[0] < area[2] && t.bounds[2] > area[0] && t.bounds[1] < area[3] && t.bounds[3] > area[1] && t.name.slice(0, 8) >= "20240928").sort((a, b) => b.name.localeCompare(a.name)); if (!hit.length) throw new Trouble("The survey flights didn't cover this area."); return { specs: hit.slice(0, 8).map((t) => ({ tpl: t.tiles[0], maxZ: Math.min(20, t.maxzoom), bbox: t.bounds, credit: S.by })), note: `${hit.length} flight${hit.length > 1 ? "s" : ""} from ${hit[hit.length - 1].name.slice(4, 6)}/${hit[hit.length - 1].name.slice(6, 8)} to ${hit[0].name.slice(4, 6)}/${hit[0].name.slice(6, 8)}/2024` }; }
    case "sentinel": { const d = new Date(day(p.date) + "T00:00:00Z"), w = 20 * 864e5, f = (t) => new Date(t).toISOString().slice(0, 10), j = await get(`https://planetarycomputer.microsoft.com/api/stac/v1/search?collections=sentinel-2-l2a&bbox=${area}&limit=50&datetime=${f(+d - w)}/${f(Math.min(Date.now(), +d + w))}`, "json", S.by); if (isNaN(d)) throw new Trouble("That date isn't valid.");
      const cx = (area[0] + area[2]) / 2, cy = (area[1] + area[3]) / 2, L = j.features.filter((x) => x.bbox[0] <= cx && x.bbox[2] >= cx && x.bbox[1] <= cy && x.bbox[3] >= cy).map((x) => ({ id: x.id, t: x.properties.datetime, cloud: x.properties["eo:cloud_cover"], s: x.properties["eo:cloud_cover"] + Math.abs(new Date(x.properties.datetime) - d) / 864e5 * 1.5 })).sort((a, b) => a.s - b.s)[0];
      if (!L) throw new Trouble("No Sentinel-2 picture within 20 days of that date. The archive starts in 2016 for most places."); const t = await get(`https://planetarycomputer.microsoft.com/api/data/v1/item/tilejson.json?collection=sentinel-2-l2a&item=${L.id}&assets=visual&asset_bidx=visual%7C1%2C2%2C3&nodata=0&format=png`, "json", S.by); return { specs: [{ tpl: t.tiles[0], maxZ: 15, minZ: 8, bbox: t.bounds, credit: "Copernicus Sentinel data via Microsoft Planetary Computer" }], note: `Taken ${L.t.slice(0, 10)}, ${Math.round(L.cloud)}% cloud across the full scene` }; }
    case "daily": return { specs: [{ tpl: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${day(p.date)}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`, maxZ: 9, credit: c }], note: day(p.date) };
    case "clouds": { const g = (n) => ({ tpl: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${n}_ABI_GeoColor/default/default/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png?t=${Math.floor(Date.now() / 6e5)}`, maxZ: 7, credit: c }); return { specs: [g("GOES-West"), g("GOES-East")], note: "Updates every 10 minutes" }; }
    case "nightlights": return { specs: [{ tpl: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg", maxZ: 8, credit: c }], note: "" };
    case "radar": return { specs: [{ tpl: `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png?t=${Math.floor(Date.now() / 3e5)}`, maxZ: 12, bbox: [-126, 23, -65, 50], credit: "NEXRAD via Iowa Environmental Mesonet" }], note: "Latest scan" };
    case "landcover": return { specs: [{ tpl: "https://www.mrlc.gov/geoserver/mrlc_display/NLCD_2021_Land_Cover_L48/wms?service=WMS&version=1.1.1&request=GetMap&layers=NLCD_2021_Land_Cover_L48&srs=EPSG:3857&bbox={westProjected},{southProjected},{eastProjected},{northProjected}&width=256&height=256&format=image/png&transparent=true", maxZ: 14, bbox: S.bounds, credit: c }] };
    case "treecover": return { specs: [{ tpl: TREE_TPL, maxZ: 14, bbox: S.bounds, credit: c }] };
    case "noisemap": return { specs: [{ tpl: NOISE_TILES, maxZ: 12, bbox: S.bounds, credit: c }], note: "Modeled, 2020" };
    case "sealevel": return { specs: [{ tpl: SEA(+p.ft || 3), maxZ: 16, minZ: 3, bbox: S.bounds, credit: c }], note: `The highest normal tides with the sea ${+p.ft || 3} ft higher` };
    case "bluetopo": return { specs: [{ tpl: "https://nowcoast.noaa.gov/geoserver/gwc/service/wmts/rest/bluetopo:bathymetry/nbs_elevation/EPSG:3857/EPSG:3857:{z}/{y}/{x}?format=image/png8", maxZ: 14, bbox: S.bounds, credit: c }] };
    case "topo": return { specs: [{ tpl: arc("USGSTopo"), maxZ: 16, bbox: CONUS, credit: c }] };
  }
  throw new Trouble("Unknown picture layer.");
}
const HALF = 20037508.342789244;
export function fillTpl(tpl, z, x, y) { const s = (2 * HALF) / 2 ** z, v = { z, x, y, s: "abc"[(x + y) % 3], reverseY: 2 ** z - 1 - y, westProjected: -HALF + x * s, eastProjected: -HALF + (x + 1) * s, northProjected: HALF - y * s, southProjected: HALF - (y + 1) * s, width: 256, height: 256 }; return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)); }
