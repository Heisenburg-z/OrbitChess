#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if [[ ! -f .env ]]; then
  echo "Run bash deploy/local/setup.sh first." >&2
  exit 1
fi
if ! command -v tailscale >/dev/null; then
  echo "Install and connect Tailscale first." >&2
  exit 1
fi
ip="$(tailscale ip -4 2>/dev/null || true)"
if [[ ! "$ip" =~ ^100\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]]; then
  echo "No private Tailscale IPv4 address found." >&2
  exit 1
fi
if (( 10#${BASH_REMATCH[1]} < 64 || 10#${BASH_REMATCH[1]} > 127 ||
      10#${BASH_REMATCH[2]} > 255 || 10#${BASH_REMATCH[3]} > 255 )); then
  echo "Not a Tailscale CGNAT address; refusing to publish TURN." >&2
  exit 1
fi
secret="$(sed -n 's/^ORBITCHESS_TURN_SECRET=//p' .env | head -1)"
if [[ ! "$secret" =~ ^[0-9a-fA-F]{64}$ ]]; then
  secret="$(openssl rand -hex 32)"
fi
tmp="$(mktemp .env.relay.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
grep -vE '^ORBITCHESS_TURN_(IP|SECRET)=' .env > "$tmp" || true
printf 'ORBITCHESS_TURN_IP=%s\nORBITCHESS_TURN_SECRET=%s\n' "$ip" "$secret" >> "$tmp"
chmod 600 "$tmp"
mv "$tmp" .env
printf 'Private relay configured on Tailscale address %s (TCP 3478).\n' "$ip"
