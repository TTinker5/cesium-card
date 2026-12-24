// The + and - buttons on phones: there on every screen, not covered, and they really zoom.
import { start, idle } from "./browser.mjs"; const ok = (n, c, x = "") => console.log(c ? "ok  " : "FAIL", n, x);
for (const [w, h] of [[390, 844], [360, 640]]) { const { b, p } = await start({ w, h, phone: true });
  const see = () => p.evaluate(() => ["#zin", "#zout"].map((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height - 6)); }).join()), H = () => p.evaluate(() => traverse.view.viewer?.camera.positionCartographic.height ?? null);
  await p.waitForTimeout(3000); ok(w + " opening view", (await see()) === "true,true");
  const go = async (t) => { const h0 = await H(); await p.tap("#zin"); await p.waitForTimeout(1500); const h1 = await H(); await p.tap("#zout"); await p.waitForTimeout(1500); const h2 = await H(); ok(`${w} ${t} zooms in then out`, h1 < h0 * 0.95 && h2 > h1 * 1.05, [h0, h1, h2].map(Math.round).join(" ")); };
  await go("globe"); await p.screenshot({ path: `out/zoom-${w}-start.png` }); await p.evaluate(() => { traverse.ask("tell me about 12 Main Street, Swannanoa"); }); await p.waitForTimeout(6000); await idle(p); await p.waitForTimeout(3000); ok(w + " with an answer open", (await see()) === "true,true"); await go("place"); await p.screenshot({ path: `out/zoom-${w}-answer.png` }); await b.close(); }
process.exit();
