#!/bin/zsh
set -euo pipefail
GAME_ROOT="$(cd "$(dirname "$0")" && pwd)"
GAME_APP="$GAME_ROOT/builds/macos/Wanxiang Trial v0.33.app"
GAME_RELEASE="$GAME_ROOT/builds/macos-release/Wanxiang Trial v0.33.app"
if [[ -d "$GAME_RELEASE" && ( ! -d "$GAME_APP" || "$GAME_RELEASE" -nt "$GAME_APP" ) ]]; then
  GAME_APP="$GAME_RELEASE"
fi
open "$GAME_APP"
