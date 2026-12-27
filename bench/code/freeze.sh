#!/bin/bash
# Freezes the code and the tasks of the third comparison. Refuses to overwrite an earlier freeze.
cd "$(dirname "$0")/../.." || exit 1
f=bench/frozen-3.json; [ -e $f ] && { echo "$f exists already"; exit 1; }
p=$(find src packs -type f | sort | xargs shasum -a 256 | shasum -a 256 | cut -c1-64); h() { shasum -a 256 "$1" | cut -c1-64; }
printf '{\n "frozen": "%s",\n "fingerprint": "%s",\n "tasks": "%s",\n "checker": "%s",\n "opencode": "%s"\n}\n' "$(date -u +%FT%TZ)" "$p" "$(h bench/code/existing.ts)" "$(h bench/code/run.ts)" "$(~/.opencode/bin/opencode --version 2>/dev/null | tail -1)" > $f; cat $f
