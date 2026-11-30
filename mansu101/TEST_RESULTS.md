# Test Results — Mansuh101V2

Test date: **2026-11-30**

Environment used for execution:

- Android / aarch64, Termux-style prefix
- Node.js `v26.13.1`
- pnpm `12.22.0`
- Chromium `/data/user/0/ai.antigem/files/usr/bin/chromium-browser`
- Server bound to `127.0.0.1`

Status labels: **PASS** executed and verified, **FAIL** executed and failed,
**BLOCKED** could not be executed in this environment.

---

## Automated checks

| Check | Command | Result |
| --- | --- | --- |
| Production build | `pnpm build` | **PASS** — Vite build completed |
| Offline self-test | `node server/scripts/selftest.js` | **PASS** — 49/49 checks |
| Shell syntax | `bash -n` on every `*.sh` | **PASS** |
| Browser smoke syntax | `node --check server/scripts/browser-smoke.mjs` | **PASS** |
| PowerShell syntax | `pwsh` execution | **BLOCKED** — `pwsh` is unavailable here |

---

## Platform scripts

| Test | Result |
| --- | --- |
| `./install-local.sh --no-build` | **PASS** — detected Node/pnpm, dependencies and `.env`; did not overwrite `.env` |
| First-install password generation | **PASS** — generated 28-character random password in a clean temp tree |
| `./start-local.sh` | **PASS** — pid written, health reachable |
| `./status-local.sh` | **PASS** — pid, mode, bind `127.0.0.1:4000`, uptime |
| `./stop-local.sh` | **PASS** — clean shutdown |
| `./start-termux.sh` | **PASS** — supervised start, wake-lock attempted, health reachable |
| `./status-termux.sh` | **PASS** — supervised pid and bind reported |
| `./stop-termux.sh` | **PASS** — clean shutdown and stale pid cleanup |
| `update-local.sh` / `update-termux.sh` | **NOT EXECUTED** — would run `git pull`; syntax checked only |
| Windows `install/start/stop/status/update-windows.ps1` | **BLOCKED** — no Windows or PowerShell runtime here |

---

## Security and API

| Test | Expected | Result |
| --- | --- | --- |
| Unauthenticated `GET /api/rumble/accounts` | `401` | **PASS** |
| Wrong password login | `401` | **PASS** |
| Correct password login | `200` + session cookie | **PASS** |
| Authenticated `GET /api/rumble/accounts` | `200` | **PASS** |
| Cross-origin write to `/api/rumble/accounts` | `403` | **PASS** — Rumble router now uses the same origin guard as the main API |
| Same-origin write | `201` | **PASS** |
| Non-browser CLI write with no `Origin` | `201` | **PASS** — intentional for local tools |
| Malformed JSON | JSON `400` | **PASS** |
| Unknown API route | JSON `404` | **PASS** |

A CSRF gap was found during testing: `/api/rumble/*` was mounted before the
main router's origin guard, so a cross-origin request was accepted. The Rumble
router now applies `originGuard` and rate limiting directly. The retest returned
`403`.

---

## Account CRUD

Executed against an isolated SQLite data directory:

| Operation | Result |
| --- | --- |
| Create account | **PASS** — `201`, password stored encrypted, `hasPassword: true` |
| List accounts | **PASS** |
| Read one account | **PASS** |
| Patch nickname | **PASS** |
| Delete account | **PASS** |
| Delete again / missing account | **PASS** — JSON `404` |
| Persistence after restart | **PASS** — same account id and nickname, password still encrypted |

---

## Settings and Gemini persistence

| Test | Result |
| --- | --- |
| Save browser path via `POST /api/rumble/settings` | **PASS** |
| Effective browser path with valid path | **PASS** — detected Chromium path returned |
| Effective browser path with invalid path | **PASS** — stored value kept, effective value `null` |
| Save Gemini key via `POST /api/rumble/ai/settings` | **PASS** — stored as `source: stored`, masked key returned |
| Raw Gemini key present in SQLite data | **PASS** — not present in plaintext |
| Gemini config after restart | **PASS** — still configured, masked, same model |
| Live Gemini connection test | **BLOCKED** — requires a valid API key and outbound access |

---

## Browser and playback

Real Chromium was used; no mocked browser state.

| Test | Result |
| --- | --- |
| Local media added from `data/test-media/sample.mp4` | **PASS** |
| Session browser launch | **PASS** |
| Playback polling starts | **PASS** — duration `10s`, advancing `currentTime` |
| Playback completion | **PASS** — `progressPercent: 100`, `status: completed` |
| Screenshot preview | **PASS** — `200 image/jpeg` |
| Preview generated shortly after start | **PASS** |
| Full Rumble playback on a public video | **BLOCKED** — external Rumble access/account flow not completed in this environment |
| 15 simultaneous sessions | **NOT TESTED** — device memory and external account count limit this test |

---

## Dashboard UI — real Chromium

`server/scripts/browser-smoke.mjs` was run twice: once with authentication
disabled and once with a real password login.

| Test | Result |
| --- | --- |
| Password login through the UI | **PASS** |
| Dashboard | **PASS** |
| Account Manager | **PASS** |
| Proxy Manager | **PASS** |
| Live Screens | **PASS** |
| Video Library | **PASS** |
| Playback Analytics | **PASS** |
| Gemini AI | **PASS** |
| Session Logs | **PASS** |
| Settings | **PASS** |
| Diagnostics | **PASS** |
| Network | **PASS** |
| Uncaught page errors | **PASS** — zero |
| Console errors | **PASS** — zero |
| Mobile viewport `390×844` | **PASS** — navigation trigger visible and opens |
| Mobile screenshot | **PASS** — `data/test-artifacts/mobile-dashboard.png` |

---
## Correction pass — Rumble-first primary dashboard

Additional verification after making Rumble the primary dashboard and moving
SEO features into the optional legacy module:

| Check | Result |
| --- | --- |
| Primary sidebar contains only Rumble pages | **PASS** |
| Legacy SEO routes return `404` unless `LEGACY_SEO_ENABLED=true` | **PASS** |
| Account create/update/delete with encrypted password | **PASS** |
| Cross-origin Rumble write with authenticated cookie | **PASS** — `403` |
| Video metadata extraction and manual playback | **PASS** |
| Local 10-second playback reaches completion with JPEG preview | **PASS** |
| Public test media endpoint reachable by headless Chromium | **PASS** |
| Gemini key save/mask/persistence | **PASS** |
| Gemini metadata generation endpoint validation | **PASS** — missing key returns `400` |
| Network diagnostics structured checks | **PASS** |
| Mobile viewport `390×844` | **PASS** |


## Not tested / blocked

- Native Windows 10/11 execution (`pwsh` unavailable here).
- Live Gemini API request with a valid key.
- Full playback of a real Rumble video with a logged-in account.
- A 15-session concurrency/load run.
- Termux:Boot auto-start and Termux:API wake-lock behaviour on a physical,
  battery-unrestricted device.

These are reported as **BLOCKED** or **NOT TESTED** rather than assumed to pass.

No test generated fake views, watch time, clicks or engagement.
