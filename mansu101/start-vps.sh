#!/bin/sh
if [ -z "${MANSUH_REEXEC:-}" ]; then
  MANSUH_REEXEC=1; export MANSUH_REEXEC
  exec bash "$0" "$@"
fi
set -uo pipefail
cd "$(dirname "$0")"
export DEPLOYMENT_MODE="vps"
export HOST="${HOST:-0.0.0.0}"
PORT="${PORT:-4000}"
export PORT
node scripts/visitorctl.mjs start --mode=vps
