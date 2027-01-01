/* Pixel Arena client: connects, sends inputs, interpolates snapshots and draws. The server decides everything that matters. */
"use strict";
(function () {
  const W = 1600, H = 1000, R = 16;
  const WALLS = [[300, 200, 40, 240], [300, 560, 40, 240], [1260, 200, 40, 240], [1260, 560, 40, 240], [700, 120, 200, 40], [700, 840, 200, 40], [740, 470, 120, 60], [520, 440, 40, 120], [1040, 440, 40, 120]];
  const cv = document.getElementById("c"), ctx = cv.getContext("2d"), $ = id => document.getElementById(id);
  const WCOL = { pistol: "#c9d1d9", shotgun: "#f0883e", rifle: "#58a6ff", health: "#3fb950" };
  let ws, me = null, snaps = [], latest = null, keys = {}, mouse = { x: 0, y: 0, down: false }, cam = { x: W / 2, y: H / 2 }, tab = false, feed = [], parts = [], shake = 0, lastSent = "", lastSendT = 0, prevHp = 100;
  const nameBox = $("name"); nameBox.value = localStorage.getItem("pa_name") || "";
  function resize() { const d = devicePixelRatio || 1; cv.width = innerWidth * d; cv.height = innerHeight * d; }
  addEventListener("resize", resize); resize();

  function connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws"; ws = new WebSocket(`${proto}://${location.host}`);
    ws.onopen = () => ws.send(JSON.stringify({ t: "join", name: nameBox.value }));
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === "welcome") { me = m.id; $("menu").style.display = "none"; } else if (m.t === "snap") onSnap(m); };
    ws.onclose = () => { $("menu").style.display = "flex"; $("err").textContent = "Disconnected. Press Play to rejoin."; me = null; snaps = []; };
  }
  $("play").onclick = () => { try { localStorage.setItem("pa_name", nameBox.value); } catch {} $("err").textContent = ""; connect(); };
  nameBox.addEventListener("keydown", e => { if (e.key === "Enter") $("play").click(); });

  function onSnap(s) {
    s.rt = performance.now(); snaps.push(s); if (snaps.length > 20) snaps.shift(); latest = s;
    for (const ev of s.events) {
      if (ev.k === "kill") { feed.push({ t: performance.now(), text: `${ev.kn} > ${ev.vn}`, mine: ev.killer === me || ev.victim === me }); const v = latest && latest.players.find(p => p.id === ev.victim); if (v) for (let i = 0; i < 14; i++) parts.push(part(v.x, v.y, "#f85149")); }
      if (ev.k === "hit") for (let i = 0; i < 5; i++) parts.push(part(ev.x, ev.y, "#f0883e"));
      if (ev.k === "wall") for (let i = 0; i < 3; i++) parts.push(part(ev.x, ev.y, "#8b949e"));
    }
    const mp = s.players.find(p => p.id === me); if (mp) { if (mp.hp < prevHp && mp.al) shake = Math.min(12, (prevHp - mp.hp) / 3); prevHp = mp.hp; }
  }
  const part = (x, y, c) => ({ x, y, vx: (Math.random() - .5) * 260, vy: (Math.random() - .5) * 260, life: .35 + Math.random() * .3, c });

  addEventListener("keydown", e => { keys[e.code] = true; if (e.code === "Tab") { tab = true; e.preventDefault(); } });
  addEventListener("keyup", e => { keys[e.code] = false; if (e.code === "Tab") tab = false; });
  cv.addEventListener("mousemove", e => { mouse.x = e.clientX; mouse.y = e.clientY; }); cv.addEventListener("mousedown", () => mouse.down = true); addEventListener("mouseup", () => mouse.down = false);
  cv.addEventListener("contextmenu", e => e.preventDefault());

  const scale = () => Math.max(0.5, Math.min(innerWidth / 1100, innerHeight / 700));
  function sendInput(now, p) {
    if (!ws || ws.readyState !== 1 || me === null) return;
    const sc = scale(), a = p ? Math.atan2(mouse.y - innerHeight / 2, mouse.x - innerWidth / 2) : 0;
    const m = { t: "in", u: +!!(keys.KeyW || keys.ArrowUp), d: +!!(keys.KeyS || keys.ArrowDown), l: +!!(keys.KeyA || keys.ArrowLeft), r: +!!(keys.KeyD || keys.ArrowRight), a: Math.round(a * 100) / 100, f: +mouse.down };
    const k = JSON.stringify(m); if (k !== lastSent || now - lastSendT > 200) { if (now - lastSendT > 33) { ws.send(k); lastSent = k; lastSendT = now; } }
  }
  function interp(now) {
    if (snaps.length < 2) return latest; const t = now - 100; let a = snaps[0], b = snaps[snaps.length - 1];
    for (let i = snaps.length - 1; i > 0; i--) if (snaps[i - 1].rt <= t) { a = snaps[i - 1]; b = snaps[i]; break; }
    const f = b.rt === a.rt ? 1 : Math.max(0, Math.min(1.2, (t - a.rt) / (b.rt - a.rt))), pm = new Map(a.players.map(p => [p.id, p]));
    return Object.assign({}, b, { players: b.players.map(p => { const q = pm.get(p.id); if (!q || !q.al || !p.al) return p; return Object.assign({}, p, { x: q.x + (p.x - q.x) * f, y: q.y + (p.y - q.y) * f }); }) });
  }
  function draw(now, dt) {
    const d = devicePixelRatio || 1, sc = scale(); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = "#0d1117"; ctx.fillRect(0, 0, innerWidth, innerHeight);
    const s = interp(now); if (!s) return;
    const mp = s.players.find(p => p.id === me); if (mp && mp.al) { cam.x += (mp.x - cam.x) * Math.min(1, dt * 12); cam.y += (mp.y - cam.y) * Math.min(1, dt * 12); }
    sendInput(now, mp);
    ctx.save(); ctx.translate(innerWidth / 2, innerHeight / 2); ctx.scale(sc, sc); if (shake > 0.2) { ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake); shake *= 0.85; } ctx.translate(-cam.x, -cam.y);
    ctx.fillStyle = "#010409"; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = "#161b22"; ctx.lineWidth = 1; for (let x = 0; x <= W; x += 50) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y <= H; y += 50) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = "#58a6ff"; ctx.lineWidth = 3; ctx.strokeRect(0, 0, W, H);
    for (const w of WALLS) { ctx.fillStyle = "#30363d"; ctx.fillRect(w[0], w[1], w[2], w[3]); ctx.strokeStyle = "#6e7681"; ctx.lineWidth = 2; ctx.strokeRect(w[0], w[1], w[2], w[3]); }
    const PK = [["health", 800, 380], ["health", 800, 620], ["shotgun", 500, 250], ["shotgun", 1100, 750], ["rifle", 1100, 250], ["rifle", 500, 750]];
    for (const k of s.pickups) { const [, kind, on] = k, pos = PK[k[0]]; if (!on) continue; ctx.fillStyle = WCOL[kind]; ctx.globalAlpha = .25 + .15 * Math.sin(now / 300); ctx.beginPath(); ctx.arc(pos[1], pos[2], 22, 0, 7); ctx.fill(); ctx.globalAlpha = 1; ctx.fillRect(pos[1] - 9, pos[2] - 9, 18, 18); ctx.fillStyle = "#010409"; ctx.font = "bold 12px system-ui"; ctx.fillText(kind === "health" ? "+" : kind[0].toUpperCase(), pos[1] - 4, pos[2] + 4); }
    ctx.fillStyle = "#ffd866"; for (const b of s.bullets) { ctx.beginPath(); ctx.arc(b[1], b[2], 3, 0, 7); ctx.fill(); }
    for (const p of s.players) {
      if (!p.al) continue; const mine = p.id === me, col = mine ? "#3fb950" : p.b ? "#a371f7" : "#58a6ff";
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.fill(); ctx.strokeStyle = "#010409"; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = WCOL[p.w]; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(p.a) * (R + 10), p.y + Math.sin(p.a) * (R + 10)); ctx.stroke();
      if (p.f) { ctx.fillStyle = "rgba(255,230,120,.9)"; ctx.beginPath(); ctx.arc(p.x + Math.cos(p.a) * (R + 14), p.y + Math.sin(p.a) * (R + 14), 6, 0, 7); ctx.fill(); }
      ctx.fillStyle = "#000"; ctx.fillRect(p.x - 18, p.y - 30, 36, 5); ctx.fillStyle = p.hp > 35 ? "#3fb950" : "#f85149"; ctx.fillRect(p.x - 18, p.y - 30, 36 * p.hp / 100, 5);
      ctx.fillStyle = "#e6edf3"; ctx.font = "12px system-ui"; ctx.textAlign = "center"; ctx.fillText(p.n, p.x, p.y - 36); ctx.textAlign = "left";
    }
    for (let i = parts.length - 1; i >= 0; i--) { const q = parts[i]; q.life -= dt; if (q.life <= 0) { parts.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; ctx.globalAlpha = Math.min(1, q.life * 3); ctx.fillStyle = q.c; ctx.fillRect(q.x - 2, q.y - 2, 4, 4); } ctx.globalAlpha = 1;
    ctx.restore();
    hud(s, mp, now);
  }
  function hud(s, mp, now) {
    ctx.font = "bold 16px system-ui"; ctx.fillStyle = "#e6edf3";
    if (mp) { ctx.fillText(`HP ${mp.hp}`, 16, innerHeight - 40); ctx.fillStyle = WCOL[mp.w]; ctx.fillText(`${mp.w.toUpperCase()} ${mp.am < 0 ? "" : mp.am}`, 16, innerHeight - 18); ctx.fillStyle = "#e6edf3"; ctx.fillText(`Kills ${mp.k}   Deaths ${mp.d}`, 16, 26); if (!mp.al) { ctx.font = "bold 28px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#f85149"; ctx.fillText(`Respawn in ${mp.rs}`, innerWidth / 2, innerHeight / 2); ctx.textAlign = "left"; } }
    ctx.font = "13px system-ui"; let y = 26; feed = feed.filter(f => now - f.t < 5000); for (const f of feed.slice(-6)) { ctx.fillStyle = f.mine ? "#ffd866" : "#8b949e"; ctx.textAlign = "right"; ctx.fillText(f.text, innerWidth - 16, y); y += 18; } ctx.textAlign = "left";
    const mw = 160, mh = mw * H / W, mx = innerWidth - mw - 12, my = innerHeight - mh - 12; ctx.fillStyle = "rgba(1,4,9,.7)"; ctx.fillRect(mx, my, mw, mh); ctx.strokeStyle = "#30363d"; ctx.strokeRect(mx, my, mw, mh);
    ctx.fillStyle = "#30363d"; for (const w of WALLS) ctx.fillRect(mx + w[0] / W * mw, my + w[1] / H * mh, w[2] / W * mw, w[3] / H * mh);
    for (const p of s.players) if (p.al) { ctx.fillStyle = p.id === me ? "#3fb950" : p.b ? "#a371f7" : "#58a6ff"; ctx.fillRect(mx + p.x / W * mw - 2, my + p.y / H * mh - 2, 4, 4); }
    if (s.match.s === "over") { const w = s.players.find(p => p.id === s.match.w); ctx.fillStyle = "rgba(1,4,9,.75)"; ctx.fillRect(0, 0, innerWidth, innerHeight); ctx.fillStyle = "#ffd866"; ctx.font = "bold 34px system-ui"; ctx.textAlign = "center"; ctx.fillText(`${w ? w.n : "?"} wins!`, innerWidth / 2, innerHeight / 2 - 10); ctx.font = "16px system-ui"; ctx.fillStyle = "#e6edf3"; ctx.fillText(`New match in ${s.match.t}`, innerWidth / 2, innerHeight / 2 + 20); ctx.textAlign = "left"; }
    if (tab || s.match.s === "over") { const rows = [...s.players].sort((a, b) => b.k - a.k || a.d - b.d), bw = 320, bx = innerWidth / 2 - bw / 2, by = 70; ctx.fillStyle = "rgba(1,4,9,.85)"; ctx.fillRect(bx, by, bw, 34 + rows.length * 22); ctx.fillStyle = "#8b949e"; ctx.font = "12px system-ui"; ctx.fillText("PLAYER", bx + 12, by + 20); ctx.fillText("K", bx + 230, by + 20); ctx.fillText("D", bx + 280, by + 20); rows.forEach((p, i) => { ctx.fillStyle = p.id === me ? "#3fb950" : "#e6edf3"; ctx.font = "14px system-ui"; ctx.fillText(p.n + (p.b ? " (bot)" : ""), bx + 12, by + 44 + i * 22); ctx.fillText(p.k, bx + 230, by + 44 + i * 22); ctx.fillText(p.d, bx + 280, by + 44 + i * 22); }); }
  }
  let last = performance.now(); (function loop(t) { const dt = Math.min(.1, (t - last) / 1000); last = t; draw(t, dt); requestAnimationFrame(loop); })(last);
  window.__pa = { state: () => ({ me, players: latest ? latest.players.length : 0 }) };
})();
