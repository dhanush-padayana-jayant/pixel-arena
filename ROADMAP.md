# Roadmap

The contract between server and client is the snapshot format produced by `Sim.snapshot()` in `sim.js`. The client must never make gameplay decisions.

## A. Graphics, audio and feel (Yogith)
- [ ] First task: a 3D renderer (Three.js or an engine export) driven by the same snapshots: extruded walls, lit floor, characters with a visible weapon, bullet trails, muzzle flashes.
- [ ] Sound: shots per weapon, hits, pickups, kills, a low-health heartbeat, music.
- [ ] Juice: screen shake tuning, hit markers, damage direction indicator, death animation, spectator camera while dead.
- [ ] Touch controls with two virtual sticks for phones.
- [ ] Menu, settings (sensitivity, volume, colour-blind palette) and a proper end-of-match screen.

## B. Server, rules and ML (Dhanush)
- [ ] Send the map (walls, spawns, pickups) in the welcome message so maps can change without editing the client.
- [ ] Client-side prediction and reconciliation; measure input latency.
- [ ] Lobby with room codes, multiple rooms, and a deploy (for example on a free Render web service).
- [ ] More modes: team deathmatch, capture the flag, last-man-standing.
- [ ] Stronger bots: pathfinding around walls, grenade avoidance, and a bot trained with reinforcement learning.
- [ ] Load test with many scripted clients; report tick time and bandwidth.

## Shared
- [ ] Package layout and CI (the repo is flat because it was first published through the web uploader).
- [ ] Automated browser test that joins, moves and fires.
