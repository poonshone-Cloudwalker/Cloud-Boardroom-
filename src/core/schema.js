/* Pack schema v2 (with the additive v3 boardroom block below): shared constants and validators.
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

/* ---- Authoring Addendum (pack schema 2, additive) ----
 * Optional for compatibility: an item without any Addendum field imports with a warning. An item that
 * uses any Addendum field must use all of its collection's Addendum fields correctly (errors otherwise).
 * "Needs human review" warnings never reject; they queue the item for a person to read. */
const CLOUDS = ['aws', 'gcp', 'azure', 'multi', 'hybrid'];
const REVERSIBILITY = ['one-way', 'two-way', 'staged'];
const SENIORITY = ['director', 'vp', 'c-suite', 'board'];
const ORG_TYPES = ['regulated-bank', 'scale-up', 'public-sector', 'manufacturer', 'healthcare', 'retail'];
const DEFER_RE = /\b(defer|do nothing|status quo|keep current|wait and see|no change)\b/i;
const CASE_ADDENDUM = ['hyperscalerContext', 'whoLoses', 'mitigationForLoser', 'accountableRole', 'consultedRoles', 'evidenceAvailable', 'evidenceMissing', 'timePressurePrompt'];
const STUFFING_PER_100_WORDS = 12; // honest core answers run 0–8 per 100 words; deliberate stuffing runs 40+
const wordCount = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
const isStrMin = (v, n) => isStr(v) && wordCount(v) >= n;
const listOf = (v, min, max, minWords) => Array.isArray(v) && v.length >= min && v.length <= max && v.every((x) => isStrMin(x, minWords || 1));
function isDeferOption(o) { return o && (o.defer === true || DEFER_RE.test((o.name || '') + ' ' + (o.summary || ''))); }

function scorerKeywordDensity(text) {
  const t = String(text || '');
  const n = (t.match(/\b(risk|compliance|control|security|exposure|audit|breach|regulat|threat|blast radius|mitigat|exception|cost|spend|budget|run rate|unit econom|finops|toil|on-?call|operat|headcount|licen[cs]e|egress|approve|decide|sign|fund|agree|endorse|deadline|owner)/gi) || []).length;
  return wordCount(t) ? (n * 100) / wordCount(t) : 0;
}

/* ---- Pack schema 3 (additive): the boardroom rehearsal block ----
 * Optional. A decision that uses any boardroom field must satisfy all of them, and the pack must
 * declare minAppSchema 3. Schema-2 packs keep importing unchanged; schema-3 fields add pressure
 * (injects), failure signals (red flags), structured dissent, evidence you must go and get,
 * a back-of-envelope model, and provider dialect packs that make the case concrete per cloud. */
const SCHEMA_3 = 3;
const INJECT_STAGES = ['framing', 'options', 'commit', 'after-commit'];
const DIALECTS = ['aws', 'gcp', 'azure', 'alibaba'];
const BOARDROOM_FIELDS = ['dialectPacks', 'injects', 'redFlags', 'hiddenEvidence', 'dissent', 'quantitativeModel'];

function validateDialectPacks(dp, where, errors, primaryCloud) {
  const w = where + '.boardroom.dialectPacks';
  if (!dp || typeof dp !== 'object' || Array.isArray(dp)) { errors.push(w + ' must be an object keyed by provider'); return; }
  const keys = Object.keys(dp);
  if (!keys.length) { errors.push(w + ' needs at least one provider dialect'); return; }
  keys.forEach((p) => {
    const pw = w + '.' + p;
    if (!DIALECTS.includes(p)) { errors.push(pw + ': provider must be one of ' + DIALECTS.join(', ')); return; }
    const d = dp[p];
    if (!d || typeof d !== 'object') { errors.push(pw + ' must be an object'); return; }
    if (!listOf(d.services, 1, 5)) errors.push(pw + '.services needs 1–5 named provider services');
    if (!isStrMin(d.constraint, 6)) errors.push(pw + '.constraint must state the provider constraint (6+ words)');
    if (!isStrMin(d.defensibleAnswer, 8)) errors.push(pw + '.defensibleAnswer must say what a defensible call looks like here (8+ words)');
    if (!isStrMin(d.trap, 6)) errors.push(pw + '.trap must name the provider-specific trap (6+ words)');
  });
  if (DIALECTS.includes(primaryCloud) && !dp[primaryCloud]) errors.push(w + ' must include the primary cloud "' + primaryCloud + '"');
}

