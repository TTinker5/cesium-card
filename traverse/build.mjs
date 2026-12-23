// npm install && npm run build. Bundles src/ into app.js and worker.js and stamps index.html so browsers fetch the new files.
import { build } from "esbuild"; import { readFileSync, writeFileSync, copyFileSync } from "node:fs"; import { createHash } from "node:crypto";
const o = { bundle: true, minify: true, format: "iife", target: ["chrome110", "safari16", "firefox115"], legalComments: "none", plugins: [{ name: "no-wasm", setup(b) { b.onLoad({ filter: /satellite\.js[\\/]wasm-build/ }, () => ({ contents: "export default null", loader: "js" })); } }], loader: { ".csv": "text" }, logLevel: "info" };
await build({ ...o, entryPoints: ["src/worker.js"], outfile: "worker.js" }); await build({ ...o, entryPoints: ["src/check.js"], outfile: "check.js" }); await build({ ...o, entryPoints: ["src/app.js"], outfile: "app.js", define: { __TESTS__: readFileSync("tests/results.json", "utf8") } });
copyFileSync("node_modules/@fontsource-variable/geologica/files/geologica-latin-wght-normal.woff2", "geologica.woff2");
const v = createHash("sha1"); for (const f of ["app.js", "worker.js", "style.css"]) v.update(readFileSync(f)); const h = v.digest("hex").slice(0, 8);
writeFileSync("index.html", readFileSync("index.html", "utf8").replace(/\?v=\w+/g, "?v=" + h)); console.log("version", h);
