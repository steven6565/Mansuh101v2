#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")"
node scripts/visitorctl.mjs status
