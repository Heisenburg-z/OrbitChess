#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p .secrets
chmod 700 .secrets
if [[ -f .secrets/tunnel-token ]]; then
  echo "A token file already exists. No token changed."
else
  read -r -s -p 'Paste the token from the NEW OrbitChess tunnel (not the existing DevOrbit tunnel): ' token
  printf '\n'
  if [[ -z "$token" || ! "$token" =~ ^[A-Za-z0-9_+/=-]+$ ]]; then
    echo "Invalid token format. Nothing saved." >&2; exit 1
  fi
  printf '%s' "$token" > .secrets/tunnel-token
  unset token
fi
chmod 600 .secrets/tunnel-token
printf 'ORBIT_TUNNEL_UID=%s\nORBIT_TUNNEL_GID=%s\n' "$(id -u)" "$(id -g)" > .env.tunnel
chmod 600 .env.tunnel
echo "OrbitChess tunnel configuration saved locally. Never share the token or commit it."
