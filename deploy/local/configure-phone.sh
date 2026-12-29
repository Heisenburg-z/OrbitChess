#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
origin="${1:-}"
if [[ -z "$origin" ]] && command -v tailscale >/dev/null && command -v python3 >/dev/null; then
  # Read only this device's DNS name; never print the tailnet's peer list.
  dns_name="$(tailscale status --json | python3 -c 'import json,sys; s=json.load(sys.stdin); assert s.get("BackendState")=="Running"; print(s["Self"]["DNSName"].rstrip("."))' 2>/dev/null || true)"
  if [[ -n "$dns_name" ]]; then origin="https://${dns_name}:8443"; fi
fi
if [[ ! "$origin" =~ ^https://[a-zA-Z0-9][a-zA-Z0-9.-]*\.ts\.net(:8443)?$ ]]; then
  printf '%s\n' 'Usage: bash deploy/local/configure-phone.sh https://your-device.your-tailnet.ts.net:8443' >&2
  exit 1
fi
if [[ ! -f .env ]]; then
  echo "Run bash deploy/local/setup.sh first." >&2
  exit 1
fi
tmp="$(mktemp .env.phone.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
grep -v '^ORBITCHESS_PHONE_ORIGIN=' .env > "$tmp" || true
printf 'ORBITCHESS_PHONE_ORIGIN=%s\n' "$origin" >> "$tmp"
chmod 600 "$tmp"
mv "$tmp" .env
printf 'Private phone origin configured: %s\n' "$origin"
echo "Start or restart OrbitChess, then enable private Tailscale Serve on port 8443."
