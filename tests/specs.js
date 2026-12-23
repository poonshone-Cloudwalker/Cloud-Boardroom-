/* Specs for CLOUD BOARDROOM. Each export is one test: async ({ page, context, url, root, errors }) => void. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const DAY = 86400000;
const { canonical, sha256: appSha256, sha256, reviewHash } = require('../src/core/canonical.js');
function makePack(content, over) {
  const env = Object.assign({ format: 'cloud-boardroom-pack', packId: 'test-pack', packVersion: '1.0.0', title: 'Test pack', publishedAt: '2027-01-15', minAppSchema: 3 }, over || {});
  env.content = content;
  env.checksum = { alg: 'SHA-256', value: crypto.createHash('sha256').update(canonical(content), 'utf8').digest('hex') };
  return env;
}
function tmpFile(name, obj) { const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cb-')), name); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj)); return p; }
/* Content review: check every provider fact of a case, the way a reviewer does, so it can be signed off. */
async function checkFacts(page, id, name) {
  await go(page, '#/case?id=' + id);
  if (!(await page.locator('[data-action="factsFor"]').count())) return 0;
  await page.click('[data-action="factsFor"]'); await page.waitForSelector('[data-testid="fact-counts"]');
  if (!(await page.inputValue('#rv-name'))) { await page.fill('#rv-name', name || 'Pat Reviewer'); await page.press('#rv-name', 'Tab'); }
  let n = 0;
  while (await page.locator('[data-action="factCheck"]').count()) { await page.locator('[data-action="factCheck"]').first().click(); n++; }
  return n;
}
function isoDay(ms) { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

async function open(page, url, hash) {
  await page.goto(url + (hash || ''));
  await page.waitForSelector('#app[data-ready="true"]');
}
async function go(page, hash) { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(60); }
async function settle(page) { await page.evaluate(() => window.CloudBoardroom.settle()); }
async function S(page, fn, arg) { return page.evaluate(fn, arg); }
async function queueCount(page) { await go(page, '#/command'); return Number(await page.textContent('[data-testid="queue-count"]')); }

/* Create a complete decision through the UI. Returns its id. */
async function createDecision(page, opts) {
  opts = opts || {};
  await go(page, '#/studio');
  await page.click('button:has-text("New decision")');
  await page.waitForSelector('#dec-title');
  const id = await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('id'));
  await page.fill('#dec-title', opts.title || 'Adopt a regional cell architecture');
  await page.fill('#dec-context', opts.context || 'We must serve European customers with data residency because contracts require it. Constraint: one engineering team, budget fixed for the year, latency targets must hold. Scope is the order service only.');
  const cells = page.locator('[data-testid="matrix"] input');
  const scores = opts.scores || [4, 3, 2, 2, 4, 4, 1, 3, 5];
  for (let i = 0; i < scores.length; i++) await cells.nth(i).fill(String(scores[i]));
  const optId = await page.evaluate((i) => window.CloudBoardroom.S.ws.decisions.items.find((d) => d.id === i).options[0].id, id);
  await page.selectOption('#dec-chosen', optId);
  await page.fill('#dec-rationale', opts.rationale || 'Cells contain blast radius and satisfy residency. What would change my mind: if residency stops being a contract condition, the edge-only option is cheaper.');
  await page.fill('#dec-consequences', 'Risk: higher run cost and operating two cells; compliance scope narrows; on-call load rises for the platform team.');
  await page.fill('#dec-reversibility', 'Two-way door for the first cell: exit cost is one sprint to route traffic back; becomes one-way after data migration.');
  await page.fill('#dec-ask', 'Approve the first cell by Friday; owner: platform lead.');
  if (opts.brownfield !== false) {
    await page.click('button:has-text("Add constraint")');
    await page.locator('[data-input="bfField"][data-field="statement"]').last().fill('The order database cannot be re-platformed for 24 months because finance reporting reads it directly');
    await page.locator('[data-input="bfField"][data-field="response"]').last().fill('Each cell reads the existing order database through a regional replica, so the database itself does not change for 24 months.');
  }
  if (opts.lenses !== false) {
    await page.fill('#lens-security', 'Narrows compliance scope to one cell; residual exposure is cross-region support access, mitigated by scoped roles.');
    await page.fill('#lens-finance', 'Run cost rises about fifteen percent; unit cost per order stays flat once the second region carries real volume.');
    await page.fill('#lens-architecture', 'Platform team operates cells from one pipeline; new failure mode is router misrouting, covered by canary and runbook.');
  }
  if (opts.assumption !== false) {
    await page.click('button:has-text("Add assumption")');
    await page.locator('[data-input="assumpField"][data-field="text"]').last().fill(opts.assumption || 'Residency remains a contract condition for EU deals');
  }
  if (opts.triggerDate) await page.fill('#trig-date', opts.triggerDate);
  if (opts.record !== false) await page.click('button:has-text("Record the call")');
  await settle(page);
  return id;
}

/* ── Mentorship Layer test helpers ── */

// Navigate to a library case and start it in Decision Studio; returns the decision id.
async function startFromCase(page, caseId) {
  await go(page, '#/case?id=' + caseId);
  await page.click('button:has-text("Work it in Decision Studio")');
  await page.waitForSelector('#dec-title');
  return S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].id);
}

// Self-rate all 10 calibration dimensions to the given score.
async function selfRateAll(page, score) {
  const selves = page.locator('[data-input="selfScore"]');
  for (let i = 0; i < 10; i++) await selves.nth(i).selectOption(String(score));
}

// Convene the Socratic panel for a decision; waits for cards to render.
async function convenePanel(page, decId) {
  await go(page, '#/socratic');
  await page.waitForSelector('[data-testid="socratic-setup"]');
  await page.selectOption('#socratic-subject', decId);
  await page.click('button:has-text("Convene the Socratic panel")');
  await page.waitForSelector('[data-testid="socratic-card"]');
}

// Record N decisions with a title prefix and spaced trigger dates.
async function recordDecisions(page, count, prefix) {
  for (let i = 0; i < count; i++) await createDecision(page, { title: prefix + ' ' + (i + 1), triggerDate: isoDay(Date.now() + (30 + i) * DAY) });
}

// The seven card testids that a full pattern report renders.
const PATTERN_CARD_IDS = ['pattern-dimensions', 'pattern-calibration', 'pattern-persona', 'pattern-outcomes', 'pattern-reversibility', 'pattern-risk', 'pattern-triggers'];

// Assert all seven pattern report cards are rendered.
async function assertPatternCards(page) {
  for (const id of PATTERN_CARD_IDS) assert.ok(await page.locator('[data-testid="' + id + '"]').count() > 0, id + ' card rendered');
}

// Assert the weekly rep renders with a week label, title, and two upcoming entries.
async function assertRepRenders(page) {
  await page.waitForSelector('[data-testid="rep-current"]');
  assert.match(await page.textContent('[data-testid="rep-current"]'), /Week \d+ · \d{4}/);
  assert.ok((await page.textContent('[data-testid="rep-title"]')).trim().length > 0, 'rep has a title');
  assert.ok(await page.locator('[data-testid="rep-upcoming"] li').count() >= 2, 'two upcoming reps shown');
}

// Clear all workspace decisions and Socratic sessions for consistent teardown.
async function clearWorkspace(page) {
  await S(page, () => {
    const ws = window.CloudBoardroom.S.ws;
    if (ws.decisions) ws.decisions.items = [];
    if (ws.socratic) ws.socratic.sessions = [];
  });
  await settle(page);
}

