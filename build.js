#!/usr/bin/env node
/* CLOUD BOARDROOM build.
 * Stitches the files listed in src/manifest.json into one offline HTML file.
 * Refuses to build on missing, orphaned, duplicated or unparseable files,
 * or if the concatenated script does not compile.
 *
 * Usage: node build.js [--src <dir>] [--out <dir>] [--check]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const ROOT = __dirname;
const SRC = path.resolve(opt('--src', path.join(ROOT, 'src')));
const OUT = path.resolve(opt('--out', path.join(ROOT, 'dist')));
const CHECK_ONLY = args.includes('--check');
const MAX_BYTES = 4 * 1024 * 1024;

const errors = [];
const fail = (m) => errors.push(m);

function walk(dir, base = dir) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walk(p, base));
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

function main() {
  const manifestPath = path.join(SRC, 'manifest.json');
  if (!fs.existsSync(manifestPath)) { fail('src/manifest.json is missing'); return finish(); }
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
  catch (e) { fail('src/manifest.json does not parse: ' + e.message); return finish(); }

  const listed = ['manifest.json', manifest.shell, ...(manifest.css || []), ...(manifest.js || []), ...(manifest.content || []), ...(manifest.bundledPacks || []), ...(manifest.static || []), manifest.favicon];
  const seen = new Set();
  for (const f of listed) {
    if (!f) { fail('manifest has an empty entry'); continue; }
    if (seen.has(f)) fail('duplicated in manifest: ' + f);
    seen.add(f);
    if (!fs.existsSync(path.join(SRC, f))) fail('missing file listed in manifest: ' + f);
  }
  for (const f of walk(SRC)) {
    if (!seen.has(f)) fail('orphaned file not listed in manifest: src/' + f);
  }
  if (errors.length) return finish();

  const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
  // The one canonical() the app uses; the checksum is computed with the app's own sha256 as well.
  const integrity = require(path.join(SRC, 'core', 'canonical.js'));
  const canonical = integrity.canonical;

  // JS: each file must parse on its own.
  const jsParts = [];
  for (const f of manifest.js) {
    const code = read(f);
    try { new vm.Script(code, { filename: f }); }
    catch (e) { fail('JS does not parse: ' + f + ' — ' + e.message); }
    jsParts.push('/* ---- ' + f + ' ---- */\n' + code);
  }
  // Content: each file must be JSON with only known collections.
  const KNOWN = ['decisions', 'architectures', 'guardrails', 'objections', 'artifacts', 'controlMappings'];
  const content = {}; KNOWN.forEach((k) => { content[k] = []; });
  for (const f of manifest.content || []) {
    let obj;
    try { obj = JSON.parse(read(f)); }
    catch (e) { fail('content JSON does not parse: ' + f + ' — ' + e.message); continue; }
    for (const k of Object.keys(obj)) {
      if (!KNOWN.includes(k)) { fail('unknown collection "' + k + '" in ' + f); continue; }
      content[k] = content[k].concat(obj[k]);
    }
  }
  // Duplicate ids inside the core pack.
  for (const k of KNOWN) {
    const ids = new Set();
    for (const it of content[k]) {
      if (!it.id) fail('item without id in ' + k);
      else if (ids.has(it.id)) fail('duplicate id in ' + k + ': ' + it.id);
      ids.add(it.id);
    }
  }
  if (errors.length) return finish();

  const script = '"use strict";\n' + jsParts.join('\n');
  try { new vm.Script(script, { filename: 'bundle.js' }); }
  catch (e) { fail('concatenated script does not compile: ' + e.message); return finish(); }

  const pk = manifest.corePack || {};
  const pack = {
    format: 'cloud-boardroom-pack',
    packId: pk.packId || 'core',
    packVersion: pk.packVersion || '1.0.0',
    title: pk.title || 'Core pack',
    publishedAt: pk.publishedAt || '2026-12-02',
    minAppSchema: pk.minAppSchema || 1,
    checksum: { alg: 'SHA-256', value: integrity.sha256(canonical(content)) },
    content,
  };
  const packJson = JSON.stringify(pack).replace(/</g, '\\u003c');
  // Bundled packs: verify each checksum, then collect for inlining so no import is needed.
  const bundledPacks = [];
  for (const f of (manifest.bundledPacks || [])) {
    let env;
    try { env = JSON.parse(read(f)); }
    catch (e) { fail('bundled pack does not parse: ' + f + ' — ' + e.message); continue; }
    if (!env || !env.content || !env.checksum || !env.packId || !env.packVersion || !env.title || !env.publishedAt) { fail('bundled pack missing envelope fields: ' + f); continue; }
    const calc = integrity.sha256(canonical(env.content));
    if (env.checksum.alg !== 'SHA-256' || !env.checksum.value || calc !== env.checksum.value) fail('bundled pack checksum mismatch: ' + f);
    bundledPacks.push(env);
  }
  const bundledJson = JSON.stringify(bundledPacks).replace(/</g, '\\u003c');

  const css = manifest.css.map((f) => '/* ---- ' + f + ' ---- */\n' + read(f)).join('\n');
  const safeScript = script.replace(/<\/script/gi, '<\\/script');
  // The shell wraps the script as "<script>\n{{SCRIPT}}\n</script>", so the hashed text includes those newlines.
  const hash = crypto.createHash('sha256').update('\n' + safeScript + '\n', 'utf8').digest('base64');
  const csp = [
    "default-src 'none'",
    "script-src 'sha256-" + hash + "'",
    "style-src 'unsafe-inline'",
    "img-src 'self' data: blob:",
    'connect-src https:',
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

  let shell = read(manifest.shell);
  for (const t of ['{{CSP}}', '{{CSS}}', '{{PACK}}', '{{SCRIPT}}', '{{VERSION}}', '{{BUNDLED_PACKS}}', '{{FAVICON}}']) {
    if (!shell.includes(t)) fail('shell is missing placeholder ' + t);
  }
  if (errors.length) return finish();
  const html = shell
    .split('{{CSP}}').join(csp)
    .split('{{VERSION}}').join(manifest.version || '1.0.0')
    // Inlined so the tab icon also shows for the downloaded single-file copy, which has no icon files beside it.
    .split('{{FAVICON}}').join('data:image/png;base64,' + fs.readFileSync(path.join(SRC, manifest.favicon)).toString('base64'))
    .replace('{{CSS}}', () => css)
    .replace('{{PACK}}', () => packJson)
    .replace('{{BUNDLED_PACKS}}', () => bundledJson)
    .replace('{{SCRIPT}}', () => safeScript);

  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > MAX_BYTES) fail('output is ' + bytes + ' bytes, over the 4 MB budget');
  if (errors.length) return finish();

  if (!CHECK_ONLY) {
    fs.mkdirSync(path.join(OUT, 'packs'), { recursive: true });
    fs.writeFileSync(path.join(OUT, 'cloud-boardroom.html'), html);
    fs.writeFileSync(path.join(OUT, 'index.html'), html);
    // The download copy at the repository root comes from the same build, never by hand.
    if (OUT === path.join(ROOT, 'dist')) fs.writeFileSync(path.join(ROOT, 'cloud-boardroom.html'), html);
    fs.writeFileSync(path.join(OUT, 'packs', 'core-pack.json'), JSON.stringify(pack, null, 2));
    for (const env of bundledPacks) fs.writeFileSync(path.join(OUT, 'packs', env.packId + '.json'), JSON.stringify(env, null, 2));
    // Web manifest and app icons, for Install / Add to Home Screen on the hosted copy.
    for (const f of manifest.static || []) fs.copyFileSync(path.join(SRC, f), path.join(OUT, path.basename(f)));
  }
  const counts = KNOWN.map((k) => k + '=' + content[k].length).join(' ');
  console.log('build ok: ' + (bytes / 1024).toFixed(0) + ' KB, ' + manifest.js.length + ' JS files, ' + counts + (bundledPacks.length ? ', bundled: ' + bundledPacks.map((p) => p.packId + '@' + p.packVersion).join(', ') : '') + (CHECK_ONLY ? ' (check only)' : ''));
  return finish();
}

function finish() {
  if (errors.length) {
    console.error('build refused:\n  - ' + errors.join('\n  - '));
    process.exitCode = 1;
  }
}

main();
