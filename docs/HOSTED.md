# Vercel frontend + local OrbitChess backend

The Vercel project is a static browser application sharing the actual OrbitChess
home, matchmaking, private-room, chessboard and video components. It is **not**
a Next.js server deployment: the inherited Next.js 14 server, in-memory queue,
SQLite, game socket and TURN service continue to run only on the Ubuntu host.
Do not copy server secrets or the private hostname into Vercel variables.

## Vercel project settings

Import this repository into its own project, not another DevOrbit deployment.

| Setting | Value |
| --- | --- |
| Root Directory | repository root (leave blank / `.`) |
| Framework Preset | Other |
| Install Command | `CYPRESS_INSTALL_BINARY=0 yarn install --frozen-lockfile --non-interactive` |
| Build Command | `yarn vercel-build` |
| Output Directory | `dist/orbitchess-frontend` |

The repository's `vercel.json` provides these defaults and rewrites only the
browser room routes. Override an inherited Next.js framework selection in the
Vercel project's Build and Deployment settings. The frontend has no Vercel
environment variables. The output contains static assets only; no account API,
queue API, local video API or WebSocket server is deployed to Vercel.

Verify the deployment's homepage and a direct room URL return the frontend;
unconfigured visitors see that public multiplayer is in preparation, not a
broken Connect button. Connect the exact `chess.devorbit.co.za` subdomain using
Vercel's supplied DNS record. Preserve all other DevOrbit DNS records.

## Actual play during the private backend pilot

The public site loads on any browser. Actual network play is currently limited
to authorized Tailscale testers while public-account and moderation work is
unfinished (#7, #8, #17). Keep existing Tailscale Serve access private. Do not
enable Funnel, a public tunnel or port-forwarding.

On the Ubuntu host, with the private phone origin and relay already configured:

```bash
git pull
bash deploy/local/configure-hosted-frontend.sh
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml -f deploy/local/compose.relay.yml up --build -d
```

The script opts in to the exact HTTPS frontend origin and leaves the local
auth/relay secrets unchanged. On each authorized device, connect Tailscale,
visit `https://chess.devorbit.co.za`, choose **Private tester access** and enter
the existing private HTTPS server address (from `tailscale serve status`).
Select **Use private server**. A visible connection check calls the existing
private matchmaking endpoint without joining any queue. The address is saved
only after the private API returns its expected validation response, and is held
in browser session storage, never sent to Vercel. If the check fails, the form
keeps the address and offers a direct link for diagnosing Tailscale and HTTPS. The
browser connects directly to the local HTTPS/Socket.IO gateway via Tailscale;
video uses the existing private TURN relay. If a browser asks for permission
to access the private network, allow it only for your own test.

Verify two independent devices Connect, legal moves sync, both players must
opt into video, media stops immediately on Leave, and the full mobile board
fits. Direct invite links require each tester's own backend configuration.
If one browser cannot connect, use the original Tailscale Serve local-app link
as the rollback while investigating. Vercel preview URLs deliberately cannot
reach the local backend; only the approved production origin can.

## Public gameplay launch

The static deployment is a public frontend, not public matchmaking. Do not
make the development API, game socket, or TURN relay publicly reachable.
First implement authenticated identity and membership, abuse throttles, block,
report, skip, moderation, eligible public relay credentials and network/privacy
controls (#7, #8, #17). Then configure a separately protected backend origin
and verify cross-network play. The local development Compose stack remains
isolated from DevOrbit Hiring and Build.
