#!/bin/bash
# The real coding comparison: 20 changes to existing projects for the third version of Cod, both tools, one after the other on the same model.
# The tool that goes first changes with every task. A finished task is not run again, so this can be continued.
cd "$(dirname "$0")/../.." || exit 1
print() { find src packs -type f | sort | xargs shasum -a 256 | shasum -a 256 | cut -c1-64; }
want=$(node -p "require('./bench/frozen-3.json').fingerprint"); tasks=$(node -p "require('./bench/frozen-3.json').tasks")
[ "$(print)" = "$want" ] || { echo "src or packs changed since the freeze, stopping"; exit 1; }
[ "$(shasum -a 256 bench/code/existing.ts | cut -c1-64)" = "$tasks" ] || { echo "the tasks changed since the freeze, stopping"; exit 1; }
out=.prose/code-existing; mkdir -p $out; n=0
for id in $(node -e "import('./bench/code/existing.ts').then(m=>console.log(m.tasks.map(t=>t.id).join(' ')))"); do
  n=$((n+1)); [ $((n%2)) = 1 ] && order="cod opencode" || order="opencode cod"
  for tool in $order; do
    [ -f "$out/$tool/$id/result.json" ] && continue
    [ "$(print)" = "$want" ] || { echo "src or packs changed during the run, stopping"; exit 1; }
    echo "== $n of 20, $id, $tool, $(date +%T)"; node bench/code/run.ts --set existing --tool $tool --tasks $id --out "$out/$tool/$id" </dev/null
  done
done
echo "ALL DONE $(date +%T)"
