// The view never ends up under the ground, however it gets there.
import { start, idle } from "./browser.mjs"; const { b, p } = await start({ w: 390, h: 844, phone: true }), ok = (n, c, x = "") => console.log(c ? "ok  " : "FAIL", n, x);
await p.evaluate(() => { traverse.ask("tell me about 12 Main Street, Swannanoa"); }); await p.waitForTimeout(6000); await idle(p); await p.waitForTimeout(3000);
const gap = () => p.evaluate(() => { const v = traverse.view.viewer, c = v.camera.positionCartographic; return c.height - v.scene.globe.getHeight(c); });
ok("collision is on", await p.evaluate(() => traverse.view.viewer.scene.screenSpaceCameraController.enableCollisionDetection));
await p.evaluate(() => traverse.view.glide.press(1)); let low = 1e9; for (let i = 0; i < 30; i++) { await p.waitForTimeout(700); low = Math.min(low, await gap()); } await p.evaluate(() => traverse.view.glide.release()); ok("holding + stops above the ground", low > 5, low);
await p.evaluate(() => { const v = traverse.view.viewer; v.camera.moveForward(600); v.scene.requestRender(); }); await p.waitForTimeout(2500); ok("pushed under, it comes back up", (await gap()) > 5, await gap());
await p.mouse.move(195, 250); for (let i = 0; i < 25; i++) { await p.mouse.wheel(0, -600); await p.waitForTimeout(80); } await p.waitForTimeout(2500); ok("scrolling in stays above", (await gap()) > 5, await gap());
await p.tap("#zout"); await p.waitForTimeout(2500); ok("and - still works from there", (await gap()) > 20, await gap()); await b.close(); process.exit();
