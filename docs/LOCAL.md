# Run OrbitChess locally (Ubuntu / Docker Compose)

This is a local guest-play sandbox, not a public deployment. The web and game
ports are published to loopback only. OrbitChess uses its own Compose project,
container image and database volume, so it does not touch DevOrbit Hiring or
Build. No real SMTP, OAuth, TURN, Stockfish or telemetry credentials are needed.

## Requirements

- Docker Engine with Compose v2; use `docker compose version` to verify.
- OpenSSL for setup and an internet connection for the initial image build.
- Enough disk for the inherited monorepo and large dependency cache (allow
  at least 12 GB free before starting). Ports 4200, 3333 and 4280 must be available; all bind to host loopback.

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

## Opt-in video (local/private only)

The legacy automatic-camera flag remains disabled. The new private video panel
does not request any devices when the game or matchmaking starts. After two
players match, either can click **Preview camera** or **Enable microphone**;
the preview is local and muted. Both players separately click **Join video
call**. A PC without a camera or mic can click **Join without camera or mic**
and receive the other player's video. You can also enable devices while in the
call. Turning camera off or muting stops that device's media track, rather
than merely hiding its image. Leaving video or the chess room releases devices
and closes the peer connection. If a player disconnects, the signaling lease
expires after 15 seconds; the other player must explicitly join a new call.

The signaling endpoint verifies the two current chess participants, requires
private-test origin and independently opted-in tickets, and keeps bounded
transient signaling messages in memory. It never records or stores video/audio.
Direct WebRTC media uses no third-party STUN/TURN server. An optional self-hosted private relay is described below. This is a trusted
local-network experiment, not authenticated public video chat. No public
deployment or stranger video is enabled. Account endpoints are still blocked.

### Test on your phone and Ubuntu PC with private HTTPS

