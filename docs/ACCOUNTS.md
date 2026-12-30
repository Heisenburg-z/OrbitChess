# OrbitChess player accounts and ranked beta

The existing anonymous guest lobby stays available. Signed-in players get a separate
timed queue, a private dashboard, saved games and provisional Elo. Ranked text chat includes mute, block and report controls. Public leaderboards, community and Bot Arena have separate authorized endpoints; normal ranked games never enable camera/mic. The invited video pilot is separately configured and unrestricted stranger video remains disabled.

## Install on the existing Ubuntu host

For a fresh installation, deploy the reviewed static frontend. For an existing deployment use the [maintainer upgrade checklist](CONTRIBUTOR_HANDBOOK.md#10-deployment-and-infrastructure-maintainer-only) to preserve enabled pilot flags. When no games are active:

```bash
cd ~/Documents/OrbitChess
git pull --ff-only
docker compose -f deploy/public/compose.yml up --build -d lobby
curl --retry 6 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:4290/v1/health
```

Expected fields: `"accounts":true,"ranked":true,"social":false,"emailVerification":true,"rankedChat":true`.
New enrollment additionally needs `"mailConfigured":true`; see the SMTP guide.
The Compose project adds a private named volume `account-data` mounted at
`/data`. The SQLite WAL database is `/data/accounts.sqlite`; it never touches
DevOrbit Hiring or Build databases, the legacy video stack, or the tunnel.
No database port, paid service or Vercel secret is required. SMTP is configured privately in the lobby data volume. Keep one active
lobby writer. The tunnel orphan warning is expected; **never use --remove-orphans**.
The backend image remains non-root with a read-only root filesystem and a
writable data volume only. The 256 MiB memory limit includes at most two
concurrent asynchronous scrypt derivations.

If database initialization fails, the lobby still offers guest games and
advertises `accounts:false`. Inspect lobby logs without printing private tokens
or player data. Never delete the account-data volume or use `down -v`.

## Account and game rules

- Username/password plus email verification: a pseudonymous username
  (3–24 letters/digits/underscore), private email and a password at least
  12 characters. Sign in with the username or verified email (up to 254
  characters); pending accounts sign in by username. A pending account may only request/submit an eight-digit
  code until verification succeeds. Old username-only accounts must verify
  on their next login; their existing ratings and game history are preserved.
  Passwords are salted scrypt hashes (16-byte salt, N=16384, r=8, p=1). Only
  verified users get a player token: SHA-256 digest at rest, seven-day expiry,
  one valid login, revocation on sign-out. Pending tokens last 30 minutes
  and cannot join ranked play or access saved games. Verification code
  proofs use a separate secret key and 15-minute expiry, five attempts,
  one-minute resend cooldown and per-recipient/account/service send limits.
  Email is not displayed to opponents or used for marketing. Password recovery,
  account deletion and stronger anti-abuse tooling are future milestones.
  See [Email verification and practice bots](EMAIL_AND_BOTS.md) for setup.
- Separate guest and signed-in matchmaking; exactly one seat per account.
  Signing in on another device can transfer the active account session.
  Ranked matching is initially FIFO within an identical time format, skipping blocked pairs. No rating
  proximity or public leaderboard yet.
- Four Elo pools start at 1200: Bullet, Blitz (3+0 and 3+2 share one pool),
  Rapid and Classical. K=32 and zero-sum rounded deltas. Results are provisional,
  not FIDE ratings, and no claim of anti-cheat detection is made.
- A game is eligible after both players have made at least one move. A server
  checkmate, resignation, mutually agreed draw, chess draw, timeout, or one
  player's disconnect can count; a never-ready room, pre-move abort, both-player
  disconnect, session or move limit, and server interruption never affect Elo.
  The final game ID is unique, and history and both players' rating updates
  commit in one SQLite transaction; repeated finalization is a no-op.
- There are 5,000 account slots initially; manage storage and capacity before
  opening a large service. Guest games are not linked or stored. In a restart,
  unfinished registered games are marked aborted without changing ratings;
  their last durably saved moves remain readable. Completed game data,
  session tokens and ratings persist in the named volume.
- Only participants can list or review their saved matches. The PGN contains
  their chosen public usernames and original moves/result. It never includes
  passwords, tokens, internal IDs, or alternate analysis lines. Full-game
  analysis and variations work on a saved game, using the same browser-local
  Stockfish worker.

## Back up the SQLite database

Run from the repository root on Ubuntu. Run each command successfully before proceeding; stop on any error. SQLite's online backup includes
committed WAL data. Use a private destination; the file contains credential
hashes, private email addresses and account/game/moderation data and must not be committed or sent.

```bash
umask 077
mkdir -p ~/orbitchess-backups
docker compose -f deploy/public/compose.yml exec -T lobby node -e "const {DatabaseSync,backup}=require('node:sqlite');const db=new DatabaseSync('/data/accounts.sqlite',{readOnly:true});backup(db,'/tmp/accounts-backup.sqlite').then(()=>db.close()).catch(e=>{console.error(e.message);process.exit(1)})"
dest=~/orbitchess-backups/accounts-$(date +%Y%m%d-%H%M%S).sqlite
docker compose -f deploy/public/compose.yml exec -T lobby cat /tmp/accounts-backup.sqlite > "$dest.partial"
python3 -c 'import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); assert db.execute("PRAGMA quick_check").fetchone()[0]=="ok"; db.close(); print("Backup verified on host: ok")' "$dest.partial"
chmod 600 "$dest.partial"
mv "$dest.partial" "$dest"
docker compose -f deploy/public/compose.yml exec -T lobby rm -f /tmp/accounts-backup.sqlite
```

Before any future schema migration, verify a backup in a separate directory,
never restore into the active database while the lobby is running.

## Test the public flow

1. From two independent browser sessions, open the player dashboard and create
   different test usernames using newly generated test passwords and controlled
   email addresses you own. Verify the received codes before continuing.
2. Verify both show four 1200 provisional ratings. Queue the same format, play
   e4/e5 and resign with Black. White Rapid = 1216; Black Rapid = 1184.
3. Back to dashboard: match appears for both, with +16/-16 and opponent's
   username. Reload, open the past game, review it, analyze, download PGN.
4. Guest mode remains an independent queue and does not change ratings.
5. Denied credentials/missing session should never expose another player's
   details. A re-login should transfer, not duplicate, a seat.
6. See [Ranked chat and moderation](RANKED_CHAT.md) for the chat smoke test and moderation workflow.
7. Do not use real player data for test fixtures or restart while games are in
   progress. Social/video remains gated until consent, reporting/blocking,
   moderation, credential-scoped signaling and cross-network relay are verified.

Run regression tests: `npm test --prefix deploy/public` and
`node --test scripts/review-model.test.cjs` after the root dependencies are installed.

### Leaderboards

The public `/leaderboard` page uses the existing SQLite ratings and public
profile preference; no new migration. The new signup form checks public
profile by default and clearly discloses visibility, with an opt-out before
email or Google registration. Existing accounts and pending signups are
unchanged, and old clients that omit this preference remain private. History
and presence stay private. Enable or disable **Public player profile** under
Dashboard privacy settings to appear. Verified accounts with no rated games in
the selected category are listed as unranked, using the provisional 1200 rating.
Bullet, Blitz (3+0 and 3+2), Rapid and Classical use independent Elo standings.
Only completed rated results change the rating; ties share a rank. Rankings
are recalculated per request, pagination returns at most 20 players, and signed-in
views exclude blocked relationships (ranks remain global). Private accounts can
view their own rating but are not published. Anonymous views only show the
explicitly public usernames and rated statistics, never account IDs or email.

### Public head-to-head history

Authenticated players can open another player's profile to see their shared
head-to-head statistics. Completed match pages also link to a two-player
comparison (including for anonymous viewers of a public replay). The API
applies the same verified profile, both-player public history, block and
completed-game rules as the public archive, before calculating totals or
returning up to 20 games. No private history contributes to the displayed
wins, draws, losses or count. Private or unavailable comparisons return
no results or counts; users can independently opt in or out.
