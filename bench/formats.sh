#!/bin/sh
# Runs both writing formats on every task, alternating which goes first. Usage: bench/formats.sh [rounds] [pid to wait for]
cd "$(dirname "$0")/.." || exit 1
NODE="$HOME/.nvm/versions/node/v24.14.0/bin/node"
[ -n "$2" ] && while kill -0 "$2" 2>/dev/null; do sleep 5; done
r=1
while [ "$r" -le "${1:-3}" ]; do
  if [ $((r % 2)) = 1 ]; then order="lines html"; else order="html lines"; fi
  for tool in $order; do
    echo "== round $r, $tool"
    "$NODE" bench/run.ts --tool "$tool" --first "$r" || exit 1
  done
  r=$((r + 1))
done
