#!/bin/sh
if [ -z "${MANSUH_REEXEC:-}" ]; then
  MANSUH_REEXEC=1; export MANSUH_REEXEC
  exec bash "$0" "$@"
fi
set -euo pipefail
cd "$(dirname "$0")"
./stop-termux.sh || true
if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git pull --ff-only
fi
if command -v pnpm >/dev/null 2>&1; then
  pnpm install --allow-build=esbuild
  pnpm build
else
  npm install
  npm run build
fi
./start-termux.sh
