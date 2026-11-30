# Mansuh101V2

Mansuh101V2 is a **localhost-first Rumble multi-account management dashboard**.
It runs one local Node.js server that serves the React dashboard, the REST API
and Socket.IO on port **4000**. Browser automation is optional: the app starts
and every non-browser feature works even when Chromium is not installed.

The default bind address is `127.0.0.1`. Nothing is exposed to your LAN or the
internet unless you explicitly set `HOST=0.0.0.0`.

- Accounts, proxies, video targets and isolated playback sessions
- Real playback state from the page (`currentTime`, duration, pause/end state)
- Screenshot previews from each browser session
- Encrypted account passwords and encrypted Gemini credentials
- Server-side Gemini configuration, model listing and comment drafting
- Account/settings persistence across restarts
- Diagnostics for platform, browser, DNS, internet and proxies
- No fake views, fake engagement, CAPTCHA bypass or traffic automation

---

## Requirements

| Component | Requirement |
| --- | --- |
| Node.js | **22.5+** (24 LTS recommended; needed for `node:sqlite`) |
| Package manager | pnpm 9+ (the installers fall back to npm) |
| Chromium | Optional. Needed only for browser sessions, screenshots and rendered checks |
| OS | Android/Termux ARM64, Linux, macOS, Windows 10/11 |

The server itself is pure JavaScript. There is no native addon build step.

---

## Quick start

### Android — Termux (native, no root)

```sh
pkg update
pkg install nodejs-lts git
git clone https://github.com/steven6565/Mansuh101v2.git
cd Mansuh101v2/mansu101
./install-termux.sh
./start-termux.sh
```

Open <http://127.0.0.1:4000> on the device. The installer creates `.env` with a
random 28-character dashboard password **on first install only**. The password
is printed once; it is also stored in `.env` (mode `600`). Keep that file.

If a Chromium build is available on the device, set its absolute path in
Settings or in `.env`:

```sh
CHROMIUM_PATH=/data/data/com.termux/files/usr/bin/chromium-browser
```

Termux cannot install the distro Chromium package without root. Without a
browser, account/proxy/video management still works and session start returns a
clear "Chromium not found" error.

### Linux / macOS / WSL

```sh
./install-local.sh
./start-local.sh
```

Optional Chromium install:

```sh
# Debian/Ubuntu
sudo apt install -y chromium-browser
# or
sudo apt install -y chromium
# macOS
brew install --cask google-chrome
```

### Windows 10/11

Open PowerShell in the project directory:

```powershell
powershell -ExecutionPolicy Bypass -File .\install-windows.ps1
powershell -ExecutionPolicy Bypass -File .\start-windows.ps1
```

The installer creates `.env` with a random password and preserves it on later
runs. Install Chrome or Edge for browser sessions, or set `CHROMIUM_PATH` to the
`chrome.exe` / `msedge.exe` path. See [COMPATIBILITY_MATRIX.md](COMPATIBILITY_MATRIX.md)
for the exact verification status.

### Operations

| Action | Termux | Linux/macOS | Windows |
| --- | --- | --- | --- |
| Install | `./install-termux.sh` | `./install-local.sh` | `.\install-windows.ps1` |
| Start | `./start-termux.sh` | `./start-local.sh` | `.\start-windows.ps1` |
| Stop | `./stop-termux.sh` | `./stop-local.sh` | `.\stop-windows.ps1` |
| Status | `./status-termux.sh` | `./status-local.sh` | `.\status-windows.ps1` |
| Update | `./update-termux.sh` | `./update-local.sh` | `.\update-windows.ps1` |

Every update script stops the server, runs `git pull --ff-only`, reinstalls
dependencies, rebuilds the dashboard and starts the server again. It never
overwrites `.env` or deletes `data/`.

Low-level control is shared by all platforms:

```sh
node scripts/visitorctl.mjs start --mode=local
node scripts/visitorctl.mjs status
node scripts/visitorctl.mjs logs --follow
node scripts/visitorctl.mjs stop
```

---

## Localhost-first security

- Default bind is `127.0.0.1` for `local` and `termux` modes.
- Authentication uses a password from `.env` and HTTP-only session cookies.
- State-changing requests are protected by an Origin/CSRF check, including the
  `/api/rumble/*` routes.
- Per-IP rate limits apply to read, write and expensive operations.
- Account passwords and Gemini API keys are encrypted at rest with AES-256-GCM.
- `.env`, `data/`, browser profiles, databases, screenshots and cookies are
  excluded from git. Never commit them.
