/* CLOUD BOARDROOM content packs: validation (schema 2), checksum, dry-run diff, merge by permanent id (newer wins). */
const PACK_FORMAT = 'cloud-boardroom-pack';
const COLLECTIONS = ['decisions', 'architectures', 'guardrails', 'objections', 'artifacts', 'controlMappings'];
const ORIGINS = ['generated-practice', 'synthetic-case', 'sanitized-real'];
const REVIEW_STATUSES = ['draft', 'reviewed', 'published'];
const PERSONAS = ['strategy', 'platform', 'security'];
const PANEL_PERSONAS = ['ciso', 'cfo', 'platform-lead', 'app-owner'];
const ARTIFACT_TYPES = ['memo', 'board-slide', 'no-to-vp', 'post-incident', 'cost-pitch'];
const GUARD_TYPES_ALLOWED = ['preventive', 'detective', 'reactive'];
const ARCH_SECTIONS = ['Context and constraints', 'Target architecture', 'Key decisions and trade-offs', 'Security and compliance', 'Reliability and DR', 'Cost and operations', 'Migration and adoption'];

function packChecksum(content) { return sha256(canonical(content)); }

/* Validate a pack envelope. opts.core = true also enforces the v1 core-pack targets. */
function validatePack(env, opts) {
  const errors = [], warnings = [], counts = {};
  if (!env || typeof env !== 'object') return { ok: false, errors: ['Not a JSON object'], warnings, counts };
  if (env.format !== PACK_FORMAT) errors.push('format must be "' + PACK_FORMAT + '"');
  if (!/^[a-z0-9][a-z0-9.-]{1,63}$/.test(env.packId || '')) errors.push('packId must be lower-case letters, digits, dots or dashes');
  if (!/^\d+\.\d+\.\d+$/.test(env.packVersion || '')) errors.push('packVersion must look like 1.2.3');
  if (!env.title) errors.push('title is required');
  if (!/^\d{4}-\d{2}-\d{2}/.test(env.publishedAt || '')) errors.push('publishedAt must be an ISO date');
  if (typeof env.minAppSchema !== 'number') errors.push('minAppSchema must be a number');
  else if (env.minAppSchema > APP.schema) errors.push('Pack needs app schema ' + env.minAppSchema + '; this app is ' + APP.schema);
  else if (env.minAppSchema < PACK_SCHEMA) errors.push('Pack declares schema ' + env.minAppSchema + '; schema ' + PACK_SCHEMA + ' (brownfield + stakeholder context) is required');
  const c = env.content;
  if (!c || typeof c !== 'object') { errors.push('content object is missing'); return { ok: false, errors, warnings, counts }; }
  for (const k of Object.keys(c)) if (!COLLECTIONS.includes(k)) errors.push('Unknown collection "' + k + '"');
  if (!env.checksum || env.checksum.alg !== 'SHA-256' || !env.checksum.value) errors.push('checksum { alg: "SHA-256", value } is required');
  else if (packChecksum(c) !== env.checksum.value) errors.push('Checksum mismatch: content was altered or the checksum is wrong');

  for (const k of COLLECTIONS) {
    const arr = c[k];
    if (arr == null) continue;
    if (!Array.isArray(arr)) { errors.push(k + ' must be an array'); continue; }
    counts[k] = arr.length;
    const ids = new Set();
    arr.forEach((it, i) => {
      const where = k + '[' + i + ']' + (it && it.id ? ' (' + it.id + ')' : '');
      if (!it || typeof it !== 'object') { errors.push(where + ' is not an object'); return; }
      if (!/^[a-z0-9][a-z0-9-]{2,79}$/.test(it.id || '')) errors.push(where + ': id must be a lower-case slug');
      if (ids.has(it.id)) errors.push(where + ': duplicate id');
      ids.add(it.id);
      if (!ORIGINS.includes(it.origin)) errors.push(where + ': origin must be one of ' + ORIGINS.join(', '));
      if (!REVIEW_STATUSES.includes(it.reviewStatus)) errors.push(where + ': reviewStatus must be one of ' + REVIEW_STATUSES.join(', '));
      if (it.origin === 'sanitized-real' && !it.sanitizationNote) errors.push(where + ': sanitized-real items need a sanitizationNote');

      if (k === 'decisions') {
        if (!PERSONAS.includes(it.persona)) errors.push(where + ': persona must be one of ' + PERSONAS.join(', '));
        if (!Array.isArray(it.options) || it.options.length < 2) errors.push(where + ': needs at least 2 options');
        else it.options.forEach((o, i) => {
          if (!o || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(o.id || '')) errors.push(where + '.options[' + i + ']: id must be a short lower-case slug');
          if (!isStr(o && o.name)) errors.push(where + '.options[' + i + ']: name is required (the app shows options by name)');
        });
        if (Array.isArray(it.criteria)) it.criteria.forEach((c, i) => { if (!isStr(c && c.name) || typeof (c && c.weight) !== 'number') errors.push(where + '.criteria[' + i + ']: needs a name and a numeric weight'); });
        if (!Array.isArray(it.criteria) || it.criteria.length < 2) errors.push(where + ': needs at least 2 criteria');
        else { const sum = it.criteria.reduce((s, x) => s + (x.weight || 0), 0); if (sum !== 100) errors.push(where + ': criteria weights sum to ' + sum + ', expected 100'); }
        if (it.optionCount != null && it.options && it.optionCount !== it.options.length) errors.push(where + ': optionCount ' + it.optionCount + ' does not match ' + it.options.length + ' options');
        if (it.criteriaCount != null && it.criteria && it.criteriaCount !== it.criteria.length) errors.push(where + ': criteriaCount ' + it.criteriaCount + ' does not match ' + it.criteria.length + ' criteria');
        for (const f of ['context', 'modelJustification', 'preMortem']) if (!it[f]) errors.push(where + ': ' + f + ' is required');
        if (!it.revisitTrigger || !it.revisitTrigger.type) errors.push(where + ': revisitTrigger is required');
        const bf = validateBrownfield(it.brownfieldConstraints, where, errors);
        validateViolates(it.options, bf, where, errors);
        if (!it.rubricNotes || !isStr(it.rubricNotes.brownfieldFit)) errors.push(where + ': rubricNotes.brownfieldFit is required (what working within the constraints looks like)');
        if (it.boardroom !== undefined) {
          if (env.minAppSchema < SCHEMA_3) errors.push(where + ': boardroom fields need the pack to declare minAppSchema ' + SCHEMA_3);
          validateBoardroom(it, where, errors, warnings);
        }
      }
      if (k === 'architectures') {
        if (!Array.isArray(it.modelAnswer) || it.modelAnswer.length !== 7) errors.push(where + ': modelAnswer must have exactly 7 sections');
        else if (!it.modelAnswer.every((x) => isStr(x))) errors.push(where + ': modelAnswer sections must be plain text, one string per section, in order');
        if (!isStr(it.scenario)) errors.push(where + ': scenario is required');
        if (!Array.isArray(it.pitfalls) || !it.pitfalls.every(isStr)) errors.push(where + ': pitfalls must be a list of text');
        if (!isStrList(it.constraints, 1)) errors.push(where + ': constraints are required');
        validateBrownfield(it.brownfieldConstraints, where, errors);
        validateArchRubric(it.rubric, where, errors);
      }
      if (k === 'objections') {
        if (!PANEL_PERSONAS.includes(it.persona)) errors.push(where + ': persona must be one of ' + PANEL_PERSONAS.join(', '));
        if (!isStr(it.prompt)) errors.push(where + ': prompt is required');
        validateStakeholderContext(it.stakeholderContext, where, errors);
      }
      if (k === 'artifacts') {
        if (!ARTIFACT_TYPES.includes(it.type)) errors.push(where + ': type must be one of ' + ARTIFACT_TYPES.join(', '));
        if (!isStr(it.exemplar)) errors.push(where + ': exemplar is required');
        validateStakeholderContext(it.stakeholderContext, where, errors);
        if (Array.isArray(it.rubric) && it.rubric.length && !it.rubric.some((r) => r.id === 'stakeholder')) errors.push(where + ': a custom rubric must include the "stakeholder" dimension');
      }
      if (k === 'guardrails') {
        if (!GUARD_TYPES_ALLOWED.includes(it.type)) errors.push(where + ': type must be one of ' + GUARD_TYPES_ALLOWED.join(', '));
        if (typeof it.mappingVerified !== 'boolean') errors.push(where + ': mappingVerified must be true or false');
        validateVerification(it.verification, where, errors, [['csfCategoriesCheckedAt', 'csfSource'], ['cisMappingCheckedAt', 'cisSource']]);
      }
      for (const u of [].concat(it.sources || [], it.source || [], it.sourceUrl || [])) if (!/^https:\/\/[^\s"'<>]+$/i.test(String(u))) errors.push(where + ': sources must be https URLs (got "' + String(u).slice(0, 40) + '")');
      validateAddendum(k, it, where, errors, warnings);
      if (it.reviewStatus === 'reviewed' || it.reviewStatus === 'published') {
        if (!isStr(it.reviewedBy)) errors.push(where + ': reviewed items need reviewedBy (the person who signed off)');
        if (!ISO_DATE.test(String(it.reviewedAt || '').slice(0, 10))) errors.push(where + ': reviewed items need reviewedAt (YYYY-MM-DD)');
        if (!/^[0-9a-f]{64}$/.test(it.reviewedHash || '')) errors.push(where + ': reviewed items need reviewedHash (the fingerprint of the reviewed content)');
        else if (it.reviewedHash !== reviewHash(it)) warnings.push(where + ': content changed after it was reviewed; it will show as draft with a stale review');
      }
      if (k === 'controlMappings') {
        if (typeof it.verified !== 'boolean') errors.push(where + ': verified must be true or false');
        if (it.verified && !it.lastVerified) errors.push(where + ': verified rows need lastVerified');
        if (!it.verified && it.lastVerified) errors.push(where + ': lastVerified set on an unverified row');
        for (const f of ['coverage', 'evidence']) if (it[f] !== null && it[f] !== undefined && !it.verified) errors.push(where + ': ' + f + ' must stay null until verified (unknown is not a guess)');
        validateVerification(it.verification, where, errors, [['categoryIdVerifiedAt', 'categoryIdSource'], ['cisMappingVerifiedAt', 'cisMappingSource']]);
      }
    });
  }
  if (opts && opts.core) checkCoreTargets(c, errors);

  // Customer-data scan.
  for (const k of COLLECTIONS) (c[k] || []).forEach((it) => {
    if (!it || typeof it !== 'object') return;
    const f = scanCustomerData(it);
    if (!f.length) return;
    if (it.origin === 'sanitized-real' && it.sanitizationNote) warnings.push(k + '/' + it.id + ': ' + f.length + ' data-like pattern(s) allowed by sanitization note');
    else errors.push(k + '/' + it.id + ': looks like customer data (' + Array.from(new Set(f.map((x) => x.kind))).join(', ') + ') at ' + f[0].path);
  });
  return { ok: errors.length === 0, errors, warnings, counts };
}

/* ---- Merge (unchanged from schema 1) ---- */
function stamp(item, env) { return Object.assign({}, item, { _src: { packId: env.packId, packVersion: env.packVersion, publishedAt: env.publishedAt } }); }
function semverCmp(a, b) { const pa = a.split('.').map(Number), pb = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if (pa[i] !== pb[i]) return pa[i] - pb[i]; } return 0; }
function stripSrc(it) { const o = Object.assign({}, it); delete o._src; return o; }
function isNewer(env, existing) {
  const s = existing._src || {};
  if (s.packId === env.packId) return semverCmp(env.packVersion, s.packVersion || '0.0.0') > 0;
  return String(env.publishedAt) > String(s.publishedAt || '');
}
function diffPack(env, lib) {
  const out = { added: [], changed: [], unchanged: [], skipped: [] };
  for (const k of COLLECTIONS) for (const it of env.content[k] || []) {
    const ex = (lib[k] || []).find((x) => x.id === it.id);
    const ref = { collection: k, id: it.id, title: it.title || it.prompt || it.csfCategory || it.id };
    if (!ex) out.added.push(ref);
    else if (canonical(stripSrc(ex)) === canonical(it)) out.unchanged.push(ref);
    else if (isNewer(env, ex)) out.changed.push(ref);
    else out.skipped.push(Object.assign(ref, { reason: 'library already has a newer or equal version' }));
  }
  return out;
}
function mergePack(env, lib) {
  for (const k of COLLECTIONS) {
    lib[k] = lib[k] || [];
    for (const it of env.content[k] || []) {
      const i = lib[k].findIndex((x) => x.id === it.id);
      if (i < 0) lib[k].push(stamp(it, env));
      else if (canonical(stripSrc(lib[k][i])) !== canonical(it) && isNewer(env, lib[k][i])) lib[k][i] = stamp(it, env);
    }
  }
  return lib;
}
function rebuildLibrary() {
  const lib = {}; COLLECTIONS.forEach((k) => { lib[k] = []; });
  if (S.corePack) mergePack(S.corePack, lib);
  for (const p of (S.bundledPacks || [])) mergePack(p, lib);
  const packs = S.packs.slice().sort((a, b) => String(a.publishedAt).localeCompare(String(b.publishedAt)) || semverCmp(a.packVersion, b.packVersion));
  for (const p of packs) mergePack(p, lib);
  S.lib = lib;
}
function loadCorePack() {
  const el = document.getElementById('core-pack');
  if (!el) { S.packStatus.core = { ok: false, errors: ['Core pack missing from the build'] }; return; }
  try {
    const env = JSON.parse(el.textContent);
    const v = validatePack(env, { core: true });
    S.packStatus.core = { ok: v.ok, errors: v.errors, counts: v.counts, checksum: env.checksum && env.checksum.value, packVersion: env.packVersion, verified: v.ok };
    if (v.ok) S.corePack = env;
  } catch (e) { S.packStatus.core = { ok: false, errors: ['Core pack does not parse: ' + e.message] }; }
}
function loadBundledPacks() {
  S.bundledPacks = [];
  const el = document.getElementById('bundled-packs');
  if (!el) return;
  let arr;
  try { arr = JSON.parse(el.textContent); } catch (e) { return; }
  if (!Array.isArray(arr)) arr = [arr];
  for (const env of arr) {
    if (!env || !env.packId) continue;
    const v = validatePack(env);
    S.packStatus[env.packId] = { ok: v.ok, errors: v.errors, counts: v.counts, checksum: env.checksum && env.checksum.value, packVersion: env.packVersion, title: env.title, bundled: true };
    if (v.ok) S.bundledPacks.push(env);
  }
}
function libItem(collection, id) { return (S.lib[collection] || []).find((x) => x.id === id); }
