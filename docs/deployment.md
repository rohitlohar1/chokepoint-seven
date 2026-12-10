# Deploy with Vercel and Supabase

Use two Vercel projects from this repository: the Vite frontend at the repository root and the Go API with Root Directory `server`. Supabase supplies Postgres, anonymous Auth, Realtime and scheduled deadline processing. The existing backend URL can stay `https://chokepoint-seven-server.vercel.app`; its deployment must be rebuilt from the updated code.

## 1. Configure Supabase

Create a Supabase project near the API region. `server/vercel.json` selects Mumbai (`bom1`). In the Supabase dashboard:

1. Enable **Authentication → Sign In / Providers → Anonymous Sign-Ins**. Guests receive a persistent identity without registering an account.
2. Enable the **pg_cron** and **pg_net** database extensions.
3. Copy the Project URL and a publishable key (or legacy `anon` key) for the frontend. Copy the legacy **service_role JWT** for the Go backend. Keep the service-role key out of frontend variables and browser code.
4. Generate a scheduler secret locally with `openssl rand -hex 32`. Store it in the backend as `RELAY_CRON_SECRET` and in Supabase Vault under `relay_cron_secret`. Store the backend base URL in Vault under `relay_api_url`.

You can create the Vault entries in Supabase SQL Editor:

```sql
select vault.create_secret('https://chokepoint-seven-server.vercel.app', 'relay_api_url');
select vault.create_secret('REPLACE_WITH_THE_SAME_RANDOM_CRON_SECRET', 'relay_cron_secret');
```

Run [the migration](../supabase/migrations/20261209150751_chokepoint_relay.sql) once in SQL Editor, or apply it through your existing Supabase migration workflow. It creates private room state, membership, safe revision notifications, shared rate limits and two Cron jobs. The deadline job starts paused until the backend is ready. Do not rerun an already applied migration. To rotate an existing Vault secret, update its entry rather than creating another with the same name.

Only `relay_updates` belongs in the Realtime publication. It contains room codes and revision numbers, with access limited to room members. Keep `relay_rooms` and `relay_rules` private. The former contains pending orders and seat credentials; the latter stores the immutable content pack separately to avoid reading it on every heartbeat. Authenticated browsers cannot read or write the canonical state directly. The Go API verifies each user's Auth access token before accepting commands.

For public launches, enable Cloudflare Turnstile in Supabase Auth's CAPTCHA settings and set `VITE_TURNSTILE_SITE_KEY` in the frontend. The client displays verification for a new anonymous session; existing sessions are reused. Configure the site key for your frontend domains. See [Supabase anonymous Auth](https://supabase.com/docs/guides/auth/auth-anonymous) and [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes).

## 2. Update the backend Vercel project

Keep the existing backend project and hostname. Set Root Directory to `server` and use its committed `vercel.json` with the Go framework preset. Set the project's Function Max Duration to 30 seconds in Settings → Functions. Do not add a `functions.main.go` override: this app uses the Go server preset, and that pattern is rejected as an unmatched `/api` function. Add these environment variables to Production, and Preview if needed:

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | `https://YOUR_PROJECT.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | The legacy service-role JWT from Supabase |
| `ALLOWED_ORIGINS` | Exact frontend HTTPS origin, without a path or trailing slash |
| `RELAY_CRON_SECRET` | The same random secret stored in Vault |

Comma-separate additional trusted frontend origins. Wildcards are not accepted. Redeploy the backend after pushing. `/health` should return HTTP 200 with `storage: supabase`. A 503 indicates a configuration, migration or database connectivity problem. The API has no `/ws` endpoint; browser sockets connect to Supabase Realtime.

The Go API uses the `PORT` supplied by Vercel. It has no filesystem persistence or background timer. Each command reloads current room state, commits with an expected revision, and retries concurrent conflicts. API configuration follows [Vercel's Go runtime](https://vercel.com/docs/functions/runtimes/go).

## 3. Configure the frontend Vercel project

Keep the Vite frontend at the repository root. Set these public build-time variables, then redeploy:

| Variable | Value |
| --- | --- |
| `VITE_RELAY_URL` | `https://chokepoint-seven-server.vercel.app` |
| `VITE_SUPABASE_URL` | The same Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Publishable key or legacy anon key, never service_role |
| `VITE_TURNSTILE_SITE_KEY` | Your public Turnstile site key, when CAPTCHA is enabled |

