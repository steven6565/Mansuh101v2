#!/bin/sh
# Update the checkout, reinstall dependencies and rebuild without ever
# overwriting .env or data/.
if [ -z "${MANSUH_REEXEC:-}" ]; then
  MANSUH_REEXEC=1; export MANSUH_REEXEC
  exec bash "$0" "$@"
fi
set -euo pipefail
cd "$(dirname "$0")"
./stop-local.sh || true
if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git pull --ff-only
fi
./install-local.sh
./start-local.sh
