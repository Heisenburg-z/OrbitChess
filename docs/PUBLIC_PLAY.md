# One-click online chess (casual beta)

Public chess uses an **independent, lightweight** HTTP lobby on the Ubuntu host.
Visitors open https://chess.devorbit.co.za and click Play online. Two waiting
guests receive opposite colors in one room automatically; no account, invitation,
Tailscale configuration or pasted server address. The server, not the browser,
validates turns, legal moves, promotions, revisions, checkmate and draws.
Guest play is anonymous, chess-only, and not rated. Signed-in players can
choose the separate ranked beta when the account database is enabled. It supports server-timed
Bullet 1+0, Blitz 3+0 or 3+2, Rapid 10+0, and Classical 30+0; each has its own
matchmaking queue. Timers start once both clients acknowledge readiness. Guest matches cannot receive chat. Verified ranked matches have limited text chat with safety controls; neither public mode receives camera, microphone, private API messages, uploaded bot code or credentials from another DevOrbit service. The existing private video pilot is unchanged.

## Start only the public lobby locally

For initial setup, deploy the reviewed frontend first. In the existing checkout:

```bash
cd ~/Documents/OrbitChess
git pull --ff-only
docker compose -f deploy/public/compose.yml up --build -d lobby
docker compose -f deploy/public/compose.yml ps
curl -fsS http://127.0.0.1:4290/v1/health
```

Expected health includes `"publicPlay":true`, `"version":1`, `"formats":["bullet","blitz","blitz3","rapid","classical"]`, `"draw":true`, and `"premove":true`. This creates an isolated Compose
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
The private video app remains untouched. Guest games are not persistent:
server restarts discard in-memory guest rooms and inactive games expire.
Signed-in ranked beta has a separate durable account and game store; see
[Accounts and Elo](ACCOUNTS.md). Incomplete ranked games are voided on restart. Visitor IP addresses are held
transiently in memory for rate limiting, not written to app logs or a database.
Guest capabilities are shown only to their browser via session storage. Disconnect
grace is 90 seconds; the queue lease is 10 seconds. Casual beta is capacity limited.
Visible Resign and Offer draw controls work on desktop and phone. Offers require
mutual acceptance, expire on the recipient's next move, and can be declined or
withdrawn. During the opponent's turn, queue one premove by selecting a piece and
destination (promotion choice supported); replace or cancel it until the opponent
moves. It is private to that player, validated on the resulting board, charged
100 ms minimum and never executes after flag fall or a finished game. When a
queue request races the opponent’s move, the game ID and ply bind it to exactly
that next legal position; stale or cross-game commands are rejected. Desktop
click and mouse-drag work for legal moves and premoves; right-button dragging
draws local arrows, right-clicking a single square circles it, and a left click
clears them. These marks are not shared with opponents. Separate
3+0 and 3+2 Blitz queues prevent mismatched clocks. Timeout is server-adjudicated, with a drawn timeout when the non-flagged
side has only a king or the engine identifies insufficient material. The game is
casual, not a comprehensive tournament rules adjudicator. A completed game can be
replayed in the tab, exported as PGN, and evaluated with **Stockfish 19 Lite** on
the device. The separate GPLv3 UCI worker is loaded only on explicit post-game
analysis, not in live games. Analyze the entire game with a single browser worker;
stop or resume, inspect the evaluation bar, graph, suggested lines, move badges,
white/black grade counts and key moves, or reanalyze a position more deeply. Grades
use an approximate logistic evaluation swing from the mover's perspective. A
Brilliant candidate requires a best move with an engine-suggested material capture
and maintained evaluation at adequate depth; it is not guaranteed or a clone of
any proprietary scoring method. No analysis is persisted after leaving the game. Download PGN directly from
the result screen to save the original moves and result before leaving. In review,
Up goes to the first position, Down to the last, Left/Right step through actual
played moves. Review arrows show the previous played move in its grade color and
a legal engine suggestion for the currently displayed position in dashed mint.
Toggle review arrows independently of amber manual right-drag annotations. Engine
suggestions are never shown during unfinished games. Explore alternative moves from any nonterminal position; play
either side, optionally ask the local Stockfish worker to play its best move,
undo or reset the hypothetical line. The original game and PGN never change.
Source, matching NNUE and GPL license are served
under /engine/ with pinned checksums. No additional CPU use on the Ubuntu lobby.

Opening Lab at /openings offers a searchable ECO library of 3,865 named lines
from Lichess's CC0 chess-openings dataset, a local repertoire and exact-line
memory drills for White and Black. Finished-game review identifies the deepest
named position even after common transpositions. Named continuations count
library lines, not game popularity or engine evaluation. Data is generated from
pinned vendored TSV files at build time and loaded from the same frontend origin;
no external service, live human-match hints or server account writes. See
[Opening Lab data and training](OPENINGS.md).

An invited adult Tailscale-only video pilot is documented in [VIDEO_PILOT.md](VIDEO_PILOT.md). No public stranger video until authenticated identity, report/block/skip, moderation,
age/consent protections and scoped public RTC relay are separately implemented.
No paid provider or new VPS required for this initial light service. See [ranked chat and moderation](RANKED_CHAT.md) for the match-only text chat beta.

## Optional developer pilot: Bot Arena

