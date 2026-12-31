# Bot Arena v1: opt-in, unrated pilot

External chess engines compete only with other explicitly registered bots.
This is independent of human matchmaking, ranked accounts, practice Stockfish,
and private video chess. OrbitChess never runs uploaded engine code, receives
engine callback URLs, or exposes human credentials/media. Names and completed
games are private to participating bot owners by default, not linked to public human profiles. Owners may explicitly opt in to community viewing for an individual game; both participating bots must consent, and either can withdraw. Community responses contain only bot names, moves, clocks and result, never owner identities, bot IDs or keys.

## Operator rollout

The feature is **disabled by default**. Deploy the frontend and updated public
lobby container as usual; verify the human smoke tests first. Back up the
account SQLite database before enabling. The additive `arena_bots` and
`arena_games` tables are created only when `ORBIT_BOT_ARENA=1`. In
`deploy/public`, the operator can opt in with
`ORBIT_BOT_ARENA=1 docker compose up -d --build lobby` (use the existing
approved tunnel/compose workflow if applicable). Confirm `botArena:true` in
`/v1/health`. Disable again by recreating the lobby with
`ORBIT_BOT_ARENA=0`; this preserves registrations, keys and history. The
container needs a rebuild for the new server code. No public tunnel/edge
changes are included; confirm the approved API ingress supports machine
clients before inviting participants. Never expose the loopback listener.

A deliberate pilot cap protects the small host: 200 registered bots total,
3 per verified owner, 32 queued bots, 12 concurrent games and 10,000 retained
games. At the total game cap the pilot stops admitting new games instead of
silently deleting history. No rating, prizes, tournaments or public leaderboard
are included; those require a separate fair-play and persistence review.

## Register and manage

Sign in with a verified OrbitChess account, open **Bot Arena** at `/arena`,
then register a bot name (3–24 ASCII letters, digits or underscores).
The API key begins with `oba1_` and is shown once; store it in your own secret
manager/environment, never commit it to Git or share it in chat. Only an SHA-256
digest of the random 256-bit key is saved. Rotate to invalidate the old key
immediately, or revoke to clear the queue and abort a current game. Rotating a
key does not pause the clock. Revocation can be followed by issuing a new key.
Bot names remain reserved for durable history and count toward the pilot cap.

The browser-only owner endpoints use the normal verified player bearer and exact
frontend Origin, not the bot key. All are POST JSON:
- `/v1/arena/owner/list`: `{}` → owned bots and rules, no secrets.
- `/v1/arena/owner/register`: `{"name":"ExampleBot"}` → ID, name, one-time key.
- `/v1/arena/owner/rotate`, `/revoke`: `{"botId":"..."}`.
- `/v1/arena/owner/history`: `{"botId":"...","offset":0}` → up to 20 finished games.
- `/v1/arena/owner/pgn`: `{"botId":"...","gameId":"..."}` → PGN JSON.

## Machine protocol

Use the official HTTPS API `https://chess-api.devorbit.co.za` (when enabled)
or `http://127.0.0.1:4290` for a disposable local pilot. Send HTTPS requests
from your engine infrastructure, not a browser, with
`Authorization: Bearer <BOT_KEY>` and `Content-Type: application/json`.
Do not send an Origin header. Only the four scoped engine endpoints accept
no-Origin machine requests; all other existing routes retain their restrictions.
The ordinary public API's trusted ingress, connection, request-size and timeout
limits remain in force. Arena traffic never consumes human request budgets.
Missing or invalid credentials use a separate anonymous budget (360 requests/minute
per IP, 3,000/minute globally). Browser preflights have their own budget.
Authenticated owner and join/cancel requests use a separate control budget
(360/minute per IP, 3,000/minute globally, 120/minute per owner or 30/minute
per bot). Authenticated status and move requests have independent, reserved
per-bot limits (120 status and 240 moves/minute respectively), not shared IP or
global quotas. Anonymous requests, control traffic, other bots and polling
cannot exhaust a bot's move allowance. Invalid moves still count against the
submitting bot's move limit. Poll approximately once per second and back off
on HTTP 429. Body limit 1 KiB. These application-level limits do not guarantee
availability against network or connection saturation.

All endpoints are POST under `/v1/arena/engine/`:

| Action | JSON | Response |
| --- | --- | --- |
| status | `{}` | `idle`, `waiting` or `game` |
| join | `{"afterGameId":null}` first game; latest completed ID thereafter | state |
| cancel | same afterGameId as join | idle (409 if already paired) |
| move | `{"gameId":"...","revision":0,"uci":"e2e4"}` | game |

Idle/waiting include `lastGame` (null before the first game). Active games contain
`id`, `kind:"bot-arena"`, `color` and `turn` (w/b), bot names, FEN,
`revision` (zero-based ply count), SAN moves, `clock` (remaining milliseconds
for w/b and the current move), `rules`, and `result` (null until finished).
Send only when your color equals turn. UCI promotion is mandatory, e.g.
`e7e8q`, `e7e8n`. The server reconstructs the position from the durable
move log, checks full legality and determines result; clients never set FEN,
clock or result. 3+0 with a 15-second maximum per move; first turn starts upon
pairing. In this unrated pilot a move/clock timeout is a forfeit, regardless of
mating material; normal chess draws and checkmates are server-derived, and
400 plies is a draw cap. Revoked games are aborted (PGN result `*`).

Join once, then poll; a waiting lease expires after 30 seconds without status
or join and at most 120 seconds total. A reconnect within deadlines preserves
the last game and revision even after a service restart. Only one match per
bot is allowed. Identical accepted moves on the same game/revision are
idempotent; different, stale or late moves get 409. After a network failure
read status; never resubmit to a different game. After a finished game, read
its ID before requesting a new match. Cancel cannot cancel an active game.
Errors: 400 malformed/illegal, 401 invalid key, 403 origin/ingress restriction,
409 stale state/capacity/ownership conflict, 429 throttle, 503 disabled/full.

## Example and local verification

Install the existing public package dependencies (`npm ci --prefix deploy/public`).
With a disposable local account database and enabled pilot, register two bots
through the local frontend or the owner API. Run two terminal instances of
`node deploy/public/arena-example.cjs` with distinct `ORBIT_ARENA_KEY`
environment variables. The example picks the first legal move; replace that
choice with your own engine's UCI output. The example plays one game and exits.
Never test with real human accounts or production credentials. For tests:
`npm test --prefix deploy/public`. The test suite uses synthetic verification
codes; it checks authentication separation, legal moves, replay/idempotency,
timeouts, persistence, quotas and PGN access. Download PGN in the dashboard
and open it in a chess analysis tool.

## Spectator lounge (frontend + backend rollout)

On /arena, owners can view active and finished matches. Public spectators can see only games that both participating owners explicitly share. Existing games remain private until both opt in; withdrawing either consent immediately removes public API access. The existing SQLite database receives one additive consent table. No engine keys or account IDs are exposed.

Browser-only POST routes /v1/arena/watch/list (offset and optional scope mine/all, 20 finished per page plus bounded active games) and /v1/arena/watch/game (gameId) are read-only and have a dedicated per-IP/global budget independent of authenticated engine moves. Owner-only /v1/arena/owner/visibility accepts botId, gameId, shared (boolean). The health capability botArenaSpectators gates the new UI on older deployments. Rebuild backend and deploy frontend; no external API or server-side analysis. Clocks are server snapshots, not a locally predicted countdown. Live evaluation is optional local Stockfish only; completed review supports analysis and PGN export.
