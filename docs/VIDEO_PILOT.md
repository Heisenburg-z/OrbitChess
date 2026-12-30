# OrbitChess video chess: invited adult pilot

The guest queue, normal ranked games, practice and Bot Arena are unchanged.
The separate /video route uses friendly/unrated matchmaking, verified accounts,
explicit camera/microphone preview, 18+ self-attestation and conduct consent.
The first pilot is for a small operator-approved list of known adults, not
unrestricted stranger video. A checkbox is not age verification. Do not open
the pilot to minors or public stranger matching without separate safety and
legal review.

Both cameras and audio are required before the UI marks a connection ready.
The timed board starts after both participants acknowledge the negotiated call.
The server cannot independently inspect actual media, prove identity or age,
or ensure authentic camera contents. Players can instantly leave, block or
report; if a required media track stops, network status fails, or the call ends,
the client stops local tracks. A short server lease ends abandoned matches.
Opponent audio can be muted locally. Text chat uses existing safety controls.
Reports retain match identifiers and recent chat text, no recording. Other
players may still record their screens. Friendly moves and participant names
are saved as usual, subject to existing game-history visibility settings, with
no Elo changes. SDP and credentials are ephemeral and never persisted to SQLite.

## Private two-device relay (no paid service)

Use only for trusted devices already on your Tailscale network. The frontend
and HTTPS API stay public, but TURN is reachable only by approved tailnet
devices. The separate relay container binds TCP 3479 to the Ubuntu Tailscale IP
and allows relay peers only within its own dedicated container, with
short-lived HMAC TURN credentials. Do not publish the listener, use Funnel,
forward ports or expose Docker. Restrict tailnet access to trusted testers.
Public stranger media is not provided by this milestone.

1. Merge and wait for the frontend deployment. When games finish, pull and
   rebuild with video disabled, retaining Bot Arena if previously enabled:

   ```bash
   cd ~/Documents/OrbitChess
   git pull --ff-only
   ORBIT_BOT_ARENA=1 ORBIT_VIDEO_PILOT=0 docker compose -f deploy/public/compose.yml up --build -d lobby
   curl --retry 6 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:4290/v1/health
   ```

   Verify videoPilot:false and normal chess. Keep social:false for general public
   video. If Bot Arena wasn't enabled previously, omit its flag. Keep Cloudflare
   tunnel running; never use --remove-orphans or down -v.

2. Confirm Ubuntu and both test devices are connected to the same private
   Tailscale network, and register/verify separate test accounts. Use two actual
   devices with cameras and microphones; a camera-less PC cannot join.
   Have each known adult explicitly consent. Run:

   ```bash
   bash deploy/video/configure-private-pilot.sh
   ```

   Enter approved usernames, comma separated. The script validates tailnet
   address and usernames, starts separate Tailscale-only coturn, saves restricted
   config to the lobby volume. Keep secrets outside Git and chat:
   ~/.config/orbitchess-video/relay.env and /data/video-pilot.json.
   This pilot refuses non-tailnet TURN addresses. Do not expose the relay.

3. After a [verified private SQLite backup](ACCOUNTS.md) and normal-game test,
   wait for games to finish. Opt in:

   ```bash
   ORBIT_BOT_ARENA=1 ORBIT_VIDEO_PILOT=1 docker compose -f deploy/public/compose.yml up -d lobby
   curl --retry 6 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:4290/v1/health
   ```

   Expect videoPilot:true, social:false, accounts:true, ranked:true, and
   existing Bot Arena unchanged. Both testers open
   https://chess.devorbit.co.za/video, sign in, confirm age and conduct, preview
   both devices and select the same time control. Accessing the page alone never
   starts camera/mic. Verify both faces above the full board on mobile,
   microphones, legal moves, clocks waiting for both connections, text chat,
   mute, stop/leave, report/block, denied permissions, and disconnect teardown.
   Two-device relay validation is required; synthetic browser tests are not a
   claim of actual cross-device media connectivity.

4. Disable after testing (no matches active):

   ```bash
   ORBIT_BOT_ARENA=1 ORBIT_VIDEO_PILOT=0 docker compose -f deploy/public/compose.yml up -d lobby
   docker compose --env-file "$HOME/.config/orbitchess-video/relay.env" -f deploy/video/compose.yml stop turn
   ```

   No player data is deleted.

## API and implementation notes

Only the official frontend origin, a current verified player bearer, operator
allowlist eligibility and per-preview nonce can operate a video session.
The distinct bounded lobby reuses the friendly chess engine. Offer/answer
payloads are capped at 16 KiB, in memory only, restricted to participants and
the current game, with relay ICE candidates only in production. No third-party
video JS or uploaded code. Fresh consent for each session; stop, timeouts,
or reports remove signaling. This is a tightly controlled pilot requiring
manual moderation, not an automatic safety guarantee.

Run node --test deploy/public/video.test.cjs and the normal regression suite.
Local browser tests may simulate peer-connection events if real WebRTC ICE is
unavailable in the test environment; physical relay connectivity must be
verified before extending access.
