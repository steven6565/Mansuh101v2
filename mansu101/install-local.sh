#!/bin/sh
# Linux/macOS installer. Uses the same helpers as start-local.sh so the
# generated password and .env bootstrap behave identically everywhere.
if [ -z "${MANSUH_REEXEC:-}" ]; then
  MANSUH_REEXEC=1; export MANSUH_REEXEC
  exec bash "$0" "$@"
fi
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/scripts/lib/common.sh"

DO_BUILD=1
for arg in "$@"; do
  case "$arg" in
    --no-build) DO_BUILD=0 ;;
    -h|--help)
      cat <<'HELP'
install-local.sh — prepare Mansuh101V2 on Linux, macOS or WSL

  ./install-local.sh              install dependencies and build the dashboard
  ./install-local.sh --no-build   install dependencies only
HELP
      exit 0
      ;;
    *) warn "Unknown argument: $arg (try --help)" ;;
  esac
done

printf '%s\n' "${C_DIM}──────────────────────────────────────────────${C_RESET}"
printf '  Mansuh101V2 · local setup\n'
printf '%s\n' "${C_DIM}──────────────────────────────────────────────${C_RESET}"

require_node
resolve_package_manager

if deps_installed; then
  ok "Dependencies already installed"
else
  install_deps
fi

if (( DO_BUILD )); then
  build_web
fi

ensure_env_file "local"

echo
ok "Local setup complete"
if [[ -n "${GENERATED_PASSWORD:-}" ]]; then
  printf '%s  Dashboard password:%s %s\n' "${C_OK}" "${C_RESET}" "${GENERATED_PASSWORD}"
  dim "Stored in ${APP_DIR}/.env — change it there any time."
fi
info "Next steps"
dim "1. Start it:           ./start-local.sh"
dim "2. Open the dashboard: http://127.0.0.1:4000"
dim "3. Stop it:            ./stop-local.sh"
