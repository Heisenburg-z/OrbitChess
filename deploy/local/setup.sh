#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if [[ ! -e .env ]]; then
  if ! command -v openssl >/dev/null; then
    echo "Install OpenSSL before creating the local configuration." >&2
    exit 1
  fi
  printf 'ORBITCHESS_LOCAL_AUTH_SECRET=%s\n' "$(openssl rand -hex 32)" > .env
  echo "Created private local configuration."
else
  echo "Existing local configuration retained."
fi
