import express from 'express';
import fs from 'node:fs';
import { config } from '../config.js';
import { asyncRoute, asString, asInt, ValidationError } from '../lib/http.js';
import { checkProxy } from './proxy-checker.js';

export function createRumbleApi({ accounts, proxies, videos, sessions, gemini, bus, store }) {
  const router = express.Router();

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
    res.json({ configured: gemini.configured(), model: gemini.model() });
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

  return router;
}
