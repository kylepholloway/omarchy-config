#!/usr/bin/env bash
# Put one secret in the agents' env file on a factory machine (vm-ai by default), for keys the
# factory's agents use: VERCEL_BYPASS_PLATFORM, CONTEXT7_API_KEY and the like.
# Usage: scripts/agent-secret.sh NAME [machine]
# The value comes from a hidden prompt and travels over stdin; it never appears on screen, in
# arguments, logs or git. It lands in ~/.config/holloway/agent.env (mode 0600), which login
# shells (every factory agent) and herdr-core load. Replaces NAME if it is already there.
set -euo pipefail
name=${1:?usage: agent-secret.sh NAME [machine]}
machine=${2:-vm-ai}
[[ $name =~ ^[A-Z][A-Z0-9_]*$ ]] || { echo "NAME must be like VERCEL_BYPASS_PLATFORM" >&2; exit 1; }
printf "Paste %s for %s (hidden): " "$name" "$machine" > /dev/tty
stty -echo < /dev/tty; IFS= read -r value < /dev/tty; stty echo < /dev/tty; printf '\n' > /dev/tty
[[ -n $value ]] || { echo "nothing pasted" >&2; exit 1; }
printf '%s\n' "$value" | hc exec --on "$machine" -i -- sh -c '
set -eu
IFS= read -r v
umask 077
mkdir -p ~/.config/holloway
f=~/.config/holloway/agent.env
touch "$f"
grep -v "^'"$name"'=" "$f" > "$f.new" || true
printf "%s=%s\n" "'"$name"'" "$v" >> "$f.new"
mv "$f.new" "$f"; chmod 600 "$f"
echo "'"$name"' saved on $(hostname -s); agents started from now on have it"'
unset value
