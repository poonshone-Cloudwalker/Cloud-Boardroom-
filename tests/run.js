#!/usr/bin/env node
/* Cloud Boardroom test runner: builds, then runs every spec in tests/specs.js against dist/cloud-boardroom.html
 * in Chromium via Playwright. Each test gets a fresh browser context (fresh IndexedDB).
 * Usage: node tests/run.js [filter]
 */
'use strict';
const path = require('path');
const { execFileSync } = require('child_process');

function loadPlaywright() {
  const tries = ['playwright', '@playwright/test', process.env.PLAYWRIGHT_PATH, '/opt/npm-tools/node_modules/playwright'].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch (e) { /* try next */ } }
  console.error('Playwright not found. Run: npm install && npx playwright install chromium');
  process.exit(2);
}

async function launch(chromium) {
  const attempts = [{}, { channel: 'chrome' }, process.env.CHROME_PATH && { executablePath: process.env.CHROME_PATH }].filter(Boolean);
  let last;
  for (const o of attempts) { try { return await chromium.launch(o); } catch (e) { last = e; } }
  throw last;
}

(async () => {
  const root = path.join(__dirname, '..');
  execFileSync(process.execPath, [path.join(root, 'build.js')], { stdio: 'inherit' });
  const { chromium } = loadPlaywright();
  const browser = await launch(chromium);
  const specs = require('./specs.js');
  const filter = process.argv[2];
  const ctx = { url: 'file://' + path.join(root, 'dist', 'cloud-boardroom.html'), root, browser };
  let pass = 0, fail = 0;
  const failures = [];
  const t0 = Date.now();
  for (const [name, fn] of Object.entries(specs)) {
    if (filter && !name.toLowerCase().includes(filter.toLowerCase())) continue;
    const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const start = Date.now();
    try {
      await fn({ page, context, ...ctx, errors });
      if (errors.length) throw new Error('Console/page errors: ' + errors.join(' | '));
      pass++; console.log('  ✓ ' + name + ' (' + (Date.now() - start) + ' ms)');
    } catch (e) {
      fail++; failures.push([name, e]); console.log('  ✗ ' + name);
    } finally { await context.close(); }
  }
  await browser.close();
  for (const [name, e] of failures) console.log('\n✗ ' + name + '\n' + (e.stack || e.message).split('\n').slice(0, 6).join('\n'));
  console.log('\n' + pass + ' passed, ' + fail + ' failed in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
