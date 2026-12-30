#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if [[ ! -f .env ]] || ! grep -Eq '^ORBITCHESS_PHONE_ORIGIN=https://[a-zA-Z0-9][a-zA-Z0-9.-]*\.ts\.net(:8443)?$' .env; then
  echo 'Set up your private Tailscale HTTPS address first.' >&2; exit 1
fi
tmp="$(mktemp .env.hosted.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
grep -v '^ORBITCHESS_HOSTED_FRONTEND_ORIGIN=' .env > "$tmp" || true
printf '%s\n' 'ORBITCHESS_HOSTED_FRONTEND_ORIGIN=https://chess.devorbit.co.za' >> "$tmp"
chmod 600 "$tmp"
mv "$tmp" .env
echo 'Authorized chess.devorbit.co.za browser origin for private Tailscale testing only.'
