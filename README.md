# Chokepoint

A browser strategy game about twelve competing nations and six shipping routes. Play a 15-turn campaign alone, share one device with 2–4 players, or join an online room.

## Development

Requires Node 22+, pnpm and Go 1.26. The Go toolchain is pinned in `server/go.mod`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Solo and shared-device games work without backend credentials. For online play, follow [deployment.md](docs/deployment.md) to create the Supabase schema and configure both Vercel projects. The frontend uses HTTPS commands to the Go API and Supabase Realtime for room notifications. Postgres stores the canonical room history, private orders and shared rate limits.

To run the API locally, export the variables in `server/.env.example`, allow `http://localhost:5173` in `ALLOWED_ORIGINS`, then run `go run .` from `server`. Put the frontend variables in `.env.local`, using `VITE_RELAY_URL=http://localhost:8080`. Environment files are templates; Go does not load them automatically.

## Checks

```sh
pnpm verify
pnpm check:server
```

Tests cover deterministic simulation, browser saves, reconnect recovery, concurrent API instances, and PostgreSQL transactions and access policies. SQL tests use an embedded PostgreSQL runtime; hosted Realtime, Auth and scheduled HTTP delivery still need the deployment checks.

## Deployment and game data

- [Deploy with Vercel and Supabase](docs/deployment.md): configuration, database migration, scheduled deadlines and launch checks.
- [Edit game rules](docs/rules.md): `public/chokepoint-data.json` is the active content pack. Rooms and saves retain their initial rules.
- [Three-phase feature roadmap](docs/roadmap.md): proposed additions inspired by Civilization V: Brave New World.

Choose **Host a room**, set up your nation and cabinet, then copy the invite from the lobby. Friends can follow the link or choose **Join a room** and enter the code to preview the settings and occupied nations. Once all 2–4 players are connected and have marked themselves ready, the host can start. Rooms created before the ready check keep their original start rules. Use separate browser profiles for different players. Rejoin from the same browser to recover your saved seat. Timed-out players receive AI orders for that turn.

Local games autosave after completed turns and support save import/export. Clearing browser storage removes local saves and online reconnect credentials, including the anonymous Supabase session. The server validates submissions and saves history; browsers run the shared simulation. This supports casual multiplayer. Competitive anti-cheat and truly secret intelligence require additional server authority.

See the [multiplayer release guide](docs/multiplayer-release.md) for reservations, deadlines, recovery, passage settlement and compatibility.
