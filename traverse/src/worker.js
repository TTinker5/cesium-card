import { run, put, retain, has, publicView, heightsAt, gaugeMarks, dem, Trouble } from "./run.js"; import { cellOf } from "./engine.js";
const jobs = {
  async run({ op, params, area, key, tokens, features }, id) { const R = await run(op, params, { area, key, tokens, features, tick: (f) => postMessage({ id, tick: f }) }); return publicView(R); },
  // Just the headline number, so comparing places doesn't copy every map to the page.
  async measure({ op, params, area, key }) { const R = await run(op, params, { area, key, tokens: {} }); return { n: R.n, nk: R.nk }; },
  put: ({ key, r }) => (put(key, r), true), retain: ({ keys }) => (retain(keys), true), has: ({ key }) => has(key),
  heights: ({ area, pts }) => heightsAt(area, pts), marks: ({ area }) => gaugeMarks(area),
  async demInfo({ area }) { const { cell, g } = await dem(area); return { cell, z: g.z }; },
  async ground({ area, at }) { const { g, dem: z } = await dem(area), k = cellOf(g, ...at); return k < 0 ? null : z[k]; },
};
onmessage = async ({ data: { id, fn, arg } }) => { if (fn === "ping") return postMessage({ id: 0 }); try { postMessage({ id, ok: await jobs[fn](arg, id) }); } catch (e) { postMessage({ id, err: e.message || String(e), known: e instanceof Trouble, lost: !!e.lost }); if (!(e instanceof Trouble)) console.error(e); } };
