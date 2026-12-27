#!/bin/bash
# Waits for the first two practice tasks after the freeze, stops the practice if Cod is healthy, then starts the comparison.
# $1: the time the practice may not be older than, in the form of its folder name
cd "$(dirname "$0")/../.." || exit 1
while :; do
  d=$(ls -d .prose/code-bench/20* | tail -1); rows=$(node -p "try{require('./$d/result.json').length}catch{0}")
  [ "$(basename "$d")" \> "$1" ] && [ "$rows" -ge 2 ] && break
  [ "$(basename "$d")" \> "$1" ] && ! pgrep -f "[b]ench/code/run.ts" >/dev/null && { echo "the practice stopped early, nothing started"; exit 1; }
  sleep 5
done
node -e "const r=require('./$d/result.json');for(const x of r)console.log('practice',x.id,x.own,'hidden',x.hiddenPass,'pass',x.hiddenFail.length,'fail',x.seconds+' s',(x.asks??[]).join(' | '));process.exit(r.every(x=>x.own!=='nothing'&&x.hiddenPass>=3)?0:1)" || { echo "Cod looks broken, nothing started"; exit 1; }
pkill -f "[b]ench/code/run.ts$"
until curl -s http://127.0.0.1:8080/metrics | grep -q "^splash_state_active_lanes 0"; do sleep 3; done; sleep 5
exec bash bench/code/final.sh