module.exports = {
  async 'boots offline with no key, CSP set, no network requests'({ page, url }) {
    const external = [];
    page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url()); });
    await open(page, url);
    const csp = await page.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'sha256-/);
    assert.match(await page.textContent('[data-testid="core-status"]'), /checksum verified/);
    assert.deepStrictEqual(external, []);
    assert.strictEqual(await page.title(), 'CLOUD BOARDROOM');
    assert.match(await page.textContent('.brand'), /^CLOUD BOARDROOM/);
    assert.strictEqual(fs.statSync(url.replace('file://', '')).size < 4 * 1024 * 1024, true);
  },

  async 'navigation: six groups, aria-current, skip link, keyboard'({ page, url }) {
    await open(page, url);
    await page.keyboard.press('Tab');
    assert.strictEqual(await page.evaluate(() => document.activeElement.className), 'skip-link');
    await page.keyboard.press('Enter');
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'main');
    const groups = await page.$$eval('.sidenav .navgroup h2', (h) => h.map((x) => x.textContent.trim()));
    assert.deepStrictEqual(groups, ['Command', 'Decide', 'Govern', 'Build', 'Prove', 'Data']);
    await go(page, '#/decision?id=none');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    await page.evaluate(() => document.querySelector('.skip-link').click());
    assert.strictEqual(await page.evaluate(() => location.hash), '#/decision?id=none', 'skip link must not change the route');
    await page.click('.sidenav a:has-text("ARB Simulator")');
    await page.waitForSelector('.sidenav a[aria-current="page"]:has-text("ARB Simulator")');
    assert.ok(await page.$('#live[aria-live="polite"]'));
  },

  async 'core pack: counts, personas, seven-section answers, unknowns empty'({ page, url }) {
    await open(page, url);
    const r = await S(page, () => {
      const L = window.CloudBoardroom.S.lib;
      const by = (arr, k) => arr.reduce((m, x) => { m[x[k]] = (m[x[k]] || 0) + 1; return m; }, {});
      const core = L.decisions.filter((x) => !x._src || x._src.packId === 'core'); // bundled add-on packs are counted in their own spec
      return { d: core.length, dp: by(core, 'persona'), a: L.architectures.length, a7: L.architectures.every((x) => x.modelAnswer.length === 7),
        o: by(L.objections, 'persona'), c: L.artifacts.length, m: L.controlMappings.length,
        mUnknown: L.controlMappings.every((x) => x.verified === false && x.coverage === null && x.evidence === null),
        draft: [].concat(L.decisions, L.architectures, L.objections, L.artifacts).every((x) => x.reviewStatus === 'draft' && ['generated-practice', 'synthetic-case'].includes(x.origin)),
        bf: [].concat(L.decisions, L.architectures).every((x) => x.brownfieldConstraints.length >= 1) && L.decisions.every((d) => d.options.every((o) => Array.isArray(o.violates))),
        sc: [].concat(L.objections, L.artifacts).every((x) => x.stakeholderContext && x.stakeholderContext.fiscalTiming && x.stakeholderContext.framingCues.length >= 3),
        archBf: L.architectures.every((a) => a.rubric.some((x) => x.kind === 'brownfield-fit')) };
    });
    assert.strictEqual(r.d, 18);
    assert.deepStrictEqual(r.dp, { strategy: 6, platform: 6, security: 6 });
    assert.strictEqual(r.a, 5); assert.ok(r.a7);
    assert.deepStrictEqual(r.o, { ciso: 8, cfo: 8, 'platform-lead': 8, 'app-owner': 8 });
    assert.strictEqual(r.c, 12); assert.strictEqual(r.m, 22); assert.ok(r.mUnknown); assert.ok(r.draft);
    assert.ok(r.bf, 'every decision and architecture has brownfield constraints; every option declares violates[]');
    assert.ok(r.sc, 'every objection and artifact has stakeholderContext');
    assert.ok(r.archBf, 'every architecture rubric has a brownfield-fit item');
  },

  async 'trade-off simulator: weighted totals, weight check, what would change the answer'({ page, url }) {
    await open(page, url);
    await createDecision(page, { record: false });
    const totals = await page.$$eval('[data-testid^="total-"] strong', (e) => e.map((x) => Number(x.textContent)));
    assert.deepStrictEqual(totals, [62, 64, 56]); // (40*4+30*3+30*2)/5 = 62, etc.
    assert.ok((await page.locator('[data-testid="flips"] li').count()) > 0);
    await page.locator('[data-input="critField"][data-field="weight"]').first().fill('50');
    assert.match(await page.textContent('[data-testid="weight-sum"]'), /110 — must be 100/);
    await page.click('button:has-text("Normalise weights to 100")');
    assert.match(await page.textContent('[data-testid="weight-sum"]'), /Weights sum to 100/);
  },

  async 'loop: new user creates, scores, sets trigger, and it resurfaces on the trigger date'({ page, url }) {
    const t0 = new Date('2027-03-01T10:00:00').getTime();
    await page.clock.install({ time: t0 });
    await open(page, url);
    const id = await createDecision(page, { triggerDate: isoDay(t0 + 3 * DAY) });
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].status), 'decided');
    assert.strictEqual(await queueCount(page), 0);
    await page.clock.setSystemTime(t0 + 3 * DAY);
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    assert.strictEqual(await queueCount(page), 1);
    assert.match(await page.textContent('[data-testid="queue-item"]'), /Revisit date reached/);
    // Still holds -> next re-check on the interval ladder (1 day).
    await page.click('[data-testid="queue-item"] button:has-text("Still holds")');
    await settle(page);
    assert.strictEqual(await queueCount(page), 0);
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].review.due), isoDay(t0 + 4 * DAY));
    await page.clock.setSystemTime(t0 + 4 * DAY);
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    assert.strictEqual(await queueCount(page), 1);
    await page.click('[data-testid="queue-item"] button:has-text("Still holds")');
    await settle(page);
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].review.due), isoDay(t0 + 7 * DAY)); // +3
    assert.ok(id);
  },

  async 'loop: metric threshold trigger fires when current value crosses it'({ page, url }) {
    await open(page, url);
    const id = await createDecision(page, { record: false });
    await page.check('input[name="trig-type"][value="metric"]');
    await page.fill('#trig-mname', 'monthly egress spend');
    await page.fill('#trig-mthr', '100');
    await page.fill('#trig-mcur', '50');
    await page.click('button:has-text("Record the call")');
    assert.strictEqual(await queueCount(page), 0);
    await go(page, '#/decision?id=' + id);
    await page.fill('#trig-mcur', '120');
    await settle(page);
    assert.strictEqual(await queueCount(page), 1);
    assert.match(await page.textContent('[data-testid="queue-item"]'), /Metric threshold crossed/);
  },

  async 'loop: event trigger and false assumption both resurface; re-decide snapshots'({ page, url }) {
    await open(page, url);
    const id = await createDecision(page, { record: false });
    await page.check('input[name="trig-type"][value="event"]');
    await page.fill('#trig-ev', 'Primary vendor announces a price change');
    await page.click('button:has-text("Record the call")');
    assert.strictEqual(await queueCount(page), 0);
    await go(page, '#/decision?id=' + id);
    await page.check('#trig-occ');
    assert.strictEqual(await queueCount(page), 1);
    await go(page, '#/decision?id=' + id);
    await page.locator('[data-input="assumpField"][data-field="status"]').first().selectOption('false');
    await go(page, '#/command');
    assert.match(await page.textContent('[data-testid="queue-item"]'), /Assumption no longer holds/);
    await page.click('[data-testid="queue-item"] button:has-text("Re-decide")');
    await settle(page);
    const d = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0]);
    assert.strictEqual(d.status, 'revisited');
    assert.ok(d.history.some((h) => h.type === 'snapshot' && h.snapshot && h.snapshot.status === 'decided'));
    assert.strictEqual(await queueCount(page), 0);
  },

  async 'loop: recording a call requires a pick, an assumption and a trigger'({ page, url }) {
    await open(page, url);
    await createDecision(page, { assumption: false, record: false, lenses: false, brownfield: false });
    await page.click('button:has-text("Record the call")');
    assert.match(await page.textContent('.flash.error'), /state at least one assumption, set a revisit trigger, state at least one brownfield constraint \(legacy, contractual, M&A or skills\), address the Security lens, Finance lens, Architecture and operability lens lenses/);
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].status), 'open');
  },

  async 'outcome log: three questions stored, wrong assumption flagged, filter and export'({ page, url }) {
    await open(page, url);
    const id = await createDecision(page, { triggerDate: '2099-01-01' });
    await page.fill('#oc-what-' + id, 'EU deals closed faster; run cost 20% over plan.');
    const asId = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].assumptions[0].id);
    await page.selectOption('#oc-wrong-' + id, asId);
    await page.fill('#oc-diff-' + id, 'Price the second cell before committing.');
    await page.click('button:has-text("Log outcome")');
    await settle(page);
    const d = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0]);
    assert.strictEqual(d.outcomes.length, 1);
    assert.deepStrictEqual([d.outcomes[0].whatHappened, d.outcomes[0].wrongAssumptionId, d.outcomes[0].wouldChange], ['EU deals closed faster; run cost 20% over plan.', asId, 'Price the second cell before committing.']);
    assert.strictEqual(d.assumptions[0].status, 'false');
    await go(page, '#/log');
    assert.strictEqual(await page.textContent('[data-testid="outcome-count"]'), '1');
    await page.check('#lf-outcomes');
    assert.strictEqual(await page.locator('[data-testid="log-table"] tbody tr').count(), 1);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export as Markdown")')]);
    const md = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(md, /Would decide differently: Price the second cell/);
  },

  async 'persistence: decisions survive reload (IndexedDB)'({ page, url }) {
    await open(page, url);
    await createDecision(page, { title: 'Persisted decision', triggerDate: '2099-01-01' });
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    await go(page, '#/studio');
    assert.match(await page.textContent('main'), /Persisted decision/);
  },

  async 'backups: one per day, capped at seven'({ page, url }) {
    const t0 = new Date('2027-05-01T09:00:00').getTime();
    await page.clock.install({ time: t0 });
    await open(page, url);
    await createDecision(page, { triggerDate: '2099-01-01' });
    for (let i = 1; i <= 9; i++) {
      await page.clock.setSystemTime(t0 + i * DAY);
      await page.evaluate(() => { window.CloudBoardroom.S.ws.decisions.items[0].title = 'day ' + Date.now(); });
      await settle(page);
    }
    const list = await S(page, () => window.CloudBoardroom.S.backupsList);
    assert.strictEqual(list.length, 7);
    assert.strictEqual(list[6].day, isoDay(t0 + 9 * DAY));
    await go(page, '#/settings');
    assert.strictEqual(await page.locator('[data-testid="backups"] li').count(), 7);
  },

  async 'scoring: ten weighted dimensions, panel verdicts, no pass mark, call-independent'({ page, url }) {
    await open(page, url);
    const id = await createDecision(page, { record: false });
    // Score first: while the call is open, estimates and verdicts stay hidden until the user rates all ten.
    assert.strictEqual(await page.locator('[data-testid="rubric"]').count(), 0, 'estimates hidden before self-rating');
    assert.strictEqual(await page.locator('[data-testid="verdicts"]').count(), 0, 'verdicts hidden before self-rating');
    assert.ok(await page.locator('button:has-text("Reveal the estimates")').isDisabled());
    const selves = page.locator('[data-input="selfScore"]');
    assert.strictEqual(await selves.count(), 10);
    for (let i = 0; i < 10; i++) await selves.nth(i).selectOption('4');
    assert.match(await page.textContent('[data-testid="self-count"]'), /10 of 10/);
    await page.click('button:has-text("Reveal the estimates")');
    assert.match(await page.textContent('[data-testid="calibration-result"]'), /Problem framing[\s\S]*Decision ask/);
    assert.match(await page.textContent('[data-testid="calibration-summary"]'), /Neither number is the truth/);
    const self = await S(page, (i) => window.CloudBoardroom.S.ws.decisions.items.find((d) => d.id === i).rubric, id);
    assert.strictEqual(Object.keys(self.self).length, 10);
    assert.ok(!self.overrides || !Object.keys(self.overrides).length, 'self-ratings do not override until adopted');
    const weights = await page.$$eval('[data-testid="rubric"] .dim', (rows) => rows.length);
    assert.strictEqual(weights, 10);
    assert.strictEqual(await page.locator('[data-testid="verdicts"] .verdict').count(), 3);
    const text = await page.textContent('[data-testid="rubric-section"]');
    assert.doesNotMatch(text, /\b(PASS|FAIL|Pass\/Fail)\b/);
    assert.doesNotMatch(text, /overall score|total score/i);
    await page.waitForTimeout(350); // rubric refreshes shortly after typing
    assert.match(await page.textContent('[data-testid="rubric"]'), /1 assumption/);
    const before = await page.textContent('[data-testid="rubric"]');
    const opt2 = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].options[1].id);
    await page.selectOption('#dec-chosen', opt2);
    assert.strictEqual(await page.textContent('[data-testid="rubric"]'), before, 'rubric must not depend on which option was chosen');
    await page.selectOption('#dr-' + id + '-framing', '1');
    assert.match(await page.textContent('[data-testid="verdicts"]'), /Priority review/);
    await page.click('button:has-text("Use my ratings")');
    const ov = await S(page, (i) => window.CloudBoardroom.S.ws.decisions.items.find((d) => d.id === i).rubric.overrides, id);
    assert.strictEqual(ov.framing, 4, 'adopting copies self-ratings into overrides');
  },

  async 'encrypted backup: sealed with a passphrase, never stored, restores by import, rejects a wrong one'({ page, url }) {
    await open(page, url);
    await go(page, '#/settings');
    await page.fill('#ai-key', 'sk-secret-never-export');
    await createDecision(page, { title: 'Sealed decision about the payments cell', triggerDate: '2099-01-01' });
    await go(page, '#/command');
    assert.strictEqual(await page.locator('[data-testid="backup-nudge"]').count(), 1, 'nudges when there is a recorded call and no encrypted backup');
    await go(page, '#/settings');
    await page.fill('#vault-pass', 'short'); await page.fill('#vault-pass2', 'short');
    await page.click('button:has-text("Download encrypted backup")');
    assert.match(await page.textContent('.flash.error'), /at least 12/);
    const pass = 'correct horse battery staple';
    await page.fill('#vault-pass', pass); await page.fill('#vault-pass2', pass);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download encrypted backup")')]);
    const txt = fs.readFileSync(await dl.path(), 'utf8');
    const env = JSON.parse(txt);
    assert.strictEqual(env.format, 'cloud-boardroom-encrypted-backup');
    assert.strictEqual(env.kdf.iterations, 600000);
    assert.doesNotMatch(txt, /Sealed decision|payments cell|sk-secret/, 'nothing readable in the file');
    const stored = JSON.stringify(await S(page, () => ({ device: window.CloudBoardroom.S.device, ui: window.CloudBoardroom.S.ui })));
    assert.ok(!stored.includes(pass), 'passphrase is never kept in state');
    await go(page, '#/command');
    assert.strictEqual(await page.locator('[data-testid="backup-nudge"]').count(), 0);
    // Restore into an empty workspace.
    await S(page, () => { window.CloudBoardroom.S.ws.decisions.items = []; });
    await go(page, '#/settings');
    await page.setInputFiles('#ws-file', tmpFile('sealed.json', env));
    await page.waitForSelector('[data-testid="vault-restore"]');
    await page.fill('#vault-open-pass', 'wrong passphrase entirely');
    await page.click('button:has-text("Decrypt and import")');
    assert.match(await page.textContent('.flash.error'), /Wrong passphrase/);
    await page.fill('#vault-open-pass', pass);
    await page.click('button:has-text("Decrypt and import")');
    await page.waitForSelector('.flash:has-text("decrypted and merged")');
    const titles = await S(page, () => window.CloudBoardroom.S.ws.decisions.items.map((d) => d.title));
    assert.deepStrictEqual(titles, ['Sealed decision about the payments cell']);
  },

  async 'calendar: revisit dates, re-checks and acceptance expiries export as an .ics with titles only'({ page, url }) {
    await open(page, url);
    await page.click('button:has-text("See the loop with a sample call")');
    await page.waitForSelector('[data-testid="sample-guide"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Add all revisit dates to my calendar")')]);
    const ics = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
    assert.match(ics, /BEGIN:VEVENT[\s\S]*DTSTART;VALUE=DATE:\d{8}[\s\S]*SUMMARY:Revisit: Sample: a three-year compute commitment/);
    assert.match(ics, /BEGIN:VALARM/);
    assert.doesNotMatch(ics, /fictional mid-size insurer|claims workloads/, 'no decision content beyond the title');
    assert.ok(ics.split('\r\n').every((l) => l.length <= 75), 'lines are folded to the iCalendar limit');
    const ev = await S(page, () => calendarEvents([{ id: 'x', title: 'Accept, risk', status: 'decided', revisitTrigger: { type: 'event', event: {} }, riskAcceptance: { enabled: true, status: 'active', expiry: addDays(todayISO(), 60), owner: 'CISO' } }]));
    assert.deepStrictEqual(ev.map((e) => e.title), ['Risk acceptance due in 30 days: Accept, risk', 'Risk acceptance expires: Accept, risk']);
    assert.match(await S(page, () => icsCalendar([{ key: 'k', date: '2027-01-05', title: 'A; B, C', note: 'x' }])), /SUMMARY:A\\; B\\, C/);
  },

  async 'rigor checklist: four visible checks per dimension; padding the text does not pass checks'({ page, url }) {
    await open(page, url);
    const r = await S(page, () => {
      const base = normalizeDecision({ options: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], criteria: [] });
      const padded = normalizeDecision(Object.assign(clone(base), { context: 'This is a very important strategic matter that deserves careful thought. '.repeat(30),
        rationale: 'We think this is good. '.repeat(120), reversibility: 'It is what it is. '.repeat(30) }));
      const real = normalizeDecision(Object.assign(clone(base), { context: 'We must serve EU customers from the EU because contracts require it; scope is the order service only, and the platform team is fixed for the year.' }));
      const e = (d) => estimateDecision(d);
      return { padded: e(padded).est, real: e(real).est, nChecks: Object.values(e(real).checks).map((l) => l.length) };
    });
    assert.ok(r.nChecks.every((n) => n === 4), 'four checks per dimension');
    assert.ok(r.padded.framing <= 1, 'padded context passes at most the length check: ' + r.padded.framing);
    assert.ok(r.padded.comms <= 2, 'a 600-word rationale is not rewarded: ' + r.padded.comms);
    assert.ok(r.padded.reversibility <= 1);
    assert.strictEqual(r.real.framing, 4);
    const id = await createDecision(page, { record: false });
    await page.click('button:has-text("Skip and show the estimates")');
    assert.match(await page.textContent('[data-testid="checklist-note"]'), /not whether the call is right/);
    const items = await page.locator('[data-testid="checks-ask"] li').allTextContents();
    assert.strictEqual(items.length, 4);
    assert.ok(items.every((t) => /^[✓✗]/.test(t.trim())));
    assert.match(await page.textContent('[data-testid="rubric"]'), /Decision ask[\s\S]*Checklist: \d of 4 checks pass/);
  },

  async 'demo loop: sample call fires today, outcome draft ready, loop closes, removable'({ page, url }) {
    await open(page, url);
    await page.click('button:has-text("See the loop with a sample call")');
    await page.waitForSelector('[data-testid="sample-guide"]');
    assert.strictEqual(await page.textContent('[data-testid="queue-count"]'), '1');
    assert.match(await page.textContent('[data-testid="queue-item"]'), /Sample[\s\S]*Revisit date reached/);
    await page.click('[data-testid="sample-guide"] a:has-text("Open it and log the outcome")');
    await page.waitForSelector('[data-testid="sample-banner"]');
    assert.match(await page.inputValue('#oc-what-dec-sample-commitment'), /claims workloads/);
    assert.strictEqual(await page.inputValue('#oc-wrong-dec-sample-commitment'), 'sas-bu');
    assert.ok(await page.locator('[data-testid="rubric"]').count() === 1, 'a recorded call shows its estimates');
    await page.click('button[data-action="saveOutcome"]');
    const d = await S(page, () => window.CloudBoardroom.S.ws.decisions.items.find((x) => x.sample));
    assert.strictEqual(d.outcomes.length, 1);
    assert.strictEqual(d.assumptions.find((a) => a.id === 'sas-bu').status, 'false');
    await go(page, '#/command');
    assert.match(await page.textContent('[data-testid="queue-item"]'), /Assumption no longer holds/);
    await page.click('[data-testid="queue-item"] button:has-text("Re-decide")');
    const after = await S(page, () => window.CloudBoardroom.S.ws.decisions.items.find((x) => x.sample));
    assert.strictEqual(after.status, 'revisited');
    assert.ok(after.history.some((h) => h.snapshot), 're-decide snapshots the old call');
    await go(page, '#/command');
    await page.click('button:has-text("Remove the sample")');
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.ws.decisions.items.length), 0);
    await page.waitForSelector('[data-testid="welcome"]');
  },

  async 'AI is optional: off without key; redacted, labelled, stale on edit, markable wrong'({ page, url }) {
    await open(page, url);
    const id = await createDecision(page, { record: false, context: 'Contact ops-lead@realcorp.example.net about the migration. Constraint: residency must hold because contracts require it.' });
    assert.strictEqual(await page.locator('button:has-text("Ask AI reviewer")').count(), 0);
    let body = '';
    await page.route('https://ai.test.invalid/**', async (route) => { body = route.request().postData(); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: 'Weakest assumption: residency stays a contract condition.' } }] }) }); });
    await go(page, '#/settings');
    await page.selectOption('#ai-provider', 'openai');
    await page.fill('#ai-base', 'https://ai.test.invalid/v1');
    await page.fill('#ai-model', 'test-model');
    await page.fill('#ai-key', 'sk-test-device-only');
    await go(page, '#/decision?id=' + id);
    await page.click('button:has-text("Ask AI reviewer")');
    await page.waitForSelector('[data-testid="ai-preview"]');
    assert.strictEqual(body, '', 'nothing is sent before approval');
    assert.match(await page.textContent('[data-testid="ai-preview-text"]'), /\[EMAIL\]/);
    await page.click('[data-action="aiPreviewCancel"]');
    await page.waitForSelector('.flash:has-text("Nothing was sent")');
    assert.strictEqual(body, '', 'cancel sends nothing');
    await page.click('button:has-text("Ask AI reviewer")');
    await page.click('[data-action="aiPreviewSend"]');
    await page.waitForSelector('[data-testid="ai-box"]');
    assert.match(body, /\[EMAIL\]/); assert.doesNotMatch(body, /realcorp/);
    assert.match(await page.textContent('[data-testid="ai-box"]'), /AI/);
    assert.doesNotMatch(await page.textContent('[data-testid="ai-box"]'), /Stale/);
    await page.fill('#dec-context', 'Changed context after the AI review.');
    await page.click('button:has-text("Re-score")');
    assert.match(await page.textContent('[data-testid="ai-box"]'), /Stale/);
    await page.click('button:has-text("Mark AI feedback wrong")');
    assert.match(await page.textContent('[data-testid="ai-box"]'), /Marked wrong/);
  },

  async 'redaction: hosts, phones and company names are redacted; Settings discloses key storage'({ page, url }) {
    await open(page, url);
    const r = await page.evaluate(() => window.CloudBoardroom.redactText('Call Jane at 919-555-0142 about Acme Holdings Inc. on billing.acme-corp.com; see docs.example.com.', []));
    assert.doesNotMatch(r.text, /919-555|Acme Holdings Inc|acme-corp\.com/);
    assert.match(r.text, /\[PHONE\]/); assert.match(r.text, /\[COMPANY\]/); assert.match(r.text, /\[HOST\]/);
    assert.match(r.text, /docs\.example\.com/, 'documentation domains are left alone');
    await go(page, '#/settings');
    assert.match(await page.textContent('[data-testid="key-disclosure"]'), /unencrypted/);
    assert.match(await page.textContent('[data-testid="redaction-disclosure"]'), /pattern-based/);
    assert.ok(await page.isChecked('#ai-preview'), 'pre-send preview is on by default');
  },

  async 'workspace export never includes the AI key; import migrates schema 0'({ page, url }) {
    await open(page, url);
    await go(page, '#/settings');
    await page.fill('#ai-key', 'sk-secret-never-export');
    await createDecision(page, { triggerDate: '2099-01-01' });
    await go(page, '#/settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export workspace")')]);
    const txt = fs.readFileSync(await dl.path(), 'utf8');
    assert.doesNotMatch(txt, /sk-secret/);
    assert.strictEqual(JSON.parse(txt).format, 'cloud-boardroom-workspace');
    const legacy = { decisions: [{ id: 'dec-legacy-1', title: 'Legacy imported decision', options: [{ id: 'o1', name: 'A' }, { id: 'o2', name: 'B' }], criteria: [], assumptions: ['Old string assumption'], status: 'decided', updatedAt: '2026-01-01' }] };
    await page.setInputFiles('#ws-file', tmpFile('legacy.json', legacy));
    await page.waitForSelector('.flash:has-text("Workspace imported")');
    const d = await S(page, () => window.CloudBoardroom.S.ws.decisions.items.find((x) => x.id === 'dec-legacy-1'));
    assert.strictEqual(d.assumptions[0].text, 'Old string assumption');
    assert.strictEqual(d.revisitTrigger.type, 'date');
  },

  async 'time-pressure mode: must state assumptions and pick, then see probes; times out at 10 min'({ page, url }) {
    await page.clock.install({ time: new Date('2027-02-01T09:00:00').getTime() });
    await open(page, url, '#/case?id=str-multicloud-default');
    await page.click('button:has-text("Decide under time pressure")');
    assert.ok(await page.isDisabled('#timed-submit'));
    await page.check('input[name="timed-opt"][value="b"]');
    assert.ok(await page.isDisabled('#timed-submit'));
    await page.fill('#timed-assumptions', 'Regulators want a tested exit, not active portability');
    assert.ok(await page.isDisabled('#timed-submit'), 'the 24-hour check is required');
    await page.fill('#timed-check', 'Whether the regulator accepts a tabletop exit test');
    assert.ok(!(await page.isDisabled('#timed-submit')));
    await page.click('#timed-submit');
    assert.strictEqual(await page.locator('[data-testid="probes"] [data-testid="objection"]').count(), 4);
    const td = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0]);
    assert.strictEqual(td.status, 'decided');
    assert.deepStrictEqual(td.assumptions.map((a) => [a.text, a.status]).pop(), ['To check: Whether the regulator accepts a tabletop exit test', 'unknown']);
    await page.click('button:has-text("Done")');
    await go(page, '#/case?id=str-dc-exit-pace');
    await page.click('button:has-text("Decide under time pressure")');
    await page.clock.fastForward('10:01');
    await page.waitForSelector('text=Time ran out');
  },

  async 'case library: 50 cases, start in studio, compare after the call'({ page, url }) {
    await open(page, url, '#/cases');
    const total = await S(page, () => window.CloudBoardroom.S.lib.decisions.length);
    assert.match(await page.textContent('[data-testid="case-count"]'), new RegExp(total + ' cases'), 'core 18 plus bundled add-on packs');
    assert.strictEqual(await page.locator('[data-testid="case-card"]').first().locator('text=Strategy').count(), 1, 'strategy persona first');
    await go(page, '#/case?id=sec-secrets-management');
    await page.click('button:has-text("Work it in Decision Studio")');
    await page.waitForSelector('#dec-title');
    assert.strictEqual(await page.inputValue('#dec-title'), 'Centralise secrets management');
    assert.strictEqual(await page.locator('text=Compare with one defensible answer').count(), 0);
    await page.locator('[data-testid="matrix"] input').first().fill('3');
    const opt = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].options[2].id);
    await page.selectOption('#dec-chosen', opt);
    await page.click('button:has-text("Add assumption")');
    await page.locator('[data-input="assumpField"][data-field="text"]').last().fill('Workload identity is unavailable for half our runtimes');
    for (const l of ['security', 'finance', 'architecture']) await page.fill('#lens-' + l, 'This lens is addressed with enough concrete words to count as a real statement of the trade-off.');
    for (const t of await page.locator('[data-input="bfField"][data-field="response"]').all()) await t.fill('The chosen option works inside this constraint and does not require changing it during its stated horizon.');
    await page.fill('#trig-date', '2099-06-01');
    await page.click('button:has-text("Record the call")');
    assert.match(await page.textContent('main'), /one defensible answer, not an answer key/);
  },

  async 'architectures: ten scenarios, seven sections, rubric, model answer per section'({ page, url }) {
    await open(page, url, '#/archs');
    assert.strictEqual(await page.locator('main .card h3').count(), 5);
    await go(page, '#/arch?id=arch-hybrid-ai-platform');
    assert.strictEqual(await page.locator('textarea[data-input="archSection"]').count(), 7);
    const before = await page.textContent('[data-testid="arch-rubric"]');
    await page.fill('#arch-s-3', 'Retrieval filters by entitlements before generation. '.repeat(30));
    await page.click('button:has-text("Re-score")');
    assert.notStrictEqual(await page.textContent('[data-testid="arch-rubric"]'), before);
    await page.locator('button:has-text("Compare with the model answer")').first().click();
    assert.ok(await page.isVisible('[data-testid="model-0"]'));
  },

  async 'ARB simulator: four personas object; answers move the panel verdict'({ page, url }) {
    await open(page, url);
    const id = await createDecision(page, { triggerDate: '2099-01-01' });
    await go(page, '#/arb?subject=decision:' + id);
    await page.click('button:has-text("Convene the panel")');
    await page.waitForSelector('[data-testid="arb-verdict"]');
    const personas = await page.$$eval('[data-testid="objection"] .pill.gold', (e) => e.map((x) => x.textContent));
    assert.deepStrictEqual(personas.sort(), ['App owner', 'CFO', 'CISO', 'Platform lead']);
    assert.match(await page.textContent('[data-testid="arb-verdict"]'), /Priority review/);
    const answer = 'We measured 40% lower p99 latency in the pilot and the data shows residency holds. The trade-off we accept is higher run cost, but we will cap it with budgets; owner is the platform lead, next step is a checkpoint by Friday, and we commit to review on the 30th. '.repeat(2);
    for (let i = 0; i < 4; i++) await page.fill('#arb-r-' + i, answer);
    await page.click('button:has-text("Re-score")');
    assert.doesNotMatch(await page.textContent('[data-testid="arb-verdict"]'), /Priority review/);
  },

  async 'stakeholder war-game: objections fit the proposal and meeting, pre-answers move readiness, brief exports redacted'({ page, url }) {
    await open(page, url, '#/wargame');
    await page.fill('#wg-proposal', 'Too short.');
    await page.click('button:has-text("Draw the objections")');
    assert.match(await page.textContent('.flash.error'), /at least 15 words/);
    await page.fill('#wg-title', 'Ledger to managed Postgres');
    await page.fill('#wg-proposal', 'Move the customer ledger database for Acme Holdings Ltd to managed Postgres, with personal data kept in-region and a read replica for reporting. Platform team builds it.');
    await page.selectOption('#wg-meeting', 'cfo');
    await page.click('button:has-text("Draw the objections")');
    await page.waitForSelector('[data-testid="wg-readiness"]');
    const personas = await page.$$eval('[data-testid="objection"] .pill.gold', (e) => e.map((x) => x.textContent));
    assert.strictEqual(personas.length, 7);
    assert.strictEqual(personas.filter((p) => p === 'CFO').length, 4, 'a CFO budget meeting weights CFO objections');
    assert.match(await page.textContent('[data-testid="objection"]:has(.pill.gold:text-is("CISO"))'), /Drawn because your proposal mentions: .*(data|database|personal|customer)/);
    const ex = await page.textContent('[data-testid="wg-exposures"]');
    assert.match(ex, /No cost figure/); assert.match(ex, /No timeline/); assert.match(ex, /No rollback or exit path/);
    assert.match(ex, /No named owner/); assert.match(ex, /Data handling not described/);
    assert.match(await page.textContent('[data-testid="wg-readiness"]'), /Not ready.*7 objections unanswered/);
    // A thin answer draws specific advice; strong answers to all seven make it ready.
    await page.fill('#wg-a-0', 'It will be fine.');
    await go(page, '#/command'); await page.goBack(); await page.waitForSelector('[data-testid="wg-readiness"]');
    assert.match(await page.locator('[data-testid="wg-verdict"]').first().textContent(), /Add a number/);
    const strong = 'We measured run cost at 41k a year against 58k today in the pilot data, so the CFO sees a 29% saving. The trade-off we accept is a six-week migration freeze, but we phase it: pilot first, then the ledger. The audit evidence and the data flow go to the CISO before fieldwork. Owner is the platform lead, next step is a checkpoint by Friday, and we commit to review in Q3 against the fiscal plan.';
    for (let i = 0; i < 7; i++) await page.fill('#wg-a-' + i, strong);
    await go(page, '#/command'); await page.goBack(); await page.waitForSelector('[data-testid="wg-readiness"]');
    assert.doesNotMatch(await page.textContent('[data-testid="wg-readiness"]'), /Not ready/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download one-page brief")')]);
    assert.match(dl.suggestedFilename(), /^defensive-brief-\d{4}-\d{2}-\d{2}\.md$/);
    const md = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(md, /^# Defensive brief: Ledger to managed Postgres/);
    assert.match(md, /CFO budget meeting/); assert.match(md, /## CFO/); assert.match(md, /\*\*Q\. /); assert.match(md, /Fallback if pushed: /);
    assert.match(md, /Gaps the panel will probe first/);
    assert.doesNotMatch(md, /Acme Holdings Ltd/, 'company names are redacted'); assert.match(md, /\[COMPANY\]/);
    assert.ok(md.split(/\s+/).length < 1400, 'stays near one page: ' + md.split(/\s+/).length + ' words');
    // It survives a reload and can join the Portfolio.
    await page.click('button:has-text("Add to Portfolio")');
    await go(page, '#/portfolio');
    assert.match(await page.textContent('[data-testid="portfolio-table"]'), /Defensive brief: Ledger to managed Postgres/);
    await go(page, '#/wargame'); await page.locator('[data-testid="wg-list"] a').first().click(); await page.waitForSelector('[data-testid="wg-readiness"]');
    await page.click('button:has-text("Delete brief")'); await page.click('button:has-text("Keep it")');
    await page.click('button:has-text("Delete brief")'); await page.click('button:has-text("Confirm: delete this brief")');
    assert.strictEqual(await page.locator('[data-testid="wg-list"]').count(), 0);
  },

  async 'impact ledger: counts only recorded calls in the period, NDA-safe labels by default, redacted export with manifest'({ page, url }) {
    await open(page, url, '#/ledger');
    assert.match(await page.textContent('[data-testid="ledger-summary"]'), /No calls recorded in this period/);
    await page.evaluate(() => {
      const L = window.CloudBoardroom.S.ws.decisions.items;
      const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
      const day = (days) => ago(days).slice(0, 10);
      const mk = (o) => { const d = normalizeDecision(Object.assign({ id: 'led-' + L.length, title: 'Project Falcon for Acme Holdings Ltd', status: 'decided', options: [{ id: 'a', name: 'Managed Postgres', notes: '', violates: [] }, { id: 'b', name: 'Stay', notes: '', violates: [] }], chosen: 'a' }, o)); L.push(d); return d; };
      mk({ persona: 'security', decidedAt: ago(200), consequences: 'We accept a higher run cost and a six week freeze to remove the shared admin role.',
        riskAcceptance: { enabled: true, expiry: day(30), owner: 'CISO', compensating: 'Weekly access review', status: 'closed', renewals: [] }, history: [{ at: ago(60), type: 'acceptance-closed', note: 'closed' }],
        assumptions: [{ id: 'x', text: 'Vendor holds price', status: 'false' }], outcomes: [{ id: 'o', date: ago(50), whatHappened: 'Freeze ran two weeks long, mail alice@acme.com.', wouldChange: 'Book the freeze earlier.' }] });
      mk({ persona: 'platform', decidedAt: ago(100), consequences: 'short', status: 'revisited',
        riskAcceptance: { enabled: true, expiry: day(5), owner: 'Platform lead', compensating: 'x', status: 'active', renewals: [{ at: ago(40), from: day(60), to: day(5), why: 'still needed' }] } });
      mk({ persona: 'strategy', decidedAt: ago(800) });
      mk({ persona: 'strategy', decidedAt: ago(10), status: 'open' });
      mk({ persona: 'strategy', decidedAt: ago(20), sample: true });
      save(); render();
    });
    const sum = await page.textContent('[data-testid="ledger-summary"]');
    assert.match(sum, /2 architectural calls made/);
    assert.match(sum, /1 call with the trade-off written down/);
    assert.match(sum, /2 risk acceptances taken/);
    assert.match(sum, /1 risk acceptance closed on or before its expiry/);
    assert.match(sum, /1 acceptance renewal,/);
    assert.match(sum, /1 assumption caught as no longer true/);
    assert.match(sum, /1 call re-decided or superseded/);
    assert.match(sum, /1 call with the outcome logged/);
    assert.match(sum, /1 sample decision not counted/);
    assert.match(sum, /Before export: .*company.*|Before export: .*email/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export impact ledger")')]);
    const md = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(dl.suggestedFilename(), /^impact-ledger-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.md$/);
    assert.match(md, /### Security call 1 \(\d{4}-\d{2}\)/); assert.match(md, /### Platform \/ ops call 2/);
    assert.doesNotMatch(md, /Project Falcon|Acme Holdings|alice@/, 'titles are generic and free text is redacted');
    assert.match(md, /\[EMAIL\]/);
    assert.match(md, /Risk accepted, closed before its \d{4}-\d{2}-\d{2} expiry/);
    assert.match(md, /Trade-off: not written down/);
    assert.match(md, /Lesson: Book the freeze earlier/);
    assert.match(md, /Nothing is estimated/);
    // Titles on, and a period that excludes everything.
    await page.uncheck('#lg-generic');
    assert.match(await page.textContent('[data-testid="ledger-preview"]'), /### Project Falcon for \[COMPANY\]/);
    await page.fill('#lg-from', '2001-01-01'); await page.fill('#lg-to', '2001-12-31'); await page.press('#lg-to', 'Tab');
    assert.match(await page.textContent('[data-testid="ledger-summary"]'), /No calls recorded in this period/);
  },

  async 'benchmark tool: privacy floor, small choices folded, wrong-version and duplicate entries dropped, checksummed'({ root }) {
    const bench = require(path.join(root, 'src', 'core', 'benchmark.js'));
    const lib = require(path.join(root, 'src', 'content', 'decisions-strategy.json')).decisions;
    const A = lib.find((c) => c.id === 'str-multicloud-default'), B = lib.find((c) => c.id === 'str-dc-exit-pace');
    const hA = reviewHash(A).slice(0, 16), hB = reviewHash(B).slice(0, 16);
    const dims = { framing: 3, assumptions: 2, options: 3, tradeoffs: 2, brownfield: 1, risk: 3, cost: 2, reversibility: 2, comms: 3, ask: 2 };
    const contrib = (i, entries, period) => ({ format: 'cloud-boardroom-benchmark-contribution', version: 1, contributorId: crypto.createHash('sha256').update('c' + i).digest('hex').slice(0, 16), period: period || '2027-Q1', role: i < 6 ? 'principal-architect' : 'ciso', entries });
    const e = (caseId, caseHash, chosen, extra) => Object.assign({ caseId, caseHash, chosen, dims, selfRated: false, assumptions: 3, assumptionsBroken: 0, timed: false }, extra || {});
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-bench-'));
    const choices = ['b', 'b', 'b', 'b', 'b', 'b', 'b', 'a', 'a', 'a', 'a', 'c'];
    choices.forEach((ch, i) => fs.writeFileSync(path.join(dir, 'c' + i + '.json'), JSON.stringify(contrib(i, [e('str-multicloud-default', hA, ch, i === 0 ? { assumptionsBroken: 1 } : {})].concat(i < 5 ? [e('str-dc-exit-pace', hB, 'a')] : [])))));
    fs.writeFileSync(path.join(dir, 'old.json'), JSON.stringify(contrib(7, [e('str-multicloud-default', hA, 'c')], '2026-Q1'))); // superseded by contributor 7's later file
    fs.writeFileSync(path.join(dir, 'stale.json'), JSON.stringify(contrib(99, [e('str-multicloud-default', 'ffffffffffffffff', 'a')])));
    fs.writeFileSync(path.join(dir, 'leak.json'), JSON.stringify(contrib(98, [Object.assign(e('str-multicloud-default', hA, 'a'), { note: 'my company' })])));
    const out = path.join(dir, 'out', 'bm.json'); fs.mkdirSync(path.dirname(out));
    const r = spawnSync(process.execPath, [path.join(root, 'tools', 'make-benchmark.js'), dir, '--id', 'test-round', '--title', 'Test round', '--published', '2027-02-01', '--out', out], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, /different version of the case/); assert.match(r.stdout, /unexpected fields/);
    assert.match(r.stdout, /str-dc-exit-pace \(5 < 10\)/);
    const pack = JSON.parse(fs.readFileSync(out, 'utf8'));
    const x = pack.cases['str-multicloud-default'];
    assert.deepStrictEqual([x.n, x.choices, x.other], [12, { a: 4, b: 7 }, 1], 'the single "c" is folded into other');
    assert.strictEqual(x.hitByInject, 12, 'every option is hurt by an inject in this case');
    assert.deepStrictEqual(x.assumptionsBroken, { 'asm-runbook-capacity': 11, 'asm-analytics-temporary': 7, 'asm-scoped-cheap': 8 });
    assert.strictEqual(x.ownAssumptionsBroken, 1);
    assert.deepStrictEqual(x.dims.framing, { p25: 3, median: 3, p75: 3 });
    assert.ok(!pack.cases['str-dc-exit-pace']);
    assert.deepStrictEqual(pack.roles, { 'principal-architect': 6, ciso: 6 });
    assert.strictEqual(JSON.stringify(pack).includes('contributorId'), false, 'no contributor ids in the pack');
    assert.ok(bench.benchValidatePack(pack, canonical, sha256).ok);
    const tampered = JSON.parse(JSON.stringify(pack)); tampered.cases['str-multicloud-default'].choices.b = 9;
    assert.match(bench.benchValidatePack(tampered, canonical, sha256).errors.join(), /checksum mismatch/);
    const tooLow = spawnSync(process.execPath, [path.join(root, 'tools', 'make-benchmark.js'), dir, '--id', 'x-round', '--title', 'X', '--k', '5', '--out', out], { encoding: 'utf8' });
    assert.strictEqual(tooLow.status, 1); assert.match(tooLow.stderr, /cannot be below 10/);
  },

  async 'peer benchmarks: opt-in contribution is numbers only; imported pack opens on a case only after your own call'({ page, url, root }) {
    await open(page, url, '#/benchmarks');
    assert.match(await page.textContent('[data-testid="bench-none"]'), /No benchmark loaded/);
    assert.strictEqual(await page.locator('[data-testid="bench-preview"]').count(), 0, 'sharing is off by default');
    // Make a recorded call on a library case, with free text that must never be shared.
    await page.evaluate(() => {
      const c = libItem('decisions', 'str-multicloud-default');
      const { d, map } = decisionFromCase(c);
      d.chosen = map.a; d.rationale = 'Secret rationale for Acme Holdings Ltd'; d.assumptions = [{ id: 'x1', text: 'Secret assumption', status: 'false' }, { id: 'x2', text: 'Another', status: 'holding' }];
      d.status = 'decided'; d.decidedAt = new Date().toISOString();
      decisions().push(d); save(); render();
    });
    await page.check('#bench-optin');
    await page.selectOption('#bench-role', 'principal-architect');
    const preview = await page.textContent('[data-testid="bench-preview"]');
    assert.doesNotMatch(preview, /Secret|Acme|rationale|Multi-cloud/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export my contribution")')]);
    const mine = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.match(dl.suggestedFilename(), /^cloud-boardroom-benchmark-contribution-\d{4}-Q[1-4]\.json$/);
    assert.deepStrictEqual(Object.keys(mine).sort(), ['appVersion', 'contributorId', 'entries', 'format', 'period', 'role', 'version']);
    assert.strictEqual(mine.entries.length, 1);
    assert.deepStrictEqual([mine.entries[0].caseId, mine.entries[0].chosen, mine.entries[0].assumptions, mine.entries[0].assumptionsBroken], ['str-multicloud-default', 'a', 2, 1]);
    // A round with eleven peers plus this file.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-bench-'));
    fs.writeFileSync(path.join(dir, 'me.json'), JSON.stringify(mine));
    for (let i = 0; i < 11; i++) {
      const o = JSON.parse(JSON.stringify(mine)); o.contributorId = crypto.createHash('sha256').update('p' + i).digest('hex').slice(0, 16); o.entries[0].chosen = i < 8 ? 'b' : 'a'; o.entries[0].assumptionsBroken = 0;
      fs.writeFileSync(path.join(dir, 'p' + i + '.json'), JSON.stringify(o));
    }
    const out = path.join(os.tmpdir(), 'bm-' + Date.now() + '.json');
    const r = spawnSync(process.execPath, [path.join(root, 'tools', 'make-benchmark.js'), dir, '--id', 'round-1', '--title', 'Principal architects round 1', '--published', '2027-02-01', '--out', out], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr + r.stdout);
    // Tampered packs are refused.
    const pack = JSON.parse(fs.readFileSync(out, 'utf8'));
    const bad = JSON.parse(JSON.stringify(pack)); bad.cases['str-multicloud-default'].n = 50;
    await page.setInputFiles('#bench-file', tmpFile('bad.json', bad));
    await page.waitForSelector('.flash.error');
    assert.match(await page.textContent('.flash.error'), /checksum mismatch/);
    await page.setInputFiles('#bench-file', out);
    await page.waitForSelector('.flash:has-text("Checksum verified")');
    assert.match(await page.textContent('[data-testid="bench-packs"]'), /Principal architects round 1.*12 contributors · 1 case/s);
    assert.match(await page.textContent('[data-testid="bench-table"]'), /12\s*33%\s*100%/);
    await go(page, '#/case?id=str-multicloud-default');
    const panel = await page.textContent('[data-testid="bench-panel"]');
    assert.match(panel, /12 people made this call/);
    assert.match(await page.textContent('[data-testid="bench-choices"]'), /Primary cloud plus documented exit\s*model answer\s*67%/);
    assert.match(await page.textContent('[data-testid="bench-choices"]'), /Multi-cloud by default\s*your call\s*33%/);
    assert.match(await page.textContent('[data-testid="bench-hit"]'), /100%.*It hit yours too/);
    assert.match(await page.textContent('[data-testid="bench-asm"]'), /Broke for \d+%: .*broke for you too/);
    assert.strictEqual(await page.locator('[data-testid="bench-dims"] tbody tr').count(), 10);
    // Another case with no peer data shows nothing; a case with peers but no call of yours stays closed.
    await go(page, '#/case?id=str-dc-exit-pace');
    assert.strictEqual(await page.locator('[data-testid="bench-panel"]').count(), 0);
    await page.evaluate(() => { const S = window.CloudBoardroom.S; S.ws.decisions.items = []; save(); });
    await go(page, '#/case?id=str-multicloud-default');
    assert.match(await page.textContent('[data-testid="bench-panel"]'), /open after you make yours/);
  },

  async 'control map: NIST CSF 2.0 + CIS v8.1, unknowns empty, verification and Guardrail Designer'({ page, url }) {
    await open(page, url, '#/controls');
    assert.strictEqual(await page.locator('[data-testid="control-map"] tbody tr').count(), 22);
    assert.match(await page.textContent('[data-testid="map-summary"]'), /^0 of 22/);
    assert.strictEqual(await page.locator('[data-testid="control-map"] .pill.warn:has-text("needs verification")').count(), 22);
    await page.selectOption('#cov-map-pr-aa', 'partial');
    assert.match(await page.textContent('[data-testid="map-summary"]'), /^1 of 22/);
    await page.click('button[role="tab"]:has-text("Guardrail examples")');
    await page.locator('button:has-text("Adapt in Guardrail Designer")').first().click();
    await page.waitForSelector('[data-testid="guard-design"]');
    assert.strictEqual(await page.locator('[data-testid="guard-design"]').count(), 1);
    assert.match(await page.textContent('[data-testid="guard-design"]'), /Mapped to PR\.PS, DE\.CM/);
  },

  async 'provenance: one badge path; unverified mappings never show a verified badge'({ page, url }) {
    await open(page, url, '#/controls?tab=library');
    const first = await page.locator('main article.card').first().textContent();
    assert.match(first, /mapping unverified/);
    assert.doesNotMatch(first, /verified \d{4}-\d{2}-\d{2}/, 'a category-id check is not a verified mapping');
    assert.strictEqual(await page.locator('main .pill.ok:has-text("verified")').count(), 0);
    await go(page, '#/controls');
    assert.strictEqual(await page.locator('[data-testid="control-map"] .pill.ok').count(), 0);
    await page.check('[data-input="controlsFilter"]');
    assert.strictEqual(await page.locator('[data-testid="control-map"] tbody tr').count(), 0, 'nothing is verified yet, so Verified only shows nothing');
    await go(page, '#/cases');
    await page.check('#cf-v');
    assert.match(await page.textContent('[data-testid="case-count"]'), /^0 cases/);
  },

    async 'exec comms arena: 20 prompts, four-dimension rubric, exemplar'({ page, url }) {
    await open(page, url, '#/comms');
    assert.strictEqual(await page.locator('[data-testid="comms-card"]').count(), 12);
    await go(page, '#/comm?id=cm-no-vp-region');
    assert.strictEqual(await page.locator('[data-testid="comm-rubric"] .dim').count(), 5);
    assert.match(await page.textContent('[data-testid="stakeholder"]'), /Quarter closes in seven weeks/);
    await page.fill('#comm-text', 'Recommendation: I am asking you to approve a 14-week date by Friday. Risk: a rushed region exposes customer data. Not in scope: pricing, because that is unchanged.');
    await page.click('button:has-text("Score it")');
    assert.doesNotMatch(await page.textContent('[data-testid="comm-rubric"]'), /estimate \(0\)/);
    await page.click('button:has-text("Show the exemplar")');
    assert.ok(await page.isVisible('[data-testid="exemplar"]'));
  },

  async 'pack import: dry run shows added/changed/unchanged, merge, decision appears in studio'({ page, url }) {
    await open(page, url);
    const core = await S(page, () => window.CloudBoardroom.S.lib.decisions.find((d) => d.id === 'str-dc-exit-pace'));
    delete core._src;
    const changed = Object.assign({}, core, { title: 'How fast to exit the last data centre? (revised)' });
    const added = Object.assign({}, core, { id: 'tst-new-case', title: 'Imported case from test pack' });
    const unchanged = await S(page, () => { const d = Object.assign({}, window.CloudBoardroom.S.lib.decisions.find((x) => x.id === 'str-finops-centralise')); delete d._src; return d; });
    const pack = makePack({ decisions: [added, changed, unchanged] });
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('pack.json', pack));
    await page.waitForSelector('[data-testid="pack-preview"]');
    const pv = await page.textContent('[data-testid="pack-preview"]');
    assert.match(pv, /checksum verified/); assert.match(pv, /Added \(1\)/); assert.match(pv, /Changed \(1\)/); assert.match(pv, /Unchanged \(1\)/);
    const before = await S(page, () => window.CloudBoardroom.S.lib.decisions.filter((x) => !x._src || x._src.packId !== 'test-pack').length);
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.lib.decisions.length), before, 'dry run must not merge');
    await page.click('button:has-text("Merge into library")');
    await page.waitForSelector('.flash:has-text("Checksum verified")');
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.lib.decisions.length), before + 1);
    await go(page, '#/case?id=tst-new-case');
    await page.click('button:has-text("Work it in Decision Studio")');
    await page.waitForSelector('#dec-title');
    assert.strictEqual(await page.inputValue('#dec-title'), 'Imported case from test pack');
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.lib.decisions.length), before + 1, 'imported pack persists');
  },

  async 'pack import: checksum mismatch and bad schema are rejected'({ page, url }) {
    await open(page, url);
    const core = await S(page, () => { const d = Object.assign({}, window.CloudBoardroom.S.lib.decisions[0]); delete d._src; return d; });
    const pack = makePack({ decisions: [Object.assign({}, core, { id: 'tst-tamper' })] });
    pack.content.decisions[0].title = 'Tampered after signing';
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('tampered.json', pack));
    await page.waitForSelector('[data-testid="pack-preview"]');
    assert.match(await page.textContent('[data-testid="pack-preview"]'), /Checksum mismatch/);
    assert.ok(await page.isDisabled('button:has-text("Merge into library")'));
    const bad = makePack({ decisions: [Object.assign({}, core, { id: 'tst-bad', origin: 'real-customer', criteria: [{ id: 'c1', name: 'x', weight: 50 }, { id: 'c2', name: 'y', weight: 20 }] })] });
    await page.click('button:has-text("Cancel")');
    await page.setInputFiles('#pack-file', tmpFile('bad.json', bad));
    await page.waitForSelector('[data-testid="pack-preview"]');
    const t = await page.textContent('[data-testid="pack-preview"]');
    assert.match(t, /origin must be one of/); assert.match(t, /weights sum to 70/);
  },

  async 'pack import: customer-data patterns rejected unless sanitized-real with a note'({ page, url }) {
    await open(page, url);
    const core = await S(page, () => { const d = Object.assign({}, window.CloudBoardroom.S.lib.decisions[0]); delete d._src; return d; });
    const leaky = Object.assign({}, core, { id: 'tst-leaky', context: 'Escalate to jane.doe@realbank.com; prod account 123456789012 at 10.20.30.40.' });
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('leaky.json', makePack({ decisions: [leaky] })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    assert.match(await page.textContent('[data-testid="pack-preview"]'), /looks like customer data \(email, ip-outside-rfc5737, account-id\)/);
    await page.click('button:has-text("Cancel")');
    const docIp = Object.assign({}, core, { id: 'tst-docip', context: 'Gateway at 203.0.113.10 and 198.51.100.7 only.' });
    await page.setInputFiles('#pack-file', tmpFile('docip.json', makePack({ decisions: [docIp] }, { packId: 'doc-ip' })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    assert.ok(!(await page.isDisabled('button:has-text("Merge into library")')), 'RFC 5737 addresses are allowed');
    await page.click('button:has-text("Cancel")');
    const sanitized = Object.assign({}, leaky, { id: 'tst-sanitized', origin: 'sanitized-real', sanitizationNote: 'Values replaced with fakes by the author; reviewed.' });
    await page.setInputFiles('#pack-file', tmpFile('san.json', makePack({ decisions: [sanitized] }, { packId: 'san-pack' })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    assert.match(await page.textContent('[data-testid="pack-preview"]'), /allowed by sanitization note/);
  },

  async 'loop: newer pack content for a source case puts the call back in the queue'({ page, url }) {
    await open(page, url, '#/case?id=str-genai-platform');
    await page.click('button:has-text("Work it in Decision Studio")');
    await page.waitForSelector('#dec-title');
    const opt = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].options[2].id);
    await page.selectOption('#dec-chosen', opt);
    await page.click('button:has-text("Add assumption")');
    await page.locator('[data-input="assumpField"][data-field="text"]').last().fill('Vendors keep shipping features faster than a gateway can');
    for (const l of ['security', 'finance', 'architecture']) await page.fill('#lens-' + l, 'This lens is addressed with enough concrete words to count as a real statement of the trade-off.');
    for (const t of await page.locator('[data-input="bfField"][data-field="response"]').all()) await t.fill('The chosen option works inside this constraint and does not require changing it during its stated horizon.');
    await page.fill('#trig-date', '2099-01-01');
    await page.click('button:has-text("Record the call")');
    assert.strictEqual(await queueCount(page), 0);
    const core = await S(page, () => { const d = Object.assign({}, window.CloudBoardroom.S.lib.decisions.find((x) => x.id === 'str-genai-platform')); delete d._src; return d; });
    const update = Object.assign({}, core, { modelJustification: core.modelJustification + ' Updated after a data-handling incident: option A is now defensible.' });
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('upd.json', makePack({ decisions: [update] }, { packId: 'core-update', publishedAt: '2027-06-01' })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    await page.click('button:has-text("Merge into library")');
    await page.waitForSelector('.flash:has-text("Checksum verified")');
    assert.strictEqual(await queueCount(page), 1);
    assert.match(await page.textContent('[data-testid="queue-item"]'), /Source case updated by pack "core-update"/);
  },

  async 'portfolio: redacted export plus manifest of what was removed'({ page, url }) {
    await open(page, url);
    const id = await createDecision(page, { triggerDate: '2099-01-01', context: 'Acme Holdings asked us via cto@acme-holdings.example.org; workload in 192.168.4.20. Constraint: must hold residency because contracts require it.' });
    await page.click('button:has-text("Add to Portfolio")');
    await go(page, '#/portfolio');
    await page.fill('#pf-terms', 'Acme Holdings');
    await go(page, '#/command'); await go(page, '#/portfolio');
    assert.match(await page.textContent('[data-testid="redaction-preview"]'), /email/);
    const downloads = [];
    page.on('download', (d) => downloads.push(d));
    await page.click('button:has-text("Export redacted portfolio")');
    await page.waitForTimeout(800);
    assert.strictEqual(downloads.length, 2);
    const md = fs.readFileSync(await downloads.find((d) => d.suggestedFilename().endsWith('.md')).path(), 'utf8');
    const man = JSON.parse(fs.readFileSync(await downloads.find((d) => d.suggestedFilename().endsWith('.json')).path(), 'utf8'));
    assert.doesNotMatch(md, /acme|192\.168/i);
    assert.match(md, /\[EMAIL\]/); assert.match(md, /\[IP\]/); assert.match(md, /\[REDACTED\]/);
    assert.ok(man.totals.email >= 1 && man.totals.ipv4 >= 1 && man.totals.term >= 1);
    assert.doesNotMatch(JSON.stringify(man), /acme|192\.168/i, 'manifest must not contain removed values');
    assert.ok(id);
  },

  async 'supersede: leaves the queue but stays in the Outcome Log'({ page, url }) {
    await open(page, url);
    const today = await S(page, () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    await createDecision(page, { triggerDate: today, title: 'Superseded call' });
    assert.strictEqual(await queueCount(page), 1);
    await page.click('[data-testid="queue-item"] button:has-text("Supersede")');
    assert.strictEqual(await queueCount(page), 0);
    await go(page, '#/log');
    assert.match(await page.textContent('[data-testid="log-table"]'), /Superseded call[\s\S]*Superseded/);
  },

  async 'cross-role: security, finance and architecture lenses must all be addressed'({ page, url }) {
    await open(page, url);
    await createDecision(page, { record: false, lenses: false, triggerDate: '2099-01-01' });
    await page.fill('#lens-security', 'Exposure is limited to one partner integration with scoped credentials and logging in place.');
    await page.fill('#lens-finance', 'Too short.');
    assert.match(await page.textContent('[data-testid="lens-gap"]'), /Finance lens, Architecture and operability/);
    await page.click('button:has-text("Record the call")');
    assert.match(await page.textContent('.flash.error'), /address the Finance lens, Architecture and operability lens/);
    await page.fill('#lens-finance', 'Adds roughly forty thousand a year in run cost, recovered within two quarters by retiring the legacy gateway.');
    await page.fill('#lens-architecture', 'Runs on the standard gateway blueprint, owned by the integration team, with a tested rollback path.');
    await page.click('button:has-text("Record the call")');
    assert.strictEqual(await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].status), 'decided');
  },

  async 'risk acceptance: expiry required, cannot be snoozed, renewal needs fresh justification'({ page, url }) {
    const t0 = new Date('2027-04-01T09:00:00').getTime();
    await page.clock.install({ time: t0 });
    await open(page, url);
    const id = await createDecision(page, { record: false, triggerDate: '2099-01-01' });
    await page.check('#ra-on');
    await page.fill('#ra-expiry', isoDay(t0 + 400 * DAY));
    await page.fill('#ra-owner', 'Head of Payments');
    await page.fill('#ra-comp', 'Dedicated isolated endpoint with allow-listed sources and extra monitoring');
    await page.click('button:has-text("Record the call")');
    assert.match(await page.textContent('.flash.error'), /expiry within 365 days/);
    await page.fill('#ra-expiry', isoDay(t0 + 60 * DAY));
    await page.click('button:has-text("Record the call")');
    await settle(page);
    assert.strictEqual(await queueCount(page), 0);
    assert.match(await page.textContent('[data-testid="acceptances"]'), /60 days left/);
    await page.clock.setSystemTime(t0 + 45 * DAY);
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    assert.strictEqual(await queueCount(page), 1);
    assert.match(await page.textContent('[data-testid="queue-item"]'), /expires in 15 days/);
    assert.strictEqual(await page.locator('[data-testid="queue-item"] button:has-text("Still holds")').count(), 0, 'acceptances cannot be snoozed');
    await page.clock.setSystemTime(t0 + 61 * DAY);
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    assert.match(await page.textContent('[data-testid="queue-item"]'), /EXPIRED/);
    await go(page, '#/decision?id=' + id);
    await page.click('summary:has-text("Renew or close")');
    await page.fill('#rn-expiry', isoDay(t0 + 150 * DAY));
    await page.fill('#rn-why', 'Partner slipped.');
    await page.click('button:has-text("Renew acceptance")');
    assert.match(await page.textContent('.flash.error'), /fresh justification/);
    await page.fill('#rn-why', 'Partner upgrade now contractually committed for July; isolation and monitoring verified this week.');
    await page.click('button:has-text("Renew acceptance")');
    await settle(page);
    const ra = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].riskAcceptance);
    assert.strictEqual(ra.renewals.length, 1); assert.strictEqual(ra.expiry, isoDay(t0 + 150 * DAY));
    assert.strictEqual(await queueCount(page), 0);
  },

  async 'brownfield: constraints copy from the case; breaking a fixed one caps fit unless challenged'({ page, url }) {
    await open(page, url, '#/case?id=plt-billing-platform-containers');
    assert.strictEqual(await page.locator('[data-testid="case-bf"] li').count(), 3);
    await page.click('button:has-text("Work it in Decision Studio")');
    await page.waitForSelector('[data-testid="brownfield"]');
    assert.ok(await page.locator('[data-testid="worked-example"]').count() === 1, 'a decision from a case offers its model answer as a worked example');
    await page.click('button:has-text("Skip and show the estimates")');
    assert.strictEqual(await page.locator('[data-testid="bf-item"]').count(), 3);
    const d0 = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0]);
    const resp = 'The plan leaves this constraint untouched for its whole horizon and sequences the work around it explicitly.';
    for (const t of await page.locator('[data-input="bfField"][data-field="response"]').all()) await t.fill(resp);
    await page.selectOption('#dec-chosen', d0.options[1].id); // fix the deploy path on VMs: breaks nothing
    await page.click('button:has-text("Re-score")');
    assert.match(await page.textContent('[data-testid="bf-fit"]'), /3 of 3 constraints addressed; your call respects every constraint/);
    await page.selectOption('#dec-chosen', d0.options[2].id); // rewrite: breaks the frozen database
    assert.match(await page.textContent('[data-testid="bf-fit"]'), /breaks a non-negotiable constraint without a plan to challenge it/);
    assert.match(await page.textContent('[data-testid="rubric"]'), /Brownfield fit[\s\S]*estimate \(1\)/);
    await page.fill('#bf-r-bf-db', resp + ' We will escalate to the CFO to renegotiate the reporting freeze.');
    await page.click('button:has-text("Re-score")');
    assert.match(await page.textContent('[data-testid="bf-fit"]'), /with a plan to negotiate, challenge or close it/);
  },

  async 'stakeholder: ARB and comms score adaptation to leverage and timing'({ page, url }) {
    await open(page, url);
    const id = await createDecision(page, { triggerDate: '2099-01-01' });
    await go(page, '#/arb?subject=decision:' + id);
    await page.click('button:has-text("Convene the panel")');
    await page.waitForSelector('[data-testid="arb-verdict"]');
    assert.strictEqual(await page.locator('[data-testid="objection"] [data-testid="stakeholder"]').count(), 4);
    const s = await S(page, () => { const sess = window.CloudBoardroom.S.ws.arb.sessions[0]; const i = sess.cards.findIndex((c) => c.persona === 'cfo'); const o = window.CloudBoardroom.S.lib.objections.find((x) => x.id === sess.cards[i].cardId); return { i, cues: o.stakeholderContext.framingCues }; });
    await page.fill('#arb-r-' + s.i, 'Our three-year TCO is better, so please approve the full amount.');
    await page.click('button:has-text("Re-score")');
    assert.match(await page.locator('#arb-d-' + s.i + '-stakeholder option').first().textContent(), /estimate \(0\)/);
    await page.fill('#arb-r-' + s.i, 'Given your timing this quarter, I propose a first phase only: ' + s.cues.slice(0, 4).join(', ') + '. The rest moves to next fiscal year.');
    await page.click('button:has-text("Re-score")');
    assert.match(await page.locator('#arb-d-' + s.i + '-stakeholder option').first().textContent(), /estimate \(4\)/);
  },

  async 'schema 2: packs without brownfield or stakeholder context, or schema 1 packs, are rejected'({ page, url }) {
    await open(page, url);
    const core = await S(page, () => { const d = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.decisions[0])); delete d._src; return d; });
    const obj = await S(page, () => { const d = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.objections[0])); delete d._src; return d; });
    const noBf = Object.assign({}, core, { id: 'tst-nobf' }); delete noBf.brownfieldConstraints;
    const noSc = Object.assign({}, obj, { id: 'tst-nosc' }); delete noSc.stakeholderContext;
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('s2.json', makePack({ decisions: [noBf], objections: [noSc] })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    const t = await page.textContent('[data-testid="pack-preview"]');
    assert.match(t, /needs at least one brownfield constraint/); assert.match(t, /stakeholderContext is required/);
    await page.click('button:has-text("Cancel")');
    const map = await S(page, () => { const d = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.controlMappings[0])); delete d._src; return d; });
    await page.setInputFiles('#pack-file', tmpFile('js.json', makePack({ controlMappings: [Object.assign({}, map, { id: 'map-tst-js', sources: ['javascript:alert(1)'] })] }, { packId: 'jsurl' })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    assert.match(await page.textContent('[data-testid="pack-preview"]'), /sources must be https URLs/);
    await page.click('button:has-text("Cancel")');
    await page.setInputFiles('#pack-file', tmpFile('s1.json', makePack({ decisions: [Object.assign({}, core, { id: 'tst-old' })] }, { minAppSchema: 1, packId: 'old' })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    assert.match(await page.textContent('[data-testid="pack-preview"]'), /schema 2 \(brownfield \+ stakeholder context\) is required/);
  },

  async 'schema 3: the case page shows dialects, the number and evidence to ask for, and locks the answer key'({ page, url }) {
    await open(page, url);
    await go(page, '#/case?id=str-multicloud-default');
    await page.waitForSelector('[data-testid="case-boardroom"]');
    assert.strictEqual(await page.locator('[data-testid="boardroom-dialects"] > div').count(), 3, 'three provider dialects');
    assert.match(await page.textContent('[data-testid="boardroom-model"]'), /multi-cloud policy cost per year/);
    assert.ok(await page.locator('[data-testid="boardroom-givens"] tbody tr').count() >= 2, 'givens table renders');
    assert.match(await page.textContent('[data-testid="boardroom-givens"]'), /from the case[\s\S]*unknown/, 'givens carry their basis');
    assert.match(await page.textContent('[data-testid="boardroom-dialects"]'), /unverified/, 'sourced mechanics show as unverified until a reviewer dates them');
    for (const t of ['boardroom-injects', 'boardroom-redflags', 'boardroom-dissent', 'boardroom-answer', 'dialect-model']) assert.strictEqual(await page.locator('[data-testid="' + t + '"]').count(), 0, t + ' stays locked before a call is chosen');
    assert.strictEqual(await page.locator('[data-testid="boardroom-locked"]').count(), 1);
    assert.strictEqual(await page.locator('[data-testid="boardroom-hidden"] details[open]').count(), 0, 'hidden evidence is closed until asked');
    await go(page, '#/case?id=str-finops-centralise');
    assert.strictEqual(await page.locator('[data-testid="case-boardroom"]').count(), 0, 'a case without a boardroom block shows no panel');
  },

  async 'schema 3: choosing a call in the studio unlocks injects, dissent and the model answer'({ page, url }) {
    await open(page, url);
    await go(page, '#/case?id=str-multicloud-default');
    await page.click('button:has-text("Work it in Decision Studio")');
    await page.waitForSelector('[data-testid="from-case"]');
    assert.strictEqual(await page.locator('[data-testid="from-case"] [data-testid="boardroom-locked"]').count(), 1, 'locked until a call is chosen');
    const carried = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].caseContext.boardroom.dialects.gcp.services[0]);
    assert.strictEqual(carried, 'BigQuery', 'the boardroom block survives the copy');
    const id = await S(page, () => { const d = window.CloudBoardroom.S.ws.decisions.items[0]; d.chosen = d.options.find((o) => o.caseOptionId === 'b').id; return d.id; });
    await go(page, '#/decision?id=' + id + '&r=1');
    await page.waitForSelector('[data-testid="from-case"] [data-testid="boardroom-injects"]', { state: 'attached' });
    assert.strictEqual(await page.locator('[data-testid="from-case"] [data-testid="boardroom-injects"] > li').count(), 3, 'three injects');
    assert.strictEqual(await page.locator('[data-testid="from-case"] [data-testid="boardroom-dissent"] > li').count(), 2, 'two recorded dissents');
    const t = await page.textContent('[data-testid="from-case"]');
    assert.match(t, /hits your call/, 'an inject that hurts the chosen option is flagged');
    assert.match(t, /Model answer:\s*Primary cloud plus documented exit/);
    // An older decision without caseOptionId is matched to the case by option name.
    await S(page, () => { const d = window.CloudBoardroom.S.ws.decisions.items[0]; d.options.forEach((o) => { delete o.caseOptionId; }); });
    await go(page, '#/decision?id=' + id + '&r=2');
    await page.waitForSelector('[data-testid="from-case"] [data-testid="boardroom-injects"]', { state: 'attached' });
    await clearWorkspace(page);
  },

  async 'schema 3: a malformed boardroom block in a workspace renders less, never breaks the view'({ page, url }) {
    await open(page, url);
    await S(page, () => {
      window.CloudBoardroom.S.ws.decisions.items.push(normalizeDecision({ id: 'dec-bad', title: 'Bad', caseContext: { accountableRole: 'CIO',
        boardroom: { dialects: { gcp: { services: 'BigQuery', mechanics: 'x' }, constructor: 1 }, injects: 'oops', redFlags: { a: 1 }, quant: [], hiddenEvidence: [null, 5, { ask: 7 }], dissent: 'x' } } }));
    });
    await go(page, '#/decision?id=dec-bad');
    await page.waitForSelector('[data-testid="from-case"]');
    assert.doesNotMatch(await page.textContent('main'), /failed to render/);
    await clearWorkspace(page);
  },

  async 'schema 3: the validator rejects every incomplete or inconsistent block'({ page, url }) {
    await open(page, url);
    const results = await S(page, () => {
      const base = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.decisions.find((x) => x.id === 'str-genai-platform'))); delete base._src;
      const run = (mut) => { const d = JSON.parse(JSON.stringify(base)); d.id = 'tst-s3'; mut(d); const c = { decisions: [d] };
        const r = validatePack({ format: 'cloud-boardroom-pack', packId: 's3-neg', packVersion: '1.0.0', title: 't', publishedAt: '2026-12-13', minAppSchema: 3, content: c, checksum: { alg: 'SHA-256', value: packChecksum(c) } });
        return { ok: r.ok, errors: r.errors.join(' | '), warnings: r.warnings.join(' | ') }; };
      const b = (d) => d.boardroom;
      return {
        valid: run(() => {}),
        nullBlock: run((d) => { d.boardroom = null; }),
        emptyBlock: run((d) => { d.boardroom = {}; }),
        unknownTop: run((d) => { b(d).dialectPacks = {}; }),
        unknownNested: run((d) => { b(d).injects[0].stagee = 'commit'; }),
        modelNotOption: run((d) => { b(d).modelAnswer = 'zz'; }),
        dissentIsModel: run((d) => { b(d).dissent[0].option = 'c'; }),
        undeclaredAssumption: run((d) => { b(d).injects[0].breaksAssumptions = ['asm-nope']; }),
        noBreaks: run((d) => { b(d).injects[0].breaksAssumptions = []; }),
        modelNeverHurt: run((d) => { b(d).injects.forEach((x) => { x.hurtsOptions = ['b']; }); }),
        noCommitStage: run((d) => { b(d).injects.forEach((x) => { x.stage = 'framing'; delete x.atMonth; delete x.escapeHatches; }); }),
        afterCommitNoMonth: run((d) => { delete b(d).injects[2].atMonth; }),
        dupIds: run((d) => { b(d).redFlags[1].id = b(d).redFlags[0].id; }),
        badIdFormat: run((d) => { b(d).hiddenEvidence[0].id = 'evidence-1'; }),
        sourcedNoUrl: run((d) => { b(d).quant.givens.push({ name: 'Price', value: 1, unit: 'USD', basis: 'sourced', source: null }); }),
        unknownWithValue: run((d) => { b(d).quant.givens.push({ name: 'Guess', value: 3, unit: 'x', basis: 'unknown', source: null }); }),
        scenarioWithSource: run((d) => { b(d).quant.givens[0].source = 'https://example.com/'; }),
        badProvider: run((d) => { b(d).dialects.oracle = b(d).dialects.gcp; }),
        mechanicNoVerified: run((d) => { delete b(d).dialects.gcp.mechanics[0].verifiedAt; }),
        answerMovesNoAnswer: run((d) => { delete b(d).dialects.alibaba.modelAnswer; }),
        noPrimaryDialect: run((d) => { delete b(d).dialects.gcp; }),
        leakedEvidence: run((d) => { b(d).hiddenEvidence[0].fact = d.evidenceMissing[0]; }),
        schema2Legacy: (() => { const l = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.decisions.find((x) => x.id === 'str-finops-centralise'))); delete l._src; l.id = 'tst-s2'; const c = { decisions: [l] };
          return validatePack({ format: 'cloud-boardroom-pack', packId: 's2-ok', packVersion: '1.0.0', title: 't', publishedAt: '2026-12-13', minAppSchema: 2, content: c, checksum: { alg: 'SHA-256', value: packChecksum(c) } }).ok; })(),
      };
    });
    assert.ok(results.valid.ok, 'the shipped case validates: ' + results.valid.errors);
    assert.strictEqual(results.schema2Legacy, true, 'a schema-2 pack without boardroom fields still imports');
    const rejects = { nullBlock: /must be an object/, emptyBlock: /modelAnswer must be the id/, unknownTop: /dialectPacks is not a known field/, unknownNested: /stagee is not a known field/,
      modelNotOption: /modelAnswer must be the id/, dissentIsModel: /dissent must argue for something else/, undeclaredAssumption: /"asm-nope" is not a declared assumption/, noBreaks: /must name at least one assumption/,
      modelNeverHurt: /at least one inject must hurt the model answer/, noCommitStage: /at least one at the commit stage/, afterCommitNoMonth: /atMonth must be a whole month/, dupIds: /duplicate id/,
      badIdFormat: /id must look like he-<slug>/, sourcedNoUrl: /a sourced given carries a number and an https source/, unknownWithValue: /an unknown given has value null/, scenarioWithSource: /a scenario given carries a number from the case and no source/,
      badProvider: /provider must be one of/, mechanicNoVerified: /verifiedAt must be null/, answerMovesNoAnswer: /modelAnswer is required when answerMoves is true/ };
    for (const [k, re] of Object.entries(rejects)) { assert.strictEqual(results[k].ok, false, k + ' should be rejected'); assert.match(results[k].errors, re, k); }
    assert.ok(results.noPrimaryDialect.ok, 'a missing primary-cloud dialect is a review flag, not an error');
    assert.match(results.noPrimaryDialect.warnings, /no dialect for the primary cloud "gcp"/);
    assert.match(results.leakedEvidence.warnings, /may already be given away/);
  },

  async 'schema 3: a pack that carries boardroom fields must declare schema 3'({ page, url }) {
    await open(page, url);
    const base = await S(page, () => { const d = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.decisions[0])); delete d._src; return d; });
    const underDeclared = JSON.parse(JSON.stringify(base)); underDeclared.id = 'tst-s2decl';
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('s3decl.json', makePack({ decisions: [underDeclared] }, { packId: 's3decl', minAppSchema: 2 })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    assert.match(await page.textContent('[data-testid="pack-preview"]'), /boardroom fields need the pack to declare minAppSchema 3/);
    await page.click('button:has-text("Cancel")');
  },

  async 'schema 3: the bundled scenarios-02 pack loads 33 draft cases that all validate'({ page, url }) {
    await open(page, url);
    const r = await S(page, () => {
      const env = (window.CloudBoardroom.S.bundledPacks || []).find((x) => x.packId === 'scenarios-02');
      const v = env ? validatePack(env) : { ok: false, errors: ['missing'] };
      return { ok: v.ok, errors: v.errors.slice(0, 3), n: env ? env.content.decisions.length : 0, minS: env && env.minAppSchema,
        drafts: env ? env.content.decisions.every((d) => d.reviewStatus === 'draft' && !d.reviewedBy) : false,
        inLibrary: window.CloudBoardroom.S.lib.decisions.filter((d) => d._src && d._src.packId === 'scenarios-02').length };
    });
    assert.ok(r.ok, 'scenarios-02 validates: ' + r.errors.join(' | '));
    assert.strictEqual(r.n, 33); assert.strictEqual(r.minS, 3); assert.ok(r.drafts, 'every bundled case is an unreviewed draft');
    assert.strictEqual(r.inLibrary, 33, 'all 33 merge into the case library');
  },

  async 'schema 3: the bundled scenarios-03 pack loads 50 draft cases that all validate'({ page, url }) {
    await open(page, url);
    const r = await S(page, () => {
      const env = (window.CloudBoardroom.S.bundledPacks || []).find((x) => x.packId === 'scenarios-03');
      const v = env ? validatePack(env) : { ok: false, errors: ['missing'] };
      return { ok: v.ok, errors: v.errors.slice(0, 3), n: env ? env.content.decisions.length : 0,
        drafts: env ? env.content.decisions.every((d) => d.reviewStatus === 'draft' && !d.reviewedBy) : false,
        inLibrary: window.CloudBoardroom.S.lib.decisions.filter((d) => d._src && d._src.packId === 'scenarios-03').length };
    });
    assert.ok(r.ok, 'scenarios-03 validates: ' + r.errors.join(' | '));
    assert.strictEqual(r.n, 50); assert.ok(r.drafts, 'every case is an unreviewed draft'); assert.strictEqual(r.inLibrary, 50);
  },

  async 'scenario packs: the model answer is the top-scoring option and the top two sit 5-10 points apart'({ page, url }) {
    await open(page, url);
    const bad = await S(page, () => {
      const W = (o, cr) => cr.reduce((s, c) => s + c.weight * o.scores[c.id], 0) / 5;
      const out = [];
      for (const env of window.CloudBoardroom.S.bundledPacks || []) {
        for (const d of env.content.decisions) {
          if (!d.boardroom || !d.options.every((o) => o.scores)) continue;
          const ranked = d.options.map((o) => [o.id, W(o, d.criteria)]).sort((a, b) => b[1] - a[1]);
          const gap = ranked[0][1] - ranked[1][1];
          if (ranked[0][0] !== d.boardroom.modelAnswer) out.push(env.packId + '/' + d.id + ': model answer ' + d.boardroom.modelAnswer + ' is not the top scorer ' + ranked[0][0]);
          if (gap < 5 || gap > 10) out.push(env.packId + '/' + d.id + ': top-two gap ' + gap + ' is outside 5-10');
        }
      }
      return out;
    });
    assert.deepStrictEqual(bad, [], 'a case that is not a close call is a quiz, not a decision');
  },

  async 'scenario packs: every provider mechanic cites that provider\'s own documentation'({ page, url }) {
    await open(page, url);
    const bad = await S(page, () => {
      const HOSTS = { aws: /^https:\/\/(docs\.)?aws\.amazon\.com\//, gcp: /^https:\/\/(docs\.)?cloud\.google\.com\//, azure: /^https:\/\/learn\.microsoft\.com\//, alibaba: /^https:\/\/(www\.alibabacloud\.com|help\.aliyun\.com)\// };
      const out = [];
      const all = (window.CloudBoardroom.S.bundledPacks || []).flatMap((e) => e.content.decisions).concat(window.CloudBoardroom.S.lib.decisions.filter((d) => !d._src || d._src.packId === 'core'));
      for (const d of all) for (const [p, x] of Object.entries((d.boardroom && d.boardroom.dialects) || {})) for (const m of x.mechanics || []) {
        if (HOSTS[p] && !HOSTS[p].test(m.source) && !/microsoft\.com\/licensing|cac\.gov\.cn|rfc-editor\.org|sre\.google/.test(m.source)) out.push(d.id + '/' + p + ': ' + m.source);
      }
      return out;
    });
    assert.deepStrictEqual(bad, [], 'a provider fact must link to that provider\'s documentation (cross-vendor licence, regulator, RFC and Google SRE pages excepted)');
  },

  async 'escaping: hostile text in every content and user field never becomes live HTML'({ page, url }) {
    const PWN = 'Z"\'><b data-pwn="1">pwn</b><i data-pwn x="';
    await page.route('https://ai.test.invalid/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: 'AI says ' + PWN } }] }) }));
    await open(page, url);
    // Poison every free-text field in the content library.
    await page.evaluate((P) => {
      const KEYS = new Set(['title', 'context', 'name', 'summary', 'statement', 'owner', 'modelJustification', 'preMortem', 'prompt', 'exemplar', 'scenario', 'intent', 'code', 'note', 'label', 'whatGoodLooksLike', 'audience', 'csfName', 'stakeholder', 'budgetAuthority', 'fiscalTiming', 'suggestion', 'brownfieldFit', 'objectionType',
        'signal', 'whyItMatters', 'clue', 'reveals', 'howToFind', 'role', 'position', 'strongestArgument', 'whatWouldMoveThem', 'implication', 'probe', 'constraint', 'defensibleAnswer', 'trap', 'question', 'formula', 'breakEven', 'sensitivity', 'fact', 'ask', 'why', 'flipFact', 'resolvesPrediction', 'cloudSpecificHook', 'secondaryCloudNote', 'accountableRole', 'mitigationForLoser', 'timePressurePrompt', 'aiWorkloadNote']);
      const LISTS = new Set(['followUps', 'constraints', 'pitfalls', 'incentives', 'leverage', 'compromiseExamples', 'modelAnswer', 'tags', 'services', 'winsWhen', 'escapeHatches', 'consultedRoles', 'evidenceAvailable', 'evidenceMissing', 'whoLoses']);
      const walk = (o) => { if (Array.isArray(o)) return o.forEach(walk); if (!o || typeof o !== 'object') return;
        for (const k of Object.keys(o)) { const v = o[k];
          if (typeof v === 'string' && KEYS.has(k)) o[k] = v + P;
          else if (Array.isArray(v) && LISTS.has(k) && v.every((x) => typeof x === 'string')) o[k] = v.map((x) => x + P);
          else walk(v); } };
      walk(window.CloudBoardroom.S.lib);
    }, PWN);
    const check = async (where) => { const n = await page.locator('[data-pwn]').count(); assert.strictEqual(n, 0, 'unescaped HTML rendered on ' + where); };
    // Your own data, through the real UI.
    await go(page, '#/settings');
    await page.selectOption('#ai-provider', 'openai'); await page.fill('#ai-base', 'https://ai.test.invalid/v1'); await page.fill('#ai-model', 'm'); await page.fill('#ai-key', 'k');
    const id = await createDecision(page, { title: 'T' + PWN, context: 'C' + PWN + ' constraint: must hold because contracts require it.', rationale: 'R' + PWN, assumption: 'A' + PWN, triggerDate: '2099-01-01' });
    await page.fill('#oc-what-' + id, 'W' + PWN); await page.fill('#oc-diff-' + id, 'D' + PWN); await page.click('button:has-text("Log outcome")');
    await page.click('button:has-text("Ask AI reviewer")'); await page.waitForSelector('[data-testid="ai-preview"]'); await check('AI send preview'); await page.click('[data-action="aiPreviewSend"]'); await page.waitForSelector('[data-testid="ai-box"]');
    await page.click('button:has-text("Add to Portfolio")');
    await check('decision');
    const L = await S(page, () => { const l = window.CloudBoardroom.S.lib; return { c: l.decisions.map((x) => x.id), a: l.architectures.map((x) => x.id), m: l.artifacts.map((x) => x.id) }; });
    for (const h of ['#/command', '#/studio', '#/log', '#/cases', '#/archs', '#/comms', '#/controls', '#/controls?tab=library', '#/controls?tab=designer', '#/portfolio', '#/settings', '#/arb', '#/review', '#/value', '#/ledger', '#/benchmarks']) { await go(page, h); await check(h); }
    await go(page, '#/review'); await page.fill('#rv-name', 'N' + PWN); await page.locator('[data-testid="review-item"] summary').first().click();
    await page.locator('button:has-text("Sign off as reviewed")').first().click(); await page.fill('#rv-note', 'V' + PWN); await page.check('#rv-ack');
    await page.click('[data-action="signConfirm"]'); await check('content review sign-off');
    for (const c of L.c) { await go(page, '#/case?id=' + c); await page.locator('summary').last().click(); await check('case ' + c); }
    for (const a of L.a) { await go(page, '#/arch?id=' + a); await page.fill('#arch-s-1', 'S' + PWN); const rv = page.locator('button:has-text("Compare with the model answer")'); while (await rv.count()) await rv.first().click(); await check('arch ' + a); }
    for (const m of L.m) { await go(page, '#/comm?id=' + m); await page.fill('#comm-text', 'M' + PWN); await page.click('button:has-text("Score it")'); await page.click('button:has-text("Show the exemplar")'); await check('comm ' + m); }
    await go(page, '#/controls?tab=library'); await page.locator('button:has-text("Adapt in Guardrail Designer")').first().click(); await page.waitForSelector('[data-testid="guard-design"]');
    await page.locator('[data-input="guardField"][data-field="name"]').first().fill('G' + PWN); await go(page, '#/command'); await go(page, '#/controls?tab=designer'); await check('guardrail designer');
    await go(page, '#/arb?subject=decision:' + id); await page.click('button:has-text("Convene the panel")'); await page.waitForSelector('[data-testid="arb-verdict"]');
    for (let i = 0; i < 4; i++) await page.fill('#arb-r-' + i, 'P' + PWN);
    await page.click('button:has-text("Re-score")'); await check('arb session');
    await go(page, '#/wargame'); await page.fill('#wg-title', 'W' + PWN); await page.fill('#wg-proposal', 'Move the ledger to managed Postgres with customer data encrypted, costing about 40k a year, live in Q3. ' + PWN);
    await page.click('button:has-text("Draw the objections")'); await page.waitForSelector('[data-testid="wg-readiness"]'); await page.fill('#wg-a-0', 'A' + PWN); await go(page, '#/wargame'); await check('war-game list');
    await page.locator('[data-testid="wg-list"] a').first().click(); await page.waitForSelector('[data-testid="wg-readiness"]'); await check('war-game brief');
    await go(page, '#/portfolio'); await page.fill('#pf-terms', 'Q' + PWN); await go(page, '#/command'); await go(page, '#/portfolio'); await check('portfolio');
    await go(page, '#/value'); await page.click('button:has-text("New period")'); await page.waitForSelector('#vp-label');
    await page.fill('#vp-label', 'L' + PWN); await page.fill('#vs-friction-leadTimeFirstDeploy', 'S' + PWN); await page.fill('#vn-easier', 'E' + PWN); await page.fill('#vn-headline', 'H' + PWN);
    await page.fill('#vm-friction-leadTimeFirstDeploy', '3'); await go(page, '#/value'); await check('platform value list'); await page.locator('[data-testid="value-card"] a').first().click(); await page.waitForSelector('#vp-label'); await check('platform value period');
    await go(page, '#/case?id=' + L.c[0]); await page.click('button:has-text("Decide under time pressure")');
    await page.locator('input[name="timed-opt"]').first().check(); await page.fill('#timed-assumptions', 'X' + PWN); await page.fill('#timed-check', 'K' + PWN); await page.click('#timed-submit'); await check('time-pressure probes');
  },

    async 'integrity: one canonical/sha256 shared by app, build and tests; matches Node crypto'({ page, url, root }) {
    for (const f of ['build.js', 'tests/specs.js', 'src/core/util.js']) assert.doesNotMatch(fs.readFileSync(path.join(root, f), 'utf8'), /function canonical\(/, f + ' must not define its own canonical()');
    const vectors = ['', 'abc', 'é ✓ 🚀 中文', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(1000), canonical({ b: [1, { d: null, c: 'é' }], a: true })];
    for (const v of vectors) assert.strictEqual(appSha256(v), crypto.createHash('sha256').update(v, 'utf8').digest('hex'), 'sha256 mismatch for length ' + v.length);
    assert.strictEqual(canonical({ b: 1, a: { d: 2, c: [3, { f: 4, e: 5 }] } }), '{"a":{"c":[3,{"e":5,"f":4}],"d":2},"b":1}');
    const pack = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'packs', 'core-pack.json'), 'utf8'));
    await open(page, url);
    const inApp = await page.evaluate((c) => window.CloudBoardroom.packChecksum(c), pack.content);
    assert.strictEqual(inApp, pack.checksum.value, 'browser checksum must equal build checksum');
    assert.strictEqual(crypto.createHash('sha256').update(canonical(pack.content), 'utf8').digest('hex'), pack.checksum.value);
  },

  async 'review: sign-off is named, gated, shown, filterable and exports a pack that imports as reviewed'({ page, url, context }) {
    await open(page, url, '#/case?id=str-multicloud-default');
    assert.match(await page.textContent('[data-testid="signoff"]'), /draft/);
    assert.match(await page.textContent('[data-testid="signoff"]'), /4 provider facts to check first/);
    assert.strictEqual(await page.locator('button:has-text("Sign off as reviewed")').count(), 0, 'no sign-off while facts are unchecked');
    assert.strictEqual(await checkFacts(page, 'str-multicloud-default', 'Pat Reviewer'), 4);
    await page.fill('#rv-name', ''); await page.press('#rv-name', 'Tab'); // the sign-off form asks for the name again
    await go(page, '#/case?id=str-multicloud-default');
    await page.click('button:has-text("Sign off as reviewed")');
    await page.click('[data-action="signConfirm"]');
    assert.match(await page.textContent('.flash.error'), /enter your reviewer name, confirm you have read the item in full/);
    await page.fill('#rv-name-inline', 'Pat Reviewer');
    await page.fill('#rv-note', 'Checked the exit-plan reasoning and the regulatory framing.');
    await page.check('#rv-ack');
    await page.click('[data-action="signConfirm"]');
    assert.match(await page.textContent('[data-testid="signoff"]'), /signed off by Pat Reviewer · \d{4}-\d{2}-\d{2} · not yet published/);
    await go(page, '#/cases'); await page.check('#cf-v');
    assert.match(await page.textContent('[data-testid="case-count"]'), /^1 case/);
    await go(page, '#/review');
    assert.match(await page.textContent('[data-testid="review-counts"]'), /1 signed off/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export 1 sign-off and 4 fact checks")')]);
    const pack = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.strictEqual(appSha256(canonical(pack.content)), pack.checksum.value);
    const it = pack.content.decisions[0];
    const dates = Object.values(it.boardroom.dialects).flatMap((d) => (d.mechanics || []).map((m) => m.verifiedAt));
    assert.strictEqual(dates.length, 4); assert.ok(dates.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)), 'every checked fact is dated in the export');
    assert.deepStrictEqual([it.id, it.reviewStatus, it.reviewedBy, it.reviewNote], ['str-multicloud-default', 'reviewed', 'Pat Reviewer', 'Checked the exit-plan reasoning and the regulatory framing.']);
    assert.strictEqual(it.reviewedHash, reviewHash(it), 'fingerprint covers the content, not the review fields');
    // Another device: import the review pack, the case shows as reviewed by the named person.
    const p2 = await context.browser().newContext().then((c) => c.newPage());
    await open(p2, url, '#/settings');
    await p2.setInputFiles('#pack-file', tmpFile('reviews.json', pack));
    await p2.waitForSelector('[data-testid="pack-preview"]');
    assert.match(await p2.textContent('[data-testid="pack-preview"]'), /Changed \(1\)/);
    await p2.click('button:has-text("Merge into library")'); await p2.waitForSelector('.flash:has-text("Checksum verified")');
    await go(p2, '#/case?id=str-multicloud-default');
    assert.match(await p2.textContent('[data-testid="signoff"]'), /reviewed by Pat Reviewer/);
    assert.strictEqual(await p2.locator('button:has-text("Sign off as reviewed")').count(), 0);
    await p2.context().close();
  },

  async 'review: changed content makes a sign-off stale; reviewed needs a name, date and fingerprint'({ page, url }) {
    await open(page, url);
    await checkFacts(page, 'str-dc-exit-pace'); await go(page, '#/case?id=str-dc-exit-pace');
    await page.click('button:has-text("Sign off as reviewed")');
    await page.check('#rv-ack'); await page.click('[data-action="signConfirm"]');
    const core = await S(page, () => { const d = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.decisions.find((x) => x.id === 'str-dc-exit-pace'))); delete d._src; return d; });
    const changed = Object.assign({}, core, { preMortem: core.preMortem + ' Revised after a second lease review.' });
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('chg.json', makePack({ decisions: [changed] }, { packId: 'content-update', publishedAt: '2027-03-01' })));
    await page.waitForSelector('[data-testid="pack-preview"]'); await page.click('button:has-text("Merge into library")'); await page.waitForSelector('.flash:has-text("Checksum verified")');
    await go(page, '#/case?id=str-dc-exit-pace');
    assert.match(await page.textContent('[data-testid="signoff"]'), /your sign-off is stale: content changed/);
    assert.match(await page.textContent('[data-testid="signoff"]'), /Review again and sign off/);
    await go(page, '#/cases'); await page.check('#cf-v');
    assert.match(await page.textContent('[data-testid="case-count"]'), /^0 cases/);
    // A pack claiming "reviewed" with a fingerprint for different content shows as a stale review, not reviewed.
    const other = await S(page, () => { const d = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.decisions.find((x) => x.id === 'str-genai-platform'))); delete d._src; return d; });
    const fake = Object.assign({}, other, { reviewStatus: 'reviewed', reviewedBy: 'Someone', reviewedAt: '2027-03-02', reviewedHash: reviewHash(Object.assign({}, other, { title: 'something else' })) });
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('fake.json', makePack({ decisions: [fake] }, { packId: 'fake-review', publishedAt: '2027-03-02' })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    assert.match(await page.textContent('[data-testid="pack-preview"]'), /content changed after it was reviewed/);
    await page.click('button:has-text("Merge into library")'); await page.waitForSelector('.flash:has-text("Checksum verified")');
    await go(page, '#/case?id=str-genai-platform');
    assert.match(await page.textContent('[data-testid="signoff"]'), /review stale: content changed after Someone signed/);
    const anon = Object.assign({}, other, { id: 'tst-anon', reviewStatus: 'reviewed' });
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('anon.json', makePack({ decisions: [anon] }, { packId: 'anon-review' })));
    await page.waitForSelector('[data-testid="pack-preview"]');
    const t = await page.textContent('[data-testid="pack-preview"]');
    assert.match(t, /reviewed items need reviewedBy/); assert.match(t, /reviewed items need reviewedHash/);
  },

  async 'apply-reviews tool: writes matching sign-offs into the content, refuses stale ones'({ root }) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-rv-'));
    fs.cpSync(path.join(root, 'src'), tmp, { recursive: true });
    const file = path.join(tmp, 'content', 'decisions-strategy.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const [a, b] = data.decisions;
    const dated = JSON.parse(JSON.stringify(a));
    for (const d of Object.values(dated.boardroom.dialects)) for (const m of d.mechanics || []) m.verifiedAt = '2027-01-09';
    const ok = Object.assign({}, dated, { reviewStatus: 'reviewed', reviewedBy: 'Pat Reviewer', reviewedAt: '2027-01-10', reviewNote: 'Fine.', reviewedHash: reviewHash(a) });
    const staleRv = Object.assign({}, b, { reviewStatus: 'reviewed', reviewedBy: 'Pat Reviewer', reviewedAt: '2027-01-10', reviewedHash: reviewHash(Object.assign({}, b, { title: 'older wording' })) });
    const pack = makePack({ decisions: [ok, staleRv] }, { packId: 'core-reviews' });
    const run = (extra) => spawnSync(process.execPath, [path.join(root, 'tools', 'apply-reviews.js'), tmpFile('rv.json', pack), '--src', tmp].concat(extra || []), { encoding: 'utf8' });
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
    assert.match(r.stdout, /Applied 1 review/); assert.match(r.stdout, /Skipped 1 stale sign-off/);
    const after = JSON.parse(fs.readFileSync(file, 'utf8')).decisions;
    assert.deepStrictEqual([after[0].reviewStatus, after[0].reviewedBy, after[0].reviewedHash], ['reviewed', 'Pat Reviewer', reviewHash(a)]);
    assert.match(r.stdout, /Applied 4 provider-fact check/);
    assert.ok(Object.values(after[0].boardroom.dialects).every((d) => (d.mechanics || []).every((m) => m.verifiedAt === '2027-01-09')));
    assert.strictEqual(after[1].reviewStatus, 'draft');
    assert.strictEqual(spawnSync(process.execPath, [path.join(root, 'build.js'), '--src', tmp, '--check'], { encoding: 'utf8' }).status, 0);
    const tampered = JSON.parse(JSON.stringify(pack)); tampered.content.decisions[0].reviewedBy = 'Mallory';
    const t = spawnSync(process.execPath, [path.join(root, 'tools', 'apply-reviews.js'), tmpFile('t.json', tampered), '--src', tmp], { encoding: 'utf8' });
    assert.strictEqual(t.status, 1); assert.match(t.stderr, /checksum mismatch/);
  },

  async 'provider facts: listed with sources, checked by name, undoable, lapse on rewording, dates never stale a sign-off'({ page, url }) {
    await open(page, url, '#/review');
    await page.selectOption('#rf-col', 'facts');
    const counts = await page.textContent('[data-testid="fact-counts"]');
    const total = await S(page, () => window.CloudBoardroom.S.lib.decisions.reduce((n, d) => n + Object.values((d.boardroom || {}).dialects || {}).reduce((k, x) => k + (x.mechanics || []).length, 0), 0));
    assert.ok(total > 150, 'all bundled and core facts are listed: ' + total);
    assert.match(counts, new RegExp('^' + total + ' provider facts · ' + total + ' not checked'));
    const src = await page.locator('[data-testid="fact-source"]').first().getAttribute('href');
    assert.match(src, /^https:\/\//);
    // Checking needs a name.
    await page.locator('[data-action="factCheck"]').first().click();
    assert.match(await page.textContent('.flash.error'), /Enter your reviewer name/);
    assert.strictEqual(await checkFacts(page, 'str-genai-platform', 'Sam Checker'), 4);
    assert.match(await page.textContent('[data-testid="fact-item"]'), /checked by Sam Checker · \d{4}-\d{2}-\d{2} · not yet published/);
    await page.locator('[data-action="factUncheck"]').first().click();
    assert.strictEqual(await page.locator('[data-action="factCheck"]').count(), 1, 'undo puts one fact back');
    await page.locator('[data-action="factCheck"]').first().click();
    await go(page, '#/case?id=str-genai-platform');
    await page.click('button:has-text("Sign off as reviewed")'); await page.check('#rv-ack'); await page.click('[data-action="signConfirm"]');
    assert.match(await page.textContent('[data-testid="signoff"]'), /signed off by Sam Checker/);
    // A content update that dates the facts leaves the sign-off valid; one that rewords a fact makes that check lapse.
    const cur = await S(page, () => { const d = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.decisions.find((x) => x.id === 'str-genai-platform'))); delete d._src; return d; });
    const dated = JSON.parse(JSON.stringify(cur));
    for (const d of Object.values(dated.boardroom.dialects)) for (const m of d.mechanics || []) m.verifiedAt = '2027-02-01';
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('dated.json', makePack({ decisions: [dated] }, { packId: 'dated' })));
    await page.waitForSelector('[data-testid="pack-preview"]'); await page.click('button:has-text("Merge into library")'); await page.waitForSelector('.flash:has-text("Checksum verified")');
    await go(page, '#/case?id=str-genai-platform');
    assert.match(await page.textContent('[data-testid="signoff"]'), /signed off by Sam Checker/, 'dating facts does not make a sign-off stale');
    const reworded = JSON.parse(JSON.stringify(cur));
    const firstP = Object.keys(reworded.boardroom.dialects).find((p) => (reworded.boardroom.dialects[p].mechanics || []).length);
    reworded.boardroom.dialects[firstP].mechanics[0].statement += ' (reworded)';
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('rw.json', makePack({ decisions: [reworded] }, { packId: 'reworded', publishedAt: '2027-02-02' })));
    await page.waitForSelector('[data-testid="pack-preview"]'); await page.click('button:has-text("Merge into library")'); await page.waitForSelector('.flash:has-text("Checksum verified")');
    await go(page, '#/review'); await page.selectOption('#rf-col', 'facts'); await page.selectOption('#rf-fstate', 'unchecked');
    assert.strictEqual(await page.locator('[data-testid="fact-item"]:has-text("(reworded)")').count(), 1, 'a reworded fact needs checking again');
  },

  async 'apply-reviews tool: dates facts and signs off cases in a bundled pack, keeping its layout and checksum'({ root }) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-rvb-'));
    fs.cpSync(path.join(root, 'src'), tmp, { recursive: true });
    const file = path.join(tmp, 'packs', 'scenarios-03.json');
    const before = fs.readFileSync(file, 'utf8');
    const env = JSON.parse(before);
    const withFacts = env.content.decisions.filter((d) => Object.values((d.boardroom || {}).dialects || {}).some((x) => (x.mechanics || []).length));
    const [a, b] = withFacts;
    const date = (d, day) => { const o = JSON.parse(JSON.stringify(d)); for (const x of Object.values(o.boardroom.dialects)) for (const m of x.mechanics || []) m.verifiedAt = day; return o; };
    const okA = Object.assign(date(a, '2027-01-09'), { reviewStatus: 'reviewed', reviewedBy: 'Pat Reviewer', reviewedAt: '2027-01-10', reviewedHash: reviewHash(a) });
    // b: one fact reworded since it was checked, and a sign-off without its facts checked.
    const bChanged = date(b, '2027-01-09');
    const pb = Object.keys(bChanged.boardroom.dialects).find((p) => (bChanged.boardroom.dialects[p].mechanics || []).length);
    bChanged.boardroom.dialects[pb].mechanics[0].statement = 'Older wording of this fact.';
    const noFacts = Object.assign(JSON.parse(JSON.stringify(withFacts[2])), { reviewStatus: 'reviewed', reviewedBy: 'Pat Reviewer', reviewedAt: '2027-01-10', reviewedHash: reviewHash(withFacts[2]) });
    const pack = makePack({ decisions: [okA, bChanged, noFacts] }, { packId: 'core-reviews' });
    const r = spawnSync(process.execPath, [path.join(root, 'tools', 'apply-reviews.js'), tmpFile('rv.json', pack), '--src', tmp], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    assert.match(r.stdout, /Applied 1 review/);
    assert.match(r.stdout, /fact changed after it was checked/);
    assert.match(r.stdout, /provider fact\(s\) not checked yet/);
    assert.doesNotMatch(r.stdout, /rewrote/, 'patched in place, not reformatted');
    const after = fs.readFileSync(file, 'utf8');
    const envAfter = JSON.parse(after);
    assert.strictEqual(envAfter.packVersion, '1.0.1');
    assert.strictEqual(sha256(canonical(envAfter.content)), envAfter.checksum.value);
    const oldLines = new Set(before.split('\n'));
    const changedLines = after.split('\n').filter((l) => !oldLines.has(l)).length;
    assert.ok(Math.abs(after.split('\n').length - before.split('\n').length) <= 5 && changedLines < 40, 'small, in-place diff: ' + changedLines + ' lines');
    const A = envAfter.content.decisions.find((d) => d.id === a.id), B = envAfter.content.decisions.find((d) => d.id === b.id);
    assert.deepStrictEqual([A.reviewStatus, A.reviewedBy, A.reviewedHash], ['reviewed', 'Pat Reviewer', reviewHash(a)]);
    assert.ok(Object.values(A.boardroom.dialects).every((x) => (x.mechanics || []).every((m) => m.verifiedAt === '2027-01-09')));
    const bDates = Object.values(B.boardroom.dialects).flatMap((x) => (x.mechanics || []).map((m) => m.verifiedAt));
    assert.ok(bDates.includes(null) && bDates.filter(Boolean).length === bDates.length - 1, 'only the reworded fact stays undated');
    assert.strictEqual(envAfter.content.decisions.find((d) => d.id === withFacts[2].id).reviewStatus, 'draft');
    assert.strictEqual(spawnSync(process.execPath, [path.join(root, 'build.js'), '--src', tmp, '--check'], { encoding: 'utf8' }).status, 0);
  },

  async 'platform value: unknown stays unknown, change needs real baselines, honest checks, footnoted export'({ page, url }) {
    await open(page, url);
    await createDecision(page, { triggerDate: '2099-01-01' });
    const setPeriod = async (label, start, end) => {
      await go(page, '#/value'); await page.click('button:has-text("New period")'); await page.waitForSelector('#vp-label');
      await page.fill('#vp-label', label); await page.fill('#vp-start', start); await page.fill('#vp-end', end);
    };
    const metric = async (g, m, value, basis, source) => {
      await page.fill('#vm-' + g + '-' + m, String(value));
      if (basis) await page.selectOption('#vb-' + g + '-' + m, basis);
      if (source) await page.fill('#vs-' + g + '-' + m, source);
    };
    await setPeriod('2026-Q1', '2026-01-01', '2026-03-31');
    await metric('friction', 'leadTimeFirstDeploy', 20, 'measured', 'pipeline analytics');
    await metric('friction', 'handoffsPerChange', 6, 'estimate', 'team guess');
    await metric('friction', 'goldenPathAdoption', 50, 'measured', 'service catalogue');
    assert.match(await page.textContent('[data-testid="change-leadTimeFirstDeploy"]'), /first period/);
    assert.match(await page.textContent('[data-testid="change-accessWaitHours"]'), /unknown/);
    assert.match(await page.textContent('[data-testid="value-checks"]'), /What got harder, or friction we added" is empty: a report that admits no friction will not be trusted/);
    await setPeriod('2026-Q2', '2026-04-01', '2026-06-30');
    await metric('friction', 'leadTimeFirstDeploy', 12, 'measured', 'pipeline analytics');
    await metric('friction', 'handoffsPerChange', 3, 'estimate', 'team guess');
    await metric('friction', 'goldenPathAdoption', 40, 'measured', 'service catalogue');
    await metric('governance', 'violationsBlocked', 40, 'measured', '');
    await metric('friction', 'accessWaitHours', 5, '', '');
    assert.match(await page.textContent('[data-testid="change-leadTimeFirstDeploy"]'), /-8 days vs 2026-Q1/);
    assert.strictEqual(await page.locator('[data-testid="change-leadTimeFirstDeploy"] .pill.ok').count(), 1, 'lower lead time is good');
    assert.match(await page.textContent('[data-testid="change-handoffsPerChange"]'), /estimate[\s\S]*no comparable baseline/);
    assert.strictEqual(await page.locator('[data-testid="change-goldenPathAdoption"] .pill.danger').count(), 1, 'lower adoption is worse');
    assert.match(await page.textContent('[data-testid="change-compliantByDefault"]'), /unknown/);
    let checks = await page.textContent('[data-testid="value-checks"]');
    assert.match(checks, /Say whether these were measured, sampled or estimated: Wait for an environment or access/);
    assert.match(checks, /Name the source for: Violations stopped by preventive defaults/);
    assert.match(checks, /Got worse but not explained in "What got harder": New services on the golden path/);
    // Fix the data, write the narrative.
    await page.selectOption('#vb-friction-accessWaitHours', 'sampled'); await page.fill('#vs-friction-accessWaitHours', 'access ticket sample of 40');
    await page.fill('#vs-governance-violationsBlocked', 'policy engine deny log');
    const N = { headline: 'Golden paths cut new-service lead time from 20 to 12 days', easier: 'New services reach production in 12 days instead of 20 because environments and pipelines are self-service now.', harder: 'Golden-path adoption fell from 50 to 40 percent because two teams on an unsupported runtime opted out; they wait longer for reviews.', prevented: 'Preventive defaults stopped 40 violations, mostly public storage and unencrypted volumes, per the policy engine deny log for the quarter.', cost: 'Four platform engineers for the quarter and twelve approved exceptions, two of them still open.', next: 'Support the second runtime by August (owner: platform lead); publish adoption monthly (owner: product manager).', limits: 'Hand-offs per change is a team estimate; compliance-at-creation is unknown. Contact ops-lead@realcorp.example.net for the raw logs.' };
    for (const [k, v] of Object.entries(N)) await page.fill('#vn-' + k, v);
    await page.click('button:has-text("Re-check")');
    checks = await page.textContent('[data-testid="value-checks"]');
    assert.doesNotMatch(checks, /Got worse but not explained|admits no friction|Name the source|Say whether/);
    assert.match(checks, /are estimates; they are labelled as such and never used to compute change/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export one-pager")')]);
    const md = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(md, /# Platform value — 2026-Q2/);
    assert.match(md, /\| New service to first production deploy \| 12 days \| -8 days vs 2026-Q1 \| pipeline analytics \|/);
    assert.match(md, /\| Tickets or hand-offs per routine change \| 3 count \(estimate\) \| no comparable baseline \|/);
    assert.match(md, /Unknown \(not measured, not estimated\): [^\n]*Resources compliant at creation/);
    assert.match(md, /\[EMAIL\]/); assert.doesNotMatch(md, /realcorp/);
    await page.click('button:has-text("Add to Portfolio")');
    await go(page, '#/portfolio'); assert.match(await page.textContent('[data-testid="portfolio-table"]'), /Platform value: 2026-Q2/);
    // A current-quarter period counts the call recorded today; an uptime-only story is flagged.
    await go(page, '#/value'); await page.click('button:has-text("New period")'); await page.waitForSelector('#vp-label');
    assert.match(await page.textContent('[data-testid="record-facts"]'), /Calls recorded1/);
    await page.fill('#vn-headline', 'Uptime was 99.99% and deployment frequency doubled this quarter.');
    await page.click('button:has-text("Re-check")');
    assert.match(await page.textContent('[data-testid="value-checks"]'), /reads as an uptime and deploy-count report/);
  },

    async 'addendum: fields validate, partial use is an error, stuffing is queued for human review'({ page, url }) {
    await open(page, url);
    const base = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'sample-pack.json'), 'utf8')).content;
    const goodCase = Object.assign({}, base.decisions[0], { id: 'tst-addendum-case' });
    const goodCard = Object.assign({}, base.objections[0], { id: 'obj-tst-addendum' });
    const preview = async (content, packId) => {
      await go(page, '#/settings');
      if (await page.locator('button:has-text("Cancel")').count()) await page.click('button:has-text("Cancel")');
      await page.setInputFiles('#pack-file', tmpFile(packId + '.json', makePack(content, { packId })));
      await page.waitForSelector('[data-testid="pack-preview"]');
      return page.textContent('[data-testid="pack-preview"]');
    };
    let t = await preview({ decisions: [goodCase], objections: [goodCard] }, 'addendum-ok');
    assert.ok(!(await page.isDisabled('button:has-text("Merge into library")')), 'the sample pack with every Addendum field is valid: ' + t.slice(0, 300));
    const partial = Object.assign({}, goodCase, { id: 'tst-partial' }); delete partial.whoLoses;
    const badOpt = JSON.parse(JSON.stringify(goodCase)); badOpt.id = 'tst-badopt'; badOpt.options[0].reversibilityClass = 'sideways';
    const deferNoWindow = JSON.parse(JSON.stringify(goodCase)); deferNoWindow.id = 'tst-defer'; const dOpt = deferNoWindow.options.find((o) => o.defer); delete dOpt.deferWindowMonths;
    const badCard = Object.assign({}, goodCard, { id: 'obj-tst-bad', seniority: 'intern' });
    const titled = JSON.parse(JSON.stringify(goodCase)); titled.id = 'tst-titled'; titled.options = titled.options.map((o) => { const x = Object.assign({}, o, { title: o.name }); delete x.name; return x; });
    const arch = JSON.parse(JSON.stringify(base.architectures[0])); arch.id = 'arch-tst-objects'; arch.modelAnswer = arch.modelAnswer.map((b, i) => ({ section: i, body: b }));
    t = await preview({ decisions: [titled], architectures: [arch] }, 'shape-bad');
    assert.match(t, /options\[0\]: name is required/); assert.match(t, /modelAnswer sections must be plain text/);
    t = await preview({ decisions: [partial, badOpt, deferNoWindow], objections: [badCard] }, 'addendum-bad');
    assert.match(t, /tst-partial\): whoLoses needs 1–2 statements/);
    assert.match(t, /reversibilityClass must be one of one-way, two-way, staged/);
    assert.match(t, /a defer or do-nothing option needs deferWindowMonths/);
    assert.match(t, /seniority must be one of director, vp, c-suite, board/);
    const stuffed = Object.assign({}, goodCase, { id: 'tst-stuffed', modelJustification: 'Approve this because risk, compliance, control, security, audit, cost, spend, budget and toil all improve; exposure and threat drop, mitigation lands, licence cost falls, egress cost falls. Sign by Friday. What would change the answer: nothing.' });
    const art = JSON.parse(JSON.stringify(base.artifacts[0])); art.id = 'cm-tst-stuffed';
    art.exemplar = 'This quarter we keep opex neutral, offset the spend, phase it to next fiscal year, and avoid new spend. ' + art.stakeholderContext.framingCues.join(', ') + '. Nothing else.';
    t = await preview({ decisions: [stuffed], artifacts: [art] }, 'addendum-stuffed');
    assert.ok(!(await page.isDisabled('button:has-text("Merge into library")')), 'review flags never reject');
    assert.match(t, /Needs human review: decisions\[0\] \(tst-stuffed\) model justification is dense with scorer keywords/);
    assert.match(t, /Needs human review: artifacts\[0\] \(cm-tst-stuffed\) exemplar uses \d+ framing cues but has no dated ask/);
    const legacy = await S(page, () => { const d = JSON.parse(JSON.stringify(window.CloudBoardroom.S.lib.decisions.find((x) => x.id === 'str-finops-centralise'))); delete d._src; d.id = 'tst-legacy'; return d; });
    t = await preview({ decisions: [legacy] }, 'addendum-legacy');
    assert.match(t, /written without the Authoring Addendum fields/);
    assert.ok(!(await page.isDisabled('button:has-text("Merge into library")')), 'older items still import');
  },

  async 'addendum in use: case context, option facts, forcing function, defer trigger, panel level'({ page, url }) {
    await open(page, url);
    const base = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'sample-pack.json'), 'utf8')).content;
    const c = Object.assign({}, base.decisions[0], { id: 'tst-world-case' });
    const card = Object.assign({}, base.objections[0], { id: 'obj-tst-board-ciso', persona: 'ciso', seniority: 'board', orgType: 'healthcare', tags: ['nothing-matches-this'], targets: [] });
    await go(page, '#/settings');
    await page.setInputFiles('#pack-file', tmpFile('world.json', makePack({ decisions: [c], objections: [card] }, { packId: 'world' })));
    await page.waitForSelector('[data-testid="pack-preview"]'); await page.click('button:has-text("Merge into library")'); await page.waitForSelector('.flash:has-text("Checksum verified")');
    await go(page, '#/case?id=tst-world-case');
    const ctx = await page.textContent('[data-testid="case-context"]');
    assert.match(ctx, new RegExp(c.hyperscalerContext.cloudSpecificHook.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(ctx, /Accountable/); assert.match(ctx, /Who loses/); assert.match(ctx, /Evidence you lack/);
    assert.match(await page.textContent('[data-testid="case-options"]'), /one-way door|two-way door|staged/);
    await page.click('button:has-text("Decide under time pressure")');
    assert.match(await page.textContent('[data-testid="time-pressure"]'), new RegExp(c.timePressurePrompt.slice(0, 25).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await page.click('button:has-text("Abandon")');
    await go(page, '#/case?id=tst-world-case');
    await page.click('button:has-text("Work it in Decision Studio")'); await page.waitForSelector('#dec-title');
    assert.match(await page.textContent('[data-testid="from-case"]'), /Who loses/);
    const d0 = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0]);
    const deferOpt = d0.options.find((o) => o.deferTrigger);
    await page.selectOption('#dec-chosen', deferOpt.id);
    assert.match(await page.textContent('[data-testid="chosen-facts"]'), /Exit cost/);
    await page.click('button:has-text("Set the revisit date to the end of the window")');
    const dt = new Date(); dt.setMonth(dt.getMonth() + deferOpt.deferWindowMonths);
    assert.strictEqual(await page.inputValue('#trig-date'), isoDay(dt.getTime()));
    const id = d0.id;
    await go(page, '#/arb?subject=decision:' + id);
    await page.selectOption('#arb-sen', 'board'); await page.selectOption('#arb-org', 'healthcare');
    await page.click('button:has-text("Convene the panel")'); await page.waitForSelector('[data-testid="arb-verdict"]');
    const ciso = await S(page, () => window.CloudBoardroom.S.ws.arb.sessions[0].cards.find((x) => x.persona === 'ciso').cardId);
    assert.strictEqual(ciso, 'obj-tst-board-ciso', 'the chosen panel level picks the matching card');
    assert.match(await page.textContent('main'), /Board[\s\S]*Healthcare/);
  },

  async 'make-pack tool: extracts AI JSON, validates with the app validator, adds the checksum'({ root }) {
    const base = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'sample-pack.json'), 'utf8')).content;
    const draft = { decisions: [Object.assign({}, base.decisions[0], { id: 'str-tst-tool' })], objections: [Object.assign({}, base.objections[0], { id: 'obj-tst-tool' })] };
    const reply = 'Here is how I will satisfy the Addendum...\n\n```json\n' + JSON.stringify(draft, null, 2) + '\n```\n\nAssumptions: { none }';
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-mk-'));
    const inFile = path.join(dir, 'reply.txt'); fs.writeFileSync(inFile, reply);
    const out = path.join(dir, 'pack.json');
    const run = (file, extra) => spawnSync(process.execPath, [path.join(root, 'tools', 'make-pack.js'), file, '--id', 'scenarios-test', '--title', 'Test scenarios', '--out', out].concat(extra || []), { encoding: 'utf8' });
    const r = run(inFile);
    assert.strictEqual(r.status, 0, r.stderr + r.stdout);
    const pack = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.strictEqual(pack.minAppSchema, 2, 'no boardroom block, so the pack stays importable on schema-2 apps');
    assert.strictEqual(pack.checksum.value, appSha256(canonical(pack.content)));
    assert.deepStrictEqual(Object.keys(pack.content).sort(), ['decisions', 'objections']);
    // --normalise repairs common AI shape slips without changing wording.
    const slipped = JSON.parse(JSON.stringify(draft));
    slipped.decisions[0].options.forEach((o) => { o.title = o.name; delete o.name; });
    slipped.decisions[0].criteria.forEach((k) => { k.label = k.name; delete k.name; });
    slipped.decisions[0].rubricNotes.aiWorkload = 'No AI workload in this case; billing is batch.';
    slipped.decisions[0].hyperscalerContext.secondaryCloud = 'GCP, analytics only';
    const arch = JSON.parse(JSON.stringify(base.architectures[0])); arch.id = 'arch-tst-slips';
    arch.hardConstraints = arch.constraints.map((x, i) => ({ id: 'hc-' + i, statement: x })); delete arch.constraints;
    arch.modelAnswer = arch.modelAnswer.map((body, i) => ({ section: i, heading: 'h', body })).reverse();
    slipped.architectures = [arch];
    const slipFile = path.join(dir, 'slipped.json'); fs.writeFileSync(slipFile, JSON.stringify(slipped));
    assert.strictEqual(run(slipFile).status, 1, 'without --normalise the slips are rejected');
    const n = run(slipFile, ['--normalise']);
    assert.strictEqual(n.status, 0, n.stderr + n.stdout);
    assert.match(n.stdout, /option title -> name/); assert.match(n.stdout, /modelAnswer objects -> 7 strings/);
    const np = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.strictEqual(np.content.decisions[0].options[0].name, draft.decisions[0].options[0].name);
    assert.deepStrictEqual(np.content.architectures[0].modelAnswer, base.architectures[0].modelAnswer, 'sections restored in order, words unchanged');
    assert.strictEqual(np.content.decisions[0].rubricNotes.aiWorkload, false);
    assert.strictEqual(np.content.decisions[0].hyperscalerContext.secondaryCloud, 'gcp');
    assert.strictEqual(np.content.decisions[0].hyperscalerContext.secondaryCloudNote, 'GCP, analytics only');
    fs.unlinkSync(out);
    const bad = JSON.parse(JSON.stringify(draft)); bad.decisions[0].reviewStatus = 'reviewed'; bad.decisions[0].reviewedBy = 'An AI'; bad.decisions[0].criteria[0].weight += 5;
    const badFile = path.join(dir, 'bad.json'); fs.writeFileSync(badFile, JSON.stringify(bad)); if (fs.existsSync(out)) fs.unlinkSync(out);
    const b = run(badFile);
    assert.strictEqual(b.status, 1);
    assert.match(b.stderr, /weights sum to 105/); assert.match(b.stderr, /must be reviewStatus "draft"/);
    assert.ok(!fs.existsSync(out), 'nothing is written when validation fails');
  },

    async 'theme: dark mode toggles and persists'({ page, url }) {
    await open(page, url);
    await page.click('button[data-action="toggleTheme"]');
    assert.strictEqual(await page.getAttribute('html', 'data-theme'), 'dark');
    await page.waitForTimeout(100);
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    assert.strictEqual(await page.getAttribute('html', 'data-theme'), 'dark');
  },

  async 'phones: bottom nav with six groups, 44 px touch targets'({ page, url }) {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, url);
    assert.ok(!(await page.isVisible('.sidenav')));
    assert.strictEqual(await page.locator('.bottomnav a').count(), 6);
    await createDecision(page, { record: false });
    const small = await page.$$eval('button, .btn, .bottomnav a, .subnav a, select, input[type=text], input[type=number]', (els) => els.filter((e) => e.offsetParent !== null).map((e) => [e.textContent.trim().slice(0, 30) || e.id, Math.round(e.getBoundingClientRect().height), Math.round(e.getBoundingClientRect().width)]).filter(([, h, w]) => h < 44 || w < 44));
    assert.deepStrictEqual(small, []);
  },

  async 'build: refuses orphaned, missing and unparseable files'({ root }) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-src-'));
    fs.cpSync(path.join(root, 'src'), tmp, { recursive: true });
    const run = () => spawnSync(process.execPath, [path.join(root, 'build.js'), '--src', tmp, '--check'], { encoding: 'utf8' });
    assert.strictEqual(run().status, 0);
    fs.writeFileSync(path.join(tmp, 'core', 'orphan.js'), 'const x = 1;');
    let r = run(); assert.strictEqual(r.status, 1); assert.match(r.stderr, /orphaned file/);
    fs.unlinkSync(path.join(tmp, 'core', 'orphan.js'));
    fs.writeFileSync(path.join(tmp, 'core', 'ai.js'), 'function broken( {');
    r = run(); assert.strictEqual(r.status, 1); assert.match(r.stderr, /does not parse: core\/ai\.js/);
    fs.unlinkSync(path.join(tmp, 'core', 'ai.js'));
    r = run(); assert.strictEqual(r.status, 1); assert.match(r.stderr, /missing file listed in manifest: core\/ai\.js/);
  },  async 'rigor checklist: structure checks, no PASS or FAIL, updates as you write'({ page, url }) {
    await open(page, url);
    await go(page, '#/studio');
    await page.click('button:has-text("New decision")');
    await page.click('button:has-text("Skip and show the estimates")');
    await page.waitForSelector('[data-testid="rigor-checklist"]');
    assert.match(await page.textContent('[data-testid="rigor-checklist"]'), /of 10 met/);
    assert.match(await page.textContent('[data-testid="rigor-checklist"]'), /Missing/);
    assert.doesNotMatch(await page.textContent('[data-testid="rubric-section"]'), /PASS|FAIL/);
    await page.fill('#dec-context', 'We must serve European customers with data residency because contracts require it. Constraint: one engineering team, budget fixed for the year, latency targets must hold. Scope is the order service only. Stakeholders: legal, finance, platform.');
    await page.waitForTimeout(400);
    assert.match(await page.textContent('[data-testid="rigor-checklist"]'), /Met/);
  },

  async 'guided run: decide, defend, challenged, memo, keep saves to studio'({ page, url }) {
    await open(page, url, '#/guided');
    await page.waitForSelector('[data-testid="guide-picks"] button');
    await page.click('[data-testid="guide-picks"] button:first-of-type');
    await page.waitForSelector('button:has-text("I have read it")');
    await page.click('button:has-text("I have read it")');
    await page.waitForSelector('input[name="guide-opt"]');
    await page.check('input[name="guide-opt"]:first-of-type');
    await page.fill('#guide-assumptions', 'Regulators want a tested exit, not active portability');
    await page.click('button:has-text("Defend it")');
    await page.waitForSelector('#guide-check');
    await page.fill('#guide-rationale', 'The regional cell contains blast radius and satisfies residency; the edge-only option is cheaper but does not meet the contract term.');
    await page.fill('#guide-change', 'If residency stops being a contract condition, the edge-only option wins.');
    await page.fill('#guide-check', 'Whether the regulator accepts a tabletop exit test');
    await page.click('button:has-text("See the panel")');
    await page.waitForSelector('[data-testid="probes"] [data-testid="objection"]');
    assert.ok((await page.locator('[data-testid="probes"] [data-testid="objection"]').count()) >= 3);
    await page.click('button:has-text("Write my memo")');
    await page.waitForSelector('[data-testid="guide-memo"]');
    const memo = await page.textContent('[data-testid="guide-memo"]');
    assert.match(memo, /# Decision memo:/);
    assert.match(memo, /What the panel would probe/);
    await page.click('button:has-text("Keep it in Decision Studio")');
    await page.waitForSelector('#dec-title');
    const saved = await S(page, () => { const d = window.CloudBoardroom.S.ws.decisions.items[0]; return { status: d.status, src: !!d.sourceCaseId, trig: d.revisitTrigger.type, date: d.revisitTrigger.date }; });
    assert.strictEqual(saved.status, 'decided');
    assert.ok(saved.src);
    assert.strictEqual(saved.trig, 'date');
    assert.ok(saved.date);
  },

  async 'calibration: exemplars hidden until self-rating complete, then shown with disclaimer'({ page, url }) {
    try {
      await open(page, url, '#/case?id=str-dc-exit-pace');
      await page.click('button:has-text("Work it in Decision Studio")');
      await page.waitForSelector('#dec-title');
      // Before self-rating: no exemplar panel
      assert.strictEqual(await page.locator('[data-testid="cal-exemplars"]').count(), 0, 'exemplars hidden before self-rating');
      // Self-rate all 10 dimensions
      await selfRateAll(page, 3);
      // After self-rating: exemplar panel appears
      await page.waitForSelector('[data-testid="cal-exemplars"]');
      assert.match(await page.textContent('[data-testid="cal-exemplars-disclaimer"]'), /These are not the answer/);
      // Three cards, collapsed by default
      assert.strictEqual(await page.locator('[data-testid^="cal-exemplar-"]').count(), 3);
      assert.strictEqual(await page.locator('.cal-exemplar-body').count(), 0, 'cards collapsed by default');
    } finally { await clearWorkspace(page); }
  },

  async 'calibration: expand, read, collapse, return to call without losing state'({ page, url }) {
    try {
      await open(page, url, '#/case?id=str-dc-exit-pace');
      await page.click('button:has-text("Work it in Decision Studio")');
      await page.waitForSelector('#dec-title');
      const title = 'Test exemplar decision';
      await page.fill('#dec-title', title);
      await selfRateAll(page, 2);
      await page.waitForSelector('[data-testid="cal-exemplars"]');
      // Expand the score-4 card
      await page.click('[data-testid="cal-exemplar-4"] .cal-exemplar-header');
      await page.waitForSelector('[data-testid="cal-exemplar-4"] .cal-exemplar-body');
      assert.ok((await page.textContent('[data-testid="cal-exemplar-4"] .cal-exemplar-body')).length > 100, 'response text visible');
      // Expand the score-1 card too
      await page.click('[data-testid="cal-exemplar-1"] .cal-exemplar-header');
      assert.strictEqual(await page.locator('.cal-exemplar-body').count(), 2, 'two cards expanded');
      // Collapse all via "Back to my call"
      await page.click('button:has-text("Back to my call")');
      assert.strictEqual(await page.locator('.cal-exemplar-body').count(), 0, 'all cards collapsed');
      // State preserved
      assert.strictEqual(await page.inputValue('#dec-title'), title, 'decision title preserved');
      // Re-expand works
      await page.click('[data-testid="cal-exemplar-2"] .cal-exemplar-header');
      await page.waitForSelector('[data-testid="cal-exemplar-2"] .cal-exemplar-body');
    } finally { await clearWorkspace(page); }
  },

  async 'calibration: fallback when a case has no exemplars'({ page, url }) {
    try {
      await open(page, url, '#/case?id=str-multicloud-default');
      await page.click('button:has-text("Work it in Decision Studio")');
      await page.waitForSelector('#dec-title');
      await selfRateAll(page, 3);
      await page.waitForSelector('[data-testid="cal-exemplars"]');
      assert.match(await page.textContent('[data-testid="cal-exemplars"]'), /No exemplars yet for this case/);
      assert.strictEqual(await page.locator('[data-testid^="cal-exemplar-"]').count(), 0, 'no exemplar cards for a case without exemplars');
    } finally { await clearWorkspace(page); }
  },

  async 'patterns: threshold below 10, full report at 10+, all cards render'({ page, url }) {
    try {
      await open(page, url);
      // Nav link exists
      assert.ok(await page.locator('a[href="#/patterns"]').count() > 0, 'pattern report in nav');
      // Command center links to it
      assert.match(await page.textContent('[data-testid="pattern-report-prompt"]'), /See your own patterns/);
      // Below threshold: shows progress card
      await go(page, '#/patterns');
      await page.waitForSelector('[data-testid="pattern-threshold"]');
      assert.match(await page.textContent('[data-testid="pattern-threshold"]'), /at least 10/);
      assert.strictEqual(await page.locator('[data-testid^="pattern-"]').count(), 1, 'only the threshold card below 10');
      // Create 10 recorded decisions to cross the threshold
      await recordDecisions(page, 10, 'Pattern test');
      // Full report: threshold gone, all seven cards present
      await go(page, '#/patterns');
      await page.waitForSelector('[data-testid="pattern-dimensions"]');
      assert.strictEqual(await page.locator('[data-testid="pattern-threshold"]').count(), 0, 'threshold card gone at 10');
      await assertPatternCards(page);
      assert.match(await page.textContent('[data-testid="pattern-count"]'), /10 recorded decisions/);
    } finally { await clearWorkspace(page); }
  },

  async 'patterns: drill-down link filters the Decision Studio by persona'({ page, url }) {
    try {
      await open(page, url);
      await recordDecisions(page, 10, 'Pattern drill test');
      await go(page, '#/patterns');
      await page.waitForSelector('[data-testid="pattern-persona"]');
      // All decisions are strategy persona (default), so the drill-down button should exist
      const btn = page.locator('[data-testid="pattern-persona"] button[data-action="patternFilter"]');
      assert.ok(await btn.count() > 0, 'persona drill-down button exists');
      await btn.click();
      await page.waitForSelector('h1:has-text("Decision Studio")');
      // The studio persona filter should be set to the dominant persona
      const filterVal = await page.evaluate(() => {
        const sel = document.querySelector('select[data-input="decFilter"][data-field="persona"]');
        return sel ? sel.value : null;
      });
      assert.ok(filterVal && filterVal !== '', 'studio persona filter is set after drill-down');
    } finally { await clearWorkspace(page); }
  },

  async 'patterns: transitions from progress prompt to full report on the 10th decision'({ page, url }) {
    try {
      await open(page, url);
      // Create 9 decisions — still below the threshold
      await recordDecisions(page, 9, 'Transition test');
      await go(page, '#/patterns');
      await page.waitForSelector('[data-testid="pattern-threshold"]');
      assert.match(await page.textContent('[data-testid="pattern-threshold"]'), /9 recorded decision/);
      assert.strictEqual(await page.locator('[data-testid="pattern-dimensions"]').count(), 0, 'no dimension card below threshold');
      // Record the 10th decision
      await createDecision(page, { title: 'Transition test 10 — the one that tips it', triggerDate: isoDay(Date.now() + 39 * DAY) });
      // Reload the patterns view — the progress prompt must be gone and the full report visible
      await go(page, '#/patterns');
      await page.waitForSelector('[data-testid="pattern-dimensions"]');
      assert.strictEqual(await page.locator('[data-testid="pattern-threshold"]').count(), 0, 'threshold card gone after 10th decision');
      await assertPatternCards(page);
      assert.match(await page.textContent('[data-testid="pattern-count"]'), /10 recorded decisions/);
    } finally { await clearWorkspace(page); }
  },

  async 'weekly rep: deterministic ISO week rotation, nav link, command center link'({ page, url }) {
    try {
      await open(page, url);
      // Nav link exists
      assert.ok(await page.locator('a[href="#/rep"]').count() > 0, 'weekly rep in nav');
      // Command center links to it
      assert.match(await page.textContent('[data-testid="rep-prompt"]'), /This week's rep/);
      await go(page, '#/rep');
      await assertRepRenders(page);
    } finally { await clearWorkspace(page); }
  },

  async 'weekly rep: same ISO week always picks the same case'({ page, url }) {
    try {
      // Use a fixed clock at a known date to get a deterministic ISO week
      const t0 = new Date('2027-06-15T10:00:00').getTime(); // ISO week 24 of 2027
      await page.clock.install({ time: t0 });
      await open(page, url);
      await go(page, '#/rep');
      await page.waitForSelector('[data-testid="rep-title"]');
      const titleA = (await page.textContent('[data-testid="rep-title"]')).trim();
      // Reload at the same clock time — the rep must not change
      await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
      await go(page, '#/rep');
      await page.waitForSelector('[data-testid="rep-title"]');
      const titleB = (await page.textContent('[data-testid="rep-title"]')).trim();
      assert.strictEqual(titleA, titleB, 'same week picks the same case');
      // Advance one week — the rep must change (more than one case, so +1 week = different index)
      await page.clock.setSystemTime(t0 + 7 * DAY);
      await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
      await go(page, '#/rep');
      await page.waitForSelector('[data-testid="rep-title"]');
      const titleC = (await page.textContent('[data-testid="rep-title"]')).trim();
      assert.notStrictEqual(titleC, titleA, 'next week picks a different case');
      // Verify the deterministic index: week 24 -> index (24-1) % library size
      const expected = await S(page, () => { const L = window.CloudBoardroom.S.lib.decisions; return L[(24 - 1) % L.length].title; });
      assert.strictEqual(titleA, expected, 'ISO week 24 maps to library index (24 - 1) mod library size');
    } finally { await clearWorkspace(page); }
  },

  async 'weekly rep: start copies case into Decision Studio'({ page, url }) {
    try {
      await open(page, url);
      await go(page, '#/rep');
      await page.waitForSelector('[data-testid="rep-current"]');
      const repTitle = (await page.textContent('[data-testid="rep-title"]')).trim();
      await page.click('button:has-text("Work it in Decision Studio")');
      await page.waitForSelector('#dec-title');
      assert.strictEqual(await page.inputValue('#dec-title'), repTitle, 'studio opens with the rep case');
      const sourceCaseId = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].sourceCaseId);
      assert.ok(sourceCaseId, 'decision records its source case');
    } finally { await clearWorkspace(page); }
  },

  async 'socratic: nav link, command center link, empty state without eligible decisions'({ page, url }) {
    try {
      await open(page, url);
      assert.ok(await page.locator('a[href="#/socratic"]').count() > 0, 'socratic panel in nav');
      assert.match(await page.textContent('[data-testid="socratic-prompt"]'), /Socratic ARB panel/);
      await go(page, '#/socratic');
      await page.waitForSelector('[data-testid="socratic-setup"]');
      // No eligible decisions yet — should show guidance, no select
      assert.strictEqual(await page.locator('#socratic-subject').count(), 0, 'no selector when no eligible decisions');
      assert.match(await page.textContent('[data-testid="socratic-setup"]'), /calibration exemplars/);
    } finally { await clearWorkspace(page); }
  },

  async 'socratic: convenes panel from a decision with exemplars, four counter-perspectives render'({ page, url }) {
    try {
      await open(page, url);
      // Start a decision from a case that has calibration exemplars
      const decId = await startFromCase(page, 'str-dc-exit-pace');
      // Convene the Socratic panel
      await convenePanel(page, decId);
      // Four counter-perspective cards (one per persona)
      assert.strictEqual(await page.locator('[data-testid="socratic-card"]').count(), 4, 'four persona counter-perspectives');
      // Each card has a persona pill and an exemplar note
      const personas = await page.$$eval('[data-testid="socratic-card"] .pill.gold', (e) => e.map((x) => x.textContent.trim()));
      assert.deepStrictEqual(personas.sort(), ['App owner', 'CFO', 'CISO', 'Platform lead']);
      assert.strictEqual(await page.locator('[data-testid="socratic-exemplar-note"]').count(), 4, 'each card draws on an exemplar note');
      // The summary line mentions the panel uses exemplars
      assert.match(await page.textContent('[data-testid="socratic-summary"]'), /exemplars/);
    } finally { await clearWorkspace(page); }
  },

  async 'socratic: user can respond to a counter-perspective and it persists'({ page, url }) {
    try {
      await open(page, url);
      const decId = await startFromCase(page, 'str-dc-exit-pace');
      await convenePanel(page, decId);
      // Respond to the CISO counter-perspective
      const cisoCard = page.locator('[data-testid="socratic-card"][data-persona="ciso"]');
      const textarea = cisoCard.locator('textarea');
      await textarea.fill('I had not considered that framing. If I approached risk the way the exemplar did, I would add a blast-radius analysis before committing.');
      await settle(page);
      // The response is saved in the session
      const saved = await S(page, () => {
        const s = window.CloudBoardroom.S.ws.socratic.sessions[0];
        return s.responses.ciso;
      });
      assert.ok(saved && saved.includes('blast-radius'), 'CISO response persisted in the session');
      // Summary reflects engagement
      assert.match(await page.textContent('[data-testid="socratic-summary"]'), /1 of 4/);
    } finally { await clearWorkspace(page); }
  },

  async 'socratic: weakest dimension per persona identified with score-appropriate question'({ page, url }) {
    try {
      await open(page, url);
      const decId = await startFromCase(page, 'str-dc-exit-pace');

      // Set overrides so each persona's domain has a clear weakest at a distinct score level:
      //   CISO:          risk=1,         assumptions=4, reversibility=4, brownfield=4 → weakest = risk (1, danger)
      //   CFO:           tradeoffs=2,    cost=4,       ask=4,            comms=4      → weakest = tradeoffs (2, warn)
      //   Platform lead: options=3,      brownfield=4, reversibility=4, framing=4   → weakest = options (3, ok)
      //   App owner:     all dims at 4,  first in RUBRIC order = framing               → weakest = framing (4, ok)
      await S(page, (id) => {
        const d = window.CloudBoardroom.S.ws.decisions.items.find((x) => x.id === id);
        d.rubric = d.rubric || {};
        d.rubric.overrides = { framing: 4, assumptions: 4, options: 3, tradeoffs: 2, brownfield: 4, risk: 1, cost: 4, reversibility: 4, comms: 4, ask: 4 };
      }, decId);
      await settle(page);

      await convenePanel(page, decId);

      // Verify the internal perspective data: weakest dimension id, score, kind, and label per persona
      const perspectives = await S(page, () =>
        Object.fromEntries(window.CloudBoardroom.S.ws.socratic.sessions[0].perspectives.map((p) =>
          [p.persona, { dimension: p.dimension, dimensionLabel: p.dimensionLabel, userScore: p.userScore, kind: p.kind }])));
      // CISO — weakest is "risk" at score 1 (danger)
      assert.strictEqual(perspectives.ciso.dimension, 'risk');
      assert.strictEqual(perspectives.ciso.userScore, 1);
      assert.strictEqual(perspectives.ciso.kind, 'danger');
      assert.strictEqual(perspectives.ciso.dimensionLabel, 'Risk and compliance');
      // CFO — weakest is "tradeoffs" at score 2 (warn)
      assert.strictEqual(perspectives.cfo.dimension, 'tradeoffs');
      assert.strictEqual(perspectives.cfo.userScore, 2);
      assert.strictEqual(perspectives.cfo.kind, 'warn');
      assert.strictEqual(perspectives.cfo.dimensionLabel, 'Trade-off reasoning');
      // Platform lead — weakest is "options" at score 3 (ok)
      assert.strictEqual(perspectives['platform-lead'].dimension, 'options');
      assert.strictEqual(perspectives['platform-lead'].userScore, 3);
      assert.strictEqual(perspectives['platform-lead'].kind, 'ok');
      assert.strictEqual(perspectives['platform-lead'].dimensionLabel, 'Option coverage');
      // App owner — all dims tied at 4, stable sort keeps first in RUBRIC order: framing (ok)
      assert.strictEqual(perspectives['app-owner'].dimension, 'framing');
      assert.strictEqual(perspectives['app-owner'].userScore, 4);
      assert.strictEqual(perspectives['app-owner'].kind, 'ok');
      assert.strictEqual(perspectives['app-owner'].dimensionLabel, 'Problem framing');

      // CISO card (score 1 ≤ 2): "What would change" question, "barely addresses" assessment, danger pill
      const cisoCard = page.locator('[data-testid="socratic-card"][data-persona="ciso"]');
      assert.match(await cisoCard.textContent(), /What would change in your call if you framed risk and compliance the way the exemplar did\?/);
      assert.match(await cisoCard.textContent(), /barely addresses this \(1\/4\)/);
      assert.ok(await cisoCard.locator('.pill.danger').count() > 0, 'CISO card has a danger pill');

      // CFO card (score 2 ≤ 2): "What would change" question, "thin here" assessment, warn pill
      const cfoCard = page.locator('[data-testid="socratic-card"][data-persona="cfo"]');
      assert.match(await cfoCard.textContent(), /What would change in your call if you framed trade-off reasoning the way the exemplar did\?/);
      assert.match(await cfoCard.textContent(), /thin here \(2\/4\)/);
      assert.ok(await cfoCard.locator('.pill.warn').count() > 0, 'CFO card has a warn pill');

      // Platform lead card (score 3 > 2): "agrees with you" question, "solid here" assessment, ok pill
      const pltCard = page.locator('[data-testid="socratic-card"][data-persona="platform-lead"]');
      assert.match(await pltCard.textContent(), /The exemplar agrees with you here/);
      assert.match(await pltCard.textContent(), /solid here \(3\/4\)/);
      assert.ok(await pltCard.locator('.pill.ok').count() > 0, 'platform-lead card has an ok pill');

      // App owner card (score 4 > 2): "agrees with you" question, "solid here" assessment, ok pill
      const appCard = page.locator('[data-testid="socratic-card"][data-persona="app-owner"]');
      assert.match(await appCard.textContent(), /The exemplar agrees with you here/);
      assert.match(await appCard.textContent(), /solid here \(4\/4\)/);
      assert.ok(await appCard.locator('.pill.ok').count() > 0, 'app-owner card has an ok pill');
    } finally { await clearWorkspace(page); }
  },

  async 'socratic: question switches from challenge to agreement at the score 2/3 boundary'({ page, url }) {
    try {
      await open(page, url);
      // Two decisions from the same exemplar case: one with all dims at 2, one with all dims at 3
      async function panelWithScores(scores) {
        const decId = await startFromCase(page, 'str-dc-exit-pace');
        await S(page, (arg) => {
          const d = window.CloudBoardroom.S.ws.decisions.items.find((x) => x.id === arg.id);
          d.rubric = d.rubric || {};
          d.rubric.overrides = arg.scores;
        }, { id: decId, scores });
        await settle(page);
        await convenePanel(page, decId);
        const ciso = await S(page, () => {
          const p = window.CloudBoardroom.S.ws.socratic.sessions.slice().pop().perspectives.find((x) => x.persona === 'ciso');
          return { score: p.userScore, kind: p.kind, dimension: p.dimension };
        });
        const cisoCard = page.locator('[data-testid="socratic-card"][data-persona="ciso"]');
        const question = await cisoCard.locator('strong').last().textContent();
        return { score: ciso.score, kind: ciso.kind, question };
      }

      // All dims at 2: score ≤ 2 → "What would change" question, warn pill
      const low = await panelWithScores({ framing: 2, assumptions: 2, options: 2, tradeoffs: 2, brownfield: 2, risk: 2, cost: 2, reversibility: 2, comms: 2, ask: 2 });
      assert.strictEqual(low.score, 2);
      assert.strictEqual(low.kind, 'warn');
      assert.match(low.question, /What would change in your call if you framed/);

      // All dims at 3: score > 2 → "agrees with you" question, ok pill
      const high = await panelWithScores({ framing: 3, assumptions: 3, options: 3, tradeoffs: 3, brownfield: 3, risk: 3, cost: 3, reversibility: 3, comms: 3, ask: 3 });
      assert.strictEqual(high.score, 3);
      assert.strictEqual(high.kind, 'ok');
      assert.match(high.question, /The exemplar agrees with you here/);
    } finally { await clearWorkspace(page); }
  },

  async 'socratic: session and responses survive a page reload (IndexedDB)'({ page, url }) {
    try {
      await open(page, url);
      const decId = await startFromCase(page, 'str-dc-exit-pace');
      await convenePanel(page, decId);
      const sessionId = await S(page, () => window.CloudBoardroom.S.ws.socratic.sessions[0].id);
      // Respond to two counter-perspectives
      const cisoResp = 'If I framed risk the way the exemplar did, I would add a blast-radius analysis before committing.';
      await page.locator('[data-testid="socratic-card"][data-persona="ciso"] textarea').fill(cisoResp);
      await settle(page);
      const cfoResp = 'On cost, I would model the second cell before approving the full amount.';
      await page.locator('[data-testid="socratic-card"][data-persona="cfo"] textarea').fill(cfoResp);
      await settle(page);
      // Verify responses are in state before reload
      const before = await S(page, () => {
        const s = window.CloudBoardroom.S.ws.socratic.sessions[0];
        return { count: window.CloudBoardroom.S.ws.socratic.sessions.length, responses: s.responses };
      });
      assert.strictEqual(before.count, 1, 'one session before reload');
      assert.ok(before.responses.ciso && before.responses.cfo, 'both responses saved before reload');
      // Reload — IndexedDB must restore the session and its responses
      await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
      const after = await S(page, () => {
        const sessions = window.CloudBoardroom.S.ws.socratic.sessions || [];
        return { count: sessions.length, session: sessions[0] };
      });
      assert.strictEqual(after.count, 1, 'one session survived reload');
      assert.ok(after.session, 'session object exists after reload');
      assert.strictEqual(after.session.id, sessionId, 'session id matches');
      assert.strictEqual(after.session.subjectRef, decId, 'subject ref matches');
      assert.strictEqual(after.session.responses.ciso, cisoResp, 'CISO response survived reload');
      assert.strictEqual(after.session.responses.cfo, cfoResp, 'CFO response survived reload');
      assert.strictEqual((after.session.perspectives || []).length, 4, 'all four perspectives survived reload');
      // The session list on the landing page shows the saved session with engagement progress
      await go(page, '#/socratic');
      await page.waitForSelector('[data-testid="socratic-setup"]');
      assert.match(await page.textContent('main'), /2\/4 engaged/, 'session list shows engagement progress after reload');
      // Open the session and verify the responses are visible in the textareas
      await page.click('a[href*="#/socraticSession?id=' + sessionId + '"]');
      await page.waitForSelector('[data-testid="socratic-card"]');
      assert.strictEqual(await page.locator('[data-testid="socratic-card"][data-persona="ciso"] textarea').inputValue(), cisoResp, 'CISO response visible in textarea after reload');
      assert.strictEqual(await page.locator('[data-testid="socratic-card"][data-persona="cfo"] textarea').inputValue(), cfoResp, 'CFO response visible in textarea after reload');
      assert.match(await page.textContent('[data-testid="socratic-summary"]'), /2 of 4/);
    } finally { await clearWorkspace(page); }
  },

  /* ── Mentorship Layer integration: full lifecycle ── */

  async 'mentorship lifecycle: decision flows through all four features end-to-end'({ page, url }) {
    try {
      await open(page, url);

      // 0. All four Mentorship Layer features are reachable from the nav
      for (const hash of ['#/rep', '#/patterns', '#/socratic']) {
        assert.ok(await page.locator('a[href="' + hash + '"]').count() > 0, hash + ' in nav');
      }

      // 1. Calibration ladder — start from a case with exemplars, self-rate, see exemplars
      const decId = await startFromCase(page, 'str-dc-exit-pace');
      await page.fill('#dec-title', 'Lifecycle: data residency cell strategy');
      assert.strictEqual(await page.locator('[data-testid="cal-exemplars"]').count(), 0, 'exemplars hidden before self-rating');
      await selfRateAll(page, 3);
      await page.waitForSelector('[data-testid="cal-exemplars"]');
      assert.match(await page.textContent('[data-testid="cal-exemplars-disclaimer"]'), /not the answer/);
      assert.strictEqual(await page.locator('[data-testid^="cal-exemplar-"]').count(), 3, 'three exemplar cards shown');

      // 2. Socratic ARB panel — convene from the case-derived decision
      await convenePanel(page, decId);
      assert.strictEqual(await page.locator('[data-testid="socratic-card"]').count(), 4, 'four counter-perspectives');
      const personas = await page.$$eval('[data-testid="socratic-card"] .pill.gold', (e) => e.map((x) => x.textContent.trim()));
      assert.deepStrictEqual(personas.sort(), ['App owner', 'CFO', 'CISO', 'Platform lead']);
      assert.strictEqual(await page.locator('[data-testid="socratic-exemplar-note"]').count(), 4, 'each card has an exemplar note');
      assert.match(await page.textContent('[data-testid="socratic-summary"]'), /exemplars/);

      // 3. Weekly rep — current week renders, upcoming shows two
      await go(page, '#/rep');
      await assertRepRenders(page);

      // 4. Pattern report — below threshold (case-derived decision is open, not recorded)
      await go(page, '#/patterns');
      await page.waitForSelector('[data-testid="pattern-threshold"]');
      assert.match(await page.textContent('[data-testid="pattern-threshold"]'), /at least 10/);
      assert.strictEqual(await page.locator('[data-testid="pattern-dimensions"]').count(), 0, 'no full report below 10');

      // 5. Record 10 complete decisions to cross the threshold
      await recordDecisions(page, 10, 'Lifecycle decision');

      // 6. Pattern report now shows the full analysis with all seven cards
      await go(page, '#/patterns');
      await page.waitForSelector('[data-testid="pattern-dimensions"]');
      assert.strictEqual(await page.locator('[data-testid="pattern-threshold"]').count(), 0, 'threshold gone at 10');
      await assertPatternCards(page);
      assert.match(await page.textContent('[data-testid="pattern-count"]'), /10 recorded decisions/);

      // 7. Cross-feature consistency: the Socratic session from step 2 still listed
      await go(page, '#/socratic');
      await page.waitForSelector('[data-testid="socratic-setup"]');
      assert.match(await page.textContent('main'), /Lifecycle: data residency cell strategy/, 'socratic session visible in past sessions');
    } finally { await clearWorkspace(page); }
  },

  async 'mentorship lifecycle: weekly rep seeds a decision that the Socratic panel can read'({ page, url }) {
    try {
      await open(page, url);

      // 1. Weekly rep — copy the current rep into Decision Studio
      await go(page, '#/rep');
      await page.waitForSelector('[data-testid="rep-current"]');
      const repTitle = (await page.textContent('[data-testid="rep-title"]')).trim();
      assert.ok(repTitle.length > 0, 'rep has a title');

      await page.click('button:has-text("Work it in Decision Studio")');
      await page.waitForSelector('#dec-title');
      assert.strictEqual(await page.inputValue('#dec-title'), repTitle, 'studio opens with the rep case title');
      const decId = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].id);
      const sourceCaseId = await S(page, () => window.CloudBoardroom.S.ws.decisions.items[0].sourceCaseId);
      assert.ok(sourceCaseId, 'decision records its source case');

      // 2. Socratic panel — convene if the rep's case has exemplars, else verify guidance
      await go(page, '#/socratic');
      await page.waitForSelector('[data-testid="socratic-setup"]');
      const eligibleCount = await page.locator('#socratic-subject option').count();
      if (eligibleCount > 1) {
        await convenePanel(page, decId);
        assert.strictEqual(await page.locator('[data-testid="socratic-card"]').count(), 4, 'four counter-perspectives from the rep case');
      } else {
        assert.match(await page.textContent('[data-testid="socratic-setup"]'), /calibration exemplars/);
      }

      // 3. Pattern report — no recorded decisions yet, shows threshold prompt
      await go(page, '#/patterns');
      await page.waitForSelector('[data-testid="pattern-threshold"]');
      assert.match(await page.textContent('[data-testid="pattern-threshold"]'), /0 recorded decisions/);
    } finally { await clearWorkspace(page); }
  },

  // ── Data safety: saved work is never lost, overwritten or left behind silently ──

  async 'data safety: two open tabs both keep their work, including edits to the same call'({ page, context, url }) {
    await open(page, url);
    const tab2 = await context.newPage();
    await open(tab2, url);
    const add = (p, id, title) => S(p, async ([i, t]) => { S.ws.decisions.items.push(newDecisionObj({ id: i, title: t })); await settle(); }, [id, title]);
    await add(page, 'dec-one', 'From tab one');
    await add(tab2, 'dec-two', 'From tab two');
    const titles = async (p) => (await S(p, async () => (await idbGet('ws')).decisions.items.map((d) => d.title))).sort();
    assert.deepStrictEqual(await titles(tab2), ['From tab one', 'From tab two']);
    // Different fields of the same call, edited in both tabs before either saves.
    await S(page, () => pullSaved());
    await S(page, () => { getDec('dec-one').rationale = 'Reason from tab one'; });
    await S(tab2, async () => { getDec('dec-one').context = 'Context from tab two'; await settle(); });
    await S(page, () => settle());
    const one = await S(page, async () => (await idbGet('ws')).decisions.items.find((d) => d.id === 'dec-one'));
    assert.strictEqual(one.rationale, 'Reason from tab one');
    assert.strictEqual(one.context, 'Context from tab two');
    // A deletion in one tab stays deleted when the other saves.
    await S(tab2, () => pullSaved());
    await S(page, async () => { S.ws.decisions.items = S.ws.decisions.items.filter((d) => d.id !== 'dec-two'); await settle(); });
    await S(tab2, async () => { getDec('dec-one').title = 'Renamed'; await settle(); });
    assert.deepStrictEqual(await titles(tab2), ['Renamed']);
    const backup = await S(tab2, async () => (await idbGet('backups')).pop().ws.decisions.items.map((d) => d.title));
    assert.deepStrictEqual(backup, ['Renamed'], "the day's backup has the merged work too");
  },

  async 'data safety: an edit made just before a reload or close is kept, without undoing newer work'({ page, context, url }) {
    await open(page, url);
    await S(page, async () => { await settle(); S.ws.redaction.terms = ['typed then reloaded']; save(); });
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    assert.deepStrictEqual(await S(page, () => S.ws.redaction.terms), ['typed then reloaded']);
    const tab2 = await context.newPage(); await open(tab2, url);
    await S(tab2, () => { S.ws.decisions.items.push(newDecisionObj({ title: 'Typed then closed' })); save(); });
    await tab2.close({ runBeforeUnload: true });
    await S(page, async () => { S.ws.redaction.terms = ['newer']; await settle(); });
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    const r = await S(page, async () => { const w = await idbGet('ws'); return { terms: w.redaction.terms, titles: w.decisions.items.map((d) => d.title), left: await idbUnsavedKeys() }; });
    assert.deepStrictEqual(r, { terms: ['newer'], titles: ['Typed then closed'], left: [] });
  },

  async 'data safety: merging tabs fills blanks, keeps list lengths and never drops an entry'({ page, url }) {
    await open(page, url);
    const r = await S(page, () => {
      const draft = { text: '', ratings: {} }, live = { a: draft };
      syncInto({}, live, { a: { text: 'typed in the other tab', ratings: { clarity: 3 } } });
      return {
        blankFilled: draft.text, sameObject: live.a === draft,
        sections: syncInto(['', '', ''], ['mine', '', ''], ['', 'theirs', '']),
        appended: syncInto([{ n: 1 }], [{ n: 1 }, { n: 2 }], [{ n: 1 }, { n: 3 }]).map((x) => x.n),
        sameField: syncInto({ t: 'old' }, { t: 'mine' }, { t: 'theirs' }).t,
        editedAfterDelete: syncInto([{ id: 'x', t: 1 }], [{ id: 'x', t: 2 }], []).length,
      };
    });
    assert.deepStrictEqual(r, { blankFilled: 'typed in the other tab', sameObject: true, sections: ['mine', 'theirs', ''], appended: [1, 2, 3], sameField: 'mine', editedAfterDelete: 1 });
  },

  async 'data safety: work the app cannot read is left untouched until the user decides'({ page, url }) {
    await open(page, url);
    await S(page, async () => { S.ws.decisions.items.push(newDecisionObj({ title: 'Years of work' })); await settle(); const w = await idbGet('ws'); w.schema = 99; await idbSet('ws', w); S.locked = { reason: 'test' }; });
    await page.reload(); await page.waitForSelector('#app[data-ready="true"]');
    assert.match(await page.textContent('#save-banner'), /left untouched/);
    await S(page, async () => { S.ws.decisions.items.push(newDecisionObj({ title: 'New' })); await settle(); });
    const kept = await S(page, async () => ({ ws: await idbGet('ws'), backup: (await idbGet('backups')).pop() }));
    assert.strictEqual(kept.ws.schema, 99);
    assert.strictEqual(kept.ws.decisions.items[0].title, 'Years of work');
    assert.strictEqual(kept.backup.ws.decisions.items[0].title, 'Years of work', 'the daily backup is untouched too');
    await page.click('#save-banner button:has-text("Start fresh")');
    await page.waitForSelector('#save-banner', { state: 'hidden' });
    await go(page, '#/settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="safety"] button:has-text("Download")')]);
    assert.match(fs.readFileSync(await dl.path(), 'utf8'), /Years of work/);
  },

  async 'data safety: a failed save is shown, keeps the work, and clears once saving works'({ page, url }) {
    await open(page, url);
    await S(page, async () => {
      window._put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); };
      S.ws.decisions.items.push(newDecisionObj({ title: 'Unsaved call' })); await settle();
    });
    assert.match(await page.textContent('#save-banner'), /not saved.*run out of storage/);
    await S(page, () => { IDBObjectStore.prototype.put = window._put; });
    await page.click('#save-banner button:has-text("Try again")');
    await page.waitForSelector('#save-banner', { state: 'hidden' });
    assert.strictEqual(await S(page, async () => (await idbGet('ws')).decisions.items[0].title), 'Unsaved call');
    // A full disk can also cancel the write after accepting it. The work must survive the next save.
    await S(page, async () => {
      IDBObjectStore.prototype.put = function (...a) { const r = window._put.apply(this, a); r.onsuccess = () => this.transaction.abort(); return r; };
      S.ws.decisions.items[0].title = 'Edited while full'; await settle();
    });
    assert.match(await page.textContent('#save-banner'), /not saved/);
    await S(page, async () => { IDBObjectStore.prototype.put = window._put; await settle(); });
    assert.strictEqual(await S(page, async () => (await idbGet('ws')).decisions.items[0].title), 'Edited while full');
  },

  async 'data safety: import merges every section and keeps redaction terms'({ page, url }) {
    await open(page, url);
    await S(page, async () => {
      S.ws.redaction.terms = ['LocalCustomer'];
      S.ws.comms.attempts = { both: { text: 'local draft', ratings: {} }, blank: { text: '', ratings: {} } };
      S.ws.portfolio.items = [{ id: 'p1', kind: 'decision', ref: 'd1', note: 'mine' }];
      S.ws.architectures.attempts = { a: { sections: ['old'], updatedAt: '2026-01-01' } };
      await settle();
    });
    const ws = { schema: 2, redaction: { terms: ['LocalCustomer', 'OtherCustomer'] }, comms: { attempts: { both: { text: 'other draft', ratings: { ask: 1 } }, blank: { text: 'filled', ratings: {} }, extra: { text: 'new', ratings: {} } } },
      portfolio: { items: [{ id: 'p9', kind: 'decision', ref: 'd1' }, { id: 'p2', kind: 'arch', ref: 'a' }] }, architectures: { attempts: { a: { sections: ['newer'], updatedAt: '2026-02-01' } } } };
    await go(page, '#/settings');
    await page.setInputFiles('#ws-file', tmpFile('other.json', { format: 'cloud-boardroom-workspace', ws }));
    await page.waitForSelector('.flash:has-text("imported and merged")');
    assert.match(await page.textContent('main .flash'), /1 item differed/);
    const got = await S(page, async () => { const w = await idbGet('ws'); return { terms: w.redaction.terms, comms: w.comms.attempts, refs: w.portfolio.items.map((x) => x.id), arch: w.architectures.attempts.a.sections }; });
    assert.deepStrictEqual(got.terms, ['LocalCustomer', 'OtherCustomer']);
    assert.deepStrictEqual(got.comms, { both: { text: 'local draft', ratings: {} }, blank: { text: 'filled', ratings: {} }, extra: { text: 'new', ratings: {} } });
    assert.deepStrictEqual(got.refs, ['p1', 'p2']);
    assert.deepStrictEqual(got.arch, ['newer']);
    // Wrong or damaged files change nothing.
    for (const bad of [{ foo: 1 }, [], { schema: 2, arb: { sessions: 'x' } }, { schema: 2, decisions: { items: {} } }]) {
      const r = await S(page, (b) => { const before = canonical(S.ws); let err = ''; try { importWorkspace(b); } catch (e) { err = e.message; } return { err, same: canonical(S.ws) === before }; }, bad);
      assert.ok(r.err && r.same, 'rejected without changes: ' + JSON.stringify(bad));
    }
  },

  async 'data safety: restoring a backup asks first and can be undone'({ page, url }) {
    await open(page, url);
    await S(page, async () => {
      S.ws.decisions.items.push(newDecisionObj({ title: 'Work from today' })); await settle();
      const b = await idbGet('backups'); b.unshift({ day: '2026-01-01', at: '2026-01-01T00:00:00Z', ws: defaultWs() }); await idbSet('backups', b); S.backupsList = await listBackups();
    });
    const count = () => S(page, async () => (await idbGet('ws')).decisions.items.length);
    await go(page, '#/settings');
    await page.click('[data-action="askRestore"][data-ref="2026-01-01"]');
    assert.strictEqual(await count(), 1, 'nothing happens before confirming');
    await page.click('button:has-text("Yes, restore")');
    await page.waitForSelector('.flash:has-text("Restored the backup")');
    assert.strictEqual(await count(), 0);
    await page.click('[data-testid="safety"] button:has-text("Restore")');
    await page.click('button:has-text("Yes, restore")');
    await page.waitForSelector('.flash:has-text("Safety copy restored")');
    assert.strictEqual(await count(), 1, "today's work is back");
  },

  async 'data safety: delete everything removes the AI key and safety copies, in every tab'({ page, context, url }) {
    await open(page, url, '#/settings');
    await S(page, async () => { S.ws.decisions.items.push(newDecisionObj({ title: 'Secret call' })); await settle(); await addSafetyCopy('test', S.ws); });
    await page.fill('#ai-key', 'test-key-to-delete');
    const tab2 = await context.newPage(); await open(tab2, url);
    const reloaded = tab2.waitForEvent('load');
    await page.click('button:has-text("Reset all data")');
    await page.click('button:has-text("Delete everything on this device")');
    await page.waitForSelector('.flash:has-text("was deleted")');
    await reloaded; await tab2.waitForSelector('#app[data-ready="true"]');
    await settle(tab2); await settle(page);
    const left = await S(page, async () => JSON.stringify([await idbGet('device'), await idbGet('ws'), await idbGet('backups'), await idbGet('safety')]));
    assert.doesNotMatch(left, /test-key-to-delete|Secret call/);
    assert.strictEqual(await S(tab2, () => S.device.ai.key), '');
  },

  async 'links: a damaged link opens the app instead of stopping it'({ page, url }) {
    await open(page, url, '#/cases?q=%');
    assert.match(await page.textContent('h1'), /Case library/);
    await go(page, '#/case?id=%E0%A4%A');
    assert.strictEqual(await page.locator('#app nav.sidenav').count(), 1);
  },
};