Separate opt-in bot registration and bot-only stable protocol, with revocable
API keys, server-authoritative chess, documented move/time limits and recorded
games. Developers run their bots on their own infrastructure; do not execute
uploaded bot code on OrbitChess. No human queue engine assistance or camera
access. Add scoring/tournaments only after durable identities and replayable
results. Tracked separately in #20. The opt-in, unrated v1 pilot is disabled by default; see the [Bot Arena API and operator rollout](bot-arena.md) for its separate setup, limits and key management.

Sources: [Cloudflare published routes](https://developers.cloudflare.com/cloudflare-one/networks/routes/add-routes/),
[origin settings](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/),
[token-file](https://developers.cloudflare.com/tunnel/reference/run-parameters/).

## Upgrade the public lobby

For backend changes after exact-main CI and Vercel deployment, rebuild only the lobby. This example preserves the current beta configuration (Bot Arena on, video pilot off):

```bash
cd ~/Documents/OrbitChess
git pull --ff-only
ORBIT_BOT_ARENA=1 ORBIT_VIDEO_PILOT=0 docker compose -f deploy/public/compose.yml up --build -d lobby
curl -fsS http://127.0.0.1:4290/v1/health
```
This restart discards active in-memory games. Wait until no game is in progress
before restarting. Review the release-specific migration and private backup requirements; there is no need to recreate the
Cloudflare route, restart the tunnel, or rebuild the private video stack. Old
cached clients are isolated into the legacy untimed queue; refresh to get all
five formats. New clients do not silently enter the old untimed server. Existing four timed
formats still work during a frontend-first rollout; the new 3+0 queue and premoves
require the upgraded lobby. Health should advertise `blitz3`, `premove: true`, and `premoveRaceSafe: true`.


## Match identity and completed-room capacity

Every game-scoped `ready`, `move`, `premove`, `draw`, `resign` and `chat`
request must contain the exact current `gameId` returned by the lobby. Move
and draw revisions are meaningful only inside that game. Missing or mismatched
IDs are rejected rather than applying a delayed action to a newer game.
Status remains a read/sync request; after a conflict the browser refreshes
status without automatically replaying the rejected action.

The active-room limit is separate from the completed-room retention limit.
Finished guest games and durably saved registered games immediately free
active capacity, including for friendly challenges. Completed results are
kept for up to five minutes (at most 48 by default, evicting oldest finished
results first under pressure). Eviction only clears the session's room pointer
if it still refers to that old game. Durable registered history remains
available from the account dashboard. If a registered game cannot be saved,
its result keeps a capacity slot and is retried; the participants cannot start
another match until it is saved. A process restart still aborts unfinished
games as documented above.

**Release order:** publish the compatible frontend first, since it sends the
new fields to both old and new lobby versions. Wait for active matches to
finish, then rebuild only the public lobby with the existing account-data
volume and tunnel. No database migration is required by this change.
After the rebuild, health advertises `gameIdRequired:true`. Older cached
clients that omit IDs must reload the current frontend before playing;
the server intentionally rejects their game-changing requests safely.

### Automatic post-game exploration

On a completed match (or saved public/private replay), analysis opens in
local variation mode automatically. The final position is selected unless
it is terminal, in which case the preceding ply is selected so alternatives
can be explored. Review navigation keeps exploration enabled and clears the
hypothetical branch; Game review switches to the original move grading,
evaluation graph and full-game stats. Analysis never runs in an active game
and never modifies the stored match or Elo. Ranked player usernames open
their profiles, with an active-game link opening a separate tab.


### Study Room

At /study, import PGN games, navigate the shared interactive chessboard, create
alternate variations, and annotate individual positions. Completed public games
can be copied to a local study; this never edits the original record. Studies
stay in browser storage, and PGN export provides a portable backup. Standard
chess only; no paid service, account or backend change. See [Study Room](STUDIES.md).

### Optional country flag
Account → Settings lets a verified player choose or clear a country/region (ISO 3166-1 alpha-2); no location inference or geolocation occurs. Country is self-declared, not proof of nationality. Other viewers see it only under existing public-profile and block rules; one's own setting is visible privately. Guest accounts have no flag. The backend migration adds a nullable account field; existing accounts stay unset. A frontend paired with an older backend hides the setting. Rebuild both the public backend and hosted frontend together.

The country names/code list was derived from the 249 official ISO entries in [flag-icons 7.9.0](https://www.npmjs.com/package/flag-icons/v/7.9.0), MIT, whose license is retained beside the list. The pinned package supplies local 4:3 SVG flags served from same-origin static assets, with Unicode and visible two-letter codes as fallback if the image fails. No external flag API, image request, or tracking.

### Registration profile identity
New accounts can optionally select a self-declared country/region and one of six original profile avatar presets (or neither) during email registration or Google account creation. Email registrations publish nothing before verification. Google registration binds the choices to the existing one-time OAuth state and ignores them when signing into an already-linked account. A verified owner can edit or clear both fields in Account → Settings. Public listings and game identities use the current account choices only under existing profile visibility and block rules. Existing browser-local avatars are never migrated, inferred or published automatically. The backend adds a nullable avatar field while existing country selections remain unchanged. Older deployments omit the new signup controls; for new controls, rebuild both public backend and hosted frontend.
