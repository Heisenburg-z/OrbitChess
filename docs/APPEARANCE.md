# Appearance studio

Sign in, open **Dashboard → Appearance** (or **Account → Settings →
Appearance settings**) and choose a board palette, piece design and personal
avatar. The preview changes immediately; **Apply appearance** persists your
choice. Reset preview and apply to restore the existing defaults.

- Five board palettes: original Orbit green, Walnut, Ocean, Lavender and Slate.
- Four sets: original Orbit classic, Chessnut, Fantasy and Spatial.
- Six original personal avatar choices: initials (default), Orbit, Knight,
  Rook, Crown and Nova. A browser-local avatar can override your own game/practice row. Initials uses your saved account profile avatar when available. It never changes the opponent name, bot persona, or public identity. Registration and Account → Settings now separately allow an explicit account-synced avatar from the same catalogue.

Board and piece preferences apply to hosted guest/ranked/friendly/video
play while signed into a player account, finished reviews, practice bots,
puzzles (including promotion choices), Study Room, Opening Lab/repertoire
training and Bot Arena spectator boards. Legal move targets, coordinates,
last move, selected square, premove, arrows, book and engine-grade meanings
are preserved. Legacy private-server rooms retain their separate existing
room theme controls.

## Persistence and privacy

The account API does not expose browser-local appearance preferences. These
settings are **browser-local, scoped to the verified account**, not synced
across devices or public profiles. The stored preference key uses a verified
handle and account creation timestamp (no email, password or bearer token in
localStorage). The existing tab session is bound to the verified identity in
sessionStorage; a fresh verified sign-in, logout, or account switch resets the
active owner before selecting preferences. Returning to a recognized account
loads preferences synchronously before the board renders; an older session
with no identity binding uses safe defaults until its existing profile
endpoint confirms the account. A failed storage write leaves the previous
appearance unchanged. A guest uses the original default. A different signed-in
account on the same browser never inherits another account's choices.

The separate profile identity API stores only a nullable country code and closed-catalogue avatar ID. No local preference is automatically uploaded, including on migration. No image upload, analytics, third-party asset request or game-rule change is needed.

## Asset provenance

The optional 36 SVG files are copied unchanged from Lichess's ready-made,
asset-specifically licensed sets at commit
[`0ae6317dfcbfb24cf66c759088482dcf055d08bc`](https://github.com/lichess-org/lila/tree/0ae6317dfcbfb24cf66c759088482dcf055d08bc/public/piece).
Its [COPYING notice](https://github.com/lichess-org/lila/blob/0ae6317dfcbfb24cf66c759088482dcf055d08bc/COPYING.md)
identifies each selected set's author and license.

- **Chessnut** — Alexis Luengas, copyright 2015, Apache-2.0;
  [original source and license, pinned](https://github.com/LexLuengas/chessnut-pieces/tree/2b8eaf14a31edad7e9deb53b1473e1d4857868a9).
- **Fantasy** and **Spatial** — Maurizio Monge, MIT;
  [original source and license, pinned](https://github.com/maurimo/chess-art/tree/18baed27e8a2a721f1d60e7e27452166b3e20c1b).

The inherited default assets are retained unchanged. No new noncommercial,
GPL/AGPL, share-alike, ambiguous derivative, or Chess.com piece set is added.
Board palettes and avatar SVGs are original OrbitChess code under the
repository's MIT license.

`assets/board-appearance/manifest.json` records all file hashes and reviewed
source paths; the static build verifies them before publishing local assets.
`assets/board-appearance/NOTICE.txt` and the full license texts are shipped
at `/licenses/board-appearance/` and linked from the Appearance studio.

The signed-in lobby banner reuses the verified account profile response, account-synced avatar (or deliberately selected local personal override). It refreshes on return to the lobby, labels the selected time category's actual rated-game Elo (or Unrated), and displays the account's optional country and joining month. Guests continue to use quick play without any profile lookup.
