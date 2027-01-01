const test = require("node:test"), assert = require("node:assert/strict");
const S = require("./sim.js");
const mk = () => { const s = new S.Sim(5); return s; };
const quiet = p => { p.input = { u: 0, d: 0, l: 0, r: 0, a: 0, f: 0 }; };

test("every spawn and pickup is outside all walls", () => {
  for (const [x, y] of S.SPAWNS) for (const w of S.WALLS) assert.ok(x < w[0] - S.R || x > w[0] + w[2] + S.R || y < w[1] - S.R || y > w[1] + w[3] + S.R, `spawn ${x},${y}`);
  for (const [, x, y] of S.PICKUPS) for (const w of S.WALLS) assert.ok(x < w[0] - 10 || x > w[0] + w[2] + 10 || y < w[1] - 10 || y > w[1] + w[3] + 10, `pickup ${x},${y}`);
});

test("movement speed is the same in every direction (diagonals are normalised)", () => {
  const s = mk(), p = s.addPlayer("a"); p.x = 800; p.y = 300; s.setInput(p.id, { r: 1, a: 0 }); s.step(); const straight = Math.hypot(p.x - 800, p.y - 300);
  p.x = 800; p.y = 300; s.setInput(p.id, { r: 1, d: 1, a: 0 }); s.step(); const diag = Math.hypot(p.x - 800, p.y - 300);
  assert.ok(Math.abs(straight - S.SPEED * S.TICK) < 1e-6 && Math.abs(diag - straight) < 1e-6);
});

test("players cannot walk through walls or out of the arena", () => {
  const s = mk(), p = s.addPlayer("a"); p.x = 200; p.y = 300; s.setInput(p.id, { r: 1, a: 0 });
  for (let i = 0; i < 60; i++) s.step(); assert.ok(p.x <= 300 - S.R + 1e-6, "stopped at the wall at x=300, got " + p.x);
  s.setInput(p.id, { l: 1, u: 1, a: 0 }); for (let i = 0; i < 300; i++) s.step(); assert.ok(p.x >= S.R && p.y >= S.R);
});

test("bullets stop at walls", () => {
  const s = mk(), a = s.addPlayer("a"), b = s.addPlayer("b"); a.x = 200; a.y = 300; b.x = 400; b.y = 300; quiet(b);
  s.setInput(a.id, { f: 1, a: 0 }); for (let i = 0; i < 20; i++) s.step(); assert.equal(b.hp, S.MAX_HP);
});

test("a bullet damages, a kill is counted once, and the victim respawns after the delay", () => {
  const s = mk(), a = s.addPlayer("a"), b = s.addPlayer("b"); a.x = 800; a.y = 200; b.x = 1000; b.y = 200; a.cd = 0; quiet(b);
  s.setInput(a.id, { f: 1, a: 0 }); let killEvents = 0; for (let i = 0; i < 90 && b.alive; i++) { s.step(); killEvents += s.events.filter(e => e.k === "kill").length; }
  assert.equal(b.alive, false); assert.equal(a.kills, 1); assert.equal(b.deaths, 1); assert.equal(killEvents, 1);
  s.setInput(a.id, { a: 0 }); for (let i = 0; i < S.RESPAWN_S * 30 + 3; i++) s.step(); assert.equal(b.alive, true); assert.equal(b.hp, S.MAX_HP);
});

test("fire rate is limited by the weapon cooldown", () => {
  const s = mk(), a = s.addPlayer("a"); a.x = 800; a.y = 200; a.cd = 0; s.setInput(a.id, { f: 1, a: Math.PI / 2 });
  for (let i = 0; i < 30; i++) s.step(); const shots = s.nextBullet - 1; assert.ok(shots >= 3 && shots <= 5, "pistol shots in 1 s: " + shots);
});

test("weapon pickups give ammo and it reverts to the pistol when empty; health is capped", () => {
  const s = mk(), a = s.addPlayer("a"); a.x = 500; a.y = 250; quiet(a); s.step(); assert.equal(a.w, "shotgun"); assert.equal(a.ammo, 12);
  a.cd = 0; s.setInput(a.id, { f: 1, a: Math.PI / 2 }); for (let i = 0; i < 30 * 13; i++) { a.cd = 0; s.step(); if (a.w === "pistol") break; } assert.equal(a.w, "pistol");
  a.x = 800; a.y = 380; a.hp = 90; quiet(a); s.step(); assert.equal(a.hp, 100);
  const k = s.pickups[0]; assert.equal(k.on, false); for (let i = 0; i < 30 * 16; i++) s.step(); assert.equal(k.on, true);
});

test("malformed input is sanitised", () => {
  const s = mk(), a = s.addPlayer("a"); s.setInput(a.id, { u: "yes", a: NaN }); assert.equal(a.input.u, 1); assert.ok(Number.isFinite(a.input.a));
  s.setInput(a.id, { a: 1e9 }); assert.ok(a.input.a >= 0 && a.input.a < 2 * Math.PI); s.setInput(999, { u: 1 });
});

test("reaching the kill limit ends the match, then a new one starts with scores reset", () => {
  const s = mk(), a = s.addPlayer("a"), b = s.addPlayer("b"); a.kills = S.KILL_LIMIT; s.step(); assert.equal(s.match.state, "over"); assert.equal(s.match.winner, a.id);
  for (let i = 0; i < 30 * 9; i++) s.step(); assert.equal(s.match.state, "play"); assert.equal(a.kills, 0); assert.equal(b.deaths, 0);
});

test("simulation is deterministic for a seed", () => {
  const run = () => { const s = new S.Sim(11); for (let i = 0; i < 3; i++) s.addPlayer("b" + i, true); for (let t = 0; t < 900; t++) { for (const p of s.players.values()) S.botThink(s, p, S.TICK); s.step(); } return JSON.stringify(s.snapshot()); };
  assert.equal(run(), run());
});

test("a bot in the open kills a stationary target", () => {
  const s = mk(), bot = s.addPlayer("bot", true), dummy = s.addPlayer("dummy"); bot.x = 800; bot.y = 200; dummy.x = 1100; dummy.y = 200; quiet(dummy);
  for (let t = 0; t < 30 * 40 && dummy.deaths === 0; t++) { S.botThink(s, bot, S.TICK); s.step(); } assert.ok(dummy.deaths >= 1 && bot.kills >= 1);
});

test("segment helpers", () => {
  assert.equal(S.segRect(0, 5, 20, 5, [5, 0, 5, 10]), 0.25); assert.equal(S.segRect(0, 50, 20, 50, [5, 0, 5, 10]), null);
  assert.ok(Math.abs(S.segCircle(0, 0, 10, 0, 5, 3, 4) - (5 - Math.sqrt(7)) / 10) < 1e-9); assert.equal(S.segCircle(0, 0, 10, 0, 5, 9, 4), null);
  assert.equal(S.losClear(200, 300, 400, 300), false); assert.equal(S.losClear(800, 200, 1000, 200), true);
});
