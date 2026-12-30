#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
echo "Use a real DevOrbit mailbox for SMTP login, not an alias."
echo "Ensure noreply@devorbit.co.za is authorized to send through that mailbox, or use thapelo@devorbit.co.za."
read -r -p "SMTP host [s1.ahmail.co.za]: " host
host=${host:-s1.ahmail.co.za}
read -r -p "SMTP mailbox login: " user
read -r -p "From address [noreply@devorbit.co.za]: " from
from=${from:-noreply@devorbit.co.za}
read -r -s -p "SMTP mailbox password (hidden): " pass
printf '\n'
printf '%s\0%s\0%s\0%s\0' "$host" "$user" "$from" "$pass" | docker compose -f deploy/public/compose.yml exec -T lobby node /app/configure-mail.cjs
unset pass
