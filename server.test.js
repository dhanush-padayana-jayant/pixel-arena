const test = require("node:test"), assert = require("node:assert/strict"), WebSocket = require("ws");
const { createServer, cleanName } = require("./server.js");
const until = (fn, ms = 3000) => new Promise((res, rej) => { const t0 = Date.now(), iv = setInterval(() => { const v = fn(); if (v) { clearInterval(iv); res(v); } else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error("timeout")); } }, 10); });
function client(port, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`), c = { ws, snap: null, id: null, closed: null, msgs: 0 };
  ws.on("message", d => { const m = JSON.parse(d); c.msgs++; if (m.t === "welcome") c.id = m.id; if (m.t === "snap") c.snap = m; });
  ws.on("close", code => c.closed = code); ws.on("error", () => {}); ws.on("open", () => { if (name !== null) ws.send(JSON.stringify({ t: "join", name })); }); return c;
}

test("cleanName strips unsafe characters and limits length", () => {
  assert.equal(cleanName("<b>Evil</b> name!!"), "bEvilb name"); assert.equal(cleanName("x".repeat(50)).length, 16); assert.equal(cleanName(null), ""); assert.equal(cleanName({}), "");
});

test("join, welcome, snapshots, and bots fill the room", async () => {
  const srv = await createServer({ port: 0, autoTick: false }); const a = client(srv.port, "Alice"); await until(() => a.id);
  srv.tick(); await until(() => a.snap && a.snap.tick >= 1);
  assert.equal(a.snap.players.length, 4); assert.equal(a.snap.players.filter(p => p.b).length, 3); assert.ok(a.snap.players.find(p => p.id === a.id).n === "Alice");
  const b = client(srv.port, "Bob"); await until(() => b.id); srv.tick(); await until(() => b.snap); assert.equal(b.snap.players.filter(p => p.b).length, 2);
  b.ws.close(); await until(() => srv.sim.players.size === 4 && [...srv.sim.players.values()].filter(p => !p.bot).length === 1);
  a.ws.close(); await srv.close();
});

test("server is authoritative: inputs move the player at the server speed", async () => {
  const srv = await createServer({ port: 0, autoTick: false, minPlayers: 1 }); const a = client(srv.port, "A"); await until(() => a.id);
  const p = srv.sim.players.get(a.id); p.x = 200; p.y = 50; a.ws.send(JSON.stringify({ t: "in", u: 0, d: 0, l: 0, r: 1, a: 0, f: 0 })); await until(() => p.input.r === 1);
  const x0 = p.x; for (let i = 0; i < 15; i++) srv.tick(); assert.ok(Math.abs((p.x - x0) - 230 * 0.5) < 1, "moved " + (p.x - x0));
  a.ws.send(JSON.stringify({ t: "in", r: 1, a: 0, x: 5000, y: 5000, hp: 999 })); await new Promise(r => setTimeout(r, 50)); srv.tick(); assert.ok(p.hp <= 100 && p.x < 1600);
  a.ws.close(); await srv.close();
});

test("garbage messages are ignored and the server keeps working", async () => {
  const srv = await createServer({ port: 0, autoTick: false, minPlayers: 1 }); const a = client(srv.port, "A"); await until(() => a.id);
  for (const m of ["not json", "null", "42", '{"t":"in","a":"x","u":{}}', '{"t":"join"}', '{"t":"nope"}', "[]"]) a.ws.send(m);
  a.ws.send(JSON.stringify({ t: "in", u: 1, a: 1 })); await until(() => srv.sim.players.get(a.id).input.u === 1); srv.tick(); await until(() => a.snap);
  assert.equal(a.closed, null); a.ws.close(); await srv.close();
});

test("a second join message does not create a second player", async () => {
  const srv = await createServer({ port: 0, autoTick: false, minPlayers: 1 }); const a = client(srv.port, "A"); await until(() => a.id);
  a.ws.send(JSON.stringify({ t: "join", name: "Again" })); await new Promise(r => setTimeout(r, 50)); assert.equal(srv.sim.players.size, 1); a.ws.close(); await srv.close();
});

test("flooding is cut off by the rate limit and oversize frames are rejected", async () => {
  const srv = await createServer({ port: 0, autoTick: false, minPlayers: 1 }); const a = client(srv.port, "A"); await until(() => a.id);
  for (let i = 0; i < 400; i++) a.ws.send(JSON.stringify({ t: "in", u: 1 })); await until(() => a.closed !== null); assert.equal(a.closed, 1008);
  const b = client(srv.port, "B"); await until(() => b.id); b.ws.send("x".repeat(2000)); await until(() => b.closed !== null); await srv.close();
});

test("health endpoint and unknown paths", async () => {
  const srv = await createServer({ port: 0, autoTick: false }); const h = await (await fetch(`http://127.0.0.1:${srv.port}/health`)).json(); assert.equal(h.ok, true);
  assert.equal((await fetch(`http://127.0.0.1:${srv.port}/etc/passwd`)).status, 404); assert.equal((await fetch(`http://127.0.0.1:${srv.port}/../server.js`)).status, 404); await srv.close();
});

test("the room reports a full house", async () => {
  const srv = await createServer({ port: 0, autoTick: false, minPlayers: 0 }); const cs = []; for (let i = 0; i < 16; i++) { cs.push(client(srv.port, "P" + i)); }
  await until(() => cs.every(c => c.id)); const x = client(srv.port, "Extra"); await until(() => x.closed !== null); assert.equal(x.closed, 1013); cs.forEach(c => c.ws.close()); await srv.close();
});
