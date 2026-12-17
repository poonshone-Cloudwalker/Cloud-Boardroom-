#!/usr/bin/env node
/* Apply a CLOUD BOARDROOM review pack (exported from Content review) to the library sources: the core
 * content in src/content and the bundled packs in src/packs.
 *  - Provider-fact checks: each dated mechanic in the pack is matched to the same provider, statement and
 *    source in the current content and gets its verifiedAt date. A fact whose wording or source changed
 *    since it was checked is skipped.
 *  - Case sign-offs: refused when the fingerprint no longer matches the current content (stale review), or
 *    when the case still has provider facts nobody has checked.
 * Bundled packs are edited in place, keeping their layout, and get a new checksum and a patch version bump.
 * Usage: node tools/apply-reviews.js <review-pack.json> [--src <dir>] [--dry-run]
 * Then run: node build.js && node tests/run.js, and commit. */
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const args = process.argv.slice(2);
const packPath = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--src');
const srcIdx = args.indexOf('--src');
const SRC = path.resolve(srcIdx >= 0 ? args[srcIdx + 1] : path.join(__dirname, '..', 'src'));
const DRY = args.includes('--dry-run');
const { canonical, sha256, reviewHash } = require(path.join(SRC, 'core', 'canonical.js'));
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function fail(msg) { console.error('apply-reviews refused: ' + msg); process.exit(1); }
if (!packPath) fail('give the path to a review pack JSON file');
let pack;
try { pack = JSON.parse(fs.readFileSync(packPath, 'utf8')); } catch (e) { fail('cannot read pack: ' + e.message); }
if (pack.format !== 'cloud-boardroom-pack') fail('not a CLOUD BOARDROOM pack');
if (!pack.checksum || sha256(canonical(pack.content)) !== pack.checksum.value) fail('checksum mismatch: the pack was altered');

const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
const load = (f, bundled) => { const text = fs.readFileSync(path.join(SRC, f), 'utf8'); const data = JSON.parse(text); return { f, bundled, text, data, items: bundled ? data.content : data, edits: [] }; };
const files = (manifest.content || []).map((f) => load(f, false)).concat((manifest.bundledPacks || []).map((f) => load(f, true)));
const find = (col, id) => { for (const x of files) { const arr = (x.items && x.items[col]) || []; const i = arr.findIndex((it) => it.id === id); if (i >= 0) return { file: x, arr, i }; } return null; };
const mechanicsOf = (it) => { const out = []; const dl = it && it.boardroom && it.boardroom.dialects; if (dl && typeof dl === 'object') for (const [p, d] of Object.entries(dl)) (d && Array.isArray(d.mechanics) ? d.mechanics : []).forEach((m) => out.push({ p, m })); return out; };

const applied = [], facts = [], stale = [], missing = [], factSkips = [];
for (const [col, items] of Object.entries(pack.content || {})) {
  for (const r of items) {
    const hit = find(col, r.id);
    const isReview = r.reviewStatus === 'reviewed' || r.reviewStatus === 'published';
    const dated = mechanicsOf(r).filter((x) => x.m && x.m.verifiedAt);
    if (!hit) { if (isReview || dated.length) missing.push(col + '/' + r.id); continue; }
    const current = JSON.parse(JSON.stringify(hit.arr[hit.i]));
    // 1. Provider facts first: dates never change a case fingerprint.
    const cur = mechanicsOf(current);
    for (const { p, m } of dated) {
      if (!DATE.test(String(m.verifiedAt))) { factSkips.push(r.id + '/' + p + ' (date is not YYYY-MM-DD)'); continue; }
      const t = cur.find((x) => x.p === p && x.m.statement === m.statement && x.m.source === m.source);
      if (!t) { factSkips.push(r.id + '/' + p + ' (fact changed after it was checked: "' + String(m.statement).slice(0, 60) + '…")'); continue; }
      if (t.m.verifiedAt) continue;
      t.m.verifiedAt = m.verifiedAt;
      hit.file.edits.push({ kind: 'fact', id: r.id, statement: m.statement, date: m.verifiedAt });
      facts.push(r.id + '/' + p + ' checked ' + m.verifiedAt);
    }
    // 2. Case sign-off.
    if (isReview) {
      if (!r.reviewedBy || !r.reviewedAt || !r.reviewedHash) stale.push(col + '/' + r.id + ' (missing reviewer, date or fingerprint)');
      else if (reviewHash(current) !== r.reviewedHash) stale.push(col + '/' + r.id + ' (content changed after sign-off)');
      else if (cur.some((x) => !x.m.verifiedAt)) stale.push(col + '/' + r.id + ' (' + cur.filter((x) => !x.m.verifiedAt).length + ' provider fact(s) not checked yet)');
      else {
        Object.assign(current, { reviewStatus: r.reviewStatus, reviewedBy: r.reviewedBy, reviewedAt: r.reviewedAt, reviewedHash: r.reviewedHash });
        if (r.reviewNote) current.reviewNote = r.reviewNote; else delete current.reviewNote;
        hit.file.edits.push({ kind: 'review', id: r.id, r });
        applied.push(col + '/' + r.id + ' by ' + r.reviewedBy + ' on ' + String(r.reviewedAt).slice(0, 10));
      }
    }
    hit.arr[hit.i] = current;
  }
}

