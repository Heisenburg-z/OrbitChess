# One-click online chess (casual beta)

Public chess uses an **independent, lightweight** HTTP lobby on the Ubuntu host.
Visitors open https://chess.devorbit.co.za and click Play online. Two waiting
guests receive opposite colors in one room automatically; no account, invitation,
Tailscale configuration or pasted server address. The server, not the browser,
validates turns, legal moves, promotions, revisions, checkmate and draws.
This first release is untimed, anonymous, chess-only, and not rated. It cannot
receive chat, camera, microphone, private API messages, bot code or credentials
from another DevOrbit service. The existing private video pilot is unchanged.

## Start only the public lobby locally

Merge this PR and let Vercel deploy the frontend first. In the existing checkout:

```bash
cd ~/Documents/OrbitChess
git pull --ff-only
docker compose -f deploy/public/compose.yml up --build -d lobby
docker compose -f deploy/public/compose.yml ps
curl -fsS http://127.0.0.1:4290/v1/health
```

Expected `{"publicPlay":true,"version":1}`. This creates an isolated Compose
project `orbitchess-public`; it uses a pinned chess.js package and does not rebuild,
restart, or share databases with `orbitchess-local` or DevOrbit Hiring. The published
port is localhost only. The public site will still say the online server is offline
until the public HTTPS route is configured. Do not port-forward it.

## Connect the exact public API hostname (owner's one-time setup)

Use a **new** remotely managed Cloudflare Tunnel named e.g. `orbitchess-public`.
Do not edit, replace, restart or reuse the token of the tunnel serving DevOrbit.

1. In Cloudflare **Networking → Tunnels**, create the new tunnel and choose Docker.
   Copy only the new tunnel's token (keep it private).
2. In the repo, run `bash deploy/public/configure-tunnel.sh` and paste the token
   at the hidden terminal prompt. It writes a mode-600 ignored file; never paste
   it into ChatGPT/GitHub, Vercel or shell history.
3. Start the independent tunnel connector in the same new Compose network:
   ```bash
   docker compose --env-file deploy/public/.env.tunnel -f deploy/public/compose.yml -f deploy/public/compose.tunnel.yml up -d tunnel
   ```
4. In that NEW tunnel, add a published application route:
   - Public hostname: `chess-api.devorbit.co.za`
   - Service type: HTTP, URL: `lobby:4290` (Docker service DNS).
   - Additional HTTP settings: **HTTP Host Header** = `chess-api.devorbit.co.za`.
   - No path rewrites, no caching of API responses, and no changes to
     `chess.devorbit.co.za`, other DNS entries, DevOrbit containers, or private
     endpoints. Cloudflare's dashboard adds the required DNS record.
5. Verify header-aware health through the exact public origin:
   ```bash
   curl -fsS -H 'Origin: https://chess.devorbit.co.za' https://chess-api.devorbit.co.za/v1/health
   ```
   Expect the same JSON. A nonmatching Origin must return 403.
6. Temporarily test the public queue from two independent devices/networks
   **without Tailscale**, using only the public website. Confirm opposite
   colors, both moves, reload/resume, resignation, and the mobile board.
   Keep the pilot small while monitoring CPU/memory and Cloudflare traffic.
   The API has exact CORS, short-lived unguessable session capabilities,
   participant/turn checks, bounded room/session/queue capacity and per-IP/session
   throttles. Enable the zone's applicable DDoS/rate controls and check that
   preflights and API calls work. CORS alone is not authentication.

The Cloudflare connector and backend are separate from the legacy video stack.
The backend trusts `CF-Connecting-IP` only on the exact public Host, and must be
reachable externally **only** through that tunnel. Preserve visitor IP headers.
Any missing or malformed edge IP is refused. The public game server never exposes
Movex, local APIs, TURN, Docker, or files. The public frontend knows only
the exact public hostname, not the owner's private tailnet address.

Stop just the public connector if needed:
```bash
docker compose --env-file deploy/public/.env.tunnel -f deploy/public/compose.yml -f deploy/public/compose.tunnel.yml stop tunnel
```
The private video app remains untouched. No public games are persistent in beta:
server restarts discard in-memory rooms; inactive games expire; no ratings,
profiles or archived game histories are stored. Visitor IP addresses are held
transiently in memory for rate limiting, not written to app logs or a database.
Guest capabilities are shown only to their browser via session storage. Disconnect
grace is 90 seconds; the queue lease is 10 seconds. Casual beta is capacity limited.
No public video/chat until authenticated identity, report/block/skip, moderation,
age/consent protections and scoped public RTC relay are separately implemented.
No paid provider or new VPS required for this initial light service.

## Next mode: Bot Arena

Separate opt-in bot registration and bot-only stable protocol, with revocable
API keys, server-authoritative chess, documented move/time limits and recorded
games. Developers run their bots on their own infrastructure; do not execute
uploaded bot code on OrbitChess. No human queue engine assistance or camera
access. Add scoring/tournaments only after durable identities and replayable
results. Tracked separately in #20.

Sources: [Cloudflare published routes](https://developers.cloudflare.com/cloudflare-one/networks/routes/add-routes/),
[origin settings](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/),
[token-file](https://developers.cloudflare.com/tunnel/reference/run-parameters/).
