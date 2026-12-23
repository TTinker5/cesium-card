// The globe. Takes a list of layers and keeps the scene matching it.
import { tile, rasterLayer } from "./draw.js"; import { BASE } from "./imagery.js"; import { terrariumHeights } from "./png.js"; import earcut from "earcut";
export function createView3D(el, creditEl, cb) {
  const C = window.Cesium, coarse = matchMedia("(pointer:coarse)").matches, deg = C.Math.toRadians;
  const viewer = new C.Viewer(el, { baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false, navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false, infoBox: false, selectionIndicator: false, creditContainer: creditEl, msaaSamples: coarse ? 1 : 4, requestRenderMode: true, maximumRenderTimeChange: Infinity, contextOptions: { webgl: { preserveDrawingBuffer: false } } });
  const scene = viewer.scene, globe = scene.globe, cam = scene.camera, il = viewer.imageryLayers; viewer.resolutionScale = coarse ? Math.min(1.6, devicePixelRatio) : Math.min(1.5, devicePixelRatio); viewer.useBrowserRecommendedResolution = true;
  viewer.screenSpaceEventHandler.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK); globe.baseColor = C.Color.fromCssColorString("#cfd6d2"); globe.depthTestAgainstTerrain = true; globe.showGroundAtmosphere = true; scene.fog.density = 1.2e-4; if (coarse) { globe.tileCacheSize = 40; globe.maximumScreenSpaceError = 2.6; }
  scene.renderError.addEventListener((_, e) => cb.fail?.(e)); const redraw = () => scene.requestRender();
  // Frames are drawn only when something changes. Cesium can't see our own tiles arriving, so keep drawing until the ground is complete.
  const beat = setInterval(() => { if (!globe.tilesLoaded || scene.camera._currentFlight) redraw(); }, 60);

  // Ground: the same open elevation tiles the analysis reads, so what you see is what was measured.
  const TW = 65, heights = new Map();
  const load = (z, x, y) => { const k = `${z}/${x}/${y}`; if (!heights.has(k)) { heights.set(k, C.Resource.fetchArrayBuffer({ url: `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${k}.png` }).then(terrariumHeights).catch(() => null)); if (heights.size > (coarse ? 90 : 260)) heights.delete(heights.keys().next().value); } return heights.get(k); };
  const openTerrain = new C.CustomHeightmapTerrainProvider({ width: TW, height: TW, tilingScheme: new C.WebMercatorTilingScheme(), credit: "Elevation: Terrain Tiles on AWS (USGS 3DEP, SRTM, GMTED, ETOPO1 and others)", callback: async (x, y, L) => {
    const z = Math.min(L, 14), s = 2 ** (L - z), px = x / s, py = y / s, tx = Math.floor(px), ty = Math.floor(py), t = await load(z, tx, ty), out = new Float32Array(TW * TW); if (!t) return out; const f = 256 / s, x0 = (px - tx) * 256, y0 = (py - ty) * 256;
    for (let j = 0; j < TW; j++) for (let i = 0; i < TW; i++) { const u = Math.max(0, Math.min(254.999, x0 + (i / (TW - 1)) * f - 0.5)), v = Math.max(0, Math.min(254.999, y0 + (j / (TW - 1)) * f - 0.5)), a = u | 0, b = v | 0, k = b * 256 + a; out[j * TW + i] = (t[k] * (1 - u + a) + t[k + 1] * (u - a)) * (1 - v + b) + (t[k + 256] * (1 - u + a) + t[k + 257] * (u - a)) * (v - b); } return out; } });
  viewer.terrainProvider = openTerrain;

  const spec = (s) => { const p = new C.UrlTemplateImageryProvider({ url: s.tpl, maximumLevel: s.maxZ, minimumLevel: s.bbox && s.minZ ? s.minZ : 0, rectangle: s.bbox ? C.Rectangle.fromDegrees(...s.bbox) : undefined, credit: s.credit, enablePickFeatures: false }); p.errorEvent.addEventListener((e) => { e.retry = e.timesRetried < 1 && !(e.error?.statusCode === 404); }); return new C.ImageryLayer(p); };
  let base = [];
  function setBasemap(id) { base.forEach((l) => il.remove(l)); base = BASE[id].specs.map((s, i) => { const l = spec(s); if (s.mute) { l.saturation = 0.35; l.brightness = 1.02; } il.add(l, i); return l; }); redraw(); }

  // A picture layer painted on demand from features or cells.
  class Painted { constructor(q, b, max, size) { Object.assign(this, { q, tileWidth: size, tileHeight: size, maximumLevel: max, minimumLevel: 0, tilingScheme: new C.WebMercatorTilingScheme(), rectangle: C.Rectangle.fromDegrees(...b), errorEvent: new C.Event(), hasAlphaChannel: true, credit: undefined, tileDiscardPolicy: undefined, proxy: undefined }); } getTileCredits() { return []; } pickFeatures() {} requestImage(x, y, z) { return Promise.resolve(tile(this.q.L, this.q.style, this.q.color, z, x, y, this.tileWidth, this.q.opt)); } }
  const pad = (b) => { const m = Math.max(0.002, (b[2] - b[0]) * 0.02); return [Math.max(-180, b[0] - m), Math.max(-85, b[1] - m), Math.min(180, b[2] + m), Math.min(85, b[3] + m)]; };

  const pins = new Map(); const pin = (c, r) => { const k = c + r.toFixed(1); if (!pins.has(k)) { const s = Math.ceil(r * 2 + 5) * 2, v = document.createElement("canvas"); v.width = v.height = s; const x = v.getContext("2d"); x.scale(2, 2); x.beginPath(); x.arc(s / 4, s / 4, r, 0, 7); x.fillStyle = c; x.fill(); x.lineWidth = 1.8; x.strokeStyle = "#fff"; x.stroke(); pins.set(k, v); } return pins.get(k); };
  function points(q) {
    const f = q.L.features, bc = scene.primitives.add(new C.BillboardCollection({ scene })), lc = scene.primitives.add(new C.LabelCollection({ scene })), many = f.length > 2500, clamp = many || q.world ? C.HeightReference.NONE : C.HeightReference.CLAMP_TO_GROUND, name = f.length <= 45 && !q.world;
    f.forEach((x, i) => q.L.geo[i].p.length && eachPoint(x.geometry, (c) => { const r = (q.opt?.radius ? q.opt.radius(x) : 6) * (q.style.size || 1), position = C.Cartesian3.fromDegrees(c[0], c[1], 0); bc.add({ position, image: pin(q.color(x), r), scale: 0.5, heightReference: clamp, disableDepthTestDistance: q.world ? 2e6 : 2e5, id: { layer: q.id, i }, show: q.opt?.show ? q.opt.show(i) : true });
      const t = x.properties.name; if (name && t) lc.add({ position, text: t.length > 34 ? t.slice(0, 32) + "..." : t, font: "500 26px Geologica, sans-serif", scale: 0.5, fillColor: C.Color.fromCssColorString("#1c2321"), outlineColor: C.Color.WHITE, outlineWidth: 7, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(r + 5, 0), verticalOrigin: C.VerticalOrigin.CENTER, heightReference: clamp, disableDepthTestDistance: 2e5, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 4e4), id: { layer: q.id, i } }); }));
    return [bc, lc];
  }
  const eachPoint = (g, fn) => (g.type === "Point" ? fn(g.coordinates) : g.type === "MultiPoint" ? g.coordinates.forEach(fn) : g.type === "GeometryCollection" ? g.geometries.forEach((x) => eachPoint(x, fn)) : 0);

  // Buildings as plain blocks. Walls get a fixed light so shape reads without a sun.
  function blocks(q, ground) {
    const out = [], f = q.L.features, lift = q.lift || 0; const N = 2500;
    for (let s = 0; s < f.length; s += N) {
      const pos = [], col = [], idx = [], e = Math.min(f.length, s + N);
      for (let i = s; i < e; i++) {
        const g = f[i].geometry; if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon") || (q.opt?.show && !q.opt.show(i))) continue; const h0 = ground[i]; if (h0 !== h0) continue; const H = (f[i].properties.height_m || 4) + lift, c = C.Color.fromCssColorString(q.color(f[i])), lo = h0 - 6 + Math.min(200, f[i].properties.base_m || 0), hi = h0 + H;
        for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
          for (const ring of poly) for (let k = 1; k < ring.length; k++) { let a = ring[k - 1], b = ring[k]; if (lift) { const m = f[i]._c || (f[i]._c = mid(poly[0])); a = grow(a, m); b = grow(b, m); } const az = Math.atan2((b[1] - a[1]) * 1.23, b[0] - a[0]), v = 0.62 + 0.26 * Math.abs(Math.sin(az + 0.6)), o = pos.length / 3; for (const [p, z] of [[a, lo], [b, lo], [b, hi], [a, hi]]) { const w = C.Cartesian3.fromDegrees(p[0], p[1], z); pos.push(w.x, w.y, w.z); col.push(c.red * 255 * v, c.green * 255 * v, c.blue * 255 * v, 255); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
          const flat = [], holes = []; poly.forEach((r, n) => { if (n) holes.push(flat.length / 2); for (let k = 0; k < r.length - 1; k++) { let p = r[k]; if (lift) p = grow(p, f[i]._c); flat.push(p[0], p[1]); } }); const o = pos.length / 3; for (let k = 0; k < flat.length; k += 2) { const w = C.Cartesian3.fromDegrees(flat[k], flat[k + 1], hi); pos.push(w.x, w.y, w.z); col.push(c.red * 255, c.green * 255, c.blue * 255, 255); } for (const t of earcut(flat, holes)) idx.push(o + t);
        }
      }
      if (!idx.length) continue; const P = new Float64Array(pos);
      out.push(scene.primitives.add(new C.Primitive({ asynchronous: false, compressVertices: false, allowPicking: false, geometryInstances: new C.GeometryInstance({ geometry: new C.Geometry({ attributes: { position: new C.GeometryAttribute({ componentDatatype: C.ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: P }), color: new C.GeometryAttribute({ componentDatatype: C.ComponentDatatype.UNSIGNED_BYTE, componentsPerAttribute: 4, normalize: true, values: new Uint8Array(col) }) }, indices: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), primitiveType: C.PrimitiveType.TRIANGLES, boundingSphere: C.BoundingSphere.fromVertices(pos) }) }), appearance: new C.PerInstanceColorAppearance({ flat: true, translucent: false, closed: false, renderState: { depthTest: { enabled: true }, cull: { enabled: false } } }) })));
    }
    return out;
  }
  const mid = (r) => { let x = 0, y = 0; for (let k = 0; k < r.length - 1; k++) { x += r[k][0]; y += r[k][1]; } return [x / (r.length - 1), y / (r.length - 1)]; }, grow = (p, m) => { const dx = p[0] - m[0], dy = p[1] - m[1], d = Math.hypot(dx * 90000, dy * 111000) || 1, s = 1 + 0.5 / d; return [m[0] + dx * s, m[1] + dy * s]; };

  const live = new Map(); // id -> { sig, imagery[], prims[] }
  const drop = (o) => { o.imagery.forEach((l) => il.remove(l)); o.prims.forEach((p) => scene.primitives.remove(p)); };
  let order = [], split = null;
  async function setLayers(list) { // bottom to top
    const ids = new Set(list.map((q) => q.id)); for (const [id, o] of live) if (!ids.has(id)) { drop(o); live.delete(id); } order = list.map((q) => q.id);
    for (const q of list) {
      const old = live.get(q.id); if (old && old.sig === q.sig) { apply(old, q); continue; }
      const o = { sig: q.sig, imagery: [], prims: [], q }; live.set(q.id, o);
      if (q.L?.bbox) { const solid = q.blocks && q.ground, only = q.L.kind === "vector" && !solid && q.L.geo.every((g) => !g.l.length && !g.a.length); if (q.L.kind === "raster") o.imagery.push(new C.ImageryLayer(new Painted(q, q.L.bbox, Math.min(17, q.L.g.z + 2), 256))); else { if (!solid && !only) o.imagery.push(new C.ImageryLayer(new Painted({ ...q, opt: { ...q.opt, points: false } }, pad(q.L.bbox), 18, coarse ? 256 : 512))); if (solid) o.prims.push(...blocks(q, q.ground)); if (q.L.geo.some((g) => g.p.length)) o.prims.push(...points(q)); } }
      if (q.specs) o.imagery.push(...q.specs.map(spec));
      if (q.tiles3d) { try { const t = q.tiles3d.ion ? await C.Cesium3DTileset.fromIonAssetId(q.tiles3d.ion) : await C.Cesium3DTileset.fromUrl(q.tiles3d.url); if (live.get(q.id) !== o) { t.destroy(); continue; } if (coarse) t.maximumScreenSpaceError = 28; o.prims.push(scene.primitives.add(t)); if (q.tiles3d.goto && !q.tiles3d.seen) { q.tiles3d.seen = true; flyTo(q.tiles3d.goto); } } catch (e) { cb.layerError?.(q.id, q.tiles3d.ion ? "Cesium ion refused this. Check the token under Accounts." : "That 3D scene didn't load."); } }
      if (q.terrain) { try { C.Ion.defaultAccessToken = q.terrain; viewer.terrainProvider = await C.createWorldTerrainAsync(); o.terrain = true; } catch { cb.layerError?.(q.id, "Cesium ion refused this. Check the token under Accounts."); } }
      for (const l of o.imagery) il.add(l); apply(o, q);
      if (old) { let done = false; const end = () => { if (done) return; done = true; drop(old); order_(); redraw(); }; if (old.imagery.length) setTimeout(end, 350); else end(); }
    }
    if (![...live.values()].some((o) => o.terrain) && viewer.terrainProvider !== openTerrain) viewer.terrainProvider = openTerrain;
    order_(); redraw();
  }
  function apply(o, q) { o.q = q; for (const l of o.imagery) { l.show = q.visible; l.alpha = q.opacity; l.splitDirection = split === q.id ? C.SplitDirection.RIGHT : C.SplitDirection.NONE; } for (const p of o.prims) p.show = q.visible; }
  const order_ = () => { for (const id of order) for (const l of live.get(id)?.imagery || []) il.raiseToTop(l); };

  // ----- overlays: study area, selection, sketches -----
  const ov = {}; const swap = (k, e) => { if (ov[k]) viewer.entities.remove(ov[k]); ov[k] = e && viewer.entities.add(e); redraw(); }; const flat = (c) => C.Cartesian3.fromDegreesArray(c.flatMap((q) => [q[0], q[1]]));
  const outline = (b) => { if (!b) return swap("area"); const n = 24, r = []; const e = (a, c) => { for (let i = 0; i < n; i++) r.push([a[0] + ((c[0] - a[0]) * i) / n, a[1] + ((c[1] - a[1]) * i) / n]); }; e([b[0], b[1]], [b[2], b[1]]); e([b[2], b[1]], [b[2], b[3]]); e([b[2], b[3]], [b[0], b[3]]); e([b[0], b[3]], [b[0], b[1]]); r.push(r[0]); swap("area", { polyline: { positions: flat(r), clampToGround: true, width: 2.2, material: new C.PolylineDashMaterialProperty({ color: C.Color.WHITE, gapColor: C.Color.fromCssColorString("#6e3fa3"), dashLength: 18 }) } }); };
  const highlight = (g) => { swap("sel0"); swap("sel1"); if (!g) return; const col = C.Color.fromCssColorString("#6e3fa3"), ring = g.type === "Polygon" ? g.coordinates[0] : g.type === "MultiPolygon" ? g.coordinates.reduce((a, p) => (p[0].length > a.length ? p[0] : a), []) : g.type === "LineString" ? g.coordinates : g.type === "MultiLineString" ? g.coordinates[0] : null; if (ring) { swap("sel0", { polyline: { positions: flat(ring), clampToGround: true, width: 9, material: C.Color.WHITE.withAlpha(0.85) } }); swap("sel1", { polyline: { positions: flat(ring), clampToGround: true, width: 5, material: col } }); } else if (g.type === "Point") swap("sel1", { position: C.Cartesian3.fromDegrees(...g.coordinates.slice(0, 2)), billboard: { image: halo(), scale: 0.5, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: 2e6 } }); };
  const halo = () => { const v = document.createElement("canvas"); v.width = v.height = 72; const x = v.getContext("2d"); x.beginPath(); x.arc(36, 36, 27, 0, 7); x.lineWidth = 11; x.strokeStyle = "#fff"; x.stroke(); x.lineWidth = 6; x.strokeStyle = "#6e3fa3"; x.stroke(); return v; };
  let dn = 0; const draft = (pts, marks = []) => { for (let i = 0; i < dn; i++) swap("d" + i); dn = 0; swap("dl"); if (pts?.length > 1) swap("dl", { polyline: { positions: flat(pts), clampToGround: true, width: 4, material: C.Color.fromCssColorString("#6e3fa3") } }); for (const p of [...(pts || []), ...marks]) swap("d" + dn++, { position: C.Cartesian3.fromDegrees(p[0], p[1]), billboard: { image: pin("#6e3fa3", 7), scale: 0.5, heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: 2e6 } }); };

  // ----- camera -----
  const at = (x, y) => { const p = new C.Cartesian2(x, y); let w; const r = cam.getPickRay(p); w = r && globe.pick(r, scene); if (!w) return null; const c = C.Cartographic.fromCartesian(w); return [C.Math.toDegrees(c.longitude), C.Math.toDegrees(c.latitude)]; };
  const flyTo = (b, o = {}) => { const wide = b[2] - b[0] > 25 || o.world; const dur = matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : o.duration ?? 1.8; if (wide) { const g = o.world && b[2] - b[0] < 1, phone = innerWidth < 760, H = o.world ? (phone ? 3.4e7 : 2e7) : 7e6; cam.flyTo({ destination: C.Cartesian3.fromDegrees((g ? -100 : (b[0] + b[2]) / 2) - (phone ? 0 : o.world ? 18 : 7), (g ? 22 : (b[1] + b[3]) / 2) - (phone ? (o.world ? 32 : 12) : 0), H), duration: dur }); return; }
    const p = viewer.container.getBoundingClientRect(), I = cb.inset?.() || { left: 0, right: 0, bottom: 0 }, W = p.width, H = p.height, w = Math.max(200, W - I.left - I.right), hh = H - I.bottom, pitch = o.pitch ?? -52;
    // Fit the area into the part of the window the panels leave open, and aim so it lands in the middle of that part.
    const t = Math.tan((cam.frustum.fov || 1) / 2), big = Math.max(W, H), mx = 111320 * Math.cos(deg((b[1] + b[3]) / 2)), ew = (b[2] - b[0]) * mx, ns = (b[3] - b[1]) * 110540, sp = Math.sin(deg(-pitch)), range = Math.max(350, Math.max((ew * big) / (2 * t * w), (ns * sp * big) / (2 * t * hh) + ns * Math.cos(deg(-pitch)) * 0.5) * 1.16 * (o.zoom || 1)), mpp = (2 * t * range) / big;
    const lon = (b[0] + b[2]) / 2 - (((I.left - I.right) / 2) * mpp) / mx, lat = (b[1] + b[3]) / 2 - ((I.bottom / 2) * mpp) / sp / 110540; cam.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(lon, lat, o.ground || 0), 1), { duration: dur, offset: new C.HeadingPitchRange(0, deg(pitch), range) }); };
  const viewBox = () => { const r = cam.computeViewRectangle(); if (!r) return null; const d = C.Math.toDegrees; return [d(r.west), d(r.south), d(r.east), d(r.north)]; };
  const altitude = () => cam.positionCartographic.height;
  const mpp = (x, y) => { const a = at(x, y), b = at(x + 8, y); if (!a || !b) return altitude() / 1000; return Math.hypot((a[0] - b[0]) * 111320 * Math.cos(deg(a[1])), (a[1] - b[1]) * 110540) / 8; };
  const h = new C.ScreenSpaceEventHandler(scene.canvas); h.setInputAction((e) => { const id = scene.pick(e.position, 12, 12)?.id; const w = scene.pickPositionSupported ? scene.pickPosition(e.position) : null; let c = at(e.position.x, e.position.y); if (w) { const q = C.Cartographic.fromCartesian(w); c = [C.Math.toDegrees(q.longitude), C.Math.toDegrees(q.latitude)]; } if (c || id?.layer) cb.click?.(c, { mpp: mpp(e.position.x, e.position.y), pin: id?.layer ? id : null, x: e.position.x, y: e.position.y }); }, C.ScreenSpaceEventType.LEFT_CLICK); h.setInputAction((e) => cb.dbl?.(at(e.position.x, e.position.y)), C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  if (!coarse) { let t = 0; h.setInputAction((e) => { const n = performance.now(); if (n - t < 60) return; t = n; cb.hover?.(at(e.endPosition.x, e.endPosition.y)); }, C.ScreenSpaceEventType.MOUSE_MOVE); }
  cam.percentageChanged = 0.05; cam.changed.addEventListener(() => cb.moved?.(C.Math.toDegrees(cam.heading), C.Math.toDegrees(cam.pitch))); globe.tileLoadProgressEvent.addEventListener((n) => cb.loading?.(n));
  const orbit = (heading, pitch) => { const c = at(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2); if (!c) return cam.flyTo({ destination: cam.positionWC, orientation: { heading, pitch, roll: 0 }, duration: 0.6 }); const p = C.Cartesian3.fromDegrees(c[0], c[1], globe.getHeight(C.Cartographic.fromDegrees(...c)) || 0), r = C.Cartesian3.distance(p, cam.positionWC); cam.flyToBoundingSphere(new C.BoundingSphere(p, 1), { offset: new C.HeadingPitchRange(heading, pitch, r), duration: 0.7 }); };
  return { kind: "3d", viewer, setBasemap, setLayers, outline, highlight, draft, flyTo, viewBox, redraw, at,
    north: () => orbit(0, cam.pitch), tilt: () => orbit(cam.heading, cam.pitch < deg(-75) ? deg(-42) : deg(-89.9)), zoom: (d) => { const a = altitude(); d > 0 ? cam.zoomIn(a * 0.4) : cam.zoomOut(a * 0.6); redraw(); },
    compare: (id, x) => { split = id; scene.splitPosition = x ?? 0.5; for (const o of live.values()) apply(o, o.q); redraw(); },
    snapshot: () => { scene.requestRender(); scene.render(); return scene.canvas.toDataURL("image/jpeg", 0.86); }, ion: (t) => { C.Ion.defaultAccessToken = t || C.Ion.defaultAccessToken; }, resize: () => { viewer.resize(); redraw(); },
    pose: () => { const p = cam.positionCartographic, d = C.Math.toDegrees; return [d(p.longitude), d(p.latitude), p.height, d(cam.heading), d(cam.pitch)].map((v) => +v.toFixed(5)); }, setPose: (p) => { cam.setView({ destination: C.Cartesian3.fromDegrees(p[0], p[1], p[2]), orientation: { heading: deg(p[3]), pitch: deg(p[4]), roll: 0 } }); redraw(); }, busy: () => !globe.tilesLoaded, destroy: () => { clearInterval(beat); viewer.destroy(); } };
}
