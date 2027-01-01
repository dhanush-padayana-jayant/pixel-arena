/* Pixel Arena server: static files + authoritative WebSocket room. `createServer` is also used by the tests. */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), { WebSocketServer } = require("ws");
const { Sim, botThink, TICK } = require("./sim.js");
const MAX_PLAYERS = 16, MAX_MSG_PER_SEC = 90, MAX_PAYLOAD = 512;
const FILES = { "/": "index.html", "/index.html": "index.html", "/client.js": "client.js" };
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" };

const cleanName = s => (typeof s !== "string" ? "" : s).replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 16);

function createServer({ port = 3000, minPlayers = 4, autoTick = true, seed = 1, host = "127.0.0.1" } = {}) {
  const sim = new Sim(seed), clients = new Map();   // ws -> { id, count, windowStart }
  const humans = () => [...sim.players.values()].filter(p => !p.bot).length;
  function fillBots() {
    const bots = [...sim.players.values()].filter(p => p.bot), need = Math.max(0, minPlayers - humans());
    while (bots.length > need) sim.removePlayer(bots.pop().id);
    while (bots.length < need) bots.push(sim.addPlayer("Bot " + ["Ace", "Blitz", "Cinder", "Dash", "Echo", "Flux", "Gale", "Hex"][bots.length % 8], true));
  }
  const httpServer = http.createServer((req, res) => {
    const url = (req.url || "/").split("?")[0];
    if (url === "/health") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok: true, humans: humans(), players: sim.players.size, tick: sim.tick })); }
    const f = FILES[url]; if (!f) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)], "cache-control": "no-cache" }); fs.createReadStream(path.join(__dirname, f)).pipe(res);
  });
  const wss = new WebSocketServer({ server: httpServer, maxPayload: MAX_PAYLOAD });
  wss.on("connection", ws => {
    const c = { id: null, count: 0, windowStart: Date.now() }; clients.set(ws, c);
    ws.on("message", raw => {
      const now = Date.now(); if (now - c.windowStart > 1000) { c.windowStart = now; c.count = 0; }
      if (++c.count > MAX_MSG_PER_SEC) { ws.close(1008, "rate limit"); return; }
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      if (!m || typeof m !== "object") return;
      if (m.t === "join" && c.id === null) {
        if (humans() >= MAX_PLAYERS) { ws.close(1013, "room full"); return; }
        const p = sim.addPlayer(cleanName(m.name) || "Player" + (100 + Math.floor(Math.random() * 900))); c.id = p.id; fillBots();
        ws.send(JSON.stringify({ t: "welcome", id: p.id, tick: TICK })); ws.send(JSON.stringify(sim.snapshot()));
      } else if (m.t === "in" && c.id !== null) sim.setInput(c.id, m);
    });
    ws.on("close", () => { if (c.id !== null) { sim.removePlayer(c.id); fillBots(); } clients.delete(ws); });
    ws.on("error", () => {});
  });
  function tick() {
    for (const p of sim.players.values()) if (p.bot) botThink(sim, p, TICK);
    sim.step(TICK);
    if (!clients.size) return; const s = JSON.stringify(sim.snapshot());
    for (const [ws, c] of clients) if (c.id !== null && ws.readyState === 1) ws.send(s);
  }
  let timer = autoTick ? setInterval(tick, TICK * 1000) : null;
  return new Promise(resolve => httpServer.listen(port, host, () => resolve({ httpServer, wss, sim, tick, port: httpServer.address().port, close: () => new Promise(r => { if (timer) clearInterval(timer); for (const ws of wss.clients) ws.terminate(); wss.close(() => { httpServer.close(() => r()); if (httpServer.closeAllConnections) httpServer.closeAllConnections(); }); }) })));
}
module.exports = { createServer, cleanName };
if (require.main === module) {
  const port = +process.env.PORT || 3000, host = process.env.HOST || "0.0.0.0";
  createServer({ port, host, minPlayers: +process.env.MIN_PLAYERS || 4 }).then(s => console.log(`Pixel Arena on http://localhost:${s.port}`));
}
