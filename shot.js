// Headless demo/test: starts a server, opens a real browser, plays for a few seconds, takes a screenshot.
const { createServer } = require("./server.js"); const { chromium } = require("playwright");
(async () => {
  const srv = await createServer({ port: 0, minPlayers: 6 }); const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 1280, height: 760 } }), errs = [];
  pg.on("pageerror", e => errs.push(String(e))); pg.on("console", m => m.type() === "error" && errs.push(m.text()));
  await pg.goto(`http://127.0.0.1:${srv.port}/`); await pg.fill("#name", "Tester"); await pg.click("#play"); await pg.waitForTimeout(500);
  const tp = srv.sim.players.get((await pg.evaluate(() => window.__pa.state())).me); tp.x = 760; tp.y = 330;   // demo only: start near the centre so the shot shows the action
  await pg.mouse.move(900, 420); await pg.keyboard.down("KeyD"); await pg.mouse.down(); await pg.waitForTimeout(2600);
  await pg.screenshot({ path: "screenshot.png" }); await pg.keyboard.up("KeyD"); await pg.mouse.up(); await pg.waitForTimeout(2500); const st = await pg.evaluate(() => window.__pa.state()); const me = srv.sim.players.get(st.me);
  console.log(JSON.stringify({ state: st, serverSideMe: me && { x: Math.round(me.x), y: Math.round(me.y), kills: me.kills, deaths: me.deaths }, errors: errs })); await b.close(); await srv.close();
})();
