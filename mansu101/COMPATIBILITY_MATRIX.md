# Compatibility Matrix — Mansuh101V2

Last verified: **2026-11-30**

## Runtime platforms

| Environment | Status | Notes |
| --- | --- | --- |
| Android Termux, aarch64 | **Tested** | Install/start/status/stop scripts run; Chromium detected; 10s local playback completed; dashboard tested at desktop and mobile viewport |
| Android Termux, armv7l | **Expected** | Pure-JS server; Node package availability may vary |
| Termux Ubuntu proot | **Expected** | Same Linux scripts; Chromium can be installed inside the proot |
| Ubuntu / Debian (x86_64/ARM64) | **Expected** | Scripts and Chromium discovery provided; not executed on a separate Linux host here |
| macOS | **Expected** | Scripts and browser paths provided; not executed here |
| Windows 10/11 + PowerShell | **BLOCKED** | PowerShell scripts provided and reviewed; no Windows runtime available for execution |
| Windows + Git Bash/WSL | **Expected** | Linux scripts can run in Git Bash/WSL; native PowerShell is preferred |
| VPS behind Nginx/PM2 | **Optional / Expected** | VPS scripts and existing PM2 deployment retained; not the default target |

## Browser support

| Feature | No Chromium | Chromium installed |
| --- | --- | --- |
| Dashboard / API | Works | Works |
| Accounts, proxies, videos | Works | Works |
| Settings and diagnostics | Works | Works |
| Gemini drafting | Works (needs Gemini key) | Works |
| Browser session start | Clear error, no crash | Works |
| Screenshot previews | Unavailable | Works |
| Local playback polling | Unavailable | Tested PASS |

Chromium discovery checks a saved Settings path, `CHROMIUM_PATH` /
`BROWSER_PATH`, common platform install locations, then `PATH`. An invalid
configured path resolves to `null` rather than a false positive.

## Feature matrix

| Feature | Status | Notes |
| --- | --- | --- |
| Localhost-only default | **Tested** | `127.0.0.1:4000` |
| Custom host/port | **Tested** | `HOST` / `PORT` |
| Password authentication | **Tested** | Login, wrong-password rejection, cookie session |
| CSRF/Origin protection | **Tested** | Cross-origin Rumble write returns `403` |
| Rate limiting | Implemented | Read/write limits on main and Rumble routers |
| Encrypted account passwords | **Tested** | AES-256-GCM; no plaintext in store |
| Encrypted Gemini key | **Tested** | Masked response; survives restart |
| Account CRUD | **Tested** | Create/list/patch/delete + persistence |
| Proxy CRUD and validation | Implemented | Direct socket/HTTP validation |
| Video validation | **Tested** | Rumble and localhost test media |
| Isolated browser profiles | **Tested** | Per-account persistent profile directory |
| Playback state polling | **Tested** | Real `<video>` element values |
| Screenshot previews | **Tested** | JPEG returned over HTTP |
| Session restart controls | Implemented | Stop/pause/resume/restart endpoints |
| Gemini live API | **BLOCKED** | Requires a valid key |
| 15-session load test | **NOT TESTED** | Hardware/account limit |
| Windows native run | **BLOCKED** | No Windows host in this environment |

## Script matrix

| Script | Termux | Linux/macOS | Windows |
| --- | --- | --- | --- |
| Install | `install-termux.sh` | `install-local.sh` | `install-windows.ps1` |
| Start | `start-termux.sh` | `start-local.sh` | `start-windows.ps1` |
| Stop | `stop-termux.sh` | `stop-local.sh` | `stop-windows.ps1` |
| Status | `status-termux.sh` | `status-local.sh` | `status-windows.ps1` |
| Update | `update-termux.sh` | `update-local.sh` | `update-windows.ps1` |

All installers create `.env` with a generated password only when `.env` does
not already exist. Updates preserve `.env` and `data/`.
