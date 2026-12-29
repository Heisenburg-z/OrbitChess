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
with **Private match**, share its room invite link, and check that
both guests can join. Use private synthetic names and game data. Do not reuse
a URL containing the first guest's userId as the second guest.

For automatic matchmaking, open both independent profiles on the homepage and
press **Connect** in each. The first waits, the second pairs with it, and both
automatically open a shared board. Use Cancel search or wait for the two-minute
timeout; the match sidebar provides Leave & find next opponent. A disconnected
waiting guest expires after 15 seconds. A room must exist and the first guest must have entered before the other
guest receives its link. A reload or restart may end a pending search; retry
from the homepage. The queue is in memory, intended only for one loopback web
process, with no public authentication or persistent session guarantee. It
does not yet resolve in-game abandonment or rejoin; do not expose it publicly.
The private invite path remains separate.

Test the queue logic without dependencies:

```bash
node --test scripts/matchmaking.test.cjs
```

The camera is intentionally disabled; account endpoints are blocked in local
guest mode. This first setup proves the local chess transport, not a complete
video calling implementation. Later work adds a local PeerJS signaling server,
synthetic media and a two-browser consent/teardown smoke test.

To verify the transport automatically once both services are running:

```bash
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml exec -T -e ORBITCHESS_SMOKE_WEB_URL=http://web:4200 movex node scripts/local-smoke.cjs
```

This checks the homepage, guest-only auth, two independent test clients joining one room, and synchronized moves. To test the new automatic matchmaking API and synchronize two moves through the same paired room:

```bash
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml exec -T -e ORBITCHESS_SMOKE_WEB_URL=http://web:4200 movex node scripts/local-matchmaking-smoke.cjs
```

Neither script is a browser/camera test. Use the two independent browser profiles above for the actual UI.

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
