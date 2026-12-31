# Study Room and PGN import

Visit `/study` from the lobby. Choose **New study** to create a blank notebook,
or **Import PGN** to paste standard PGN text / select a local file. A single
import can include several games. The source is parsed locally, never uploaded.

- Navigate positions with the board controls or move tree; flip the board for
  either perspective. Select a different legal move on a position to retain a
  separate branch alongside the original continuation.
- Write notes directly at the chosen position and select an assessment (!, ?,
  !!, ??, !?, ?!). Notes and branches autosave to browser local storage.
- Import standard chess PGNs from other chess platforms, including recursive
  annotation variations (RAV), textual notes, numeric annotation glyphs (NAGs)
  and custom initial positions through the FEN tag. Common graphical/clock
  directives are retained as notation in notes, not interactive visual marks.
  Unsupported chess variants are rejected, and every move is replayed legally.
  Common standard metadata, including valid Elo ratings, is retained; unknown
  ratings export as "-" and malformed ratings are omitted. Proprietary/custom tags and unsupported
  annotation extensions are not a lossless PGN round trip.
- **Save to Study Room** on a completed public game copies the game into the
  browser notebook without editing its server record. No study controls are
  added to unfinished public games.
- Export each study as PGN, including its main line, variations, notes, NAGs and
  initial position. Further main-line edits turn the result into `*` (study in
  progress); alternate variations alone preserve the imported result. Export
  before deleting a study or clearing browser storage.

Limits: 128,000 input characters, 12 games per import, 32 nested
variation levels, 1,499 move nodes per study, 600 plies per line, 4,000
characters per position note, 24 studies and a 1.5 million-character library.
Each study must also remain small enough to export and re-import as a PGN.
Imports are all-or-nothing. The dedicated same-origin parser worker has an
8-second timeout and a cancellation button. Study changes and completed-game
copies use the same origin-wide Web Lock for read/check/write transactions.
Other open tabs refresh unrelated studies; editing or deleting a study based
on an older version never silently replaces a newer one. If a selected study
changes in another tab, or a save fails, the current tab keeps its displayed
version as a local draft. Export the draft, save a new copy, or explicitly load
the latest saved library. Keep the tab open until saves finish. Browser Back,
Forward and in-app navigation warn before leaving a pending or unsaved draft;
canceling retains the same study and notes. Browsers without
Web Locks cannot safely persist concurrent changes; they can still create and
export drafts. A read error or full quota never replaces the stored library.
No account is needed and no cloud sync is provided.

## Open-source dependency

The static frontend build bundles [@mliebelt/pgn-parser](https://github.com/mliebelt/pgn-parser)
version 1.6.0 and its pinned [@mliebelt/pgn-types](https://github.com/mliebelt/pgn-types)
1.0.4 dependency, both Apache-2.0, in the on-demand PGN import worker.
Unmodified npm packages are used. The build publishes their license files at
`/licenses/pgn-parser.txt` and `/licenses/pgn-types.txt`. The core app remains MIT,
and legal move replay uses the existing chess.js dependency. Static frontend
only: no new APIs, hosted process, accounts, keys or backend rebuild.

## Verification

Run `node --test scripts/study-model.test.cjs` and normal OrbitChess CI. The tests
cover multiple games, nested variants, FEN/promotion, legal-move checking,
input limits, corruption-safe local storage, branch editing, export/import,
finished-game-only integration, concurrent study mutations, stale deletes,
corrupt storage, quota and read failures, Elo metadata round trips and guarded
SPA history navigation.
