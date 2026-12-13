#!/usr/bin/env node
/* Assemble a CLOUD BOARDROOM content pack from AI-drafted JSON and validate it with the app's own validator.
 * Accepts: a bare content object ({"decisions":[...], ...}), a full pack envelope, or an AI reply that wraps the
 * JSON in prose or code fences. Adds the envelope and the SHA-256 checksum. Writes nothing if anything fails.
 * Usage: node tools/make-pack.js <draft.json|.txt> --id <pack-id> --title "<title>" [--version 1.0.0]
 *                                [--published YYYY-MM-DD] [--out <file>] [--normalise]
 * --normalise fixes common AI shape slips mechanically (option title -> name, criterion label -> name,
 * hardConstraints -> constraints, model-answer objects -> strings, free-text secondaryCloud and aiWorkload ->
 * values with the text kept in a note). It never rewrites wording, and it logs every change.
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

/* --normalise: mechanical shape fixes for common AI drafting slips. Moves text, never rewrites it; every change is logged. */
const fixes = [];
function cloudEnum(text) {
  const t = String(text || '').toLowerCase();
  if (!t || /^none\b/.test(t)) return null;
  const hits = [['aws', /\baws\b|amazon/], ['gcp', /\bgcp\b|google/], ['azure', /\bazure\b|microsoft/]].filter(([, re]) => re.test(t)).map(([c]) => c);
  if (hits.length === 1 && !/xiaomi|device cloud|direct provider|data cent|on-prem/.test(t)) return hits[0];
  if (!hits.length && /data cent|on-prem|plant/.test(t)) return 'hybrid';
  return null; // a mix of estates is not one "second cloud": keep the text, leave the value empty
}
function normalise(c) {
  const CLOUDS = ['aws', 'gcp', 'azure', 'multi', 'hybrid'];
  const fixCloud = (where, h) => {
    if (h && typeof h.secondaryCloud === 'string' && !CLOUDS.includes(h.secondaryCloud)) {
      h.secondaryCloudNote = h.secondaryCloud; h.secondaryCloud = cloudEnum(h.secondaryCloud);
      fixes.push(where + ': secondaryCloud text -> ' + h.secondaryCloud + ' (text kept in secondaryCloudNote)');
    }
  };
  for (const d of c.decisions || []) {
    fixCloud(d.id, d.hyperscalerContext);
    const ai = d.rubricNotes && d.rubricNotes.aiWorkload;
    if (typeof ai === 'string') {
      const v = /^\s*yes\b/i.test(ai) ? true : /^\s*no\b/i.test(ai) ? false : null;
      if (v !== null) { d.rubricNotes.aiWorkloadNote = ai; d.rubricNotes.aiWorkload = v; fixes.push(d.id + ': aiWorkload text -> ' + v + ' (text kept in aiWorkloadNote)'); }
    }
    for (const o of d.options || []) if (o.name === undefined && typeof o.title === 'string') { o.name = o.title; delete o.title; fixes.push(d.id + '/' + o.id + ': option title -> name'); }
    for (const k of d.criteria || []) if (k.name === undefined && typeof k.label === 'string') { k.name = k.label; delete k.label; fixes.push(d.id + '/' + k.id + ': criterion label -> name'); }
  }
  for (const a of c.architectures || []) {
    fixCloud(a.id, a.hyperscalerContext);
    if (a.constraints === undefined && Array.isArray(a.hardConstraints)) { a.constraints = a.hardConstraints; delete a.hardConstraints; fixes.push(a.id + ': hardConstraints -> constraints'); }
    if (Array.isArray(a.constraints) && a.constraints.some((x) => x && typeof x === 'object')) { a.constraints = a.constraints.map((x) => (x && typeof x === 'object' ? x.statement : x)); fixes.push(a.id + ': constraint objects -> statements'); }
    if (Array.isArray(a.modelAnswer) && a.modelAnswer.every((x) => x && typeof x === 'object' && typeof x.body === 'string')) {
      const secs = a.modelAnswer.slice().sort((x, y) => x.section - y.section);
      if (secs.every((x, i) => x.section === i)) { a.modelAnswer = secs.map((x) => x.body); fixes.push(a.id + ': modelAnswer objects -> 7 strings in section order'); }
    }
  }
}
if (args.includes('--normalise')) normalise(content);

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

// Declare the lowest schema the content needs, so packs without schema-3 fields still import on 1.1.x apps.
const needsS3 = ((content && content.decisions) || []).some((d) => d && d.boardroom !== undefined);
const pack = {
  format: 'cloud-boardroom-pack', packId, packVersion: opt('--version', '1.0.0'), title,
  publishedAt: opt('--published', new Date().toISOString().slice(0, 10)), minAppSchema: needsS3 ? 3 : 2,
  checksum: { alg: 'SHA-256', value: T.packChecksum(content) }, content,
};
const v = T.validatePack(pack);
const review = v.warnings.filter((w) => w.startsWith('Needs human review'));
const other = v.warnings.filter((w) => !w.startsWith('Needs human review'));
if (fixes.length) console.log('Normalised (' + fixes.length + ' mechanical fixes, no wording changed):\n  - ' + fixes.join('\n  - ') + '\n');
console.log('Items: ' + Object.entries(v.counts).map(([k, n]) => n + ' ' + k).join(', '));
if (selfReviewed.length) v.errors.push('AI-drafted items must be reviewStatus "draft" with no reviewedBy/reviewedAt/reviewedHash: ' + selfReviewed.join(', '));
if (v.errors.length) { console.error('\nErrors (' + v.errors.length + '), nothing written:\n  - ' + v.errors.join('\n  - ')); process.exit(1); }
const out = opt('--out', packId + '-' + pack.packVersion + '.json');
fs.writeFileSync(out, JSON.stringify(pack, null, 2) + '\n');
console.log('\nWrote ' + out + ' (checksum ' + pack.checksum.value.slice(0, 12) + '…)');
if (review.length) console.log('\nNeeds human review (' + review.length + '):\n  - ' + review.map((w) => w.replace(/^Needs human review: /, '')).join('\n  - '));
if (other.length) console.log('\nNotes (' + other.length + '):\n  - ' + other.join('\n  - '));
console.log('\nNext: Settings & data -> Import a content pack (dry run), then sign off what you stand behind in Content review.');
