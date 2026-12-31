# OrbitChess contributor roadmap

See the [first beta milestone](RELEASE_0.1.0-beta.1.md) and [developer handbook](CONTRIBUTOR_HANDBOOK.md). A feature being merged or a flag reporting true is not equivalent to independent production validation.

## Available or implemented in the first beta

- Responsive branded frontend, guest and verified ranked modes, authoritative clocks and legal moves, draw/resign, premoves and reconnect/session boundaries.
- Verified accounts, recovery and configurable Google sign-in; privacy-aware profiles, player rankings, friends, historical games and direct unrated challenges.
- Stockfish practice/review, move classifications and estimate metrics; puzzles and local opening repertoire training.
- Separate limited, unrated Bot Arena pilot. Production flag is enabled; first real two-engine match still needs verification.
- Invited verified-adult video mode implemented, disabled pending operator setup and a physical two-device test. Keep unrestricted stranger media disabled.

## Next milestones (proposed, not promises)

| Priority | Work package | Acceptance evidence |
| --- | --- | --- |
| 1 | Private invited video validation | Two approved adults on real camera/mic devices over the private relay; full mobile board, audio, consent, permission denial, reports, disconnects and clean teardown. No public TURN. |
| 1 | Release and reliability | Repeatable isolated backup restore, synthetic account/ratings/game checks, environment-specific health, regression tests for reconnect and timing. No production data in tests. |
| 1 | Fair play and privacy | Verify direct links, privacy revocation, block/report enforcement and audit workflows; design proportionate anti-cheat controls without claiming perfect detection. |
| 2 | Bot Arena pilot | Real match between independently hosted sample engines; verify key rotation, quotas, game archive and reconnects, then assess capacity and fair rating design. Never execute uploaded code. |
| 2 | Learning experience | Improve puzzles and opening recall usability, accessible controls and training progress; review licenses for data additions. |
| 2 | Community and accessibility | Consistent mobile/desktop dashboard, directory and challenge UI; keyboard, touch and screen-reader verification at 320/390/768/1366px. |
| Later | Broader public video | Separate privacy, legal and age safeguards, relay budget, active moderation capacity, abuse/threat review and validated safe exits before any wider release. |

## How to contribute

Choose a focused issue from the [issue tracker](https://github.com/Heisenburg-z/OrbitChess/issues), discuss scope and testing, fork OrbitChess, and open a PR against main. Use synthetic accounts and disposable local services, never production credentials or databases. Include actual test evidence and known limitations. Preserve upstream attribution and verify third-party asset licenses. Contributions are voluntary, separate from client work and hiring.
