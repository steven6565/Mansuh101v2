#!/bin/sh
if [ -z "${MANSUH_REEXEC:-}" ]; then
  MANSUH_REEXEC=1; export MANSUH_REEXEC
  exec bash "$0" "$@"
fi
set -uo pipefail
cd "$(dirname "$0")"
node scripts/visitorctl.mjs status
