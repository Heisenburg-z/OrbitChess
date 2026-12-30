#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
ip="$(tailscale ip -4 | head -1)"
config_dir="$HOME/.config/orbitchess-video"
mkdir -p "$config_dir"; chmod 700 "$config_dir"
envfile="$config_dir/relay.env"
read -rp 'Enter 2–16 approved, verified adult tester usernames (comma separated): ' handles
# Keep the relay secret out of Git and the terminal. Preserve on re-run.
python3 - "$ip" "$handles" "$envfile" <<'PY'
import ipaddress, pathlib, re, secrets, sys
ip, raw, filename = sys.argv[1:]
if ipaddress.ip_address(ip) not in ipaddress.ip_network('100.64.0.0/10'):
    raise SystemExit('A Tailscale IPv4 address is required; refusing public bind.')
handles = [x.strip() for x in raw.split(',')]
if not 2 <= len(handles) <= 16 or len({h.lower() for h in handles}) != len(handles) or any(not re.fullmatch(r'[A-Za-z0-9_]{3,24}',h) for h in handles):
    raise SystemExit('Use 2–16 distinct, valid usernames.')
p = pathlib.Path(filename)
old = dict(line.split('=',1) for line in p.read_text().splitlines() if '=' in line) if p.exists() else {}
secret = old.get('VIDEO_TURN_SECRET',secrets.token_hex(32))
if not re.fullmatch(r'[0-9a-f]{64}',secret): raise SystemExit('Invalid existing relay secret; stop.')
p.write_text(f'VIDEO_TURN_IP={ip}\nVIDEO_TURN_SECRET={secret}\n')
p.chmod(0o600)
PY
docker compose --env-file "$envfile" -f deploy/video/compose.yml up -d turn
# Verify live lobby exists before writing its restricted configuration.
python3 - "$envfile" "$handles" <<'PY' | docker compose -f deploy/public/compose.yml exec -T lobby node -e 'const fs=require("node:fs");let s="";process.stdin.setEncoding("utf8");process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{JSON.parse(s);fs.writeFileSync("/data/video-pilot.json.new",s,{mode:0o600});fs.chmodSync("/data/video-pilot.json.new",0o600);fs.renameSync("/data/video-pilot.json.new","/data/video-pilot.json");console.log("Private video pilot configuration saved.")})'
import json, pathlib, sys
env = dict(line.split('=',1) for line in pathlib.Path(sys.argv[1]).read_text().splitlines())
print(json.dumps({'handles':[h.strip() for h in sys.argv[2].split(',')], 'turnUrls':['turn:'+env['VIDEO_TURN_IP']+':3479?transport=tcp'], 'turnSecret':env['VIDEO_TURN_SECRET']}))
PY
echo 'Relay is bound to Tailscale only. Both approved testers must connect to the tailnet.'
echo 'Do not enable stranger video or publish TURN ports. Recreate only the lobby with ORBIT_VIDEO_PILOT=1 after games finish; retain other enabled feature flags.'