The relay URL is an HTTPS base URL. Frontend and backend must use the same Supabase project. Solo and shared-device play do not require these values; entering an online room does.

## 4. Verify the complete deployment

After the redeployed backend passes `/health`, enable the deadline job in SQL Editor:

```sql
select cron.alter_job(
 (select jobid from cron.job where jobname='chokepoint-deadlines'),
 active := true
);
```


- In separate browser profiles, join one room as different nations, start it and submit a turn. A room allows one seat per Supabase identity.
- Confirm each player sees the committed result once. Reload both browsers and verify replay and saved seat recovery.
- Rejoin the same seat in another tab. The older tab should stop controlling it on its next command or heartbeat.
- Start a two-minute room, close the browsers, and verify that **chokepoint-deadlines** runs in Supabase Cron. Check the HTTP result in `net._http_response`, then reopen the game and verify that missing turns were recorded.
- Test rejected origins, invalid credentials and duplicate submissions. Check that a member cannot read another room's notification row or any canonical state through the public API.

Cron calls the authenticated backend `/internal/sweep` every minute using Vault secrets. Each call processes up to 16 due rooms; a backlog may need multiple calls. The API also catches up deadlines before processing a room command. Cutoffs use the saved timestamps, so orders arriving after a deadline are rejected even if Cron delivery is delayed. [Supabase scheduling](https://supabase.com/docs/guides/functions/schedule-functions)

Vercel deployment protection must allow the scheduled endpoint. If protection is enabled, configure an appropriate automation bypass in the Cron request; otherwise Supabase will receive the protection page instead of reaching the API. Monitor failed Cron deliveries and avoid overlapping Preview jobs against the production database.

## Limits and recovery

The API enforces shared limits in Postgres: 120 requests/minute/IP, 120 commands/minute/user, 6 new rooms/hour/IP, 6,000 requests/minute globally and 128 rooms. IPv6 addresses share a /64 budget. Only Vercel deployments trust its overwritten client-IP header. These controls complement the Vercel firewall; they cannot guarantee protection against every DDoS attack or prevent all quota consumption.

Pending orders and credentials stay private. Realtime only signals a change; the browser fetches missing history from the authenticated API. A heartbeat every 25 seconds refreshes presence and recovers missed notifications without downloading the rules pack again. Accepted commands survive function restarts. Rooms expire after 72 hours without a saved change; cleanup runs every ten minutes. Auth identities are retained; the scheduled game cleanup does not delete users.

Player names and room chat use the same private room storage; no additional database migration is needed. Names must be unique within a room and contain 2–24 characters. The API derives message authors from verified seats, retains the latest 60 chat/activity messages, and sends chat deltas rather than downloading the whole chat on each heartbeat. Each player may send up to 12 messages per minute, at least one second apart, with 280 characters per message. Leaving explicitly or closing a page sends a best-effort departure notice; lost connections are noticed when the 75-second presence lease expires and another player refreshes. Deploy both frontend and backend changes for these features.

Supabase Free currently includes a 500 MB database, 200 concurrent Realtime connections, 2 million Realtime messages/month and 5 GB egress. It pauses inactive projects after one week and does not include automatic backups. Review [current allowances](https://supabase.com/pricing), set usage alerts, and export important data securely before public launch. Database exports contain private room credentials. This configuration is intended for an initial launch; measure usage and latency before expanding.
