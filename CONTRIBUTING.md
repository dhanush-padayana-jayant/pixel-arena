# Contributing

1. `npm install`, then `npm test` must pass before and after your change (Node 18+).
2. Pick a task from `ROADMAP.md` and open an issue first so we do not overlap.
3. Game rules live only in `sim.js`. Keep it free of I/O so tests and bots can run it headless. The server must stay authoritative: never trust client-sent positions or health.
4. Any new message field from the client needs validation in `sim.js` or `server.js` and a test in `server.test.js`.
5. Report results as they are, including bad ones; do not claim load or latency numbers you did not measure.
