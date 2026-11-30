#!/bin/sh
# Optional VPS installer. Localhost/desktop/Termux users should use the
# platform-specific installers instead.
if [ -z "${MANSUH_REEXEC:-}" ]; then
  MANSUH_REEXEC=1; export MANSUH_REEXEC
  exec bash "$0" "$@"
fi
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/scripts/lib/common.sh"

printf '%s\n' "${C_DIM}──────────────────────────────────────────────${C_RESET}"
printf '  Mansuh101V2 · VPS setup\n'
printf '%s\n' "${C_DIM}──────────────────────────────────────────────${C_RESET}"

require_node
resolve_package_manager
deps_installed && ok "Dependencies already installed" || install_deps
build_web
ensure_env_file "vps"

echo
ok "VPS setup complete"
if [[ -n "${GENERATED_PASSWORD:-}" ]]; then
  printf '%s  Dashboard password:%s %s\n' "${C_OK}" "${C_RESET}" "${GENERATED_PASSWORD}"
  dim "Stored in ${APP_DIR}/.env — change it there any time."
fi
info "Next steps"
dim "1. Edit .env: set PUBLIC_URL and keep APP_PASSWORD strong."
dim "2. Start it:  ./start-vps.sh"
dim "3. Put Nginx/Caddy in front of 127.0.0.1:4000 or bind HOST=0.0.0.0 deliberately."
dim "4. For PM2 deployments keep using deploy/ecosystem.config.cjs."
