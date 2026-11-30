# Test Results — Mansuh101 V2

## Automated tests

- `pnpm build`: passed
- `node server/scripts/selftest.js`: passed (49/49 checks)

## Smoke tests

- Backend startup: passed
- Health endpoint: passed
- Authentication login: passed
- Account creation: passed
- Proxy creation and validation: passed
- Video creation: passed
- Session start with browser launch and screenshot preview: passed
- Frontend production build: passed

## Not tested

- 15 concurrent sessions on production hardware
- Gemini API with a live API key
- Full Rumble playback completion on a valid public video