Use your own two devices on the same Wi-Fi for the first media test.
Install [Tailscale on Linux](https://tailscale.com/docs/install/linux) and
[Tailscale on iOS](https://tailscale.com/docs/install/ios), and sign into the
same **personal** tailnet. Keep that network limited to your own trusted
devices; if it is shared, restrict its access before continuing.
This is a private test; do **not** use Tailscale Funnel, Cloudflare public
tunnels, public port forwarding, or change the existing DevOrbit service.

1. From the OrbitChess repository root, configure the private origin from
   your signed-in Ubuntu device's Tailscale DNS name and rebuild:

   ```bash
   bash deploy/local/setup.sh
   bash deploy/local/configure-phone.sh
   docker compose --env-file deploy/local/.env -f deploy/local/compose.yml up --build -d
   ```

   Save the printed private URL. If automatic detection fails, pass your
   HTTPS Tailscale origin explicitly as shown in step 3.
2. Check that Tailscale Serve port 8443 is not used by another service:
   `sudo tailscale serve status`. Start a new dedicated HTTPS endpoint:

   ```bash
   sudo tailscale serve --bg --https=8443 http://127.0.0.1:4280
   ```

   If prompted, enable HTTPS in Tailscale's official setup flow. Look for
   **Available within your tailnet** and copy the exact HTTPS origin including
   `:8443` (no trailing slash).
3. Only if the displayed URL differs from the configured one (or automatic
   detection failed), configure the exact printed origin:

   ```bash
   bash deploy/local/configure-phone.sh https://your-pc.your-tailnet.ts.net:8443
   docker compose --env-file deploy/local/.env -f deploy/local/compose.yml up -d web gateway
   ```

4. Open that same HTTPS URL on both devices (Safari on iPhone). Press Connect
   on both, then on the Ubuntu PC choose **Join without camera or mic**. On
   your phone choose **Preview camera**, grant permission if you want to, and
   then **Join video call**. Test Camera off, microphone mute and Leave video;
   keep both browsers open. The camera is not required to play chess.
5. Confirm the URL is unreachable when Tailscale is disconnected on the phone.
   Turn it back on to finish testing. If direct media cannot connect, continue
   to play chess with video off or enable the private relay below. The direct
   mode cannot guarantee connections across networks or restrictive Wi-Fi.

The [Serve documentation](https://tailscale.com/docs/reference/tailscale-cli/serve)
explains TLS and the private endpoint. When you finish, remove only this
OrbitChess Serve port (do not reset unrelated services):

```bash
sudo tailscale serve --bg --https=8443 off
```

### Fix video that stays "Connecting" and then stops: private TURN relay

If preview works but the opponent never receives video, the devices cannot
establish a direct WebRTC media path even though the chess socket works.
For the two-device private Tailscale test, use the optional self-hosted coturn
relay. The encrypted media travels through the Ubuntu machine instead of a
third-party public relay. Both browsers use relay-only media; there is no
public endpoint, recording or paid service.

From the OrbitChess repository root, while Tailscale is connected:

```bash
bash deploy/local/configure-relay.sh
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml -f deploy/local/compose.relay.yml up --build -d
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml -f deploy/local/compose.relay.yml ps
```

The relay script discovers the exact Ubuntu Tailscale IPv4 address, generates
a private secret on first use, and retains the existing auth and phone
settings. Do not share `.env` or `docker compose config` (they include secrets).
This optional Compose overlay publishes only TCP 3478 on that Tailscale
address, not the public interface. The dedicated relay container has an
isolated bridge network; both UDP media allocations stay inside it. No
host networking or public relay-port range is used. The only allowed peer IP
is the relay container itself; credentials are time-limited and granted only
after both matched guests explicitly join video. Keep access limited to
trusted devices. If the bridge subnet conflicts with an existing Docker
network, stop and choose an unused dedicated subnet and matching relay IP,
rather than deleting another project's network.

Keep the same Tailscale Serve HTTPS URL. Refresh it on both devices, create
a new match, then select Join without camera or mic on the PC and Preview
camera followed by Join video call on the phone. If the browser asks for
local-network access for this trusted private test, allow it. Tap the
opponent video play control if autoplay is blocked. Chess remains usable if
media fails. Check the TURN service without displaying your secret:

```bash
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml -f deploy/local/compose.relay.yml logs --tail=60 turn
```

To go back to direct-only video, stop the relay service and start the base
Compose web service (without the overlay). This leaves your database intact:

```bash
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml -f deploy/local/compose.relay.yml stop turn
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml up -d web
```

The official [coturn server](https://github.com/coturn/coturn) supports
short-lived REST credentials and restricted peer IPs. This configuration
is designed exclusively for two trusted test devices on your own tailnet, not
for public stranger calls.

### Local verification

```bash
node --test scripts/private-turn.test.cjs scripts/local-video.test.cjs scripts/matchmaking.test.cjs scripts/mobile-layout.test.cjs scripts/movex-sync.test.cjs
```

The Docker build applies a narrow compatibility guard to the locked MIT-licensed Movex 0.1.6 sync implementation so repeat reconciliation does not throw an already-settled promise error. For native (non-Docker) development, run `node scripts/patch-movex.cjs` before these tests. Recheck the guard when upgrading Movex.

These cover consent, cross-room isolation, ticket/offer validation, message
acknowledgment, leave, timeout and the exact private-origin allowlist.
The following chess transport smoke checks do not request real devices.

To verify the transport automatically once both services are running:

```bash
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml exec -T -e ORBITCHESS_SMOKE_WEB_URL=http://web:4200 movex node scripts/local-smoke.cjs
```

This checks the homepage, guest-only auth, two independent test clients joining one room, and synchronized moves. To test the new automatic matchmaking API and synchronize two moves through the same paired room:

```bash
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml exec -T -e ORBITCHESS_SMOKE_WEB_URL=http://web:4200 movex node scripts/local-matchmaking-smoke.cjs
```

Neither script is a browser/camera test. Use the two independent browser profiles above for the actual UI, or follow the [two-browser private-match test checklist](TWO_BROWSER_PRIVATE_MATCH_TEST.md) for simulated fake-media testing.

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
