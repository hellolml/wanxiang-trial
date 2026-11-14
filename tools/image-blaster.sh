#!/bin/sh
set -eu

TOOL_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_DIR="$TOOL_DIR/codex-image-blaster"
export PATH="$TOOL_DIR/image-blaster-runtime/node_modules/.bin:$PATH"
cd "$REPO_DIR"

case "${1:-dev}" in
  dev)
    exec bun --cwd=app run dev --host 127.0.0.1 --port 5188 --strictPort
    ;;
  check)
    bun run typecheck
    WORLD_LABS_API_KEY=dummy FAL_KEY=dummy bun run test
    bun run build
    ;;
  codex)
    if command -v codex >/dev/null 2>&1; then
      exec codex
    fi
    exec /Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex
    ;;
  status)
    exec node --input-type=module -e '
      import { loadDotEnv } from "./.claude/scripts/asset-pipeline/fal-queue.mjs";
      await loadDotEnv();
      for (const name of ["WORLD_LABS_API_KEY", "FAL_KEY"]) {
        const value = process.env[name]?.trim();
        const ready = Boolean(value && value !== "dummy" && !value.startsWith("your_"));
        console.log(`${name}: ${ready ? "configured (not verified with provider)" : "not configured"}`);
      }
    '
    ;;
  *)
    echo "Usage: $0 [dev|check|codex|status]" >&2
    exit 2
    ;;
esac
