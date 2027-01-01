/* Pixel Arena simulation: pure, deterministic for a seed, no I/O. The server runs it; tests drive it directly. */
"use strict";
const W = 1600, H = 1000, R = 16, TICK = 1 / 30, SPEED = 230, MAX_HP = 100, RESPAWN_S = 3, KILL_LIMIT = 15, OVER_S = 8, PICKUP_RESPAWN_S = 15;
const WEAPONS = {
  pistol: { dmg: 18, rate: 0.30, pellets: 1, spread: 0.02, speed: 900, ammo: Infinity },
  shotgun: { dmg: 9, rate: 0.90, pellets: 8, spread: 0.22, speed: 800, ammo: 12 },
  rifle: { dmg: 12, rate: 0.11, pellets: 1, spread: 0.05, speed: 1000, ammo: 60 },
};
const WALLS = [[300, 200, 40, 240], [300, 560, 40, 240], [1260, 200, 40, 240], [1260, 560, 40, 240], [700, 120, 200, 40], [700, 840, 200, 40], [740, 470, 120, 60], [520, 440, 40, 120], [1040, 440, 40, 120]];
const SPAWNS = [[100, 100], [1500, 100], [100, 900], [1500, 900], [800, 300], [800, 700], [450, 500], [1150, 500]];
const PICKUPS = [["health", 800, 380], ["health", 800, 620], ["shotgun", 500, 250], ["shotgun", 1100, 750], ["rifle", 1100, 250], ["rifle", 500, 750]];

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* first t in [0,1] where the segment p0->p1 enters rect r, or null */
function segRect(x0, y0, x1, y1, r) {
  let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
  for (const [o, d, lo, hi] of [[x0, dx, r[0], r[0] + r[2]], [y0, dy, r[1], r[1] + r[3]]]) {
    if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) return null; continue; }
    let a = (lo - o) / d, b = (hi - o) / d; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return null;
  }
  return t0;
}
/* first t in [0,1] where the segment comes within radius rad of (cx,cy), or null */
function segCircle(x0, y0, x1, y1, cx, cy, rad) {
  const dx = x1 - x0, dy = y1 - y0, fx = x0 - cx, fy = y0 - cy, a = dx * dx + dy * dy;
  if (a < 1e-12) return fx * fx + fy * fy <= rad * rad ? 0 : null;
  const b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - rad * rad;
  if (c <= 0) return 0;
  const disc = b * b - 4 * a * c; if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a); return t >= 0 && t <= 1 ? t : null;
}
function losClear(x0, y0, x1, y1) { return !WALLS.some(w => segRect(x0, y0, x1, y1, w) !== null); }
function pushOut(p) {
  for (let it = 0; it < 3; it++) for (const w of WALLS) {
    const cx = Math.max(w[0], Math.min(p.x, w[0] + w[2])), cy = Math.max(w[1], Math.min(p.y, w[1] + w[3])), dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
    if (d < R) {
      if (d > 1e-9) { p.x = cx + dx / d * R; p.y = cy + dy / d * R; }
      else { const l = p.x - w[0], r = w[0] + w[2] - p.x, t = p.y - w[1], b = w[1] + w[3] - p.y, m = Math.min(l, r, t, b); if (m === l) p.x = w[0] - R; else if (m === r) p.x = w[0] + w[2] + R; else if (m === t) p.y = w[1] - R; else p.y = w[1] + w[3] + R; }
    }
  }
  p.x = Math.max(R, Math.min(W - R, p.x)); p.y = Math.max(R, Math.min(H - R, p.y));
}