- Browser automation is limited to accounts and URLs you explicitly configure.

To expose the app deliberately, set `HOST=0.0.0.0` and put it behind a reverse
proxy with TLS. Do not use `AUTH_DISABLED=true` on a reachable interface.

---

## Dashboard pages

| Page | Purpose |
| --- | --- |
| Dashboard | Account/session/proxy/video totals and current activity |
| Account Manager | Create, rename and delete isolated Rumble accounts |
| Proxy Manager | Add, bulk import, validate and assign HTTP/HTTPS/SOCKS proxies |
| Live Screens | Start, pause, resume, restart and stop browser sessions |
| Video Library | Add Rumble URLs or local test media and validate targets |
| Playback Analytics | Local playback measurements and export |
| Gemini AI | Store an API key, test the connection and draft comments |
| Session Logs | Activity and error stream |
| Settings | Browser executable path and runtime information |
| Diagnostics | Platform, Chromium, vault and runtime diagnostics |
| Network | DNS, HTTPS, Chromium, Gemini and proxy connectivity checks |

Live previews are periodic JPEG screenshots, not continuous video streams.

---

## Chromium discovery

The server searches common paths automatically:

- Linux: `google-chrome`, `google-chrome-stable`, `chromium`, `chromium-browser`,
  Snap and `/opt` paths
- Windows: Program Files, LocalAppData and `where chrome.exe/msedge.exe`
- macOS: `/Applications/Google Chrome.app` and Microsoft Edge
- Termux: the common Chromium binary path, plus `CHROMIUM_PATH`

Resolution order is:

1. Browser path saved in **Settings**
2. `CHROMIUM_PATH` / `BROWSER_PATH` in `.env`
3. Platform auto-discovery
4. `PATH` lookup

An invalid saved path is reported as `effectiveBrowserPath: null`; the app does
not silently pretend Chromium is available. `GET /api/diagnostics` and
`GET /api/rumble/settings` show the effective path.

---

## Configuration

Copy `.env.example` to `.env`. The installers do this automatically and replace
the placeholder password.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port for UI, API and Socket.IO |
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` only when deliberate) |
| `DEPLOYMENT_MODE` | auto | `local`, `termux` or `vps` |
| `APP_PASSWORD` | generated by installer | Dashboard password |
| `AUTH_DISABLED` | `false` | Dev only; never enable on a reachable host |
| `SESSION_TTL_DAYS` | `14` | Login session lifetime |
| `MAX_SESSIONS` | `15` | Maximum accounts / concurrent sessions (1–15) |
| `DATABASE_URL` | `sqlite:./data/visitor.db` | SQLite, PostgreSQL or JSON path |
| `DATA_DIR` | `./data` | Database, logs, profiles, previews, test media |
| `CHROMIUM_PATH` | auto | Absolute browser executable path |
| `BROWSER_HEADLESS` | `true` | Run sessions headless |
| `BROWSER_PATH` | — | Alias for `CHROMIUM_PATH` |
| `GEMINI_API_KEY` | — | Optional env fallback for Gemini |
| `GEMINI_MODEL` | `gemini-1.5-flash` | Default Gemini model |
| `PUBLIC_URL` | — | Public origin when behind a reverse proxy |
| `TRUST_PROXY` | `true` | Trust `X-Forwarded-*` behind a proxy |
| `CSRF_ORIGIN_CHECK` | `true` | Reject cross-origin state changes |

See `.env.example` for the full list.

---

## Gemini

Open **Gemini AI**, paste an API key and save it. The key is encrypted before it
is written to the data store; the API returns only a masked value such as
`AIza••••7890`. `POST /api/rumble/ai/test` performs a real connection test.

If no key is configured, AI actions fail with a clear message. The rest of the
dashboard is unaffected. A live Gemini test is only possible with a valid key;
see [TEST_RESULTS.md](TEST_RESULTS.md).

---

## Local test media

Browser sessions can point at a local video instead of Rumble, which is how
playback polling is verified without external traffic:

1. Place an MP4 in `data/test-media/sample.mp4`.
2. Add a video with URL `http://127.0.0.1:4000/api/rumble/test-media/sample.mp4`.
3. Start a session for an account and that video.

The session polls the real `<video>` element. On the included 10-second sample
the test reached `progressPercent: 100`, `status: completed`, and produced a
JPEG preview.

