# Opening Lab

Visit `/openings` from the home lobby, or use the opening link in a finished-game
review. The library includes 3,865 named lines across all five ECO volumes.
Search by opening name, ECO code, or SAN moves. Browse popular lines, step through
the position, flip the board, or tap legal moves to create a custom branch. The
named continuations list counts library entries matching that exact move order
and is **not** a popularity database, engine analysis or win-rate ranking.

Save a complete selected or custom line for White or Black. My repertoire stores
up to 64 lines, with completed and perfect-recall counts, on the current browser.
The trainer plays the opponent's recorded replies automatically; a different
legal move is a recall miss and does not change the board. Hints highlight the
recorded move. Training requires at least one move for the chosen color. Delete a
line or clear browser storage to remove its local progress. This data is not
synced to player accounts, ratings, or servers.

Opening identification in completed-game review, Study Room, Opening Lab,
and local bot practice compares legal board positions
(piece layout, side to move, castling rights, and en-passant rights), not just
SAN prefixes, so common transpositions are recognized. It uses the latest
named position in the original game; a later unnamed position does not erase
the opening. Recognition is bounded to the library’s 48-ply opening horizon.
A purple book icon means the **played move** is an actual,
legal predecessor-position / SAN continuation in the named opening library
at the same 1-based opening ply. Equal-depth transpositions qualify when that
edge is represented; reaching a named position alone does not make the entering
move a book move. Repeating a position later cannot inherit an earlier book
badge, and custom starting FENs are not identified as standard openings.

Book membership is distinct from engine quality: a book move can also receive
any Stockfish grade. Review displays a separate book count for each player;
accuracy, estimated performance and engine-grade counts are unchanged. A
purple played arrow is used before an engine grade is available; when graded,
the played arrow keeps its existing grade color and the book badge remains.
No opening label, book badge, suggestion, or opening-data fetch occurs in an
unfinished public human game. Local study/practice and completed games show
only played annotations, not an engine recommendation.

## Source and build

[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings),
commit `468fab651fdf9d85683f1536b60a90c069b45c32`, is vendored unmodified as
ECO TSVs in `data/openings/` under the CC0 public domain dedication. See the
data README for attribution. There are no Lichess API requests, paid services,
engine queries, private account operations or backend migrations.

The hosted frontend build uses `scripts/build-opening-data.cjs` and the existing
chess.js library to validate the named PGNs and generate `opening-data.json`,
including the legal, position-and-ply-indexed book continuations. The browser
never replays the entire corpus to build an index.
The browser fetches the same-origin static asset on the Opening Lab or finished
review, keeping game histories and training progress local. Future dataset updates
should pin a reviewed upstream commit, update the attribution, and rerun all
opening-model tests before deployment.

Run `node --test scripts/opening-model.test.cjs` after installing the locked
frontend dependencies. The test checks all source lines, transposition matching,
search, exact book edges and transpositions, custom FEN exclusion,
continued fair-play gates, bounded repertoire storage, both colors' drills and the
hosted route. The PR is frontend-only; no lobby rebuild is required.
