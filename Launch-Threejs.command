#!/bin/zsh
cd "$(dirname "$0")/web-art-lab" || exit 1
if ! command -v node >/dev/null; then
  if [[ -f "$HOME/.nvm/nvm.sh" ]]; then source "$HOME/.nvm/nvm.sh"; fi
fi
if ! command -v node >/dev/null; then
  print '请先安装 Node.js 22.12 或更新版本。'
  read '?按回车关闭'; exit 1
fi
if [[ ! -d node_modules/three ]]; then
  npm ci --legacy-peer-deps || exit 1
fi
if curl -fsS --max-time 1 http://127.0.0.1:5176/ 2>/dev/null | grep -q '兵种工坊'; then
  open 'http://127.0.0.1:5176'
  exit 0
fi
npm run dev &
preview_pid=$!
trap 'kill "$preview_pid" 2>/dev/null' EXIT INT TERM
for attempt in {1..40}; do
  if curl -fsS --max-time 1 http://127.0.0.1:5176/ >/dev/null 2>&1; then
    open 'http://127.0.0.1:5176'
    break
  fi
  sleep 0.25
done
wait "$preview_pid"
