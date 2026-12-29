# Run OrbitChess locally (Ubuntu / Docker Compose)

This is a local guest-play sandbox, not a public deployment. The web and game
ports are published to loopback only. OrbitChess uses its own Compose project,
container image and database volume, so it does not touch DevOrbit Hiring or
Build. No real SMTP, OAuth, TURN, Stockfish or telemetry credentials are needed.

## Requirements

- Docker Engine with Compose v2; use `docker compose version` to verify.
- OpenSSL for setup and an internet connection for the initial image build.
- Enough disk for the inherited monorepo and large dependency cache (allow
  at least 12 GB free before starting). Ports 4200 and 3333 must be available.

## Start

From the repository root (after merging the local setup PR):

```bash
bash deploy/local/setup.sh
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml up --build -d
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml logs -f web movex
```

The generated file is ignored by Git and should not be shared. Do not copy
another application's environment variables. The first build can take several
minutes. Docker holds the new SQLite database in a separate named volume.

When the web service is ready, open <http://localhost:4200>. Open another
independent browser profile or incognito window for the other guest. Start
with the **Connect** (meetup) room, share its room invite link, and check that
both guests can join. Use private synthetic names and game data. Do not reuse
a URL containing the first guest's userId as the second guest.

The camera is intentionally disabled; account endpoints are blocked in local
guest mode. This first setup proves the local chess transport, not a complete
video calling implementation. Later work adds a local PeerJS signaling server,
synthetic media and a two-browser consent/teardown smoke test.

To verify the transport automatically once both services are running:

```bash
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml exec -T -e ORBITCHESS_SMOKE_WEB_URL=http://web:4200 movex node scripts/local-smoke.cjs
```

This checks the homepage, guest-only auth, two independent test clients joining one room, and synchronized moves. It is not a browser/camera test.

## Stop without deleting your database

```bash
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml down
```

Do not add `-v` unless you intentionally want to delete **OrbitChess's local**
database. Never run these commands with another project's compose file.

## Troubleshooting

Check both service logs and browser Console/Network. If a port is already in
use, do not stop an unrelated service. Change only the OrbitChess port
mapping and corresponding local URLs together. Never expose Movex directly
to the Internet; its current development server has no public authentication.
