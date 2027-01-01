# Pixel Arena

A fast top-down multiplayer arena shooter that runs in the browser. One authoritative Node.js server, as many friends as you like (up to 16), and bots that fill empty slots so you can always play. First to **15 kills** wins, then a new match starts.

![screenshot](screenshot.png)

## Play

```bash
npm install
npm start            # http://localhost:3000
```

Open the address in a browser. Friends on the same network can open `http://<your-ip>:3000`. Set `PORT` and `MIN_PLAYERS` (default 4, humans plus bots) as environment variables if you like.

**Controls:** WASD or arrow keys move, mouse aims, click fires, `Tab` shows the scoreboard. Green crates heal 40 HP; orange (shotgun) and blue (rifle) crates give a weapon with limited ammo, after which you fall back to the pistol. Crates come back after 15 seconds.

## How it works

- `sim.js` is the whole game: movement, walls, bullets, weapons, pickups, respawns, match flow and the bot brain. It is pure and deterministic for a seed, so the tests can run it directly.
- `server.js` serves the page and runs the room over WebSockets at 30 ticks per second. Clients only send their keys and aim; the server decides positions, hits and kills, so a modified client cannot teleport or give itself health.
- `client.js` draws the game, interpolates snapshots (about 100 ms behind) and shows the HUD, kill feed, scoreboard and minimap.
- Protection built in: messages are size-limited (512 bytes) and rate-limited (90 per second, then disconnect), malformed messages are ignored, names are cleaned, and the room is capped at 16 humans.

## Tests

`npm test` runs 20 tests: collisions and wall blocking, normalised diagonal speed, damage and kill counting, fire rate, pickups and ammo, match end and reset, determinism, bots killing a target, and a live server with real WebSocket clients (join, bots filling and leaving, authoritative movement, garbage input, flooding, oversize frames, full room, health endpoint).

The browser client was checked by running a real headless Chromium against the server (`node shot.js`, which needs Playwright; it produced the screenshot above). There is no automated UI test.

## Known limits (v0.1)

- One room only, no lobby, no accounts; anyone who can reach the server can join.
- No client-side prediction: your own movement is shown after a round trip to the server. It feels fine on a local network and will feel laggy on a slow connection.
- Bots are simple (they chase, strafe and shoot with a little aim error); they are not a benchmark of skill.
- Pickup positions are hard-coded in the client and must match `sim.js`; the server does not send the map yet.
- Only tested with up to 16 scripted clients on one machine, not load-tested, and not deployed anywhere.
- Keyboard and mouse only; no sound.

## Who does what

- **Dhanush Padayana Jayant:** server, simulation, bots, tests.
- **Yogith G:** the 3D/WebGL renderer, effects, sound, maps and game modes (see `ROADMAP.md`).

MIT licence.
