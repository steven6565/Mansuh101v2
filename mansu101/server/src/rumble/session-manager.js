import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { findChromium } from '../engine/browser.js';
import { config, dirs } from '../config.js';
import { vault } from '../lib/vault.js';

const SESSION_KIND = 'rumbleSession';
const PREVIEW_DIR = path.join(dirs.data, 'previews');

function now() { return new Date().toISOString(); }
function id() { return `session_${crypto.randomUUID()}`; }

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

export function createSessionManager({ store, bus, accounts, proxies, videos }) {
  const sessions = new Map();
  const accountSessions = new Map();
  let activeCount = 0;

  async function ensureDirs() {
    await fs.mkdir(PREVIEW_DIR, { recursive: true });
  }

  function resourceOk() {
    const freeBytes = os.freemem();
    if (freeBytes < 300 * 1024 * 1024) {
      return { ok: false, reason: `Insufficient RAM: ${Math.round(freeBytes / 1024 / 1024)}MB free` };
    }
    if (activeCount >= config.maxSessions) {
      return { ok: false, reason: `Maximum ${config.maxSessions} sessions reached` };
    }
    return { ok: true };
  }

  async function launchBrowser(session, account, proxy) {
    const executablePath = findChromium();
    if (!executablePath) throw new Error('Chromium executable not found');

    const args = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--mute-audio',
      `--window-size=1280,720`,
    ];
    if (proxy) {
      const auth = proxy.username ? `${proxy.username}:${vault.decrypt(proxy.passwordEncrypted) || ''}@` : '';
      args.push(`--proxy-server=${proxy.type}://${proxy.host}:${proxy.port}`);
    }
    if (config.browserHeadless) args.push('--headless=new');

    const browser = await puppeteer.launch({
      executablePath,
      headless: Boolean(config.browserHeadless),
      userDataDir: account.profileDir,
      args,
      defaultViewport: { width: 1280, height: 720 },
      protocolTimeout: 180000,
    });

    session.browser = browser;
    browser.on('disconnected', () => {
      if (session.status === 'running' || session.status === 'paused') {
        session.status = 'failed';
        session.lastError = 'Browser disconnected';
        session.stoppedAt = now();
        bus.log(`SESSION BROWSER DISCONNECTED — ${session.id}`, { type: 'session', level: 'error', sessionId: session.id });
        cleanup(session).catch(() => {});
      }
    });

    const page = await browser.newPage();
    if (proxy?.username) {
      await page.authenticate({ username: proxy.username, password: vault.decrypt(proxy.passwordEncrypted) || '' });
    }
    session.page = page;
    page.on('error', (error) => {
      session.lastError = error.message;
      bus.log(`PAGE ERROR — ${error.message}`, { type: 'session', level: 'error', sessionId: session.id });
    });
    return { browser, page };
  }

  async function attemptLogin(session, account) {
    if (!account.username || !vault.decrypt(account.passwordEncrypted)) return;
    const page = session.page;
    try {
      await page.goto('https://rumble.com/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await sleep(1000);
      await page.type('input[type="email"], input[name="username"], input[name="email"]', account.username, { delay: 30 }).catch(() => {});
      const passwordSelector = 'input[type="password"]';
      await page.waitForSelector(passwordSelector, { timeout: 5000 }).catch(() => {});
      const password = vault.decrypt(account.passwordEncrypted);
      if (password) await page.type(passwordSelector, password, { delay: 30 }).catch(() => {});
      await page.click('button[type="submit"], input[type="submit"]').catch(() => {});
      await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
      await accounts.markLogin(account.id, 'authenticated').catch(() => {});
      session.loginStatus = 'authenticated';
    } catch (error) {
      session.loginStatus = 'manual_required';
      session.lastError = `Login automation incomplete: ${error.message}`;
      bus.log(`LOGIN AUTOMATION INCOMPLETE — ${account.nickname}: ${error.message}`, { type: 'session', level: 'warn', sessionId: session.id });
    }
  }

  async function playVideo(session, video) {
    const page = session.page;
    await page.goto(video.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await sleep(3000);
    // Attempt to start playback.
    await page.evaluate(() => {
      const video = document.querySelector('video');
      if (video) {
        video.muted = true;
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') playPromise.catch(() => {});
      }
      const button = document.querySelector('button[aria-label*="Play"], .play-button, [class*="play"]');
      if (button) button.click();
    }).catch(() => {});
  }

  async function pollState(session) {
    if (!session.page || session.status === 'failed' || session.status === 'stopped') return;
    try {
      const state = await session.page.evaluate(() => {
        const video = document.querySelector('video');
        if (!video) return { found: false };
        return {
          found: true,
          currentTime: Number(video.currentTime) || 0,
          duration: Number(video.duration) || 0,
          paused: Boolean(video.paused),
          ended: Boolean(video.ended),
          readyState: Number(video.readyState) || 0,
          buffering: Number(video.readyState) < 3 && !video.paused,
        };
      });
      if (state.found) {
        session.playback = {
          currentTime: state.currentTime,
          duration: state.duration,
          paused: state.paused,
          ended: state.ended,
          buffering: state.buffering,
          progressPercent: state.duration > 0 ? Math.min(100, (state.currentTime / state.duration) * 100) : 0,
          remainingSeconds: state.duration > 0 ? Math.max(0, state.duration - state.currentTime) : null,
        };
        if (state.ended) {
          session.status = 'completed';
        }
      } else {
        session.playback.buffering = true;
      }
      session.lastStateAt = now();
    } catch (error) {
      session.lastError = error.message;
    }
  }

  async function takeScreenshot(session) {
    if (!session.page) return;
    try {
      const filePath = path.join(PREVIEW_DIR, `${session.id}.jpg`);
      await session.page.screenshot({ path: filePath, type: 'jpeg', quality: 60 });
      session.previewPath = filePath;
      session.previewUpdatedAt = now();
    } catch (error) {
      session.lastError = error.message;
    }
  }

  async function cleanup(session) {
    if (session.stateTimer) clearInterval(session.stateTimer);
    if (session.screenshotTimer) clearInterval(session.screenshotTimer);
    session.stateTimer = null;
    session.screenshotTimer = null;
    if (session.page) {
      await session.page.close().catch(() => {});
      session.page = null;
    }
    if (session.browser) {
      await session.browser.close().catch(() => {});
      session.browser = null;
    }
    activeCount = Math.max(0, activeCount - 1);
    accountSessions.delete(session.accountId);
    sessions.delete(session.id);
  }

  async function start({ accountId, videoId, proxyId }) {
    const check = resourceOk();
    if (!check.ok) throw new Error(check.reason);
    if (accountSessions.has(accountId)) throw new Error('A session is already running for this account');

    const account = await accounts.get(accountId, { includeSecret: true });
    if (!account) throw new Error('Account not found');
    const video = videoId ? await videos.get(videoId) : (account.videoId ? await videos.get(account.videoId) : null);
    if (!video) throw new Error('No video assigned to this session');

    let proxy = null;
    const effectiveProxyId = proxyId || account.proxyId;
    if (effectiveProxyId) {
      proxy = await proxies.get(effectiveProxyId, { includeSecret: true });
      if (!proxy) throw new Error('Proxy not found');
    }

    await ensureDirs();
    const session = {
      id: id(),
      accountId,
      accountNickname: account.nickname,
      videoId: video.id,
      videoTitle: video.title,
      proxyId: effectiveProxyId || null,
      proxyCountry: proxy?.country || null,
      status: 'starting',
      loginStatus: 'unknown',
      startedAt: now(),
      stoppedAt: null,
      playback: {
        currentTime: 0,
        duration: 0,
        paused: true,
        ended: false,
        buffering: true,
        progressPercent: 0,
        remainingSeconds: null,
      },
      previewPath: null,
      previewUpdatedAt: null,
      lastStateAt: null,
      lastError: null,
      browser: null,
      page: null,
      stateTimer: null,
      screenshotTimer: null,
    };

    sessions.set(session.id, session);
    accountSessions.set(accountId, session.id);
    activeCount += 1;

    try {
      await launchBrowser(session, account, proxy);
      session.status = 'running';
      await attemptLogin(session, account).catch(() => {});
      await playVideo(session, video);
      session.stateTimer = setInterval(() => { pollState(session).catch(() => {}); }, 2000);
      session.screenshotTimer = setInterval(() => { takeScreenshot(session).catch(() => {}); }, 5000);
      takeScreenshot(session).catch(() => {});
      pollState(session).catch(() => {});
      await store.putEntity(SESSION_KIND, publicSession(session));
      bus.log(`SESSION STARTED — ${account.nickname} · ${video.title}`, { type: 'session', sessionId: session.id });
      return publicSession(session);
    } catch (error) {
      session.status = 'failed';
      session.lastError = error.message;
      session.playback = { ...(session.playback || {}), buffering: false, paused: true };
      bus.log(`SESSION START FAILED — ${error.message}`, { type: 'session', level: 'error', sessionId: session.id });
      await cleanup(session).catch(() => {});
      throw error;
    }
  }

  function publicSession(session) {
    if (!session) return null;
    const { browser, page, stateTimer, screenshotTimer, ...rest } = session;
    return { ...rest };
  }

  async function stop(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) return false;
    session.status = 'stopping';
    session.stoppedAt = now();
    await cleanup(session);
    await store.putEntity(SESSION_KIND, publicSession({ ...session, status: 'stopped' })).catch(() => {});
    bus.log(`SESSION STOPPED — ${session.id}`, { type: 'session', sessionId: session.id });
    return true;
  }

  async function pause(sessionId) {
    const session = sessions.get(sessionId);
    if (!session?.page) throw new Error('Session not running');
    await session.page.evaluate(() => { const v = document.querySelector('video'); if (v) v.pause(); }).catch(() => {});
    session.status = 'paused';
    session.playback.paused = true;
    return publicSession(session);
  }

  async function resume(sessionId) {
    const session = sessions.get(sessionId);
    if (!session?.page) throw new Error('Session not running');
    await session.page.evaluate(() => { const v = document.querySelector('video'); if (v) v.play(); }).catch(() => {});
    session.status = 'running';
    session.playback.paused = false;
    return publicSession(session);
  }

  async function restart(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) throw new Error('Session not found');
    const { accountId, videoId, proxyId } = session;
    await stop(sessionId);
    return start({ accountId, videoId, proxyId });
  }

  function list() {
    return [...sessions.values()].map(publicSession);
  }

  function get(sessionId) {
    const session = sessions.get(sessionId);
    return session ? publicSession(session) : null;
  }

  async function stopAll() {
    await Promise.allSettled([...sessions.keys()].map((id) => stop(id)));
  }

  return {
    list,
    get,
    start,
    stop,
    pause,
    resume,
    restart,
    stopAll,
    activeCount: () => activeCount,
    previewPath: (sessionId) => sessions.get(sessionId)?.previewPath || null,
  };
}