---

## Data and persistence

- SQLite/PostgreSQL/JSON storage is selected by `DATABASE_URL`.
- Account credentials and Gemini keys are encrypted with AES-256-GCM.
- The encryption key is read from `TOKEN_ENCRYPTION_KEY` or generated once in
  `data/.secrets.json` with mode `600`.
- Accounts, app settings and Gemini settings survive a server restart.
- Browser sessions are live processes; they are not reattached after a restart.
- Back up `.env`, `data/` and the database together. Without the secrets file,
  encrypted credentials cannot be decrypted.

---

## API summary

Public:

- `GET /api/health`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`

Authenticated:

- `GET /api/diagnostics`
- `GET|POST /api/rumble/settings`
- `GET|POST|PATCH|DELETE /api/rumble/accounts`
- `GET|POST|PATCH|DELETE /api/rumble/proxies`
- `POST /api/rumble/proxies/:id/check`
- `GET|POST|PATCH|DELETE /api/rumble/videos`
- `POST /api/rumble/videos/validate`
- `GET|POST /api/rumble/sessions`
- `POST /api/rumble/sessions/:id/{stop,pause,resume,restart}`
- `GET /api/rumble/sessions/:id/preview`
- `GET|POST|DELETE /api/rumble/ai/settings`
- `POST /api/rumble/ai/test`
- `GET /api/rumble/ai/models`
- `POST /api/rumble/ai/analyze`
- `GET /api/rumble/network`

Invalid JSON and unknown routes return JSON errors (`400` / `404`), never an
HTML error page.

---

## Testing

```sh
pnpm build
node server/scripts/selftest.js          # offline logic checks
node server/scripts/browser-smoke.mjs    # needs the server + Chromium
```

The browser smoke test visits every dashboard page, checks for page/console
errors and verifies the mobile navigation at 390×844:

```sh
MANSUH_TEST_URL=http://127.0.0.1:4000 \
MANSUH_TEST_PASSWORD='your-password' \
node server/scripts/browser-smoke.mjs
```

Results from this repair are recorded in [TEST_RESULTS.md](TEST_RESULTS.md) and
[COMPATIBILITY_MATRIX.md](COMPATIBILITY_MATRIX.md). Windows execution and a live
Rumble playback completion are reported honestly as not tested here.

---

## Troubleshooting

**Port 4000 already in use**

```sh
PORT=4100 ./start-local.sh
```

**Chromium not found**

Set an absolute path in **Settings** or `.env`:

```sh
CHROMIUM_PATH=/usr/bin/chromium
```

`GET /api/diagnostics` shows the detected platform and effective path.

**Termux freezes in the background**

Allow Termux in Android battery settings (Unrestricted), and install the
Termux:API app for `termux-wake-lock`. Do not use Android "deep sleep" modes
that kill all background apps.

**Forgot the dashboard password**

Read `APP_PASSWORD` from `.env`, or replace it with a new random value and
restart. Existing login sessions remain valid until they expire.

**Encrypted credentials stopped working**

The vault key in `data/.secrets.json` was removed or changed. Restore the file
from backup or re-enter the credentials.

---

## Project layout

```text
mansu101/
  server/src/index.js              Express + Socket.IO bootstrap
  server/src/config.js             environment and defaults
  server/src/runtime.js            local / termux / vps mode resolution
  server/src/engine/browser.js     Chromium discovery and browser manager
  server/src/rumble/               accounts, proxies, videos, sessions, Gemini
  server/src/routes.js             shared API, auth, diagnostics
  server/scripts/selftest.js       offline logic tests
  server/scripts/browser-smoke.mjs real Chromium dashboard test
  web/src/                         React dashboard
  scripts/visitorctl.mjs           cross-platform start/stop/status/logs
  install-*.sh / start-*.sh        Termux, Linux and VPS scripts
  *.ps1                            Windows scripts
```

---

## Limitations

- Rumble login automation is best-effort; CAPTCHA, 2FA or changed markup may
  require manual completion.
- Live previews are screenshots sampled every few seconds.
- Proxy validation checks connectivity and exit metadata; provider-specific
  quirks may still require manual adjustment.
- Windows scripts are provided but were not executed in the Android/Termux
  environment used for this repair.
- Only accounts and videos you own or are authorised to manage should be used.

## License

Private project. All rights reserved by the repository owner.
