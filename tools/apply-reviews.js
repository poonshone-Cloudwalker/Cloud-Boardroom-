#!/usr/bin/env node
/* Apply a CLOUD BOARDROOM review pack (exported from Content review) to the core content in src/content.
 * Refuses any sign-off whose fingerprint no longer matches the current content (stale review).
 * Usage: node tools/apply-reviews.js <review-pack.json> [--src <dir>] [--dry-run]
 * Then run: node build.js && node tests/run.js, and commit. */
'use strict';
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const packPath = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--src');
const srcIdx = args.indexOf('--src');
const SRC = path.resolve(srcIdx >= 0 ? args[srcIdx + 1] : path.join(__dirname, '..', 'src'));
const DRY = args.includes('--dry-run');
const { canonical, sha256, reviewHash } = require(path.join(SRC, 'core', 'canonical.js'));

function fail(msg) { console.error('apply-reviews refused: ' + msg); process.exit(1); }
if (!packPath) fail('give the path to a review pack JSON file');
let pack;
try { pack = JSON.parse(fs.readFileSync(packPath, 'utf8')); } catch (e) { fail('cannot read pack: ' + e.message); }
if (pack.format !== 'cloud-boardroom-pack') fail('not a CLOUD BOARDROOM pack');
if (!pack.checksum || sha256(canonical(pack.content)) !== pack.checksum.value) fail('checksum mismatch: the pack was altered');

const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
const files = (manifest.content || []).map((f) => ({ f, data: JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8')) }));
const find = (col, id) => { for (const x of files) { const arr = x.data[col] || []; const i = arr.findIndex((it) => it.id === id); if (i >= 0) return { file: x, arr, i }; } return null; };

const applied = [], stale = [], missing = [];
for (const [col, items] of Object.entries(pack.content || {})) {
  for (const r of items) {
    if (r.reviewStatus !== 'reviewed' && r.reviewStatus !== 'published') continue;
    if (!r.reviewedBy || !r.reviewedAt || !r.reviewedHash) { stale.push(col + '/' + r.id + ' (missing reviewer, date or fingerprint)'); continue; }
    const hit = find(col, r.id);
    if (!hit) { missing.push(col + '/' + r.id); continue; }
    const current = hit.arr[hit.i];
    if (reviewHash(current) !== r.reviewedHash) { stale.push(col + '/' + r.id + ' (content changed after sign-off)'); continue; }
    const next = Object.assign({}, current, { reviewStatus: r.reviewStatus, reviewedBy: r.reviewedBy, reviewedAt: r.reviewedAt, reviewedHash: r.reviewedHash });
    if (r.reviewNote) next.reviewNote = r.reviewNote; else delete next.reviewNote;
    hit.arr[hit.i] = next;
    hit.file.changed = true;
    applied.push(col + '/' + r.id + ' by ' + r.reviewedBy + ' on ' + String(r.reviewedAt).slice(0, 10));
  }
}
if (!DRY) for (const x of files) if (x.changed) fs.writeFileSync(path.join(SRC, x.f), JSON.stringify(x.data, null, 2) + '\n');
console.log((DRY ? 'Would apply ' : 'Applied ') + applied.length + ' review(s):\n  ' + (applied.join('\n  ') || '(none)'));
if (stale.length) console.log('Skipped ' + stale.length + ' stale sign-off(s) — review these again:\n  ' + stale.join('\n  '));
if (missing.length) console.log('Skipped ' + missing.length + ' item(s) not in the core content:\n  ' + missing.join('\n  '));
if (!DRY && applied.length) console.log('Next: node build.js && node tests/run.js, then commit src/content, dist and cloud-boardroom.html.');
process.exit(stale.length && !applied.length ? 1 : 0);
