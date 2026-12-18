// Each view loads its own data the first time it is selected. Everything is
// streamed from the provider's public service; nothing is hosted here.
const views = [
  {
    id: "tokyo",
    name: "PLATEAU",
    place: "Tokyo, Japan",
    title: "Project PLATEAU",
    text: "Textured LOD2 buildings for Tokyo, published by Japan's land ministry as 3D Tiles.",
    source: "MLIT Project PLATEAU",
    link: "https://www.mlit.go.jp/plateau/",
    time: "2026-06-21T04:00:00Z",
    camera: [139.774, 35.6723, 700, 320, -25],
    load: async () => [
      await tileset(
        "https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/13-bldg-lod2-texture-2025/tileset.json",
        "MLIT Project PLATEAU",
      ),
    ],
  },
  {
    id: "zermatt",
    name: "swissBUILDINGS3D",
    place: "Zermatt, Switzerland",
    title: "swisstopo 3D",
    text: "Buildings and individual trees for all of Switzerland, served as 3D Tiles.",
    source: "swisstopo",
    link: "https://docs.geo.admin.ch/visualize-data/3d-tiles.html",
    time: "2026-06-21T08:00:00Z",
    camera: [7.76198, 46.03381, 2256, 215, -18],
    load: () =>
      Promise.all(
        ["swissbuildings3d", "vegetation"].map((name) =>
          tileset(
            `https://3d.geo.admin.ch/ch.swisstopo.${name}.3d/v1/tileset.json`,
            "&copy; swisstopo",
          ),
        ),
      ),
  },
  {
    id: "ilulissat",
    name: "ArcticDEM",
    place: "Ilulissat, Greenland",
    title: "ArcticDEM",
    text: "Elevation-tinted hillshade of the 2 m Arctic surface model, at the Ilulissat Icefjord.",
    source: "Polar Geospatial Center",
    link: "https://www.pgc.umn.edu/data/arcticdem/",
    time: "2026-06-21T15:00:00Z",
    camera: [-52.05, 69.2, 40500, 90, -35],
    load: async () => [
      wms(
        "https://overlord.pgc.umn.edu/arcgis/services/elevation/pgc_arcticdem_mosaics_latest/ImageServer/WMSServer",
        "pgc_arcticdem_mosaics_latest:Hillshade Elevation Tinted",
        "Polar Geospatial Center, University of Minnesota",
        [-180, 50, 180, 84],
      ),
    ],
  },
  {
    id: "long-island-sound",
    name: "BlueTopo",
    place: "Long Island Sound, US",
    title: "NOAA BlueTopo",
    text: "Best available US bathymetry. Darker is deeper.",
    source: "NOAA Office of Coast Survey",
    link: "https://nauticalcharts.noaa.gov/data/bluetopo.html",
    time: "2026-06-21T17:00:00Z",
    camera: [-72, 40.833, 46000, 0, -50],
    load: async () => [
      imagery(
        new Cesium.UrlTemplateImageryProvider({
          url: "https://nowcoast.noaa.gov/geoserver/gwc/service/wmts/rest/bluetopo:bathymetry/nbs_elevation/EPSG:3857/EPSG:3857:{z}/{y}/{x}?format=image/png8",
          tileWidth: 512,
          tileHeight: 512,
          maximumLevel: 14,
          rectangle: Cesium.Rectangle.fromDegrees(-138, 17.1, -53.9, 59.5),
          credit: "NOAA Office of Coast Survey, nowCOAST",
        }),
      ),
    ],
  },
  {
    id: "st-helens",
    name: "USGS 3DEP",
    place: "Mount St. Helens, US",
    title: "USGS 3D Elevation Program",
    text: "Multidirectional hillshade rendered on request from 3DEP elevation data.",
    source: "U.S. Geological Survey",
    link: "https://www.usgs.gov/3d-elevation-program",
    time: "2026-06-21T20:00:00Z",
    camera: [-122.2233, 46.3008, 8585, 170, -28],
    load: async () => [
      wms(
        "https://elevation.nationalmap.gov/arcgis/services/3DEPElevation/ImageServer/WMSServer",
        "3DEPElevation:Hillshade Multidirectional",
        "USGS 3D Elevation Program",
        // The service renders each tile on request and fails on country-sized
        // ones, so ask only for the area around the mountain.
        [-124, 44.5, -120, 47.5],
        { minimumLevel: 6, tileWidth: 512, tileHeight: 512 },
      ),
    ],
  },
  {
    id: "amazon",
    name: "NASA GEDI",
    place: "Amazon Basin",
    title: "GEDI canopy height",
    text: "Mean forest height from lidar on the space station, 2019 to 2021. The stripes are its ground tracks. Darker is taller.",
    source: "NASA GEDI / GIBS",
    link: "https://gedi.umd.edu/",
    time: "2026-06-21T16:00:00Z",
    camera: [-58, -6, 5500000, 0, -90],
    load: async () => [
      imagery(
        new Cesium.UrlTemplateImageryProvider({
          url: "https://gitc.earthdata.nasa.gov/wmts/epsg3857/all/GEDI_ISS_L3_Canopy_Height_Mean_RH100_201904-202104_v2_STD/default/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png",
          maximumLevel: 7,
          rectangle: Cesium.Rectangle.fromDegrees(-180, -52, 180, 52),
          credit: "NASA EOSDIS GIBS / GEDI",
        }),
      ),
    ],
  },
];

