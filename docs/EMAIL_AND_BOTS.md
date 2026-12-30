# Email verification and practice bots

## Verify players before ranked access

The account database migrates in place. Existing username-only accounts keep
all their progress, but their previous player tokens no longer authorize
ranked play or history until the owner signs in and verifies a private email.
New registrations are pending until the email challenge succeeds. A pending
token (30 minute expiry) cannot access profile/history or human matchmaking.
Registered verified sessions, guest matchmaking, and offline-on-device bot
practice remain independent.

Verification uses an eight-digit code generated with Node crypto, valid for
15 minutes, stored as a keyed HMAC proof with a per-code salt, never as plaintext.
Five guesses are allowed per code; resend requires at least one minute and
is limited to three messages per account or recipient per hour and 60 service-wide.
A revoked or consumed verification token cannot be reused. Only one verified
account may own a normalized email. The code does not grant access to another
account, and no raw code, full email or credential is sent to opponents.
The email is used only for account verification, not marketing. Password
recovery remains a separate feature.

## Connect your existing DevOrbit SMTP mailbox

Use one of these From addresses:
- `noreply@devorbit.co.za` (recommended if created and permitted as a sending alias)
- `thapelo@devorbit.co.za`

The **SMTP username is the actual mailbox login**, not an alias with no
password. If noreply is an alias of info@devorbit.co.za, make sure it can be
used as a From address by that account. The existing Absolute Hosting SMTP
hostname is `s1.ahmail.co.za`, authenticated STARTTLS on port 587. Use the
actual hostname supplied by your mail provider if different.

For first-time setup, when no matches are active, run on Ubuntu. For an existing deployment preserve the enabled pilot flags from the [maintainer upgrade checklist](CONTRIBUTOR_HANDBOOK.md#10-deployment-and-infrastructure-maintainer-only) on any recreate:

```bash
cd ~/Documents/OrbitChess
git pull --ff-only
docker compose -f deploy/public/compose.yml up --build -d lobby
bash deploy/public/configure-mail.sh
docker compose -f deploy/public/compose.yml restart lobby
curl --retry 6 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:4290/v1/health
```

Use the script's hidden password prompt. Do not paste mailbox credentials into
chat, source code, GitHub, Vercel or shell commands. The script verifies SMTP
connection and authentication without sending an email, then atomically stores
the config with mode 600 in the private existing account-data volume
(`/data/mail.json`). Only the lobby is restarted. Its independent tunnel
is not restarted; the orphan warning is expected. Never use --remove-orphans,
down -v, or volume deletion. SMTP configuration persists across future builds.
The private verification key (mode 600) is stored separately as
`/data/verification.key`; it is not included in a database-only backup.
If lost, outstanding codes will need to be resent; verified accounts and ratings
remain valid.

The health result should advertise `emailVerification:true`,
`accounts:true`, `ranked:true`, and `mailConfigured:true`. A missing
mail config prevents creating new accounts; existing verified accounts can log
in and guests and bots still work. TLS or authentication errors are reported
without leaking SMTP secrets. A successful SMTP authentication alone does not
establish that an alias is allowed to send. After configuring, confirm with
your own email address that the code actually arrives (including spam folder),
the pending session cannot enter ranked chess, correct code unlocks your account,
and an incorrect/expired code is rejected.

## Stockfish practice bots

Visit **Practice bots** from the home or account screen at
https://chess.devorbit.co.za/bots. Choose a fictional character and your color:
Pip (Beginner), Nova (Easy), Rooko (Intermediate), Vex (Advanced) or Orbit Prime
(Expert). These use the unchanged Stockfish 19 Lite Skill Level
0, 5, 10, 15 and 20 respectively with bounded per-move search. These are
relative difficulty presets, not guaranteed Elo ratings. Click/tap or drag to
move, choose promotions, and resign/restart or download the original PGN.
The engine runs locally in one browser worker, so it does not add CPU load to
the Ubuntu lobby. Bot games are unranked and never written to player history;
human matchmaking and review are separate. This is not Bot Arena (external bot
competitions). No camera or microphone access is requested.

## Release checks

Run `npm test --prefix deploy/public` and frontend TypeScript / CI. Test
new enrollment and legacy migration using synthetic emails only; integration
tests capture verification email in memory and never contact a real mailbox.
Real Absolute Hosting delivery is only verified after the owner configures its
credentials and completes a verification on an email they control.
