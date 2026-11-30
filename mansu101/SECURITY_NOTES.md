# Security Notes — Mansuh101 V2

- Credentials are encrypted at rest using AES-256-GCM via the existing vault.
- Passwords, cookies, and tokens are not returned in normal API responses.
- API routes require authentication unless `AUTH_DISABLED=true`.
- Localhost binding is the default.
- Browser profiles are stored under `data/profiles` and ignored by git.
- `.env` and runtime data are ignored by git.
- Gemini API keys remain server-side only.
- Proxy failures do not silently fall back to direct connections for sessions using a configured proxy.
