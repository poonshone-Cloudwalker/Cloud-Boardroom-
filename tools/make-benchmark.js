#!/usr/bin/env node
/* Build a CLOUD BOARDROOM benchmark pack from contribution files people exported from Peer benchmarks.
 * Reads the case library (core content plus bundled packs) so every entry is checked against the case version it was
 * made on. Publishes only cases with at least --k contributors (never fewer than 10) and folds any choice made by
 * fewer than 3 people into "other". Nothing else about a contributor is kept.
 * Usage: node tools/make-benchmark.js <file-or-folder>... --id <benchmark-id> --title "<title>" [--k 10]
 *        [--version 1.0.0] [--published YYYY-MM-DD] [--out benchmark.json] [--src <dir>] */
'use strict';
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const valued = new Set(['--id', '--title', '--k', '--version', '--published', '--out', '--src']);
const inputs = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
const SRC = path.resolve(opt('src', path.join(__dirname, '..', 'src')));
const { canonical, sha256, reviewHash } = require(path.join(SRC, 'core', 'canonical.js'));
const bench = require(path.join(SRC, 'core', 'benchmark.js'));
function fail(m) { console.error('make-benchmark refused: ' + m); process.exit(1); }
if (!inputs.length) fail('give one or more contribution files or folders');
const id = opt('id'); const title = opt('title');
if (!id || !/^[a-z0-9][a-z0-9-]{2,60}$/.test(id)) fail('give --id in lower-case letters, digits and dashes');
if (!title) fail('give --title');
const k = parseInt(opt('k', String(bench.BENCH_MIN_COHORT)), 10);
if (!(k >= bench.BENCH_MIN_COHORT)) fail('--k cannot be below ' + bench.BENCH_MIN_COHORT);

const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
const cases = [];
for (const f of manifest.content || []) cases.push(...(JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8')).decisions || []));
for (const f of manifest.bundledPacks || []) cases.push(...((JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8')).content || {}).decisions || []));

const files = [];
for (const p of inputs) {
  const st = fs.statSync(p);
  if (st.isDirectory()) for (const f of fs.readdirSync(p).sort()) { if (f.endsWith('.json')) files.push(path.join(p, f)); }
  else files.push(p);
}
const contribs = [];
for (const f of files) { try { contribs.push(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch (e) { console.log('Skipped ' + path.basename(f) + ': not JSON'); } }
const { pack, rejected, suppressed } = bench.benchAggregate(contribs, cases, { id, title, k, version: opt('version', '1.0.0'), publishedAt: opt('published', new Date().toISOString().slice(0, 10)) }, reviewHash, canonical, sha256);
console.log('Read ' + files.length + ' file(s) from ' + pack.contributors + ' contributor(s).');
if (rejected.length) console.log('Dropped ' + rejected.length + ' entr(ies):\n  ' + rejected.join('\n  '));
if (suppressed.length) console.log('Not published, below the privacy floor of ' + pack.minCohort + ':\n  ' + suppressed.join('\n  '));
const n = Object.keys(pack.cases).length;
if (!n) fail('no case reached ' + pack.minCohort + ' contributors; nothing to publish');
const out = opt('out', id + '.json');
fs.writeFileSync(out, JSON.stringify(pack, null, 2) + '\n');
console.log('Wrote ' + out + ': ' + n + ' case(s). People import it in Peer benchmarks.');