/* Bundled packs: edit the text in place so a hand-laid-out pack keeps its layout, then check that the text
 * parses to exactly the edited data; if it does not, fall back to rewriting the file. */
function patchText(x) {
  let t = x.text;
  const at = (needle, from) => { const i = t.indexOf(needle, from); if (i < 0) throw new Error('not found: ' + needle.slice(0, 60)); return i; };
  const swap = (i, oldS, newS) => { t = t.slice(0, i) + newS + t.slice(i + oldS.length); };
  for (const e of x.edits) {
    const start = at('"id": ' + JSON.stringify(e.id));
    if (e.kind === 'fact') {
      const s = at('"statement": ' + JSON.stringify(e.statement), start);
      const v = at('"verifiedAt": null', s);
      swap(v, '"verifiedAt": null', '"verifiedAt": ' + JSON.stringify(e.date));
    } else {
      const v = at('"reviewStatus": "draft"', start);
      const r = e.r;
      const fields = ['"reviewStatus": ' + JSON.stringify(r.reviewStatus), '"reviewedBy": ' + JSON.stringify(r.reviewedBy), '"reviewedAt": ' + JSON.stringify(r.reviewedAt), '"reviewedHash": ' + JSON.stringify(r.reviewedHash)];
      if (r.reviewNote) fields.push('"reviewNote": ' + JSON.stringify(r.reviewNote));
      const indent = (t.slice(t.lastIndexOf('\n', v) + 1, v).match(/^\s*/) || [''])[0];
      swap(v, '"reviewStatus": "draft"', fields.join(',\n' + indent));
    }
  }
  const ver = String(x.data.packVersion).split('.').map(Number);
  const nextVersion = ver.length === 3 && ver.every(Number.isInteger) ? ver[0] + '.' + ver[1] + '.' + (ver[2] + 1) : x.data.packVersion;
  t = t.replace('"packVersion": ' + JSON.stringify(x.data.packVersion), '"packVersion": ' + JSON.stringify(nextVersion));
  t = t.replace(x.data.checksum.value, sha256(canonical(x.data.content)));
  x.data.packVersion = nextVersion;
  x.data.checksum.value = sha256(canonical(x.data.content));
  assert.deepStrictEqual(JSON.parse(t), x.data);
  return t;
}
const written = [];
for (const x of files) {
  if (!x.edits.length) continue;
  let out;
  if (x.bundled) {
    try { out = patchText(x); }
    catch (e) { out = JSON.stringify(x.data, null, 2) + '\n'; console.log('Note: rewrote ' + x.f + ' in full (' + e.message.split('\n')[0] + ')'); }
  } else out = JSON.stringify(x.data, null, 2) + '\n';
  written.push(x.f + (x.bundled ? ' (now ' + x.data.packVersion + ', new checksum)' : ''));
  if (!DRY) fs.writeFileSync(path.join(SRC, x.f), out);
}
const v = DRY ? 'Would apply ' : 'Applied ';
console.log(v + facts.length + ' provider-fact check(s)' + (facts.length ? ':\n  ' + facts.join('\n  ') : ''));
console.log(v + applied.length + ' review(s):\n  ' + (applied.join('\n  ') || '(none)'));
if (factSkips.length) console.log('Skipped ' + factSkips.length + ' fact check(s) — check these again:\n  ' + factSkips.join('\n  '));
if (stale.length) console.log('Skipped ' + stale.length + ' stale sign-off(s) — review these again:\n  ' + stale.join('\n  '));
if (missing.length) console.log('Skipped ' + missing.length + ' item(s) not in the library sources:\n  ' + missing.join('\n  '));
if (written.length) console.log((DRY ? 'Would write: ' : 'Wrote: ') + written.join(', '));
if (!DRY && written.length) console.log('Next: node build.js && node tests/run.js, then commit src, dist and cloud-boardroom.html.');
process.exit((stale.length || factSkips.length) && !applied.length && !facts.length ? 1 : 0);
