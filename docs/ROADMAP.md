# OrbitChess contributor roadmap

## Phase 0: clean local baseline

- Reproduce the locked Yarn v1 install and test suite on a maintained Node.js version; record exact versions and known failures. Upgrade vulnerable dependencies in small tested steps; don't blindly change the lockfile.
- Correct the development environment guide. The web frontend uses Next.js, Prisma with local SQLite, Movex real-time state, PeerJS signaling and a TURN provider. Document required versus optional variables. Use loopback instances and disposable data; never use upstream service credentials or endpoints.
- Replace inherited deployment workflows that target the original Chessroulette Fly.io apps. Keep deploys disabled until the maintainer approves separate hosting. CI should run tests, not deploy or send mail.
- Establish a two-browser private-match smoke test using generated media rather than real cameras. Demonstrate legal moves, turn enforcement, checkmate, reconnects and clean media teardown.

## Phase 1: chess-first experience

| Work package | Acceptance criteria |
| --- | --- |
| Accessible match layout | Local and remote video tiles beside a readable board; keyboard-operable controls; no horizontal overflow at 320px or 390px. |
| Matchmaking | A server-coordinated queue pairs exactly two consenting players, supports cancel and next, and prevents duplicate or cross-room matches. Start with unranked private tests. |
| Camera and microphone controls | Show an explicit local preview and request permission only after user action. Declining or revoking permission works. A player can end a call immediately and tracks stop on leave, disconnect and unmount. No recording by default. |
| Moderation and privacy | Adults-only pilot; block/report/skip action before public random matching; enforce blocks and rate limits server-side; minimal report evidence, restricted moderator access and clear retention. Relay-only TURN for stranger video to avoid exposing peer IPs; obtain a measured bandwidth budget before public launch. |
| Game integrity | Server validates player identity, legal moves and turn/clock state; rejects replayed or out-of-order moves. Automated tests use synthetic users. |
| Reliability | Test two independent browsers and separate networks on HTTPS; handle refused permissions, strict NAT, disconnects, reconnects, and ending media. No external real-user tests without consent. |

## Phase 2: accounts and community

Separate OrbitChess identity and data from DevOrbit Hiring. Design profiles, match history, ratings and leaderboards after game integrity and moderation work. Include fair-play protections and account deletion; do not publish personal data from the test environment.

## How to contribute

Use the fork's issue tracker when enabled. Discuss a small scoped task before implementing it, fork OrbitChess, open a PR to its main branch, and include test evidence (synthetic users only). Preserve upstream attribution and verify third-party asset licenses before rebranding. The project is not a paid assignment or a hiring assessment.

Public matchmaking is gated on privacy, moderation, security and reliability review. This is a plan, not a claim that these features already work.
