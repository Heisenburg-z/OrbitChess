# Contributing to OrbitChess

Thanks for helping us build and improve OrbitChess, an independent DevOrbit Build fork of [Chessroulette](https://github.com/movesthatmatter/chessroulette). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md) and preserve the upstream [MIT license](LICENSE) and separate Stockfish notices.

**Start with the [Developer Handbook](docs/CONTRIBUTOR_HANDBOOK.md)** for architecture, exact local setup, API/data flows, testing, deployment boundaries and first assignments. Contributions are voluntary open-source work, separate from hiring and paid DevOrbit client assignments.

## Pick your task

Browse [OrbitChess issues](https://github.com/Heisenburg-z/OrbitChess/issues). For a substantial change, first open an issue or comment on an existing one explaining what you intend to fix and how you'll test it. Coordinate with other contributors so effort doesn't overlap. Small documentation fixes, reproductions, UI/accessibility improvements and regression tests are welcome.

## Get the code

Fork [Heisenburg-z/OrbitChess](https://github.com/Heisenburg-z/OrbitChess) into your own account. No write/admin permission to the main repository or production infrastructure is necessary.

```bash
git clone https://github.com/YOUR_USERNAME/OrbitChess.git
cd OrbitChess
git remote add upstream https://github.com/Heisenburg-z/OrbitChess.git
git fetch upstream
git switch -c feature/short-description upstream/main
```

Use Node 24 and the locked dependencies:

```bash
CYPRESS_INSTALL_BINARY=0 corepack yarn@1.22.22 install --frozen-lockfile --non-interactive
npm ci --prefix deploy/public --no-audit --no-fund
ORBITCHESS_HOSTED_BUILD_TEST=1 corepack yarn@1.22.22 vercel-build
```

Use the handbook's disposable local public lobby with mock email; for private media work, follow [LOCAL.md](docs/LOCAL.md). Do not use the inherited upstream Twilio/Fly.io setup or real accounts to run the public stack. You don't need an SMTP password, Google provider secret, Cloudflare token, Vercel credentials, or SSH to the maintainer's server.

## Develop and verify

- One focused branch/PR per task; preserve the responsive OrbitChess visual identity.
- Add regression tests for fixes; preserve guest, ranked, history, bot and private media boundaries.
- Run relevant TypeScript, Jest, Node and hosted build checks documented in the handbook. At least `npm test --prefix deploy/public` for public backend changes.
- For UI changes, include synthetic-data screenshots and checks at 320px, 390px and desktop, with keyboard and mobile touch functionality.
- For account/social changes, test unauthorized cases, privacy settings, blocks, session revocation and race conditions. Never contact real player emails, expose private data, or use a copied production DB.
- Keep secrets out of Git (including .env, OAuth/SMTP configs, tokens, test screenshots and database backups). Privately report security issues to the maintainer instead of publicly posting exploitation steps or leaked credentials.
- Sign commits if your maintainer's branch rules require it; [GitHub commit verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification). Small, descriptive ordinary Git commits are fine.

## Open a pull request

```bash
git diff --check
git status --short
git add <changed-files>
git commit -m "Fix: describe the focused OrbitChess change"
git push -u origin feature/short-description
```

Open your PR from your fork's branch to **Heisenburg-z/OrbitChess:main**. Give it a descriptive title, link the relevant issue (e.g. `Fixes #42` only when entirely resolved), explain why and what changed, include actual test evidence, and state any known limitations. Flag whether a backend rebuild, migration, new provider configuration or rollback precautions are required. The handbook includes a template.

GitHub Actions and Vercel checks should pass. Respond to review comments. The maintainer handles merging and production deployment, not contributors; do not request credentials or attempt production restarts. Vercel previews cannot access the live public API and are not end-to-end proof.

Thank you for making the project stronger, and for keeping teammates and players safe.
