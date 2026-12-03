#!/usr/bin/env node
/* Assemble a CLOUD BOARDROOM content pack from AI-drafted JSON and validate it with the app's own validator.
 * Accepts: a bare content object ({"decisions":[...], ...}), a full pack envelope, or an AI reply that wraps the
 * JSON in prose or code fences. Adds the envelope and the SHA-256 checksum. Writes nothing if anything fails.
 * Usage: node tools/make-pack.js <draft.json|.txt> --id <pack-id> --title "<title>" [--version 1.0.0]
 *                                [--published YYYY-MM-DD] [--out <file>]
 * Then: import the pack in Settings & data (dry run first), read the "Needs human review" items, and sign off
 * what you stand behind in Content review. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const input = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const SRC = path.resolve(opt('--src', path.join(__dirname, '..', 'src')));
function die(msg) { console.error('make-pack refused: ' + msg); process.exit(1); }
if (!input) die('give the path to the drafted JSON');
const packId = opt('--id'); const title = opt('--title');
if (!packId || !title) die('--id and --title are required');

/* Pull the JSON out of an AI reply. */
function extractJson(text) {
  try { return JSON.parse(text); } catch (e) { /* try harder */ }
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) { try { return JSON.parse(fence[1]); } catch (e) { /* fall through */ } }
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a >= 0 && b > a) {
    // Walk forward from the first brace to the matching close, ignoring braces inside strings.
    let depth = 0, inStr = false, esc = false;
    for (let i = a; i <= b; i++) {
      const ch = text[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true; else if (ch === '{') depth++; else if (ch === '}' && --depth === 0) { try { return JSON.parse(text.slice(a, i + 1)); } catch (e) { break; } }
    }
  }
  die('could not find valid JSON in ' + input);
}
const raw = fs.readFileSync(input, 'utf8');
let content = extractJson(raw);
if (content && content.content && content.format) content = content.content;

// Load the app's own validator (same code the browser runs).
const ctx = { TextEncoder, console };
vm.createContext(ctx);
const files = ['core/util.js', 'core/canonical.js', 'core/redact.js', 'core/schema.js', 'core/packs.js'];
vm.runInContext(files.map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n') + '\nthis.__T = { validatePack, packChecksum, APP };', ctx);
const T = ctx.__T;

// AI-drafted content must arrive as draft, never self-reviewed.
const selfReviewed = [];
for (const [k, arr] of Object.entries(content || {})) for (const it of Array.isArray(arr) ? arr : []) {
  if (it && (it.reviewStatus !== 'draft' || it.reviewedBy || it.reviewedAt || it.reviewedHash)) selfReviewed.push(k + '/' + (it.id || '?'));
}

const pack = {
  format: 'cloud-boardroom-pack', packId, packVersion: opt('--version', '1.0.0'), title,
  publishedAt: opt('--published', new Date().toISOString().slice(0, 10)), minAppSchema: T.APP.schema,
  checksum: { alg: 'SHA-256', value: T.packChecksum(content) }, content,
};
const v = T.validatePack(pack);
const review = v.warnings.filter((w) => w.startsWith('Needs human review'));
const other = v.warnings.filter((w) => !w.startsWith('Needs human review'));
console.log('Items: ' + Object.entries(v.counts).map(([k, n]) => n + ' ' + k).join(', '));
if (selfReviewed.length) v.errors.push('AI-drafted items must be reviewStatus "draft" with no reviewedBy/reviewedAt/reviewedHash: ' + selfReviewed.join(', '));
if (v.errors.length) { console.error('\nErrors (' + v.errors.length + '), nothing written:\n  - ' + v.errors.join('\n  - ')); process.exit(1); }
const out = opt('--out', packId + '-' + pack.packVersion + '.json');
fs.writeFileSync(out, JSON.stringify(pack, null, 2) + '\n');
console.log('\nWrote ' + out + ' (checksum ' + pack.checksum.value.slice(0, 12) + '…)');
if (review.length) console.log('\nNeeds human review (' + review.length + '):\n  - ' + review.map((w) => w.replace(/^Needs human review: /, '')).join('\n  - '));
if (other.length) console.log('\nNotes (' + other.length + '):\n  - ' + other.join('\n  - '));
console.log('\nNext: Settings & data -> Import a content pack (dry run), then sign off what you stand behind in Content review.');
