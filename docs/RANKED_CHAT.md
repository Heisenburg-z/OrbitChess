# Ranked match chat and safety

Verified accounts can exchange short text messages only with the current
ranked opponent. There is no public/global chat, direct messaging, private
message inbox, attachment upload, link preview, or camera/mic. Guests and
practice bots have no chat; archived games do not contain chat. HTML and
URLs are displayed as plain text. Do not share personal or contact details.

## Player controls

- Send up to 200 characters per message, four messages per ten seconds and
  at least a second apart, up to 50 per player per match. Client retries carry
  a unique message ID; a retried message is not delivered twice.
- Mute hides the opponent's messages in the current match; unmute restores
  the view. Block stops both directions of chat and prevents future ranked
  pairings between those accounts. Blocking does not cancel the current game,
  penalize either rating, expose the block list to opponents, or disclose
  either account's email. Manage and unblock players in the player dashboard.
- Report misconduct during a match or after it ends, before leaving the
  result screen (up to the usual five-minute completed-room retention). Choose
  a reason; up to the opponent's 20 most recent messages are included as
  server-captured evidence. A report is private and does not automatically
  suspend anyone or affect Elo. Five reports per account per day and one per
  match are allowed. Use mute/block immediately if needed.
- Chat messages remain in memory only for the retained match. Reports,
  blocks and time-limited chat suspensions are stored in the private existing
  account SQLite volume. Report records including evidence are deleted after
  30 days by hourly cleanup while the lobby runs; private database backups may
  retain older snapshots. Reports are not exported with PGN or shown in game
  history. Backups must be private and managed with an appropriate retention
  period.

## Operator review (Ubuntu)

The report queue is private and local to the owner. No moderation URL or
public admin API is exposed. The operator should check the queue regularly
and assess context fairly. The CLI runs inside the existing lobby container
with access to its private database. It does not reopen/abort games.

```bash
cd ~/Documents/OrbitChess
docker compose -f deploy/public/compose.yml exec -T lobby node moderate.cjs list
docker compose -f deploy/public/compose.yml exec -T lobby node moderate.cjs show REPORT_ID
```

Replace REPORT_ID with the report identifier shown in the list. If review
warrants a time-limited chat suspension, run the following with the actual
reported player's username and duration (1–720 hours; here 24 as an example).
It stops this player's match chat, not their chess/rating access.

```bash
docker compose -f deploy/public/compose.yml exec -T lobby node moderate.cjs suspend PLAYER_USERNAME 24
docker compose -f deploy/public/compose.yml exec -T lobby node moderate.cjs resolve REPORT_ID
```

To end a suspension early after review:

```bash
docker compose -f deploy/public/compose.yml exec -T lobby node moderate.cjs restore PLAYER_USERNAME
```

If no action is warranted, simply resolve the report. Never publish report
contents, account backups or credentials to GitHub. A report is not proof.
Operator review is manual; there is no automatic moderation or reporting
notification yet. Keep this beta small and review the queue. Cameras and
microphones remain private-testing only pending a separate media safety pilot.

## Rollout and test

After the PR is merged, let active matches finish. Use the normal lobby rebuild
(the existing data volume is migrated additively; backup first as in
[ACCOUNTS.md](ACCOUNTS.md)). Do not stop or remove the tunnel or volumes.

```bash
cd ~/Documents/OrbitChess
git pull --ff-only
docker compose -f deploy/public/compose.yml up --build -d lobby
curl --retry 6 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:4290/v1/health
```

Expect `"rankedChat":true`, `"accounts":true`, `"emailVerification":true`,
and `"social":false`. Older lobby versions continue to play ranked chess
without chat until upgraded. Email setup is unchanged.

Use two verified test accounts: start the same rated format; send a short
message, mute/unmute, report a synthetic message, block, finish the game;
inspect the report locally and unblock from the dashboard. Ensure a guest
match shows no chat. Report tests must use a disposable database or clearly
identified test accounts and should not be used to suspend actual players.
