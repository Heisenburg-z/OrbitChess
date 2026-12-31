# OrbitChess developer handbook

**Start here if you're joining the OrbitChess contributor team.** This handbook explains what the application does, how to develop it without touching production, and how to submit a change that the maintainer can safely release.

- Repository: [Heisenburg-z/OrbitChess](https://github.com/Heisenburg-z/OrbitChess)
- Project: [chess.devorbit.co.za](https://chess.devorbit.co.za/)
- Issues: [OrbitChess issue tracker](https://github.com/Heisenburg-z/OrbitChess/issues)
- Community: [DevOrbit Build](https://build.devorbit.co.za/)
- License: MIT for the OrbitChess fork, with original [Chessroulette](https://github.com/movesthatmatter/chessroulette) attribution; the external Stockfish engine is separately GPLv3.

This guide reflects the first beta milestone through Opening Lab (#41). See the [release notes](RELEASE_0.1.0-beta.1.md) for verified capabilities and remaining limitations; the code and tests at your checkout are the source of truth. A merged PR or a Vercel preview is **not** proof that a backend migration or third-party integration is live.

## 1. What we're building

OrbitChess is a chess-first browser experience, built as an open-source DevOrbit Build project. It is not the DevOrbit Hiring portal, and it does not share Hiring's identity, database or services.

| Experience | Current baseline |
| --- | --- |
| Guest match | One-click internet matchmaking, no account or camera; temporary, unrated games. |
| Ranked match | Verified account, separate queue, timers, four provisional Elo categories, saved games, text chat and moderation controls. |
| Practice bots | Five fictional personalities and Stockfish skill levels; the human plays a browser-local engine. No ranking. |
| Puzzles | Daily UTC challenge, local tactical training and browser-only progress. See [PUZZLES.md](PUZZLES.md). |
| Opening Lab | 3,865 searchable named lines, legal custom variations and local White/Black repertoire drills. See [OPENINGS.md](OPENINGS.md). |
| Leaderboards & community | Privacy-controlled public profiles and time-control rankings, friends, friendly challenges, public-history replay and head-to-head records. Rated accounts earn rank; unplayed accounts are unranked. |
| Review | Finished-game move grades, evaluation bar/graph, estimated accuracy/performance, opening recognition, replay, local variations, PGN export and practice from a position. |
| Private social chess | Trusted two-device test of chess with optional cameras/microphones. Private Tailscale access only. |
| Invited video chess | Separate friendly matchmaking on the public site, gated by verified account allowlist, adult consent and a private Tailscale-only TURN relay. Disabled by default; real two-device media test pending. See [VIDEO_PILOT.md](VIDEO_PILOT.md). |
| Unrestricted stranger video | Future feature; not enabled. |
| Bot Arena | Optional, disabled-by-default unrated pilot for external engines; see [Bot Arena API](bot-arena.md). Not the same as practice bots. |

Password recovery, email or handle sign-in, optional Google sign-in/linking, dashboards, friendship, public profiles and shared replay are implemented. Account ID, match records and Elo remain independent of those features; provider setup and deployment flags must still be checked.

## 2. System architecture

There are **two distinct runtime stacks**, each with a separate purpose. Understand which one you are changing before opening a PR.

```text
PUBLIC CHESS (production)

Browser, desktop or mobile
  https://chess.devorbit.co.za
             |
             | static HTML, JS, CSS, pieces, engine worker
             v
       Vercel CDN
       (static build; no server-side account or game API)
             |
  Browser makes its own HTTPS JSON requests
             v
  https://chess-api.devorbit.co.za/v1/*
             |
       Cloudflare Tunnel
             |
  Ubuntu / Docker Compose (orbitchess-public)
  lobby:4290 -- Node 24 HTTP server + chess.js
             |-- In-memory queues, clocks, active rooms
             |-- SQLite /data/accounts.sqlite (named account-data volume)
             |-- SMTP using owner-only private configuration in /data
             |
  Responses: session/game snapshot, account, history, chat
             |
  Browser Stockfish worker runs locally, never on the lobby
```

```text
PRIVATE SOCIAL CHESS (developer/test pilot only)

Two trusted browsers on the same private tailnet
        |
        | HTTPS Tailscale Serve (8443)
        v
Gateway (127.0.0.1:4280)
        |------------- Next.js web (4200) + separate Prisma SQLite
        |------------- Movex game server (3333) / private signalling
        |
        '------------- optional private coturn relay (TCP 3478 on tailnet IP)
                        WebRTC encrypted audio/video after explicit opt-in
```

The public stack also has an isolated opt-in Bot Arena engine protocol and a separate invited-adult video signaling module. Video media is encrypted WebRTC via the dedicated private Tailscale-only relay (TCP 3479), not the Cloudflare HTTP tunnel. The legacy private stack uses a different relay. Neither is permission to expose TURN publicly.

Both stacks use the OrbitChess branding and reuse selected inherited chess components. The public static build deliberately excludes server-only Next.js API routes, Prisma, and upstream credentials. The private stack is a local fork of the inherited application, not the public API. Do not route private signalling or the legacy Movex socket through the public API tunnel.

### Technology choices

- Frontend: React 18, TypeScript, esbuild browser bundle, custom CSS and inherited Tailwind utilities.
- Private (legacy) full stack: Next.js 14, Nx, Movex game state, Prisma/SQLite, WebRTC.
- Public server: Node.js 24, native HTTP server, chess.js, SQLite via `node:sqlite`, Nodemailer for SMTP.
- Browser engine: pinned `stockfish@19.0.2` (Stockfish 19 Lite single-threaded WASM).
- Automation: GitHub Actions (tests and build); Vercel Git-connected static hosting; owner releases the public Ubuntu lobby via Docker.

## 3. Repository tour

| Area | Where to work |
| --- | --- |
| Public routing and browser adapters | `apps/orbitchess-frontend/main.tsx`, `navigation.tsx`, `link.tsx`; routes must also be reflected in `vercel.json` for direct links and refresh. |
| Home / public UI | `apps/orbitchess-frontend/public/HomeLobby.tsx`, `hosted.css` (in the frontend root). |
| Live public match | `public/PublicGame.tsx` handles polling, board interaction, clocks, draw/resign, premoves and finished-game replay. |
| Public API types/client | `public/publicClient.ts` defines request handling, types, capability checks and session storage. |
| Accounts | `public/AccountPage.tsx`; backend `deploy/public/accounts.cjs`, `mail.cjs`, server routes. |
| Text chat | `public/MatchChat.tsx`; backend `lobby.cjs`, `moderation.cjs`, operator `moderate.cjs`. |
| Review and engine | `public/AnalysisPanel.tsx`, `reviewModel.ts`, `VariationPanel.tsx`, `BoardArrows.tsx`, `BotGame.tsx`; `deploy/analysis/` engine pin/source attribution. |
| Private match, consent and phone access | `apps/chessroulette-web/modules/{Matchmaking,Room,Meetup,LocalVideo,LocalAccess}`, `app/api`, `scripts/private-gateway.cjs`, `deploy/local/`. |
| Puzzles and openings | `public/PuzzlesPage.tsx`, `puzzleModel.ts`, `OpeningLab.tsx`, `OpeningBoard.tsx`, `openingModel.ts`; pinned CC0 opening TSVs in `data/openings/`; generated same-origin JSON. |
| Community | `public/PlayerDirectory.tsx`, `PlayerDashboardExtras.tsx`, `PlayerHub.tsx`, `LeaderboardPage.tsx`; `deploy/public/social.cjs`. |
| External Bot Arena | `public/BotArenaPage.tsx`, `deploy/public/bot-arena.cjs`, `arena-example.cjs`; isolated authenticated bot matches. |
| Invited video | `public/VideoChess.tsx`, `VideoPeer.tsx`, `deploy/public/video.cjs`, `deploy/video/`; no access beyond configured testers. |
| Public HTTP entry point | `deploy/public/server.cjs`; routes, authorization, body limits, CORS, IP/session throttles and health. |
| Public in-memory chess logic | `deploy/public/lobby.cjs`; sessions, pairing, contestant identity, server clocks, revision checks and game finalization. |
| Public durable state | `deploy/public/accounts.cjs`, `moderation.cjs`; schema migrations, account data, ratings, games, blocks and report records. |
| Build & hosting | `scripts/build-hosted-frontend.cjs`, `scripts/copy-postgame-engine.cjs`, `vercel.json`, `deploy/public/Dockerfile`, `deploy/public/compose.yml`, `compose.tunnel.yml`. |
| Tests | `scripts/*.test.cjs`; `deploy/public/*.test.cjs`; inherited Jest tests under the web app; `.github/workflows/`. |
| Operational docs | `docs/`, especially [LOCAL](LOCAL.md), [HOSTED](HOSTED.md), [PUBLIC_PLAY](PUBLIC_PLAY.md), [ACCOUNTS](ACCOUNTS.md), [EMAIL_AND_BOTS](EMAIL_AND_BOTS.md), [RANKED_CHAT](RANKED_CHAT.md), [ROADMAP](ROADMAP.md). |

In the table, abbreviated `public/` paths are relative to `apps/orbitchess-frontend/`. Don't add a new Next.js page expecting Vercel to serve it: the hosted application is a browser-only SPA with explicit rewrites. A new backend module must also be available in the lobby container image (check the Dockerfile's COPY list).

## 4. Get your own development environment

Use your own machine or a separate developer VM, **not** the maintainer's live Ubuntu box. You need Git, Node 24, Corepack/Yarn Classic 1.22.22, npm, Docker Engine with Compose v2 (private stack), and an internet connection for initial dependency installation. Python 3 is convenient for the static test server below. Allow at least 12 GB disk for the inherited monorepo if building Docker images. The first image build may be slow.

### 4.1 Fork and clone

Fork the OrbitChess repository in GitHub first. Replace YOUR_USERNAME with your GitHub username.

```bash
git clone https://github.com/YOUR_USERNAME/OrbitChess.git
cd OrbitChess
git remote add upstream https://github.com/Heisenburg-z/OrbitChess.git
git fetch upstream
git switch -c feature/short-description upstream/main
node --version                      # v24.x
docker compose version              # Compose v2, if using Docker
```

Do not clone the upstream Chessroulette repo by accident. We use the OrbitChess fork's `main` branch, not legacy/master setup instructions.

### 4.2 Public frontend + lobby: recommended for most contributors

Install locked dependencies. Never substitute dependencies from another DevOrbit project.

```bash
CYPRESS_INSTALL_BINARY=0 corepack yarn@1.22.22 install --frozen-lockfile --non-interactive
npm ci --prefix deploy/public --no-audit --no-fund
ORBITCHESS_HOSTED_BUILD_TEST=1 corepack yarn@1.22.22 vercel-build
```

The test-build flag enables the **exact loopback** origin `http://127.0.0.1:4300` to call `http://127.0.0.1:4290`. It does not enable arbitrary online APIs and is ignored in the Vercel build. Do not use the test build in production.

**Terminal A: disposable backend with simulated email, no production data.** Run from repo root. The in-memory database is discarded on exit and the dummy mailer prints synthetic verification codes to this local terminal instead of contacting a real mailbox. Never use this harness in production (no real emails or credentials).

```bash
node <<'NODE'
const { openAccounts } = require('./deploy/public/accounts.cjs');
const { makeServer } = require('./deploy/public/server.cjs');
const accounts = openAccounts(':memory:', {
  sendVerificationMail: async (email, code) => {
    if (!email.endsWith('@example.invalid')) throw Error('Synthetic email only');
    console.log('Local test verification:', email, code);
  },
  sendResetMail: async (email, code) => {
    if (!email.endsWith('@example.invalid')) throw Error('Synthetic email only');
    console.log('Local test reset:', email, code);
  }
});
const server = makeServer({
  accounts, origin:'http://127.0.0.1:4300', edge:'local'
});
server.listen(4290, '127.0.0.1', () => console.log('Disposable lobby ready on 4290'));
NODE
```

**Terminal B: serve the generated files from loopback.** This Python development server only serves the build directory and falls back to index.html for the browser routes. This is for your own local development, not a production web server.

```bash
cd dist/orbitchess-frontend
python3 - <<'PY'
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
class SPA(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ('/play','/account','/review','/bots','/puzzles','/openings','/arena','/video','/players','/dashboard','/leaderboard') or path.startswith(('/room/','/players/')):
            self.path = '/index.html'
        return super().do_GET()
ThreadingHTTPServer(('127.0.0.1', 4300), SPA).serve_forever()
PY
```

Open **http://127.0.0.1:4300/** (not localhost) and check the lobby health. In two independent browser profiles, test guest play and then test verified accounts using unique invented handles, addresses like `alice@example.invalid` and throwaway passwords of 12+ characters. Read the synthetic verification code in Terminal A. This exercises the real public API, not the actual mail provider.

```bash
curl -fsS -H 'Origin: http://127.0.0.1:4300' http://127.0.0.1:4290/v1/health
```

Stop both terminals with Ctrl+C when finished. Rebuild with the same test flag after source changes. Stop the test server before running tests that also bind port 4290. Never configure your test build to use the production lobby or SMTP. To test persistence/restart, use a temporary copy of the harness with a new SQLite filename inside a private disposable directory; clean up only that directory.

### 4.3 Private camera/video stack (only if that is your contribution)

From repository root:

```bash
bash deploy/local/setup.sh
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml up --build -d
docker compose --env-file deploy/local/.env -f deploy/local/compose.yml logs -f web movex
```

Open http://localhost:4200. Test with two independent profiles. The local matchmaking queue is distinct from public play. See [LOCAL.md](LOCAL.md) for private Tailscale HTTPS, phone, relay and transport tests. Never share a tailnet login, open a public tunnel to this stack, reuse a maintainer's .env file, or expose its Movex/Prisma endpoints. For trusted local testing, ask for camera access only on explicit Preview/Enable; on a device without a camera, test the Join without camera option. A browser can block autoplay or access; chess still needs to work.

## 5. How public online games work

The public server is authoritative; the board in React is a rendering of server state, not the arbiter.

```text
Guest browser A -> POST /v1/session -> unique guest bearer token
Guest browser B -> POST /v1/session -> separate token

A -> POST /v1/join {format:"rapid"} -> waiting
B -> POST /v1/join {format:"rapid"} -> game (paired)
A -> POST /v1/status -> same game ID, opposite color
A + B -> POST /v1/ready {gameId} -> server starts clocks
White -> POST /v1/move {gameId,from:"e2",to:"e4",revision:N}
Server: membership, game identity, turn, clock, legal move and revision checks
Server -> new FEN + SAN history + revision N+1
Black -> POST /v1/status -> synchronized position
... continue until checkmate, draw, resignation, timeout etc ...
```

A session token is a capability, not a username. Guest tokens are temporary; the guest queue never pairs with a ranked account queue. The service stores active positions with chess.js and monotonic clock accounting; the browser displays a clock based on the server snapshot. A reconnect attaches the existing account seat rather than creating a duplicate. A premove is a single queued instruction, observed against room identity and position; the server only applies it on a legal opponent-turn transition. Draw offer/accept/decline/withdraw uses separate offer state. Poll responses can arrive out of order; revision and epoch handling must prevent resetting the board to older state.

Time formats:

| Queue | Starting time / increment | Elo pool (ranked only) |
| --- | --- | --- |
| bullet | 1 minute + 0 | Bullet |
| blitz3 | 3 minutes + 0 | Blitz |
| blitz | 3 minutes + 2 seconds | Blitz |
| rapid | 10 minutes + 0 | Rapid |
| classical | 30 minutes + 0 | Classical |

The completion transaction writes a registered game's final history and updates both ratings exactly once. Both participants must have made at least one move before an otherwise eligible result can count. Repeated finalization, never-ready aborts, server restart and certain noncompetitive endings cannot change Elo. Four ratings start at 1200; a game uses K=32 and zero-sum rounded deltas. These are provisional OrbitChess platform ratings, not FIDE ratings. No strong cheat-detection guarantee is currently made.

### Baseline API reference

All non-health calls below are JSON POSTs; protected calls use `Authorization: Bearer <token>`. Inspect `server.cjs` for exact route list and `publicClient.ts` for DTOs.

| Route below `/v1/` | Purpose |
| --- | --- |
| GET `health` | Read-only feature capability flags, public reachability. |
| `session` | Issue temporary guest token. |
| `join`, `cancel`, `status`, `ready` | Find a same-mode, same-format match or keep current state in sync. |
| `move`, `premove`, `draw`, `resign` | Submit chess actions; server authorizes and validates. |
| `account/register`, `account/login` | Create pending credentials or sign in. |
| `account/verify`, `account/resend` | Use pending verification token; authorize only verification until complete. |
| `account/profile`, `account/history`, `account/game` | Verified player's own data and completed game archive. |
| `account/unblock`, `account/logout` | Change own block settings; revoke account access / sign out. |
| `chat` | Current verified ranked match chat, mute, block, reports. |

The origin allowlist is exact, not wildcard CORS. The production server accepts the expected Cloudflare ingress host and checks the edge IP header, rather than trusting arbitrary forwarded headers. The local listener binds to loopback on the host. Body-size, capacity and rate limits are important on a small Ubuntu server. CORS is not authentication; every protected route must independently validate the token and authorize the exact object, action and participant.

## 6. Account/data lifecycle and moderation

Registration stores a salted scrypt password hash, not the raw password. Baseline email verification uses a private eight-digit code (15-minute expiry), keyed proof, attempt limits, cooldowns and service/recipient send limits. A pending token cannot call ranked endpoints. A verified player token has a seven-day expiry, only a digest is stored, and a new login/sign-out invalidates the old session. The verified email is private, not a public identifier. All account-history queries require the authenticated participant. Never make a query accept a caller-supplied account ID as proof of authority.

Baseline relational model:

```text
accounts (id, normalized unique pseudonymous handle, email, credentials, verified date)
    |-- tokens (hashed capabilities, scope, expiry)
    |-- verification (keyed code proof, expiry, attempts)
    |-- verification_sends (rate-limit data)
    |-- ratings (account + category; Elo, W/L/D)
    |-- games (white account, black account; original SAN moves, FEN, status, result,
    |          started/ended, pre/post Elo; read through authorization checks)
    |-- player_blocks (blocker -> blocked)
    |-- chat_reports (reporter, accused, game, limited evidence, resolution)
    '-- chat_suspensions (account, expiry)
```

This is a conceptual diagram, not a schema migration. Inspect the actual SQLite schema in the source. Use prepared statements, constraints, indexes, bounded/validated input, and additive idempotent changes. Integrate related state changes in transactions. Never delete/reseed an existing production volume to make a migration work.

Ranked chat sends plain text, not trusted HTML. It is current-match only; guest matches and private archives don't include it. The server keeps bounded transient messages. Players can mute, block and report; blocking prevents future pairing/chat but doesn't cancel an active game or change Elo. Block relationships and report details are private. Reports retain limited server-captured context for review; ordinary unreported chat is memory-only. The owner reviews reports with the local operator CLI; no public admin endpoint. The baseline report retention is 30 days in the running service, with private backup retention managed separately.

## 7. How analysis and replay work

- `Game.moves` is the original SAN move sequence. FEN is the board snapshot; PGN is the portable game record. The server persists original history only.
- `reviewModel.ts` replays those moves using chess.js into positions. In the finished-game UI, `AnalysisPanel.tsx` asks the browser-local Stockfish worker to analyze positions. Evaluation output is normalized to White's viewpoint; the classifier calculates the loss relative to the player who moved.
- The UI shows approximate grades from Best/Excellent/Good through Inaccuracy/Mistake/Blunder. Brilliant candidates require conservative additional evidence and are not definitive tactical endorsements.
- Deep or whole-game review is asynchronous and cancellable; stop the worker on unmount and do not create it during live games. Stockfish recommendations must never leak into live rated play. The worker is also used separately in unranked bot practice.
- `VariationPanel.tsx` uses a **separate** hypothetical line from the selected position. Make alternative moves for either color, request an engine move, undo/reset/return to the original. An alternate move must never mutate the original moves array, save into the ranked archive, or call the live move API. The "Play from this position" control passes a copied move sequence in browser memory to the local Stockfish practice board, starting a separate unrated game from that point.
- Review shortcuts: Up = beginning, Down = end, Left/Right = previous/next original ply; right mouse drag draws arrows (right click highlights circles).
- Engine assets and corresponding source/license must remain aligned on version updates. `scripts/copy-postgame-engine.cjs` verifies the pinned engine source and NNUE hashes; keep GPLv3 notices and source access available.

### Estimated metrics

The enhanced analysis computes accuracy based on Stockfish evaluation loss per move, estimated separately for White and Black:

1. Convert centipawn evaluation `cp` to approximate White winning probability `P = 1/(1+exp(-cp/250))` (terminal/mate outcomes use the exact appropriate endpoint).
2. For a move, derive mover-relative nonnegative loss from adjacent evaluated positions, bounded to 0–1.
3. Move accuracy is `100 × exp(-3 × loss)`; per-side accuracy is the mean over analyzed moves, rounded to one decimal.
4. Display the coverage of each side. Mark partial analysis; don't present incomplete data as an entire game.
5. Illustrative game-performance rating is `400 + 2400 × (accuracy/100)^4`, rounded to nearest 50, only for a fully analyzed side with at least five moves. Use the unrounded accuracy input.

These are transparent **estimated** game-review metrics, not official Elo or a calibrated strength measurement; forced moves, game length and engine depth affect values. No change to account Elo, and no badge claiming a FIDE rating. The existing graph, grades, game summary and replay remain useful.

## 8. Accounts, profiles and friends

These features extend the baseline. Inspect the tagged code and current health flags for rollout status. Do not treat a merged branch or assumed provider configuration as deployed.

| Feature | What the UI should do | Invariants for the backend |
| --- | --- | --- |
| Password recovery | Request an email reset; confirm with an expiring credential and choose a new password. Return a neutral response regardless of account existence. | One-time, short-lived proof; throttle requests/guesses; no plaintext tokens at rest; invalidate prior sessions; retain account ID, ratings and games. |
| Google sign-in | Optional alternate provider, while username/password remains supported. | Server verifies provider identity/claims and OAuth state/nonce/redirect; fail closed until configured. Provider's stable subject ID, not matching email alone, identifies a linked account. |
| Google linking | Existing owner signs in first and explicitly links Google, then can use either method. | Verify both ownership paths; never silently merge accounts, duplicate ratings, or overwrite game records. No provider secrets in bundle or URL. |
| Player dashboard | Rating progression, recent games, win/loss/draw and per-format stats. | Use durable stored game results/rating deltas, not invented or client-computed rating history. |
| Friends | Pending outgoing/incoming request, accept/remove, privacy-aware online indicator, challenge to a timed match. | Authorization per relationship, blocks enforced, bounded invitations and no duplicated seats if queue and challenge race; no unsolicited global DM. |
| Public directory | Search handles, open public profiles, show only opted-in data. | Verified pseudonymous accounts only; disclosed public-profile default for new signups (opt-out), older accounts unchanged, minimum returned fields, pagination and exact visibility checks on both profile and history queries. |
| Shared replay | Open permitted completed games in existing review UI. Navigate saved moves and analyze alternatives. | Both participants' profile and history opt-ins respected; no active analysis, email, internal ID, token, moderation evidence or bypass via an unguessable link. |

### Account and community API and storage reference

| Route below `/v1/` (POST) | Authorization and behavior |
| --- | --- |
| `account/reset-request`, `account/reset-password` | Request reset by email; exchange the one-time 43-character code with a new password. Generic response for request; keep account ID/history unchanged. |
| `account/google-start`, `account/google-finish` | Explicit login/register/link intents; frontend callback, server validates Google identity, PKCE, nonce, state and tab-session binding. Linking requires verified player bearer and current password at start, same bearer at finish. |
| `players/head-to-head` | Shared completed game history only within the participant and privacy rules. |
| `players/search`, `players/profile`, `players/game` | Optional verified bearer; only authorized public-safe directory/profile/completed-game details. Block relationships enforced for authenticated viewers. |
| `social/dashboard`, `social/privacy`, `social/friend`, `social/challenge` | Verified bearer; personal data/statistics, visibility toggles, consent-based relationship changes and direct match invites. |

The social upgrade adds `player_privacy` (storage defaults false; current signup form explicitly sends the checked public-profile preference, history and presence remain false) and `player_friends` (canonical pair with sender and accepted timestamp). Online presence reflects recent authenticated activity, lasts about 45 seconds and doesn't expose exact last-seen timestamps. Challenges are bounded in-memory invitations valid for two minutes; recipient acceptance starts a direct timed **unrated** match, so friendly challenges cannot farm competitive Elo. Own game archive access remains independent from public-history permissions. Blocking restricts signed-in interaction and discovery; anonymous visitors can still access opted-in public content, so disable public sharing if you want to hide it.

Frontend entry points: `/dashboard`, `/players`, `/players/:handle`, public review at `/review?public=1&id=<game-id>`, and challenge game `/play?mode=ranked&challenge=1` (attach to accepted friend match; no automatic competitive queue). Keep routes and rewrites synchronized and don't allow an unaccepted link to create a match.

The Google web callback uses `https://chess.devorbit.co.za/account`. A provider's verified stable subject identifies a previously linked account. New Google registration requires verified authoritative Gmail/Workspace identity; ordinary password and verification remain supported. Google claims are validated in the backend, never accepted from client JSON. The link flow requires the existing user to prove current-password ownership, not merely present a matching Google email. See [ACCOUNT_SECURITY.md](ACCOUNT_SECURITY.md) for exact setup and recovery checks; configure the Google provider only on the appropriate owner's test/production project.

Public links are not permission checks. Changing a privacy setting must take effect on the API immediately even when someone knows the old link. Hiding a button is not enough. Don't leak hidden data through list counts, opponent names in history, error differences, or cached logs. Presence should represent recent activity, not false exact live status; respect its visibility control. Friend challenges are not permission to contact a player outside the platform.

## 9. Tests and quality gate

Run these from repo root after installing dependencies. They cover both legacy and hosted/public runtime boundaries.

```bash
# The local database must be disposable; use a fresh filename in a private temp directory.
dbdir=$(mktemp -d)
DATABASE_URL="file:$dbdir/ci.sqlite" corepack yarn@1.22.22 prisma-push
node scripts/patch-movex.cjs
corepack yarn@1.22.22 tsc-web
corepack yarn@1.22.22 tsc --noEmit -p apps/orbitchess-frontend/tsconfig.json
corepack yarn@1.22.22 test --runInBand
node --test scripts/matchmaking.test.cjs scripts/local-video.test.cjs \
  scripts/private-turn.test.cjs scripts/mobile-layout.test.cjs \
  scripts/movex-sync.test.cjs scripts/hosted-gateway.test.cjs \
  scripts/hosted-access.test.cjs scripts/review-model.test.cjs scripts/practice-position.test.cjs \
  scripts/puzzle-model.test.cjs scripts/player-hub.test.cjs scripts/opening-model.test.cjs
npm test --prefix deploy/public
corepack yarn@1.22.22 vercel-build
```

The pinned Movex compatibility patch guards the locked engine version. Don't change lockfiles or engine pins casually. CI checks type safety, Jest, native Node tests and the actual Vercel build without deploying or using real SMTP. State exact test results in your PR, including failures.

### Required manual checks for UI work

- Test the exact entry point users click (direct route reload as well as in-app link).
- 320px and 390px phone widths; tablet and desktop. Both portrait and landscape if touching match layout. Keep the complete chessboard visible and controls usable; never sacrifice touch targets.
- Keyboard navigation, focus states, screen-reader labels, contrast and sensible error/empty/loading states.
- Check browser Console and Network: unexpected errors, missing assets, failed API calls and worker lifecycle.
- Two independent sessions: guest queue, legal moves, opponent sync, clocks, draw/resign, reconnect, queue isolation.
- Verified account fixture: choose format, e4/e5, Black resigns; the equal-rated players should get +16/-16. Check saved PGN, replay and per-format ratings; guest games must stay unrated.
- Review a finished game; analyze full/partial game, inspect graph, choose a position, explore alternate line, return; ensure original PGN and history stay unchanged. No Stockfish analysis while live human game is ongoing.
- Authentication: denied/expired/replayed token, bad verification, incorrect password, logout/relogin seat transfer; recovery and OAuth linking require regression for enumeration, expiry/consumption, session revocation, link mismatch/conflict and unchanged history.
- Community: synthetic requests and consent, pending/accept/remove/block, hidden profile and direct game URL denial, public-safe directory payloads, same challenge not accepted twice, no double pairing or rating leak.
- If changing media, test explicitly opted-in synthetic media in the **private** stack. No real camera permission until a person chooses Preview/Enable; stop tracks on Leave or disconnect.

Server tests should use a fake clock when testing timers, fresh account stores and synthetic `@example.invalid` data. Never email real users or create live accounts to exercise CI. Add a focused regression test for every bug. Use a temporary DB and fake SMTP capture to test schema changes across restart, and a mock provider to test OAuth failure cases.

## 10. Deployment and infrastructure (maintainer only)

Friends do **not** need GitHub write/admin rights, Vercel/Cloudflare passwords, SSH or production database access to contribute.

The Git-connected Vercel project builds the repository root, Framework Other, `CYPRESS_INSTALL_BINARY=0 yarn install --frozen-lockfile --non-interactive`, `yarn vercel-build`, output `dist/orbitchess-frontend`. No private backend data should appear in build env or bundle. Vercel previews deliberately cannot reach the live API; use the local test build. Direct URL routes need matching rewrites in `vercel.json`. Preserve the CSP and add only narrowly required sources for integrations.

After a PR is reviewed/merged and exact-main CI/Vercel pass, a frontend-only change doesn't require rebuilding Ubuntu. Backend changes do. Before a migration, backup and verify restore into isolated storage; let active games finish. Then the owner runs this on their Ubuntu machine:

```bash
cd ~/Documents/OrbitChess
git pull --ff-only
# Example for the current production flags: Bot Arena on, video pilot off.
ORBIT_BOT_ARENA=1 ORBIT_VIDEO_PILOT=0 docker compose -f deploy/public/compose.yml up --build -d lobby
curl --retry 6 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:4290/v1/health
curl -fsS -H 'Origin: https://chess.devorbit.co.za' https://chess-api.devorbit.co.za/v1/health
```

Confirm the capability flags appropriate to the deployed version. Keep the desired pilot flags explicit on every Compose recreate; both default to off. If an approved private video pilot is running, follow [VIDEO_PILOT.md](VIDEO_PILOT.md) instead of blindly changing its flag. The public lobby has an independent tunnel container; its orphan warning during this rebuild is normal. **Never use --remove-orphans, down -v, docker volume prune or delete account-data.** Keep only the single active lobby writer. Restarts abort unfinished rated matches without applying Elo; do not restart during active games.

The tunnel routes only the exact hostname to Docker service DNS `lobby:4290`, with the expected host header and no API caching/rewrites. The connector connects outward; the lobby's mapped port is loopback-only. See [PUBLIC_PLAY.md](PUBLIC_PLAY.md) for owner's initial tunnel configuration and [EMAIL_AND_BOTS.md](EMAIL_AND_BOTS.md) for SMTP. A fresh contributor should not configure either against production.

SMTP config uses the actual authorized mailbox login and From alias, written to the account volume through a hidden prompt; never share or place credentials in Git, screenshots, shell history or Vercel. OAuth provider configuration likewise belongs in owner-only backend storage. The Google capability is gated by `/data/google.json`; after upgrading the lobby the owner can use `bash deploy/public/configure-google.sh` and restart **only the lobby**, with active matches finished. Check `googleSignIn:true` and `passwordRecovery:true` as applicable; password recovery relies on configured SMTP. No real provider call is needed for ordinary development or CI; use provider mocks and synthetic identities. Google login must remain unavailable without verified provider configuration.

### Database/backup safety

The `account-data` volume contains SQLite including WAL data, persisted hashed credentials, player email and game/moderation records. It also holds private mail configuration and verification key separately. A raw copy of the active SQLite file can omit WAL commits. Use SQLite's online backup API, then copy the backup out privately; [ACCOUNTS.md](ACCOUNTS.md) contains the source-verified exact commands.

An owner-only backup contains sensitive data. Encrypt/protect it, verify it by restoring to a separate test location (e.g. integrity check and read-only schema/game count), manage retention, and never share it with contributors. A DB-only backup does not include the separate SMTP config and verification secret. Treat recovery of those secrets as a separate owner-managed operation. Never attach an old DB to a running production writer, and do not roll back to code that could bypass newer authorization/privacy checks.

### Troubleshooting

| Symptom | Check first |
| --- | --- |
| Guest queue offline | Exact frontend origin, both health calls, lobby logs; allow transient startup time. |
| Works locally, not at live URL | Vercel actual main commit, backend version/capability flags, DNS/tunnel host and CORS; do not weaken origin guards. |
| Direct route returns 404 | SPA rewrites in vercel.json plus client router. |
| Two windows never pair | Different time control/mode or same browser session; use independent profiles and same queue, not copied tokens. |
| Verification mail missing | Private owner SMTP config, actual login rather than unsupported alias, provider spam/delivery, cooldown. Local tests always mock email. |
| Engine asset unavailable | Generated engine files, WASM worker requests, CSP, pinned source/download step. |
| Camera preview but no remote video | In the appropriate private relay or invited pilot: Tailscale connectivity, consent, private relay, autoplay and browser media permissions. Do not publish TURN. |
| Docker orphan warning | Existing tunnel is intentional; don't remove it or any volumes. |

## 11. Security and privacy rules for everyone

1. Test with synthetic data and your own devices. No production credentials, tokens, live email lists, screenshots of personal information, or account backups.
2. Keep sessions and credentials private; no token in logs/query parameters/PGN, no password reset code or Google client secret in frontend.
3. Authorize **every object access**, including game archive, hidden profiles, friends, challenges and reports. Never use UI visibility alone.
4. Guard against abuse: bounded requests, limits, no arbitrary URL fetch or user code execution, escaped plain text, safe SQL parameters, no widening public network exposure.
5. Keep unrestricted public camera/mic disabled; only approved adults on the explicitly configured private video pilot may participate. Public stranger video is separate future work requiring consent, trusted moderation/reporting, age policy, relay/privacy/bandwidth review and tested safe exits. The private pilot is not authority to activate public media.
6. Don't add third-party analytics, remote AI calls, external SDKs, or paid services without agreement and license/privacy review.
7. If you find a vulnerability or secret, don't test against real data or publish the exploit/secret in an issue. Report privately to the maintainer with a synthetic reproduction and suggested fix.
8. Preserve MIT attribution, original project history, and Stockfish license/source. Follow the [Code of Conduct](../CODE_OF_CONDUCT.md). Volunteer open-source contributions are separate from job applications/client work.

## 12. Contribution workflow

1. Pick a small issue in the [OrbitChess repository](https://github.com/Heisenburg-z/OrbitChess/issues). Comment with intended scope and test plan; check if someone else is already working on it. No repo write/admin permission is required to use a fork.
2. Sync your fork from upstream/main; create one focused branch per task. Avoid unrelated refactors and lockfile churn.
3. Make the change, add tests, and run the quality gate. For UI changes, include screenshots at 320px/390px and desktop, with fictional users. For backend work, include tests showing both successful and denied actions.
4. Commit and push to **your fork**, then open a PR to Heisenburg-z/OrbitChess:main. The project maintainer reviews, merges, and deploys; contributors don't self-deploy.
5. Address review comments, rerun tests, and keep your branch up to date. Don't force-push shared branches.

```bash
git status --short
git diff --check
git add <files-you-changed>
git commit -m "Fix: describe focused OrbitChess change"
git push -u origin feature/short-description
```

A useful PR template:

```markdown
## What / Why
Fixes #<issue> (or refs #<issue> if partially addressed).

## Changes
- User-facing behavior
- API/schema effects and compatibility (if applicable)
- Privacy/security considerations

## Verification
- Automated commands + actual results
- Browser/device checks and synthetic screenshots
- Known limitations / not tested

## Release
- Frontend only OR lobby rebuild required
- Migration/backup, configuration changes and rollback considerations
```

## 13. Good initial assignments for the team

These are suggestions, not assignments already claimed. Agree scope with the maintainer before writing code.

| Track | Starter work | Acceptance evidence |
| --- | --- | --- |
| Frontend & accessibility | Audit account/review/lobby at 320/390/1366 CSS px; align emerald/charcoal typography and keyboard navigation. | Full board visible, no overflow, accessible labels, before/after images and focused regression. |
| Full-stack player dashboard | Verify real rating progression and time-control breakdowns; improve empty/loading/error states and privacy toggle UX. | Fixture with multiple rated games; actual historical values; no guest/aborted Elo. |
| Backend reliability | Add race tests for reconnect, pending challenge, premove and already-finished match; improve error handling without changing legal chess rules. | Deterministic tests proving exactly one seat/result. |
| Analysis UX | Improve review keyboard controls, graph context, explanation and responsive engine statistics. | Both colors, partial analysis, short games, original PGN invariant; no engine during live play. |
| Auth & privacy QA | Test reset abuse, stale sessions, mock OAuth linking and opt-in profile/history visibility. | Expired/consumed and malicious cases denied; existing ratings unchanged; no real email/identity. |
| DevOps/documentation | Write disposable test harness improvements, CI troubleshooting, backup-restore smoke tests using synthetic DB. | Repeatable instructions and verified fixture recovery, no live Docker commands. |
| Private media | Improve two-device consent/leave behavior and mobile layout in the private stack only. | Generated test media, correct cleanup, no public exposure. |

Larger roadmap: strengthen fair-play and moderation, verify real cross-device video within the controlled adult pilot, harden backup/restore and reliability, and mature the **separate** authenticated Bot Arena protocol; see [ROADMAP.md](ROADMAP.md). Never upload/run arbitrary executable bot code on the lobby or permit bots into human rated matchmaking. Keep the project chess-first and affordable.

---

**First-day checklist:** fork → build loopback test frontend → run disposable backend → pair two guest profiles → try practice/review → read your issue's code → small PR with tests. Ask the maintainer about a blocked task, not for their production credentials.
