# Three.js RTS authoritative rooms

Requires Node.js 20.11 or newer. Run these commands from `web-art-lab`:

```sh
npm run build
npm run server
```

Open `http://127.0.0.1:5182`, create a room, share the eight-character room code, let every player prepare, and let the host start. A room accepts 2–32 players including optional AI slots. Each player has a separate economy and a 60-unit cap including paid production reservations. The default server only binds the loopback interface.

For an explicitly enabled local-network game:

```sh
npm run server:lan
```

Use the host computer's LAN IP on port 5182. This provides an ordinary LAN server; it does not provide a public relay, matchmaking, or NAT traversal. The server keeps running on the host computer for the duration of the game. Port can be changed with `npm run server -- --port 5183`.

For Vite development, proxy `/api/rts` to `http://127.0.0.1:5182`. Requests otherwise use the current page origin.

The server runs a fixed 20 Hz simulation. Clients send commands and receive validated acknowledgments with sequence and simulation tick. Room snapshots are polled every 200 ms and contain the requesting player's private state plus visible enemies. The client does not advance the authoritative simulation. Duplicate acknowledged sequence numbers are returned without repeating purchases or orders. Ownership, technology, funds, production family, population reservations and room authority are validated on the server. Individual client command rates are limited.

A browser session stores its room ID and random seat token under `wanxiang.rts.session`. A disconnected seat remains reserved for two minutes; reconnecting with the same token restores its player team, pending jobs, economy and current state. An expired seat is eliminated from a running match. Explicitly leaving eliminates that player immediately. Losing the core HQ eliminates that player's army; forward command posts cannot prevent elimination.

Offline saves use `serializeBattle` / `deserializeBattle` in `src/rts/serialization.js`. Version 1 preserves all authoritative enumerable state, including construction, queues, refits and prepaid refits, modules, statuses, cargo, projectiles, pending salvos, fire patches, fog, resources and pause state. Sets and typed arrays round-trip; projectile profiles and source snapshots are frozen on load. Spatial indices are rebuilt. Room state exists in server memory: restarting the server ends its rooms.

Validation:

```sh
npm run test:network
npm run stress:32
```

The network suite opens real loopback connections for 32 clients. A restricted sandbox may require permission to bind loopback. The stress script measures simulation and serialization for 1,920 army units plus 32 HQs; it explicitly does not measure browser rendering or claim 60 FPS.
