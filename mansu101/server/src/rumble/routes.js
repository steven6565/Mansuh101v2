import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config, dirs, securityConfig } from '../config.js';
import { asyncRoute, asString, asInt, ValidationError, originGuard, createRateLimiter } from '../lib/http.js';
import { checkProxy } from './proxy-checker.js';
import { findChromium, setBrowserPath } from '../engine/browser.js';

export function createRumbleApi({ accounts, proxies, videos, sessions, gemini, bus, store }) {
  const router = express.Router();
  const readLimit = createRateLimiter({ max: securityConfig.rateLimitPerMinute, key: 'rumble-read' });
  const writeLimit = createRateLimiter({ max: Math.max(20, Math.round(securityConfig.rateLimitPerMinute / 5)), key: 'rumble-write' });

  // Every Rumble route gets the same CSRF/origin and rate-limit protections
  // as the main API, even though it is mounted on its own prefix.
  router.use(originGuard);
  router.use((req, res, next) => (['GET', 'HEAD'].includes(req.method) ? readLimit(req, res, next) : writeLimit(req, res, next)));

  // Accounts
  router.get('/accounts', asyncRoute(async (req, res) => {
    res.json({ accounts: await accounts.list(), max: config.maxSessions });
  }));
  router.post('/accounts', asyncRoute(async (req, res) => {
    const account = await accounts.create(req.body ?? {});
    res.status(201).json({ account });
  }));
  router.get('/accounts/:id', asyncRoute(async (req, res) => {
    const account = await accounts.get(req.params.id);
    if (!account) return res.status(404).json({ error: 'Account not found' });
    res.json({ account });
  }));
  router.patch('/accounts/:id', asyncRoute(async (req, res) => {
    const existing = await accounts.get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Account not found' });
    res.json({ account: await accounts.update(req.params.id, req.body ?? {}) });
  }));
  router.delete('/accounts/:id', asyncRoute(async (req, res) => {
    const ok = await accounts.remove(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Account not found' });
    res.json({ ok: true });
  }));
  router.post('/accounts/:id/check-login', asyncRoute(async (req, res) => {
    const account = await accounts.get(req.params.id, { includeSecret: true });
    if (!account) return res.status(404).json({ error: 'Account not found' });
    res.json({ account: await accounts.markLogin(req.params.id, account.passwordEncrypted ? 'credentials_saved' : 'manual_required') });
  }));

  // Proxies
  router.get('/proxies', asyncRoute(async (req, res) => {
    res.json({ proxies: await proxies.list() });
  }));
  router.post('/proxies', asyncRoute(async (req, res) => {
    const proxy = await proxies.create(req.body ?? {});
    res.status(201).json({ proxy });
  }));
  router.patch('/proxies/:id', asyncRoute(async (req, res) => {
    res.json({ proxy: await proxies.update(req.params.id, req.body ?? {}) });
  }));
  router.delete('/proxies/:id', asyncRoute(async (req, res) => {
    const ok = await proxies.remove(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Proxy not found' });
    res.json({ ok: true });
  }));
  router.post('/proxies/import', asyncRoute(async (req, res) => {
    const text = req.body?.text;
    const items = req.body?.items;
    let created = [];
    if (Array.isArray(items)) created = await proxies.importJson(items);
    else created = await proxies.importText(String(text || ''), req.body?.type || 'http');
    res.json({ proxies: created, count: created.length });
  }));
  router.post('/proxies/:id/check', asyncRoute(async (req, res) => {
    const proxy = await proxies.get(req.params.id, { includeSecret: true });
    if (!proxy) return res.status(404).json({ error: 'Proxy not found' });
    const result = await checkProxy(proxy);
    proxy.exitIp = result.exitIp;
    proxy.country = result.country || proxy.country;
    proxy.countryCode = result.countryCode || proxy.countryCode;
    proxy.city = result.city || proxy.city;
    proxy.isp = result.isp || proxy.isp;
    proxy.latencyMs = result.latencyMs;
    proxy.status = result.ok ? 'healthy' : 'unhealthy';
    proxy.lastCheckedAt = new Date().toISOString();
    proxy.lastError = result.error;
    await proxies.update(proxy.id, proxy);
    // persist full fields by putEntity? update doesn't include all; use store? proxies.update covers subset. Re-save via direct? We'll call store through proxies? Add saveAll not. Instead update fields supported.
    await store.putEntity('rumbleProxy', proxy).catch(() => {});
    bus.log(`PROXY CHECK — ${proxy.host}:${proxy.port} ${proxy.status}`, { type: 'proxy', level: result.ok ? 'success' : 'warn' });
    res.json({ proxy: (await proxies.get(proxy.id)), result });
  }));

  // Country preference endpoint (simple filter helper)
  router.get('/proxies/countries', asyncRoute(async (req, res) => {
    const all = await proxies.list();
    const preferred = ['United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'France'];
    res.json({ preferred, proxies: all });
  }));

  // Videos
  router.get('/videos', asyncRoute(async (req, res) => {
    res.json({ videos: await videos.list() });
  }));
  router.post('/videos', asyncRoute(async (req, res) => {
    const video = await videos.add(req.body ?? {});
    res.status(201).json({ video });
  }));
  router.get('/videos/:id', asyncRoute(async (req, res) => {
    const video = await videos.get(req.params.id);
    if (!video) return res.status(404).json({ error: 'Video not found' });
    res.json({ video });
  }));
  router.patch('/videos/:id', asyncRoute(async (req, res) => {
    res.json({ video: await videos.update(req.params.id, req.body ?? {}) });
  }));
  router.delete('/videos/:id', asyncRoute(async (req, res) => {
    const ok = await videos.remove(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Video not found' });
    res.json({ ok: true });
  }));
  router.post('/videos/validate', asyncRoute(async (req, res) => {
    res.json(await videos.validate(req.body?.url));
  }));

  // Sessions
  router.get('/sessions', asyncRoute(async (req, res) => {
    res.json({ sessions: sessions.list(), max: config.maxSessions });
  }));
  router.get('/sessions/:id', asyncRoute(async (req, res) => {
    const session = sessions.get(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.json({ session });
  }));
  router.post('/sessions', asyncRoute(async (req, res) => {
    const session = await sessions.start({
      accountId: req.body?.accountId,
      videoId: req.body?.videoId,
      proxyId: req.body?.proxyId,
    });
    res.status(201).json({ session });
  }));
  router.post('/sessions/:id/stop', asyncRoute(async (req, res) => {
    await sessions.stop(req.params.id);
    res.json({ ok: true });
  }));
  router.post('/sessions/:id/pause', asyncRoute(async (req, res) => {
    res.json({ session: await sessions.pause(req.params.id) });
  }));
  router.post('/sessions/:id/resume', asyncRoute(async (req, res) => {
    res.json({ session: await sessions.resume(req.params.id) });
  }));
  router.post('/sessions/:id/restart', asyncRoute(async (req, res) => {
    const session = await sessions.restart(req.params.id);
    res.json({ session });
  }));
  router.get('/sessions/:id/preview', asyncRoute(async (req, res) => {
    const filePath = sessions.previewPath(req.params.id);
    if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ error: 'Preview not available' });
    res.type('jpeg');
    res.sendFile(filePath);
  }));

  // Gemini
  router.get('/ai/status', asyncRoute(async (req, res) => {
    res.json({ configured: await gemini.configured(), model: await gemini.model() });
  }));
  router.get('/ai/settings', asyncRoute(async (req, res) => {
    res.json({ settings: await gemini.getConfig() });
  }));
  router.post('/ai/settings', asyncRoute(async (req, res) => {
    res.json({ settings: await gemini.saveConfig(req.body ?? {}) });
  }));
  router.delete('/ai/settings', asyncRoute(async (req, res) => {
    res.json({ settings: await gemini.removeConfig() });
  }));
  router.post('/ai/test', asyncRoute(async (req, res) => {
    res.json(await gemini.testConnection(req.body ?? {}));
  }));
  router.get('/ai/models', asyncRoute(async (req, res) => {
    res.json({ models: await gemini.listModels() });
  }));

  router.post('/ai/analyze', asyncRoute(async (req, res) => {
    const video = req.body?.videoId ? await videos.get(req.body.videoId) : null;
    const draft = await gemini.analyzeVideo({
      video,
      title: req.body?.title || video?.title,
      description: req.body?.description || video?.description,
    });
    res.json({ draft });
  }));
  router.get('/ai/drafts', asyncRoute(async (req, res) => {
    res.json({ drafts: await gemini.listDrafts() });
  }));
  router.post('/ai/drafts/:id/approve', asyncRoute(async (req, res) => {
    const comment = asString(req.body?.comment, { max: 2000, field: 'comment' });
    res.json({ draft: await gemini.approveDraft(req.params.id, comment) });
  }));
  router.post('/ai/improve', asyncRoute(async (req, res) => {
    const comment = asString(req.body?.comment, { max: 2000, field: 'comment' });
    const improved = await gemini.improveComment(comment);
    res.json({ comment: improved });
  }));

  // Overview
  router.get('/settings', asyncRoute(async (req, res) => {
    const settings = await store.getEntity('rumbleAppSettings', 'default') || {};
    res.json({ settings: { ...settings, effectiveBrowserPath: findChromium() } });
  }));
  router.post('/settings', asyncRoute(async (req, res) => {
    const current = await store.getEntity('rumbleAppSettings', 'default') || { id: 'default', createdAt: new Date().toISOString() };
    if (req.body?.browserPath !== undefined) current.browserPath = String(req.body.browserPath || '').trim() || null;
    current.updatedAt = new Date().toISOString();
    await store.putEntity('rumbleAppSettings', current);
    setBrowserPath(current.browserPath || null);
    res.json({ settings: { ...current, effectiveBrowserPath: findChromium() } });
  }));

  router.get('/overview', asyncRoute(async (req, res) => {
    const accountsList = await accounts.list();
    const proxiesList = await proxies.list();
    const sessionsList = sessions.list();
    const videosList = await videos.list();
    const playing = sessionsList.filter((s) => s.status === 'running' || s.status === 'paused').length;
    res.json({
      accounts: accountsList.length,
      activeSessions: sessionsList.length,
      idleSessions: sessionsList.filter((s) => s.status === 'idle').length,
      failedSessions: sessionsList.filter((s) => s.status === 'failed').length,
      proxies: proxiesList.length,
      healthyProxies: proxiesList.filter((p) => p.status === 'healthy').length,
      unhealthyProxies: proxiesList.filter((p) => p.status === 'unhealthy').length,
      videos: videosList.length,
      playing,
      maxSessions: config.maxSessions,
    });
  }));

  router.get('/test-media/:file', asyncRoute(async (req, res) => {
    const file = String(req.params.file || '').replace(/[^a-zA-Z0-9._-]/g, '');
    const filePath = path.join(dirs.data, 'test-media', file);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
    res.sendFile(filePath);
  }));

  router.get('/network', asyncRoute(async (req, res) => {
    const started = Date.now();
    const checks = {};
    // DNS
    try {
      const dns = await import('node:dns/promises');
      await dns.lookup('google.com');
      checks.dns = { ok: true };
    } catch (error) {
      checks.dns = { ok: false, error: error.message };
    }
    // Internet HTTPS
    try {
      const response = await fetch('https://www.google.com', { signal: AbortSignal.timeout(8000) });
      checks.internet = { ok: response.ok, status: response.status };
    } catch (error) {
      checks.internet = { ok: false, error: error.message };
    }
    // Chromium
    const { findChromium } = await import('../engine/browser.js');
    checks.chromium = { ok: Boolean(findChromium()), path: findChromium() };
    // Gemini
    checks.gemini = { configured: await gemini.configured() };
    if (checks.gemini.configured) {
      const test = await gemini.testConnection();
      checks.gemini.ok = test.ok;
      checks.gemini.message = test.message;
    }
    // Proxies
    const proxyList = await proxies.list();
    checks.proxies = proxyList.map((p) => ({ id: p.id, host: p.host, port: p.port, status: p.status, latencyMs: p.latencyMs }));
    checks.direct = { ok: checks.internet?.ok === true };
    res.json({ checks, responseTimeMs: Date.now() - started, at: new Date().toISOString() });
  }));

  return router;
}
