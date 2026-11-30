#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required. Install Node.js 22.5+ first."
  exit 1
fi
if ! command -v pnpm >/dev/null 2>&1; then
  npm install -g pnpm
fi
pnpm install
pnpm build
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example. Edit APP_PASSWORD before production use."
fi
echo "Installation complete. Start with: ./start-vps.sh"
