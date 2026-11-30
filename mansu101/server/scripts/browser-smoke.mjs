#!/usr/bin/env node
/**
 * Real Chromium smoke test for the dashboard.
 *
 * Usage (server must already be running):
 *   MANSUH_TEST_URL=http://127.0.0.1:4000 node server/scripts/browser-smoke.mjs
 *   MANSUH_TEST_URL=http://127.0.0.1:4000 MANSUH_TEST_PASSWORD=… node server/scripts/browser-smoke.mjs
 *
 * Checks every dashboard page for uncaught errors, then verifies the mobile
 * navigation at a 390x844 viewport. Exits non-zero on failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { findChromium } from '../src/engine/browser.js';

const base = (process.env.MANSUH_TEST_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const password = process.env.MANSUH_TEST_PASSWORD || '';
const pages = ['dashboard', 'accounts', 'proxies', 'live', 'videos', 'analytics', 'ai', 'logs', 'settings', 'diagnostics', 'network'];
const executablePath = findChromium();

if (!executablePath) {
  console.error('BLOCKED: Chromium executable not found.');
  process.exit(2);
}

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  defaultViewport: { width: 1440, height: 900 },
});

const page = await browser.newPage();
const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});

let failed = false;
const fail = (message) => { failed = true; console.error(`FAIL: ${message}`); };
const pass = (message) => console.log(`PASS: ${message}`);

try {
  await page.goto(base, { waitUntil: 'networkidle2', timeout: 30000 });

  if (password) {
    await page.waitForSelector('#password', { timeout: 10000 });
    await page.type('#password', password, { delay: 15 });
    await Promise.all([
      page.click('button[type="submit"]'),
      page.waitForFunction(() => !document.querySelector('#password'), { timeout: 15000 }),
    ]);
    pass('password login');
  }

  await page.waitForSelector('main', { timeout: 15000 });
  for (const name of pages) {
    await page.evaluate((route) => { window.location.hash = route; }, name);
    await page.waitForFunction(
      () => (document.querySelector('main')?.innerText || '').trim().length > 0,
      { timeout: 8000 },
    ).catch(() => {});
    const text = await page.evaluate(() => document.querySelector('main')?.innerText ?? '');
    if (!text.trim()) {
      fail(`${name} rendered an empty main region`);
      continue;
    }
    if (/Something went wrong|Unexpected error|Cannot read propert/i.test(text)) {
      fail(`${name} rendered an error boundary: ${text.slice(0, 160)}`);
    } else {
      pass(`${name} rendered`);
    }
  }

  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${base}/#dashboard`, { waitUntil: 'networkidle2', timeout: 30000 });
  await page.waitForSelector('main', { timeout: 15000 });
  const trigger = await page.$('button[aria-label="Open navigation"]');
  if (!trigger) fail('mobile navigation trigger is missing');
  else {
    const visible = await page.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }, trigger);
    if (!visible) fail('mobile navigation trigger is hidden at 390px');
    else {
      await trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 250));
      const nav = await page.evaluate(() => document.body.innerText.includes('Account Manager'));
      if (!nav) fail('mobile navigation did not open');
      else pass('mobile navigation opens at 390x844');
    }
  }

  const artifacts = path.resolve(process.cwd(), 'data', 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  await page.screenshot({ path: path.join(artifacts, 'mobile-dashboard.png'), fullPage: false });
  pass('mobile screenshot saved');

  if (pageErrors.length) fail(`uncaught page errors: ${pageErrors.join(' | ')}`);
  if (consoleErrors.length) fail(`console errors: ${consoleErrors.slice(0, 5).join(' | ')}`);
  if (!pageErrors.length && !consoleErrors.length) pass('zero page and console errors');
} catch (error) {
  fail(error.stack || error.message);
} finally {
  await browser.close();
}

if (failed) {
  console.error('\nRESULT: FAIL');
  process.exit(1);
}
console.log('\nRESULT: PASS');