function validateBoardroom(it, where, errors) {
  const b = it.boardroom;
  const w = where + '.boardroom';
  if (!b || typeof b !== 'object' || Array.isArray(b)) { errors.push(w + ' must be an object'); return; }
  const known = Object.keys(b);
  for (const k of known) if (!BOARDROOM_FIELDS.includes(k)) errors.push(w + '.' + k + ' is not a boardroom field (' + BOARDROOM_FIELDS.join(', ') + ')');
  const primary = it.hyperscalerContext && it.hyperscalerContext.primaryCloud;
  if (!b.dialectPacks) errors.push(w + '.dialectPacks is required when the boardroom block is used');
  else validateDialectPacks(b.dialectPacks, where, errors, primary);

  const ids = (list, prefix, name, min, max, errors2) => {
    if (!Array.isArray(list) || list.length < min || list.length > max) { errors2.push(w + '.' + name + ' needs ' + min + '–' + max + ' entries'); return false; }
    const seen = new Set();
    let ok = true;
    list.forEach((x, i) => {
      if (!x || typeof x !== 'object') { errors2.push(w + '.' + name + '[' + i + '] is not an object'); ok = false; return; }
      if (!new RegExp('^' + prefix + '-[a-z0-9-]{1,40}$').test(x.id || '')) { errors2.push(w + '.' + name + '[' + i + ']: id must look like ' + prefix + '-<slug>'); ok = false; }
      if (seen.has(x.id)) { errors2.push(w + '.' + name + '[' + i + ']: duplicate id ' + x.id); ok = false; }
      seen.add(x.id);
    });
    return ok;
  };

  if (ids(b.injects, 'inj', 'injects', 1, 4, errors)) {
    b.injects.forEach((x, i) => {
      const xw = w + '.injects[' + i + ']';
      if (!INJECT_STAGES.includes(x.stage)) errors.push(xw + '.stage must be one of ' + INJECT_STAGES.join(', '));
      if (!isStrMin(x.prompt, 6)) errors.push(xw + '.prompt must be the interruption itself (6+ words)');
      if (!isStrMin(x.implication, 6)) errors.push(xw + '.implication must say what the new fact changes (6+ words)');
      if (!isStrMin(x.probe, 5)) errors.push(xw + '.probe must name the question you put back to the room (5+ words)');
    });
    if (!b.injects.some((x) => x && x.stage === 'commit')) errors.push(w + '.injects needs at least one at the commit stage (the moment the room must choose)');
  }
  if (ids(b.redFlags, 'rf', 'redFlags', 2, 5, errors)) {
    b.redFlags.forEach((x, i) => {
      const xw = w + '.redFlags[' + i + ']';
      if (!isStrMin(x.signal, 4)) errors.push(xw + '.signal must name the observable habit (4+ words)');
      if (!isStrMin(x.whyItMatters, 6)) errors.push(xw + '.whyItMatters must say what it costs (6+ words)');
      if (!isStrMin(x.whatGoodLooksLike, 6)) errors.push(xw + '.whatGoodLooksLike must describe the contrasting behaviour (6+ words)');
    });
  }
  if (ids(b.hiddenEvidence, 'he', 'hiddenEvidence', 1, 3, errors)) {
    b.hiddenEvidence.forEach((x, i) => {
      const xw = w + '.hiddenEvidence[' + i + ']';
      if (!isStrMin(x.clue, 5)) errors.push(xw + '.clue must be what you notice that says evidence is missing (5+ words)');
      if (!isStrMin(x.reveals, 5)) errors.push(xw + '.reveals must say what the evidence would change (5+ words)');
      if (!isStrMin(x.howToFind, 4)) errors.push(xw + '.howToFind must name who to ask or where to look (4+ words)');
    });
  }
  if (ids(b.dissent, 'ds', 'dissent', 1, 3, errors)) {
    b.dissent.forEach((x, i) => {
      const xw = w + '.dissent[' + i + ']';
      if (!isStr(x.role)) errors.push(xw + '.role is required');
      if (!isStrMin(x.position, 4)) errors.push(xw + '.position must state the objection in one line (4+ words)');
      if (!isStrMin(x.strongestArgument, 6)) errors.push(xw + '.strongestArgument must give their best case, not a straw man (6+ words)');
      if (!isStrMin(x.whatWouldMoveThem, 5)) errors.push(xw + '.whatWouldMoveThem must name the evidence that changes their mind (5+ words)');
    });
  }
  const q = b.quantitativeModel;
  if (!q || typeof q !== 'object') errors.push(w + '.quantitativeModel is required when the boardroom block is used');
  else {
    const qw = w + '.quantitativeModel';
    if (!isStrMin(q.question, 6)) errors.push(qw + '.question must be the number the room will ask for (6+ words)');
    if (!isStr(q.formula)) errors.push(qw + '.formula is required (a plain-language relationship, not a spreadsheet)');
    if (!Array.isArray(q.inputs) || q.inputs.length < 2 || q.inputs.length > 6) errors.push(qw + '.inputs needs 2–6 named inputs');
    else q.inputs.forEach((x, i) => {
      if (!isStr(x && x.name)) errors.push(qw + '.inputs[' + i + '].name is required');
      if (!isStr(x && x.unit)) errors.push(qw + '.inputs[' + i + '].unit is required (what it is measured in)');
    });
    for (const f of ['breakEven', 'sensitivity']) if (q[f] !== undefined && q[f] !== null && !isStr(q[f])) errors.push(qw + '.' + f + ' must be text or null');
  }
}

