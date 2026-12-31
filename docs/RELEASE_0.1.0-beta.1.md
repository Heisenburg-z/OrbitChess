# OrbitChess v0.1.0-beta.1 — First public beta

**Milestone:** 31 December 2026 (SAST)  
**Application baseline:** `2ec1eca5a07d564931f57ec35b03f5182b091b7f` (Opening Lab, PR #41)  
**Status:** early beta; see [GitHub Releases](https://github.com/Heisenburg-z/OrbitChess/releases) for published tags.

[Play OrbitChess](https://chess.devorbit.co.za/) · [DevOrbit Build](https://build.devorbit.co.za/) · [Developer handbook](CONTRIBUTOR_HANDBOOK.md)

OrbitChess is an independent open-source chess platform built from Chessroulette. This milestone brings online chess, local practice and analysis, player community tools, a learning library and experimental developer features together.

## Highlights

- **Online play:** automatic guest matchmaking and separate verified-account ranked games; Bullet 1+0, Blitz 3+0 and 3+2, Rapid 10+0, Classical 30+0; server-authoritative moves and clocks, premoves, resignations, draw offers and scoped game identities.
- **Players:** verified email registration, sign-in by email or handle, password reset, optional Google login/linking, per-format provisional Elo, rating progression, W/L/D, saved games, responsive dashboard and leaderboard.
- **Social:** player directory, public-profile privacy settings, friends and requests, friendly challenges, head-to-head history and authorized public replay. Ranked-match text chat has block, mute and report controls.
- **Practice and review:** five original fictional Stockfish bot personalities, move grading, engine evaluation, approximate accuracy and performance estimates, review graph, manual arrows and keyboard replay, hypothetical variations, PGN export and practice from a selected position. Engine recommendations are not provided in live human games.
- **Learning:** 96 bundled tactical puzzles and daily challenges; Opening Lab with 3,865 CC0 named lines, ECO/name/move search, legal variations and browser-local repertoire drills for either color. Progress is not synced across devices.
- **Developer pilot:** Bot Arena supports separately authenticated external engines in limited, unrated games; developers host their own engine code. No arbitrary engine uploads, prizes or bot Elo.
- **Invited video pilot:** separate friendly, verified-account mode with explicit media consent and a private relay, safety controls and responsive camera/board layout. Included in source but disabled in production. Only approved known adults may test.

## Status at this milestone

Production frontend and static opening dataset were reachable; exact baseline GitHub Actions and Vercel checks passed. Independent review reran six opening model tests and 73 public server tests. Public API health confirmed account, ranked, directory, leaderboard, head-to-head, friend, mail/recovery, Google configuration and Bot Arena capabilities; health alone does not prove every external-provider or end-to-end workflow.

Bot Arena is enabled on the current host; two independent external engines still need a real pilot match. The video pilot is **not publicly available**: production reports `videoPilot:false` and `social:false`; physical camera/microphone connectivity and cleanup on two approved devices are still required. Do not infer age verification from the self-attestation checkbox. See [VIDEO_PILOT.md](VIDEO_PILOT.md).

This is an early beta running on a small host. Active human games are in memory, so maintenance can interrupt them; account data is persisted separately. We do not claim strong anti-cheat, official ratings, production-scale capacity, guaranteed uptime or complete public video moderation.

## Run and contribute

Start with [README](../README.md), [CONTRIBUTING](../CONTRIBUTING.md) and the [developer handbook](CONTRIBUTOR_HANDBOOK.md). Fork the repository, install locked dependencies using Node 24 and Yarn Classic, and run the disposable loopback stack using synthetic accounts. Contributors do not need production credentials.

Maintainers should use the [backup and deployment checklist](CONTRIBUTOR_HANDBOOK.md#10-deployment-and-infrastructure-maintainer-only); preserve existing pilot flags and the data volume. Documented feature flags default off on fresh installs.

## Credits

Thanks to [Sisacodes](https://github.com/Sisacodes) and [Song-d-s](https://github.com/Song-d-s) for their OrbitChess contributions, and to the original Chessroulette and Movex maintainers, Stockfish and the Lichess data contributors. OrbitChess preserves the upstream MIT license. Stockfish is distributed separately under GPLv3 with source/notices; opening and curated puzzle data are CC0, with sources documented in [OPENINGS](OPENINGS.md) and [PUZZLES](PUZZLES.md).
