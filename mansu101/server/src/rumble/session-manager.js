import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { findChromium } from '../engine/browser.js';
import { config, dirs } from '../config.js';
import { vault } from '../lib/vault.js';
import { ValidationError } from '../lib/http.js';

const SESSION_KIND = 'rumbleSession';
const PREVIEW_DIR = path.join(dirs.data, 'previews');

function now() { return new Date().toISOString(); }
function id() { return `session_${crypto.randomUUID()}`; }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function isRumbleUrl(url) {
  try {
    return new URL(url).hostname.includes('rumble.com');
  } catch {
    return false;
  }
}

function friendlyBrowserError(error) {
  const message = error?.message || String(error);
  if (/Executable doesn't exist|executablePath|spawn .* ENOENT|No such file/i.test(message)) {
    return 'Chromium could not be launched. Check the browser path in Settings.';
  }
  if (/ENOMEM|out of memory|Cannot allocate memory/i.test(message)) {
    return 'Not enough memory to launch Chromium. Close other apps or reduce the session count.';
  }
  if (/ERR_CONNECTION_RESET|ECONNRESET/i.test(message)) {
    return 'The connection was reset while loading the page. This can be a network restriction or a proxy problem.';
  }
  if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND/i.test(message)) {
    return 'The video host could not be resolved (DNS failure). Check the network connection.';
  }
  if (/ERR_TIMED_OUT|Timeout|timed out/i.test(message)) {
    return 'The page timed out while loading. Check the connection or try again.';
  }
  if (/ERR_INTERNET_DISCONNECTED/i.test(message)) {
    return 'The device is offline or the browser has no network access.';
  }
  return message;
}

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

  function setConnection(session, patch) {
    session.connection = { ...session.connection, ...patch, updatedAt: now() };
  }

  async function launchBrowser(session, account, proxy) {
    const executablePath = findChromium();
    if (!executablePath) {
      throw new ValidationError('Chromium executable not found. Install Chromium or set the browser path in Settings.');
    }

    const args = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-blink-features=AutomationControlled',
      '--mute-audio',
      '--window-size=1280,720',
    ];
    if (proxy) {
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
      if (session.status === 'running' || session.status === 'paused' || session.status === 'starting') {
        session.status = 'failed';
        session.lastError = 'Browser disconnected unexpectedly.';
        session.stoppedAt = now();
        setConnection(session, { status: 'disconnected', lastError: session.lastError });
        accountSessions.delete(session.accountId);
        activeCount = Math.max(0, activeCount - 1);
        bus.log(`SESSION BROWSER DISCONNECTED — ${session.id}`, { type: 'session', level: 'error', sessionId: session.id });
        store.putEntity(SESSION_KIND, publicSession(session)).catch(() => {});
      }
    });

    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });
    if (proxy?.username) {
      await page.authenticate({ username: proxy.username, password: vault.decrypt(proxy.passwordEncrypted) || '' });
    }
    session.page = page;
    page.on('error', (error) => {
      session.lastError = error.message;
      setConnection(session, { status: 'error', lastError: error.message });
      bus.log(`PAGE ERROR — ${error.message}`, { type: 'session', level: 'error', sessionId: session.id });
    });
    page.on('pageerror', (error) => {
      session.lastError = friendlyBrowserError(error);
      bus.log(`PAGE SCRIPT ERROR — ${error.message}`, { type: 'session', level: 'warn', sessionId: session.id });
    });
    page.on('requestfailed', (request) => {
      const type = request.resourceType();
      if (!['document', 'media', 'xhr', 'fetch'].includes(type)) return;
      const error = request.failure()?.errorText || 'request failed';
      session.connection.requestFailures = (session.connection.requestFailures || [])
        .concat({ url: request.url().slice(0, 300), type, error, at: now() })
        .slice(-5);
      if (type === 'document' || type === 'media') {
        setConnection(session, { status: 'error', lastError: friendlyBrowserError(new Error(error)) });
      }
    });
    page.on('response', (response) => {
      if (response.request().resourceType() !== 'document') return;
      session.connection.httpStatus = response.status();
      session.connection.pageUrl = response.url().slice(0, 1000);
    });
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) {
        session.connection.pageUrl = frame.url().slice(0, 1000);
        setConnection(session, { status: 'loading' });
      }
    });
    return { browser, page };
  }

  async function attemptLogin(session, account, video) {
    if (!account.username || !vault.decrypt(account.passwordEncrypted)) return;
    if (!isRumbleUrl(video.url)) return;
    const page = session.page;
    try {
      await page.goto('https://rumble.com/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await sleep(1500);
      const usernameSelectors = [
        'input[name="username"]',
        'input[name="email"]',
        'input[type="email"]',
        'input#username',
        'input[autocomplete="username"]',
      ];
      let typedUsername = false;
      for (const selector of usernameSelectors) {
        try {
          await page.waitForSelector(selector, { timeout: 2000 });
          await page.click(selector, { clickCount: 3 }).catch(() => {});
          await page.type(selector, account.username, { delay: 40 });
          typedUsername = true;
          break;
        } catch { /* try next selector */ }
      }
      const passwordSelector = 'input[type="password"]';
      await page.waitForSelector(passwordSelector, { timeout: 5000 }).catch(() => {});
      const password = vault.decrypt(account.passwordEncrypted);
      if (password) {
        await page.click(passwordSelector, { clickCount: 3 }).catch(() => {});
        await page.type(passwordSelector, password, { delay: 40 }).catch(() => {});
      }
      const submitSelectors = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Log in")',
        'button:has-text("Login")',
        'button:has-text("Sign in")',
      ];
      let submitted = false;
      for (const selector of submitSelectors) {
        try {
          await page.click(selector, { timeout: 2000 });
          submitted = true;
          break;
        } catch { /* try next selector */ }
      }
      if (!submitted) {
        await page.keyboard.press('Enter').catch(() => {});
      }
      await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 20000 }).catch(() => {});
      await sleep(1000);
      const currentUrl = page.url();
      if (currentUrl.includes('/login')) {
        session.loginStatus = 'manual_required';
        session.lastError = 'Rumble did not complete the automated login. Complete it manually in a non-headless session or check the credentials.';
      } else {
        await accounts.markLogin(account.id, 'authenticated').catch(() => {});
        session.loginStatus = 'authenticated';
      }
    } catch (error) {
      session.loginStatus = 'manual_required';
      session.lastError = `Login automation incomplete: ${friendlyBrowserError(error)}`;
      bus.log(`LOGIN AUTOMATION INCOMPLETE — ${account.nickname}: ${error.message}`, { type: 'session', level: 'warn', sessionId: session.id });
    }
  }

  async function playVideo(session, video) {
    const page = session.page;
    let targetUrl = video.url;
    if (isRumbleUrl(video.url)) {
      const rumbleId = video.url.match(/\/v\/([a-zA-Z0-9]+)/)?.[1] || video.rumbleId;
      if (rumbleId && !video.url.includes('/embed/')) {
        targetUrl = `https://rumble.com/embed/${rumbleId}/`;
      }
    }
    setConnection(session, { status: 'loading', lastError: null, pageUrl: targetUrl, httpStatus: null });
    try {
      const response = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
      if (response) {
        setConnection(session, { httpStatus: response.status(), pageUrl: page.url() });
        if (response.status() >= 400) {
          throw new Error(`Video page returned HTTP ${response.status()}`);
        }
      }
    } catch (error) {
      throw new Error(friendlyBrowserError(error));
    }

    await page.waitForSelector('video', { timeout: isRumbleUrl(video.url) ? 25000 : 15000 })
      .catch(() => {});

    const started = await page.evaluate(() => {
      const media = document.querySelector('video');
      if (!media) return { found: false, reason: 'No <video> element was found on the page.' };
      media.muted = true;
      if (media.readyState === 0) {
        try { media.load(); } catch { /* ignore */ }
      }
      let playError = null;
      try {
        const result = media.play();
        if (result && typeof result.catch === 'function') {
          result.catch((error) => { playError = error?.message || String(error); });
        }
      } catch (error) {
        playError = error?.message || String(error);
      }
      const button = document.querySelector(
        'button[aria-label*="Play" i], button[title*="Play" i], .play-button, [class*="play-button"], [class*="PlayButton"]',
      );
      if (button) {
        try { button.click(); } catch { /* ignore */ }
      }
      return { found: true, playError, readyState: media.readyState };
    }).catch((error) => ({ found: false, reason: friendlyBrowserError(error) }));

    if (!started.found) {
      session.status = 'failed';
      session.lastError = started.reason || 'No playable video element was found.';
      setConnection(session, { status: 'error', videoFound: false, lastError: session.lastError });
      return;
    }
    setConnection(session, { status: 'loading', videoFound: true, lastError: started.playError || null });
    if (started.playError) {
      session.lastError = `Playback did not start automatically: ${started.playError}`;
    }
  }

  async function pollState(session) {
    if (!session.page || ['failed', 'stopped', 'stopping'].includes(session.status)) return;
    if (session.page.isClosed?.()) {
      session.status = 'failed';
      session.lastError = 'Browser page closed unexpectedly.';
      setConnection(session, { status: 'disconnected', lastError: session.lastError });
      return;
    }
    try {
      const state = await session.page.evaluate(() => {
        const media = document.querySelector('video');
        if (!media) {
          return {
            found: false,
            url: window.location.href,
            title: document.title,
            readyState: document.readyState,
          };
        }
        const videoError = media.error
          ? { code: media.error.code, message: media.error.message || null }
          : null;
        return {
          found: true,
          currentTime: Number(media.currentTime) || 0,
          duration: Number(media.duration) || 0,
          paused: Boolean(media.paused),
          ended: Boolean(media.ended),
          readyState: Number(media.readyState) || 0,
          networkState: Number(media.networkState) || 0,
          videoWidth: Number(media.videoWidth) || 0,
          videoHeight: Number(media.videoHeight) || 0,
          muted: Boolean(media.muted),
          error: videoError,
          src: media.currentSrc ? media.currentSrc.slice(0, 800) : null,
          url: window.location.href,
          title: document.title,
          documentReadyState: document.readyState,
        };
      });

      setConnection(session, {
        pageUrl: state.url || session.connection.pageUrl,
        pageTitle: state.title || session.connection.pageTitle,
        videoFound: Boolean(state.found),
      });

      if (state.found) {
        session.videoMissingPolls = 0;
        if (state.networkState === 3 && !state.error) {
          session.lastError = 'The browser found a video element, but the media network request failed (external restriction or CDN block).';
          setConnection(session, { status: 'error', lastError: session.lastError });
        }
        session.playback = {
          currentTime: state.currentTime,
          duration: state.duration,
          paused: state.paused,
          ended: state.ended,
          readyState: state.readyState,
          networkState: state.networkState,
          buffering: state.readyState < 3 && !state.paused && !state.ended,
          progressPercent: state.duration > 0 ? Math.min(100, (state.currentTime / state.duration) * 100) : 0,
          remainingSeconds: state.duration > 0 ? Math.max(0, state.duration - state.currentTime) : null,
          videoWidth: state.videoWidth,
          videoHeight: state.videoHeight,
          muted: state.muted,
          src: state.src,
        };
        if (state.error) {
          session.lastError = `Video error ${state.error.code}${state.error.message ? `: ${state.error.message}` : ''}`;
          setConnection(session, { status: 'error', lastError: session.lastError });
        } else if (state.ended) {
          session.status = 'completed';
          session.playback.paused = true;
          setConnection(session, { status: 'completed', lastError: null });
        } else if (state.readyState >= 2 || state.currentTime > 0) {
          if (session.status === 'running' || session.status === 'starting') {
            session.status = state.paused ? 'paused' : 'running';
          }
          if (session.connection.status !== 'error') {
            setConnection(session, { status: 'connected', lastError: null });
          }
        } else {
          setConnection(session, { status: 'loading' });
        }
      } else {
        session.videoMissingPolls = (session.videoMissingPolls || 0) + 1;
        session.playback = { ...(session.playback || {}), buffering: true, paused: true };
        setConnection(session, { status: 'loading', videoFound: false });
        if (session.videoMissingPolls >= 8) {
          session.status = 'failed';
          session.lastError = 'No playable video element appeared. The page may be restricted or the markup may have changed.';
          setConnection(session, { status: 'error', lastError: session.lastError });
        }
      }
      session.lastStateAt = now();
    } catch (error) {
      session.lastError = friendlyBrowserError(error);
      setConnection(session, { status: 'error', lastError: session.lastError });
    }
  }

  async function takeScreenshot(session) {
    if (!session.page || session.page.isClosed?.()) return;
    try {
      // Let the current frame paint before capturing. This avoids the
      // occasional black first screenshot after navigation.
      await session.page.evaluate(() => new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      })).catch(() => {});
      const filePath = path.join(PREVIEW_DIR, `${session.id}.jpg`);
      const tempPath = `${filePath}.tmp`;
      await session.page.screenshot({ path: tempPath, type: 'jpeg', quality: 70, captureBeyondViewport: false });
      await fs.rename(tempPath, filePath);
      session.previewPath = filePath;
      session.previewUpdatedAt = now();
    } catch (error) {
      session.lastError = friendlyBrowserError(error);
    }
  }

  async function closeBrowser(session) {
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
  }

  async function cleanup(session) {
    await closeBrowser(session);
    activeCount = Math.max(0, activeCount - 1);
    accountSessions.delete(session.accountId);
    sessions.delete(session.id);
  }

  function publicSession(session) {
    if (!session) return null;
    const { browser, page, stateTimer, screenshotTimer, ...rest } = session;
    return { ...rest };
  }

  async function start({ accountId, videoId, proxyId }) {
    const check = resourceOk();
    if (!check.ok) throw new ValidationError(check.reason);
    if (!findChromium()) {
      throw new ValidationError('Chromium executable not found. Install Chromium or set the browser path in Settings.');
    }
    if (!accountId) throw new ValidationError('Select an account before starting a session');
    if (accountSessions.has(accountId)) throw new ValidationError('A session is already running for this account');

    const account = await accounts.get(accountId, { includeSecret: true });
    if (!account) throw new ValidationError('Account not found');
    const video = videoId ? await videos.get(videoId) : (account.videoId ? await videos.get(account.videoId) : null);
    if (!video) throw new ValidationError('No video assigned to this session. Select a video.');

    let proxy = null;
    const effectiveProxyId = proxyId || account.proxyId;
    if (effectiveProxyId) {
      proxy = await proxies.get(effectiveProxyId, { includeSecret: true });
      if (!proxy) throw new ValidationError('Proxy not found');
    }

    await ensureDirs();
    const session = {
      id: id(),
      accountId,
      accountNickname: account.nickname,
      videoId: video.id,
      videoTitle: video.title,
      videoUrl: video.url,
      proxyId: effectiveProxyId || null,
      proxyCountry: proxy?.country || null,
      status: 'starting',
      loginStatus: 'unknown',
      startedAt: now(),
      stoppedAt: null,
      playback: {
        currentTime: 0,
        duration: Number(video.durationSeconds) || 0,
        paused: true,
        ended: false,
        buffering: true,
        progressPercent: 0,
        remainingSeconds: null,
        readyState: 0,
      },
      connection: {
        status: 'launching',
        pageUrl: video.url,
        pageTitle: video.title,
        httpStatus: null,
        videoFound: false,
        lastEvent: 'Launching browser',
        lastError: null,
        requestFailures: [],
        updatedAt: now(),
      },
      previewPath: null,
      previewUpdatedAt: null,
      lastStateAt: null,
      lastError: null,
      videoMissingPolls: 0,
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
      setConnection(session, { status: 'loading', lastEvent: 'Browser launched' });
      await attemptLogin(session, account, video).catch(() => {});
      await playVideo(session, video);
      session.status = session.status === 'failed' ? 'failed' : 'running';
      session.stateTimer = setInterval(() => { pollState(session).catch(() => {}); }, 1500);
      session.screenshotTimer = setInterval(() => { takeScreenshot(session).catch(() => {}); }, 4000);
      await pollState(session).catch(() => {});
      await takeScreenshot(session).catch(() => {});
      await store.putEntity(SESSION_KIND, publicSession(session));
      bus.log(
        session.status === 'failed'
          ? `SESSION FAILED — ${account.nickname} · ${session.lastError}`
          : `SESSION STARTED — ${account.nickname} · ${video.title}`,
        { type: 'session', level: session.status === 'failed' ? 'error' : 'success', sessionId: session.id },
      );
      return publicSession(session);
    } catch (error) {
      session.status = 'failed';
      session.lastError = friendlyBrowserError(error);
      setConnection(session, { status: 'error', lastError: session.lastError });
      session.playback = { ...(session.playback || {}), buffering: false, paused: true };
      await closeBrowser(session).catch(() => {});
      accountSessions.delete(accountId);
      activeCount = Math.max(0, activeCount - 1);
      await store.putEntity(SESSION_KIND, publicSession(session)).catch(() => {});
      bus.log(`SESSION START FAILED — ${session.lastError}`, { type: 'session', level: 'error', sessionId: session.id });
      return publicSession(session);
    }
  }

  async function stop(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) return false;
    session.status = 'stopping';
    session.stoppedAt = now();
    setConnection(session, { status: 'stopped', lastEvent: 'Stopped by operator' });
    const snapshot = publicSession(session);
    await cleanup(session);
    await store.putEntity(SESSION_KIND, { ...snapshot, status: 'stopped' }).catch(() => {});
    bus.log(`SESSION STOPPED — ${session.id}`, { type: 'session', sessionId: session.id });
    return true;
  }

  async function pause(sessionId) {
    const session = sessions.get(sessionId);
    if (!session?.page) throw new ValidationError('Session is not running');
    await session.page.evaluate(() => { const v = document.querySelector('video'); if (v) v.pause(); }).catch(() => {});
    session.status = 'paused';
    if (session.playback) session.playback.paused = true;
    setConnection(session, { status: 'paused', lastEvent: 'Paused by operator' });
    return publicSession(session);
  }

  async function resume(sessionId) {
    const session = sessions.get(sessionId);
    if (!session?.page) throw new ValidationError('Session is not running');
    const result = await session.page.evaluate(() => {
      const media = document.querySelector('video');
      if (!media) return { ok: false, reason: 'No video element found.' };
      media.muted = true;
      return media.play().then(() => ({ ok: true })).catch((error) => ({
        ok: false,
        reason: error?.message || 'Playback was blocked by the browser.',
      }));
    }).catch((error) => ({ ok: false, reason: error.message }));
    if (!result.ok) throw new ValidationError(result.reason || 'Could not resume playback');
    session.status = 'running';
    if (session.playback) session.playback.paused = false;
    setConnection(session, { status: 'connected', lastEvent: 'Resumed by operator', lastError: null });
    return publicSession(session);
  }

  async function restart(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) throw new ValidationError('Session not found');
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

  async function stopByAccount(accountId) {
    const sessionId = accountSessions.get(accountId);
    if (!sessionId) return false;
    return stop(sessionId);
  }

  async function stopAll() {
    await Promise.allSettled([...sessions.keys()].map((sessionId) => stop(sessionId)));
  }

  return {
    list,
    get,
    start,
    stop,
    pause,
    resume,
    play: resume,
    restart,
    stopByAccount,
    stopAll,
    activeCount: () => activeCount,
    previewPath: (sessionId) => sessions.get(sessionId)?.previewPath || null,
  };
}
