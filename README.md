# OrbitChess

[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Contributions welcome](https://img.shields.io/badge/contributions-welcome-brightgreen.svg?style=flat)](https://github.com/Heisenburg-z/OrbitChess/issues)

An independent DevOrbit Build chess project, forked from [Chessroulette](https://github.com/movesthatmatter/chessroulette). The original project's copyright and MIT license are preserved in [LICENSE](LICENSE). Stockfish is distributed separately under GPLv3 with corresponding source and notices in the generated frontend. Optional hosted chess-board artwork and local appearance settings are documented in [Appearance](docs/APPEARANCE.md).

**Play:** [chess.devorbit.co.za](https://chess.devorbit.co.za/) · **Community:** [DevOrbit Build](https://build.devorbit.co.za/)

OrbitChess's public guest chess uses server-verified timed matchmaking. The independent ranked beta adds verified accounts, provisional Elo, private saved games and match text chat. Practice against local Stockfish bots, solve [daily puzzles and tactical training](docs/PUZZLES.md), explore [Opening Lab and repertoire training](docs/OPENINGS.md), analyze completed games and explore hypothetical lines, or create annotated local studies with [Study Room and PGN import](docs/STUDIES.md). Richer account and community features may be available according to the deployed lobby capabilities. Camera/microphone chess has a separate [invited adult video pilot](docs/VIDEO_PILOT.md), disabled by default; unrestricted public stranger media remains a future feature. The separate [Bot Arena developer pilot](docs/bot-arena.md) is opt-in and disabled by default.

## First beta milestone

The first OrbitChess beta release is planned as `v0.1.0-beta.1`. See the [changelog](CHANGELOG.md), [release notes](docs/RELEASE_0.1.0-beta.1.md) and [GitHub releases](https://github.com/Heisenburg-z/OrbitChess/releases) for the published status. The public site is a small, independently hosted beta, not a production-grade service guarantee.

- **Play:** guest and verified ranked matchmaking, five timed formats, premoves, chat controls and saved ranked games.
- **Learn:** Stockfish practice personalities, post-game review, tactical puzzles and 3,865 named openings with browser-local repertoire drills.
- **Community:** privacy-controlled player profiles, ratings, leaderboards, friends, head-to-head history and friendly challenges.
- **Experimental:** independent Bot Arena (opt-in) and an invited adult-only video pilot (disabled by default; physical two-device relay validation pending).

## Developers: start here

**Read the [OrbitChess Developer Handbook](docs/CONTRIBUTOR_HANDBOOK.md).** It covers:

- Current architecture and source tree.
- The public frontend, disposable lobby and synthetic account setup.
- Server-authoritative chess, SQLite, auth, Stockfish, social and privacy boundaries.
- Regression tests, deployment/backup procedures and starter contributions.

For contributing, see [CONTRIBUTING.md](CONTRIBUTING.md) and the [issue tracker](https://github.com/Heisenburg-z/OrbitChess/issues). Fork OrbitChess and branch from `main`. No access to our production Ubuntu host, Vercel, Cloudflare, SMTP, OAuth or real player accounts is required. Volunteer contributions are separate from hiring assessments and paid client work.

## Run locally

Node 24, Corepack/Yarn Classic 1.22.22, Git and an internet connection for dependency installation are recommended.

```bash
git clone https://github.com/Heisenburg-z/OrbitChess.git
cd OrbitChess
CYPRESS_INSTALL_BINARY=0 corepack yarn@1.22.22 install --frozen-lockfile --non-interactive
npm ci --prefix deploy/public --no-audit --no-fund
ORBITCHESS_HOSTED_BUILD_TEST=1 corepack yarn@1.22.22 vercel-build
npm test --prefix deploy/public
```

The test build talks only to the exact localhost test origins configured in the code. Start the disposable loopback frontend/backend as explained in the [handbook](docs/CONTRIBUTOR_HANDBOOK.md#42-public-frontend--lobby-recommended-for-most-contributors). Never run tests against production, and don't deploy the local test build.

For private chess/video development follow [LOCAL.md](docs/LOCAL.md), which uses separate loopback Docker Compose services and optional trusted Tailscale access. The inherited Chessroulette server, Movex, NextAuth/Prisma, PeerJS, Twilio and Fly.io-related configuration is historical/private infrastructure, **not required for public chess or the developer test build**. Never substitute the upstream service's credentials or expose the private development socket/signalling service publicly.

## Detailed documentation

- [Contributor handbook](docs/CONTRIBUTOR_HANDBOOK.md) and [roadmap](docs/ROADMAP.md)
- [Local private testing](docs/LOCAL.md), [hosted frontend](docs/HOSTED.md), [public play](docs/PUBLIC_PLAY.md)
- [Player accounts and SQLite backup](docs/ACCOUNTS.md), [email verification and Stockfish bots](docs/EMAIL_AND_BOTS.md), [ranked chat and safety](docs/RANKED_CHAT.md)
- [Account security and recovery](docs/ACCOUNT_SECURITY.md), [Bot Arena API and rollout](docs/bot-arena.md)
- [Puzzles](docs/PUZZLES.md), [Opening Lab](docs/OPENINGS.md), [invited video pilot](docs/VIDEO_PILOT.md)

Operational deployment, mail and tunnel setup is for the maintainer, not a contributor prerequisite.

## Credits

Thank you to OrbitChess contributors [Sisacodes](https://github.com/Sisacodes) and [Song-d-s](https://github.com/Song-d-s), the original Chessroulette and Movex contributors, Stockfish, and the Lichess CC0 puzzle and opening-data contributors. OrbitChess retains upstream attribution and notices. Review licenses and attribution before replacing assets or updating external software.
