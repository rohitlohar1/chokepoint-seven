# CHOKEPOINT

A browser strategy game with a shared deterministic JavaScript engine. The shipped UI and automated tests import `src/game/engine.js`; there is no second simulation implementation. The previous incomplete React/TypeScript application has been retired.

## Run and verify

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
cd server
go test -race ./...
go vet ./...
go run . -addr 127.0.0.1:8080 -data ./relay-data
```

Vite proxies `/ws` to `127.0.0.1:8080` during development. The relay uses Go 1.23 or newer. `server/go.sum` pins its WebSocket dependency. No frontend runtime dependencies are required.

## Play modes

- **Solo:** one chair and eleven AI opponents.
- **Hotseat:** select 2–4 nations, appoint the shared starting cabinet, and pass the device at each private handoff. Orders resolve after every chair submits. Autosaves capture completed turns; unfinished local submissions must be entered again after reloading.
- **Relay:** choose different nations and the same room code. The first player is host; start only after all 2–4 players connect. The roster is then frozen. The room host's seed, difficulty, timer, and rules apply to everyone. Share the copied room link to invite players. Use **Rejoin last relay room** after a reload. Each nation's opaque reconnect credential is stored locally; clearing browser storage loses that credential.

A timed-out relay seat is played by the AI for that turn. Summit votes at turns 5 and 10 use the same lock-and-resolve flow; missing votes abstain. Reconnects rebuild from the server's persisted command log, never from another player's snapshot. A thin relay validates identities, phases, targets, and order schemas; clients simulate gameplay. This is suitable for casual deterministic matches, not a server-authoritative anti-cheat system for competitive prizes.

## Simulation and AI

Seeds reproduce initial resource variation, weighted crisis selection, follow-ups, event effects, AI choices, market shifts, weather, and cable outcomes. The content pack contains 46 crises (40 standalone and six follow-ups), 16 events, eight cable twists, and 24 ministers across all six routes. New games default to a fresh seed; enter a known seed to replay it. The AI scores legal order pairs against funds, stability, military strength, home-route disruption, charter penalties, grudges, alliances, leading opponents, and the previous turn's moves. It samples near-best choices with less noise on Hardcore and more on Chaos, without reading pending human orders. Order costs are charged once and unfunded orders are not executed. Weather reduces the reported strait's trade before income settlement.

## Saves and custom rules

Version 13 saves include rules and a full-state corruption checksum. JSON and gzip files are detected by content. Compressed and decompressed saves are capped at 2 MB and validated before changing the active campaign. Imported presentation fields are reconstructed from trusted definitions; unsafe text, malformed IDs, invalid stats, and incompatible versions are rejected. Browser storage failures display an export warning. The save envelope remains version 13; the simulation is now version 14.0.0. Saves and relay rooms from simulation 13.1.0 or older are rejected because their turn behavior differs. Start a new campaign after upgrading both frontend and relay.

The canonical content lives in [`public/chokepoint-data.json`](public/chokepoint-data.json). It is bundled as a fallback and fetched at startup; the lobby also accepts a custom rules file. Crises, weighted events, conditions, cooldowns, follow-ups, minister abilities, synergies, AI settings, and delayed consequences are validated and used by the engine. See [`docs/rules.md`](docs/rules.md) for the authoring schema. Saves and relay rooms freeze the complete rules snapshot. Changes to the public file apply to new campaigns; compatible frozen games retain their own content. Changing bundled defaults requires a rebuild; the deployed JSON may also be edited independently within the same simulation version.

## Production hosting

Serve `dist/` as static files over HTTPS. Do not expose the Vite development or preview server to production traffic. Forward `/ws` to the Go relay with WebSocket upgrades enabled, or set `VITE_RELAY_URL=wss://your-relay.example/ws` **before building**.

Run one relay instance per journal directory. Mount a persistent writable volume and set:

```sh
ALLOWED_ORIGINS=https://your-game.example
RELAY_DATA_DIR=/var/lib/chokepoint
PORT=8080
```

The journal directory contains reconnect credentials; keep it private and back it up. Journals are written atomically with owner-only file permissions. Empty/disconnected rooms expire after 72 hours without a recorded change. Horizontal scaling needs a shared coordination service and is not supported by the local journal implementation.

The relay enforces origin checks, 192 KB frames, 2 KB orders, 20 messages per second per socket, 4 seats per room, 128 rooms, 256 sockets, bounded send queues, heartbeat/read deadlines, strict turn phases, and immutable locked submissions. Restrict network access to the relay behind your HTTPS reverse proxy. Monitor `/health`, disk space, logs, and persistent volume availability. Verify your actual reverse proxy, TLS, backups, and deployment limits before public rollout; local tests cannot validate those settings.
