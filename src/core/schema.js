/* Pack schema v2: shared constants and validators for the v1 refinements.
 * - Brownfield constraints on decisions and architectures (legacy, contractual, M&A, skills).
 * - Stakeholder context on objections and artifacts (budget authority, timing, appetite, incentives, leverage).
 * - Verification metadata on guardrails and control mappings (unknown stays null, never guessed).
 * Loaded before core/packs.js; used by packs.js (validation) and scoring.js (rubric checks). */
const PACK_SCHEMA = 2;
const BROWNFIELD_TYPES = ['legacy-dependency', 'contractual-lock-in', 'm-and-a', 'skill-gap'];
const RISK_APPETITES = ['low', 'moderate', 'high'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/* v1 content targets: the core pack must hit these exactly; add-on packs are free. */
const CORE_PACK_TARGETS = {
  decisions: { total: 18, perKey: 'persona', per: { strategy: 6, platform: 6, security: 6 } },
  architectures: { total: 5 },
  objections: { total: 32, perKey: 'persona', per: { ciso: 8, cfo: 8, 'platform-lead': 8, 'app-owner': 8 } },
  artifacts: { total: 12 },
};

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isStrList = (v, min) => Array.isArray(v) && v.length >= (min || 0) && v.every(isStr);

/* brownfieldConstraints: [{ id, type, statement, negotiable, horizonMonths, owner }] — at least one. */
function validateBrownfield(list, where, errors) {
  if (!Array.isArray(list) || list.length < 1) { errors.push(where + ': needs at least one brownfield constraint (legacy, contractual, M&A or skills)'); return new Set(); }
  const ids = new Set();
  list.forEach((c, i) => {
    const w = where + '.brownfieldConstraints[' + i + ']';
    if (!c || typeof c !== 'object') { errors.push(w + ' is not an object'); return; }
    if (!/^bf-[a-z0-9-]{1,40}$/.test(c.id || '')) errors.push(w + ': id must look like bf-<slug>');
    if (ids.has(c.id)) errors.push(w + ': duplicate id ' + c.id);
    ids.add(c.id);
    if (!BROWNFIELD_TYPES.includes(c.type)) errors.push(w + ': type must be one of ' + BROWNFIELD_TYPES.join(', '));
    if (!isStr(c.statement) || c.statement.trim().split(/\s+/).length < 8) errors.push(w + ': statement must be a concrete sentence (8+ words)');
    if (typeof c.negotiable !== 'boolean') errors.push(w + ': negotiable must be true or false');
    if (c.horizonMonths !== null && !(Number.isInteger(c.horizonMonths) && c.horizonMonths > 0)) errors.push(w + ': horizonMonths must be a positive integer or null (unknown)');
    if (c.owner !== undefined && c.owner !== null && !isStr(c.owner)) errors.push(w + ': owner must be text or null');
  });
  return ids;
}

/* options[].violates must reference declared constraint ids. */
function validateViolates(options, ids, where, errors) {
  (options || []).forEach((o, i) => {
    if (o.violates === undefined) { errors.push(where + '.options[' + i + ']: violates[] is required (use [] when the option respects every constraint)'); return; }
    if (!Array.isArray(o.violates)) { errors.push(where + '.options[' + i + ']: violates must be an array'); return; }
    o.violates.forEach((v) => { if (!ids.has(v)) errors.push(where + '.options[' + i + ']: violates unknown constraint ' + v); });
  });
}

/* stakeholderContext: who holds the leverage, when money moves, and what they are rewarded for. */
function validateStakeholderContext(sc, where, errors) {
  const w = where + '.stakeholderContext';
  if (!sc || typeof sc !== 'object') { errors.push(w + ' is required'); return; }
  for (const k of ['stakeholder', 'budgetAuthority', 'fiscalTiming']) if (!isStr(sc[k])) errors.push(w + '.' + k + ' is required');
  if (!RISK_APPETITES.includes(sc.riskAppetite)) errors.push(w + '.riskAppetite must be one of ' + RISK_APPETITES.join(', '));
  if (!isStrList(sc.incentives, 1)) errors.push(w + '.incentives needs at least one entry');
  if (!isStrList(sc.leverage, 1)) errors.push(w + '.leverage needs at least one entry');
  if (!isStrList(sc.framingCues, 3)) errors.push(w + '.framingCues needs at least three lower-case cues used for offline scoring');
  else if (sc.framingCues.some((x) => x !== x.toLowerCase())) errors.push(w + '.framingCues must be lower case');
  if (!isStrList(sc.compromiseExamples, 1)) errors.push(w + '.compromiseExamples needs at least one entry');
}

/* Verification metadata: dates are ISO or null; a verified claim needs a date and a source. */
function validateVerification(v, where, errors, pairs) {
  if (!v || typeof v !== 'object') { errors.push(where + '.verification is required'); return; }
  for (const [dateKey, srcKey] of pairs) {
    const d = v[dateKey], s = v[srcKey];
    if (d !== null && !ISO_DATE.test(d || '')) errors.push(where + '.verification.' + dateKey + ' must be YYYY-MM-DD or null');
    if (d && !/^https:\/\//.test(s || '')) errors.push(where + '.verification.' + srcKey + ' must be an https source when ' + dateKey + ' is set');
    if (!d && s) errors.push(where + '.verification.' + srcKey + ' given without ' + dateKey);
  }
}

/* Rubrics for architectures must include a brownfield-fit item; weights must sum to 100. */
function validateArchRubric(rubric, where, errors) {
  if (!Array.isArray(rubric) || !rubric.length) { errors.push(where + ': rubric is required'); return; }
  const sum = rubric.reduce((s, r) => s + (r.weight || 0), 0);
  if (sum !== 100) errors.push(where + ': rubric weights sum to ' + sum + ', expected 100');
  if (!rubric.some((r) => r.kind === 'brownfield-fit')) errors.push(where + ': rubric needs an item with kind "brownfield-fit"');
  rubric.forEach((r, i) => { if (!Array.isArray(r.sections) || r.sections.some((s) => !(s >= 0 && s <= 6))) errors.push(where + '.rubric[' + i + ']: sections must index 0–6'); });
}

/* Core-pack size check (warns for add-on packs, errors for the core pack). */
function checkCoreTargets(content, errors) {
  for (const [k, t] of Object.entries(CORE_PACK_TARGETS)) {
    const arr = content[k] || [];
    if (arr.length !== t.total) errors.push('core pack: ' + k + ' has ' + arr.length + ', v1 target is ' + t.total);
    if (t.per) for (const [p, n] of Object.entries(t.per)) {
      const got = arr.filter((x) => x[t.perKey] === p).length;
      if (got !== n) errors.push('core pack: ' + k + ' with ' + t.perKey + ' "' + p + '" has ' + got + ', v1 target is ' + n);
    }
  }
}