if (window.CESIUM_ION_TOKEN) {
  Cesium.Ion.defaultAccessToken = window.CESIUM_ION_TOKEN;
}

const viewer = new Cesium.Viewer("cesiumContainer", {
  terrain: Cesium.Terrain.fromWorldTerrain(),
  animation: false,
  timeline: false,
});
const { scene } = viewer;
scene.globe.depthTestAgainstTerrain = true;

async function tileset(url, credit) {
  const layer = await Cesium.Cesium3DTileset.fromUrl(url);
  viewer.creditDisplay.addStaticCredit(new Cesium.Credit(credit));
  return scene.primitives.add(layer);
}

function imagery(provider) {
  // These are live public servers, so give each failed tile one more try.
  const retried = new Set();
  provider.errorEvent.addEventListener((error) => {
    const tile = `${error.level}/${error.x}/${error.y}`;
    error.retry = !retried.has(tile);
    retried.add(tile);
  });
  return viewer.imageryLayers.addImageryProvider(provider);
}

function wms(url, layers, credit, [west, south, east, north], options) {
  return imagery(
    new Cesium.WebMapServiceImageryProvider({
      url,
      layers,
      credit,
      rectangle: Cesium.Rectangle.fromDegrees(west, south, east, north),
      parameters: { format: "image/png", transparent: true },
      enablePickFeatures: false,
      ...options,
    }),
  );
}

const element = (id) => document.getElementById(id);
const info = element("info");
const status = element("status");
const nav = element("views");

function setStatus(text, isError = false) {
  status.textContent = text;
  status.classList.toggle("error", isError);
}

let active;

async function select(view) {
  active = view;

  for (const button of nav.children) {
    const isActive = button.dataset.id === view.id;
    button.setAttribute("aria-pressed", isActive);
    if (isActive) {
      button.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  info.hidden = false;
  element("infoTitle").textContent = view.title;
  element("infoText").textContent = view.text;
  element("infoLink").textContent = view.source;
  element("infoLink").href = view.link;
  history.replaceState(null, "", `#${view.id}`);

  for (const other of views) {
    other.layers?.forEach((layer) => (layer.show = other === view));
  }

  // Put the sun up at each location so 3D Tiles are lit.
  viewer.clock.shouldAnimate = false;
  viewer.clock.currentTime = Cesium.JulianDate.fromIso8601(view.time);

  const [lon, lat, height, heading, pitch] = view.camera;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(lon, lat, height),
    orientation: {
      heading: Cesium.Math.toRadians(heading),
      pitch: Cesium.Math.toRadians(pitch),
      roll: 0,
    },
    duration: reduceMotion ? 0 : 3,
  });

  setStatus("Loading…");
  try {
    view.loading ??= view.load();
    view.layers = await view.loading;
    // The user may have picked another view while this one was loading.
    view.layers.forEach((layer) => (layer.show = active === view));
  } catch (error) {
    console.error(error);
    view.loading = undefined; // Let the next click retry.
    if (active === view) {
      setStatus("Couldn't load", true);
    }
  }
}

// Clear "Loading…" once the active view's tiles have settled.
setInterval(() => {
  if (!active?.layers || status.classList.contains("error")) {
    return;
  }
  const ready =
    scene.globe.tilesLoaded &&
    active.layers.every((layer) => layer.tilesLoaded ?? true);
  setStatus(ready ? "" : "Loading…");
}, 500);

for (const view of views) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.id = view.id;
  button.setAttribute("aria-pressed", "false");

  const image = document.createElement("img");
  image.src = `thumbs/${view.id}.jpg`;
  image.alt = "";

  const name = document.createElement("span");
  name.className = "name";
  name.textContent = view.name;

  const place = document.createElement("span");
  place.className = "place";
  place.textContent = view.place;

  button.append(image, name, place);
  button.addEventListener("click", () => select(view));
  nav.append(button);
}

function selectFromHash() {
  const view = views.find(({ id }) => `#${id}` === location.hash);
  if (view && view !== active) {
    select(view);
  }
}
window.addEventListener("hashchange", selectFromHash);
selectFromHash();
