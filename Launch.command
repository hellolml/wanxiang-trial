#!/bin/zsh
set -euo pipefail
PROJECT_ROOT="$(cd "$(dirname "$0")" && pwd)"
INTEGRATED_APP="$PROJECT_ROOT/builds/macos/Wanxiang Trial v0.29.app"
RELEASE_APP="$PROJECT_ROOT/builds/macos-release/Wanxiang Trial v0.29.app"
if [[ -d "$RELEASE_APP" && ( ! -d "$INTEGRATED_APP" || "$RELEASE_APP" -nt "$INTEGRATED_APP" ) ]]; then
  INTEGRATED_APP="$RELEASE_APP"
fi
if [[ -d "$INTEGRATED_APP" ]]; then
  open "$INTEGRATED_APP"
  exit 0
fi
for GODOT_EXECUTABLE in /Applications/Godot.app/Contents/MacOS/Godot /opt/homebrew/bin/godot /usr/local/bin/godot; do
  if [[ -x "$GODOT_EXECUTABLE" ]]; then
    if [[ ! -d "$PROJECT_ROOT/game/.godot/imported" ]]; then
      print '首次启动，正在导入模型、图标和音效…'
      "$GODOT_EXECUTABLE" --headless --path "$PROJECT_ROOT/game" --editor --import
    fi
    exec "$GODOT_EXECUTABLE" --path "$PROJECT_ROOT/game"
  fi
done
print '未找到 Godot。请使用 Godot 4.7.2 打开 game/project.godot 并运行主场景。'
read -r '?按回车关闭'
