#!/bin/zsh
set -euo pipefail
project_root="$(cd "$(dirname "$0")" && pwd)"
cd "$project_root/web-art-lab"
node_runtime="$(command -v node || true)"
if [[ -z "$node_runtime" && -x /Users/mingliaoli/.nvm/versions/node/v22.22.1/bin/node ]]; then
  node_runtime=/Users/mingliaoli/.nvm/versions/node/v22.22.1/bin/node
fi
if [[ -z "$node_runtime" ]]; then
  print '需要 Node.js 22.12 或更新版本。'; read '?按回车关闭'; exit 1
fi
if curl --silent --fail --max-time 1 http://127.0.0.1:5197/api/rts/health >/dev/null 2>&1; then
  open http://127.0.0.1:5197/
  exit 0
fi
"$node_runtime" server/index.js --port 5197 &
preview_pid=$!
trap 'kill "$preview_pid" 2>/dev/null || true' EXIT INT TERM
for attempt in {1..40}; do
  if curl --silent --fail --max-time 1 http://127.0.0.1:5197/api/rts/health >/dev/null 2>&1; then
    open http://127.0.0.1:5197/
    print '新版万象军团已启动。关闭此终端将停止本机服务器。'
    wait "$preview_pid"
    exit 0
  fi
  sleep 0.25
done
print '服务器未能启动，请检查端口 5197。'
exit 1
