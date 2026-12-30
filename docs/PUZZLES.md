# Daily puzzles and tactical training

A frontend-only, unrated feature accessible on the hosted homepage and at
`/puzzles`. No account, Stockfish worker, live API call, database migration,
or additional runtime network service is needed.

- **Daily challenge:** the same position for all visitors on the same UTC date;
  the bundled 96-puzzle sequence repeats after 96 days. It does not claim to be
  the current Lichess daily puzzle. A mounted page checks the UTC date every
  30 seconds and when refocused.
- **Training:** filter puzzles by eight themes and three difficulty bands;
  advance to another challenge with unsolved ones prioritized.
- Select a piece/destination by tap, mouse, or keyboard. Arrow keys move
  focus; Enter or Space selects a square. Desktop piece drag is supported.
- The move is validated by chess.js. A correct move automatically plays the
  bundled opponent reply. A legal but incorrect move leaves the position
  unchanged. Any checkmating move is accepted on a mate-in-one puzzle.
- Hints highlight the expected piece. Revealing the solution shows its SAN
  moves and the tactical theme, without awarding a solve. A subsequent
  successful retry is credited.
- Progress is stored only in this browser under `orbit-puzzles-v1` in
  localStorage: unique UTC solve dates and unique training puzzle IDs. A
  daily streak counts consecutive solve dates ending today or yesterday. No
  sync, public leaderboard, identity tracking or Elo changes. If storage is
  unavailable, play still works in the mounted session.

## Puzzle data and license

`apps/orbitchess-frontend/public/puzzleData.ts` contains 96 selected rows
from the [Lichess open puzzle database](https://database.lichess.org/#puzzles),
downloaded 2026-12-30 from
`https://database.lichess.org/lichess_db_puzzle.csv.zst`.
The Lichess database exports are published under CC0 (public-domain dedication).
The selection sampled the initial 4 MiB compressed range, decoded complete CSV
rows, then used a seeded shuffle (20261230) to choose four distinct puzzles
per theme/rating band. Selection bounds: popularity >= 90, at least 500 plays,
2–8 UCI moves including setup, even line length, and source rating 650–2200.
Non-mate theme rows exclude mate tags. The eight themes are mate in one, mate
in two, fork, pin, skewer, discovered attack, promotion and endgame. Difficulty
bands are below 1200, 1200–1699 and 1700–2200. These are source puzzle ratings,
not estimates of a player's skill. Only ID, FEN, moves, source rating and
selected theme are retained; source game URLs and player information are not
bundled. The copyright/license notices of existing OrbitChess assets remain.

Each source FEN is the position **before** the setup move. Apply the first UCI
move, orient the board to the new side to move, then validate player moves
and apply the recorded reply. The source is a single best line; for other
tactical themes we follow the curated line, not independent engine analysis.
The exception is any valid mate in one. Theme explanations describe general
tactics and reveal the verified SAN line rather than claiming a separate
engine evaluation.

## Tests and release

Run `node --test scripts/puzzle-model.test.cjs` after installing the locked
root dependencies. The tests validate every line with chess.js, alternate
mates, legal/wrong moves, UTC rotation, filters, reveal and streak semantics.
Run the normal hosted build and CI. Direct visits to `/puzzles` require the
included Vercel SPA rewrite. If using the contributor handbook's loopback
static server, include `/puzzles` in its route fallback. This is a
frontend-only change; no Ubuntu/Docker restart and no credential setup.
