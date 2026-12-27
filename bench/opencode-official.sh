#!/bin/sh
# OpenCode with Figma's official connection, in its own profile. Your normal OpenCode settings are not used or changed.
P="$(cd "$(dirname "$0")/.." && pwd)/.prose/opencode-official"
# An empty workspace outside your home folder, so OpenCode finds no personal skills, notes or Prose code.
W="${TMPDIR:-/tmp}/prose-bench-work"
mkdir -p "$W" && cd "$W" || exit 1
[ -d .git ] || git init -q
exec env HOME="$P/home" XDG_CONFIG_HOME="$P/config" XDG_DATA_HOME="$P/data" XDG_STATE_HOME="$P/state" XDG_CACHE_HOME="$P/cache" "$HOME/.opencode/bin/opencode" "$@" --standalone