class Sim {
  constructor(seed = 1) { this.rng = mulberry32(seed); this.tick = 0; this.nextId = 1; this.nextBullet = 1; this.players = new Map(); this.bullets = []; this.events = [];
    this.pickups = PICKUPS.map((p, i) => ({ id: i, kind: p[0], x: p[1], y: p[2], on: true, timer: 0 })); this.match = { state: "play", timer: 0, winner: null }; }
  addPlayer(name, bot = false) {
    const p = { id: this.nextId++, name, bot, x: 0, y: 0, a: 0, hp: MAX_HP, w: "pistol", ammo: Infinity, cd: 0, alive: true, respawn: 0, kills: 0, deaths: 0, firing: false, input: { u: 0, d: 0, l: 0, r: 0, a: 0, f: 0 }, ai: null };
    this.players.set(p.id, p); this.spawn(p); return p;
  }
  removePlayer(id) { this.players.delete(id); }
  spawn(p) {
    let best = null, bd = -1;
    for (const [sx, sy] of SPAWNS) { let d = 1e9; for (const q of this.players.values()) if (q !== p && q.alive) d = Math.min(d, Math.hypot(q.x - sx, q.y - sy)); d += this.rng() * 50; if (d > bd) { bd = d; best = [sx, sy]; } }
    p.x = best[0]; p.y = best[1]; p.hp = MAX_HP; p.w = "pistol"; p.ammo = Infinity; p.cd = 0.4; p.alive = true; p.respawn = 0;
  }
  setInput(id, i) { const p = this.players.get(id); if (!p) return; const b = v => v ? 1 : 0; p.input = { u: b(i.u), d: b(i.d), l: b(i.l), r: b(i.r), a: Number.isFinite(i.a) ? ((i.a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : p.input.a, f: b(i.f) }; }
  step(dt = TICK) {
    this.tick++; this.events = [];
    if (this.match.state === "over") { this.match.timer -= dt; if (this.match.timer <= 0) this.resetMatch(); return; }
    for (const p of this.players.values()) this.stepPlayer(p, dt);
    this.stepBullets(dt);
    for (const k of this.pickups) { if (!k.on) { k.timer -= dt; if (k.timer <= 0) k.on = true; } }
    for (const p of this.players.values()) if (p.alive) for (const k of this.pickups) if (k.on && Math.hypot(p.x - k.x, p.y - k.y) < R + 14) {
      if (k.kind === "health") { if (p.hp >= MAX_HP) continue; p.hp = Math.min(MAX_HP, p.hp + 40); } else { p.w = k.kind; p.ammo = WEAPONS[k.kind].ammo; }
      k.on = false; k.timer = PICKUP_RESPAWN_S; this.events.push({ k: "pickup", id: p.id, kind: k.kind });
    }
    for (const p of this.players.values()) if (p.kills >= KILL_LIMIT) { this.match = { state: "over", timer: OVER_S, winner: p.id }; this.events.push({ k: "over", winner: p.id, name: p.name }); break; }
  }
  resetMatch() { this.match = { state: "play", timer: 0, winner: null }; this.bullets = []; for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; this.spawn(p); } for (const k of this.pickups) k.on = true; }
  stepPlayer(p, dt) {
    p.firing = false;
    if (!p.alive) { p.respawn -= dt; if (p.respawn <= 0) this.spawn(p); return; }
    const i = p.input; let dx = i.r - i.l, dy = i.d - i.u; const m = Math.hypot(dx, dy);
    if (m > 0) { p.x += dx / m * SPEED * dt; p.y += dy / m * SPEED * dt; pushOut(p); }
    p.a = i.a; p.cd -= dt;
    if (i.f && p.cd <= 0) {
      const wp = WEAPONS[p.w]; p.cd = wp.rate; p.firing = true;
      for (let n = 0; n < wp.pellets; n++) { const a = p.a + (this.rng() - 0.5) * 2 * wp.spread; this.bullets.push({ id: this.nextBullet++, owner: p.id, x: p.x + Math.cos(p.a) * (R + 2), y: p.y + Math.sin(p.a) * (R + 2), vx: Math.cos(a) * wp.speed, vy: Math.sin(a) * wp.speed, dmg: wp.dmg, life: 1.2, w: p.w }); }
      if (p.w !== "pistol") { p.ammo--; if (p.ammo <= 0) { p.w = "pistol"; p.ammo = Infinity; } }
    }
  }
  stepBullets(dt) {
    const keep = [];
    for (const b of this.bullets) {
      const x1 = b.x + b.vx * dt, y1 = b.y + b.vy * dt; let tw = null, tp = null, hitP = null;
      for (const w of WALLS) { const t = segRect(b.x, b.y, x1, y1, w); if (t !== null && (tw === null || t < tw)) tw = t; }
      if (x1 < 0 || x1 > W || y1 < 0 || y1 > H) { const t = Math.min(...[x1 < 0 ? b.x / (b.x - x1) : 9, x1 > W ? (W - b.x) / (x1 - b.x) : 9, y1 < 0 ? b.y / (b.y - y1) : 9, y1 > H ? (H - b.y) / (y1 - b.y) : 9]); if (tw === null || t < tw) tw = t; }
      for (const p of this.players.values()) { if (!p.alive || p.id === b.owner) continue; const t = segCircle(b.x, b.y, x1, y1, p.x, p.y, R); if (t !== null && (tp === null || t < tp)) { tp = t; hitP = p; } }
      if (hitP && (tw === null || tp <= tw)) {
        hitP.hp -= b.dmg; this.events.push({ k: "hit", x: Math.round(b.x + b.vx * dt * tp), y: Math.round(b.y + b.vy * dt * tp), id: hitP.id });
        if (hitP.hp <= 0) { hitP.alive = false; hitP.hp = 0; hitP.respawn = RESPAWN_S; hitP.deaths++; const killer = this.players.get(b.owner); if (killer) killer.kills++; this.events.push({ k: "kill", killer: b.owner, victim: hitP.id, weapon: b.w, kn: killer ? killer.name : "?", vn: hitP.name }); }
        continue;
      }
      if (tw !== null) { this.events.push({ k: "wall", x: Math.round(b.x + b.vx * dt * tw), y: Math.round(b.y + b.vy * dt * tw) }); continue; }
      b.x = x1; b.y = y1; b.life -= dt; if (b.life > 0) keep.push(b);
    }
    this.bullets = keep;
  }
  snapshot() {
    const r1 = v => Math.round(v * 10) / 10;
    return { t: "snap", tick: this.tick, players: [...this.players.values()].map(p => ({ id: p.id, n: p.name, x: r1(p.x), y: r1(p.y), a: Math.round(p.a * 100) / 100, hp: Math.round(p.hp), w: p.w, am: p.ammo === Infinity ? -1 : p.ammo, k: p.kills, d: p.deaths, al: p.alive ? 1 : 0, b: p.bot ? 1 : 0, f: p.firing ? 1 : 0, rs: p.alive ? 0 : Math.ceil(p.respawn) })),
      bullets: this.bullets.map(b => [b.id, r1(b.x), r1(b.y)]), pickups: this.pickups.map(k => [k.id, k.kind, k.on ? 1 : 0]), events: this.events, match: { s: this.match.state, t: Math.ceil(this.match.timer), w: this.match.winner, limit: KILL_LIMIT } };
  }
}

/* Simple bot brain. Sets p.input; thinks at ~7 Hz, reacts to walls and low health. */
function botThink(sim, p, dt) {
  if (!p.alive) return; const ai = p.ai || (p.ai = { t: 0, strafe: 1, st: 0, wx: p.x, wy: p.y, lx: p.x, ly: p.y, stuck: 0 });
  ai.t -= dt; ai.st -= dt; ai.stuck += dt;
  if (Math.hypot(p.x - ai.lx, p.y - ai.ly) > 20) { ai.lx = p.x; ai.ly = p.y; ai.stuck = 0; }
  if (ai.t > 0 && ai.stuck < 0.8) return; ai.t = 0.14;
  let tgt = null, td = 1e9;
  for (const q of sim.players.values()) { if (q === p || !q.alive) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < td && d < 800 && losClear(p.x, p.y, q.x, q.y)) { td = d; tgt = q; } }
  let mx = 0, my = 0, fire = 0, aim = p.input.a;
  if (p.hp < 35) { const h = sim.pickups.filter(k => k.kind === "health" && k.on).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]; if (h) { ai.wx = h.x; ai.wy = h.y; } }
  if (tgt) {
    const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x); aim = ang + (sim.rng() - 0.5) * 0.24;
    if (ai.st <= 0) { ai.strafe = sim.rng() < 0.5 ? -1 : 1; ai.st = 0.6 + sim.rng(); }
    const fwd = td > 330 ? 1 : td < 200 ? -0.6 : 0; mx = Math.cos(ang) * fwd - Math.sin(ang) * ai.strafe * 0.8; my = Math.sin(ang) * fwd + Math.cos(ang) * ai.strafe * 0.8;
    fire = td < 650 ? 1 : 0;
  } else {
    if (ai.stuck > 0.8 || Math.hypot(ai.wx - p.x, ai.wy - p.y) < 40) { const pick = sim.rng() < 0.3 ? sim.pickups[Math.floor(sim.rng() * sim.pickups.length)] : null; const s = pick ? [pick.x, pick.y] : SPAWNS[Math.floor(sim.rng() * SPAWNS.length)]; ai.wx = s[0]; ai.wy = s[1]; ai.stuck = 0; }
    const ang = Math.atan2(ai.wy - p.y, ai.wx - p.x); mx = Math.cos(ang); my = Math.sin(ang); aim = ang;
  }
  const th = 0.3; p.input = { u: my < -th ? 1 : 0, d: my > th ? 1 : 0, l: mx < -th ? 1 : 0, r: mx > th ? 1 : 0, a: ((aim % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), f: fire };
}

module.exports = { W, H, R, TICK, SPEED, MAX_HP, KILL_LIMIT, RESPAWN_S, WEAPONS, WALLS, SPAWNS, PICKUPS, Sim, botThink, segRect, segCircle, losClear, pushOut, mulberry32 };
