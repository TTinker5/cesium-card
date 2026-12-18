// Cesium ion access token, used for Cesium World Terrain and the base imagery.
//
// Anything in this file is public once the page is hosted. Use a token that has
// only the assets:read scope and is restricted to this page's URL:
// https://ion.cesium.com/tokens
//
// Left empty, CesiumJS falls back to its bundled evaluation token, which shows a
// notice on the globe and stops working some time after the release it ships with.
window.CESIUM_ION_TOKEN = "";
