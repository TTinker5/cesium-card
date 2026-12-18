# Streaming dataset showcase

A CesiumJS page with six public datasets. Click a thumbnail to fly there and load the data. Nothing is hosted or tiled here; each dataset streams from its provider.

| View | Dataset | Service |
| --- | --- | --- |
| `#tokyo` | Project PLATEAU, LOD2 textured | 3D Tiles |
| `#zermatt` | swisstopo buildings and vegetation | 3D Tiles |
| `#ilulissat` | ArcticDEM hillshade | WMS |
| `#long-island-sound` | NOAA BlueTopo | WMTS tiles |
| `#st-helens` | USGS 3DEP hillshade | WMS |
| `#amazon` | NASA GEDI canopy height | WMTS tiles |

## Run locally

    npx http-server showcase

## Before sharing

Put a Cesium ion token in `config.js`. It will be public, so give it only `assets:read` and restrict it to the page's URL.

## Add a view

Add an entry to `views` in `app.js` and a `thumbs/<id>.jpg` (520 x 240).