function validateAddendum(k, it, where, errors, warnings) {
  if (k === 'decisions') {
    const optFields = (it.options || []).some((o) => o.reversibilityClass !== undefined || o.exitCost !== undefined || o.deferTrigger !== undefined);
    const used = CASE_ADDENDUM.some((f) => it[f] !== undefined) || optFields || (it.rubricNotes && it.rubricNotes.aiWorkload !== undefined);
    if (!used) { warnings.push(where + ': written without the Authoring Addendum fields (hyperscaler context, who loses, accountability, evidence, time pressure, reversibility per option)'); }
    else {
      const h = it.hyperscalerContext;
      if (!h || !CLOUDS.includes(h.primaryCloud)) errors.push(where + ': hyperscalerContext.primaryCloud must be one of ' + CLOUDS.join(', '));
      else {
        if (h.secondaryCloud != null && !CLOUDS.includes(h.secondaryCloud)) errors.push(where + ': hyperscalerContext.secondaryCloud must be one of ' + CLOUDS.join(', ') + ' or null');
        if (!isStrMin(h.cloudSpecificHook, 2)) errors.push(where + ': hyperscalerContext.cloudSpecificHook must name the service or constraint that makes the case concrete');
      }
      if (!listOf(it.whoLoses, 1, 2, 4)) errors.push(where + ': whoLoses needs 1–2 statements of a role and what it loses (4+ words each)');
      if (!isStrMin(it.mitigationForLoser, 6)) errors.push(where + ': mitigationForLoser must be one sentence (6+ words)');
      if (!isStr(it.accountableRole)) errors.push(where + ': accountableRole is required');
      if (!listOf(it.consultedRoles, 1, 6)) errors.push(where + ': consultedRoles needs 1–6 roles');
      if (!listOf(it.evidenceAvailable, 1, 3, 2)) errors.push(where + ': evidenceAvailable needs 1–3 items');
      if (!listOf(it.evidenceMissing, 1, 2, 2)) errors.push(where + ': evidenceMissing needs 1–2 items');
      if (!isStrMin(it.timePressurePrompt, 8)) errors.push(where + ': timePressurePrompt must be one sentence naming the forcing function (8+ words)');
      if (!it.rubricNotes || typeof it.rubricNotes.aiWorkload !== 'boolean') errors.push(where + ': rubricNotes.aiWorkload must be true or false');
      (it.options || []).forEach((o, i) => {
        const w = where + '.options[' + i + ']';
        if (!REVERSIBILITY.includes(o.reversibilityClass)) errors.push(w + ': reversibilityClass must be one of ' + REVERSIBILITY.join(', '));
        if (!isStrMin(o.exitCost, 2)) errors.push(w + ': exitCost must be a short qualitative phrase (no unverifiable figures)');
        if (isDeferOption(o)) {
          if (!(Number.isInteger(o.deferWindowMonths) && o.deferWindowMonths > 0)) errors.push(w + ': a defer or do-nothing option needs deferWindowMonths (positive integer)');
          if (!isStrMin(o.deferTrigger, 6)) errors.push(w + ': a defer or do-nothing option needs deferTrigger naming the event or date when it becomes a decision again');
        }
      });
    }
    if (scorerKeywordDensity(it.modelJustification) > STUFFING_PER_100_WORDS) warnings.push('Needs human review: ' + where + ' model justification is dense with scorer keywords (' + scorerKeywordDensity(it.modelJustification).toFixed(0) + ' per 100 words); check it is not written for the heuristics');
  }
  if (k === 'architectures' && it.hyperscalerContext !== undefined) {
    const h = it.hyperscalerContext;
    if (!h || !CLOUDS.includes(h.primaryCloud)) errors.push(where + ': hyperscalerContext.primaryCloud must be one of ' + CLOUDS.join(', '));
  }
  if (k === 'objections' || k === 'artifacts') {
    const has = it.seniority !== undefined || it.orgType !== undefined;
    if (!has) warnings.push(where + ': written without the Authoring Addendum fields seniority and orgType');
    else {
      if (!SENIORITY.includes(it.seniority)) errors.push(where + ': seniority must be one of ' + SENIORITY.join(', '));
      if (!ORG_TYPES.includes(it.orgType)) errors.push(where + ': orgType must be one of ' + ORG_TYPES.join(', '));
    }
    if (k === 'artifacts' && it.stakeholderContext && Array.isArray(it.stakeholderContext.framingCues)) {
      const ex = String(it.exemplar || '').toLowerCase();
      const cues = it.stakeholderContext.framingCues.filter((c) => ex.includes(String(c).toLowerCase())).length;
      const datedAsk = /\b(by|before|on)\s+(\w+day|\d|end|q[1-4]|the next|the \d)/i.test(it.exemplar || '');
      if (cues >= 5 && !datedAsk) warnings.push('Needs human review: ' + where + ' exemplar uses ' + cues + ' framing cues but has no dated ask; check it is not written for the heuristics');
    }
  }
}
