#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
echo 'Use Google Cloud Console Web application OAuth credentials, redirect URI https://chess.devorbit.co.za/account.'
read -r -p 'OAuth client ID: ' id
read -r -s -p 'OAuth client secret (hidden): ' secret
printf '\n'
printf '%s\0%s\0' "$id" "$secret" | docker compose -f deploy/public/compose.yml exec -T lobby node /app/configure-google.cjs
unset secret
