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
const CLOUDS = ['aws', 'gcp', 'azure', 'alibaba', 'multi', 'hybrid'];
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
 * Optional. A decision that carries `boardroom` must satisfy every part of it, and the pack must declare
 * minAppSchema 3. Schema-2 packs keep importing unchanged. The block is linked, not decorative: injects
 * name the assumptions they break and the options they hurt, dissent names the option it argues for,
 * numbers say whether they are scenario facts or sourced prices, and provider mechanics carry a source
 * and a verifiedAt date that stays null until a human checks it. Unknown keys are errors at every level,
 * so a typo cannot silently do nothing. See docs/spec-schema-3.md. */
const SCHEMA_3 = 3;
const INJECT_STAGES = ['framing', 'options', 'commit', 'after-commit'];
const DIALECTS = ['aws', 'gcp', 'azure', 'alibaba'];
const QUANT_BASES = ['scenario', 'sourced', 'unknown'];
const QUANT_METHODS = ['tco3y', 'breakEven', 'rtoRpo', 'sensitivity'];
const BR_KEYS = {
  boardroom: ['modelAnswer', 'assumptions', 'injects', 'redFlags', 'dissent', 'hiddenEvidence', 'quant', 'dialects'],
  assumption: ['id', 'statement'],
  inject: ['id', 'stage', 'atMonth', 'fact', 'breaksAssumptions', 'hurtsOptions', 'escapeHatches', 'probe', 'resolvesPrediction'],
  redFlag: ['id', 'signal', 'whyItMatters', 'whatGoodLooksLike'],
  dissent: ['id', 'option', 'role', 'position', 'strongestArgument', 'winsWhen', 'flipFact', 'whatWouldMoveThem'],
  hiddenEvidence: ['id', 'clue', 'ask', 'fact'],
  quant: ['question', 'formula', 'givens', 'methods', 'breakEven', 'sensitivity'],
  given: ['name', 'value', 'unit', 'basis', 'source'],
  dialect: ['answerMoves', 'why', 'modelAnswer', 'trap', 'services', 'mechanics'],
  mechanic: ['statement', 'source', 'verifiedAt'],
};
const isHttps = (v) => typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v);
const isPlainObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function unknownKeys(obj, kind, w, errors) {
  for (const k of Object.keys(obj)) if (!BR_KEYS[kind].includes(k)) errors.push(w + '.' + k + ' is not a known field (' + BR_KEYS[kind].join(', ') + ')');
}
/* Word-overlap of a hidden fact with text the user can already see, 0–1. Used for a review warning only. */
function overlapShare(fact, visible) {
  const words = (t) => String(t || '').toLowerCase().match(/[a-z0-9]{4,}/g) || [];
  const f = Array.from(new Set(words(fact)));
  if (!f.length) return 0;
  const v = new Set(words(visible));
  return f.filter((x) => v.has(x)).length / f.length;
}

function validateDialects(dp, where, errors, warnings, primaryCloud) {
  const w = where + '.boardroom.dialects';
  if (!isPlainObj(dp)) { errors.push(w + ' must be an object keyed by provider'); return; }
  const keys = Object.keys(dp);
  if (!keys.length || keys.length > DIALECTS.length) errors.push(w + ' needs 1–' + DIALECTS.length + ' provider dialects');
  keys.forEach((p) => {
    const pw = w + '.' + p;
    if (!DIALECTS.includes(p)) { errors.push(pw + ': provider must be one of ' + DIALECTS.join(', ')); return; }
    const d = dp[p];
    if (!isPlainObj(d)) { errors.push(pw + ' must be an object'); return; }
    unknownKeys(d, 'dialect', pw, errors);
    if (typeof d.answerMoves !== 'boolean') errors.push(pw + '.answerMoves must be true or false (does the defensible answer change on this provider?)');
    if (!isStrMin(d.why, 6)) errors.push(pw + '.why must say what is different on this provider (6+ words)');
    if (d.answerMoves === true && !isStrMin(d.modelAnswer, 8)) errors.push(pw + '.modelAnswer is required when answerMoves is true (8+ words)');
    if (d.modelAnswer !== undefined && !isStrMin(d.modelAnswer, 8)) errors.push(pw + '.modelAnswer must be 8+ words when present');
    if (d.trap !== undefined && !isStrMin(d.trap, 6)) errors.push(pw + '.trap must name the provider-specific trap (6+ words)');
    if (d.services !== undefined) {
      if (!listOf(d.services, 1, 5)) errors.push(pw + '.services needs 1–5 named provider services');
      else if (new Set(d.services.map((s) => s.trim().toLowerCase())).size !== d.services.length) errors.push(pw + '.services has a duplicate');
      else if (d.services.some((s) => s.trim().length < 2)) errors.push(pw + '.services entries must be service names');
    }
    if (d.mechanics !== undefined) {
      if (!Array.isArray(d.mechanics) || d.mechanics.length > 6) errors.push(pw + '.mechanics must be a list of up to 6 sourced statements');
      else d.mechanics.forEach((m, i) => {
        const mw = pw + '.mechanics[' + i + ']';
        if (!isPlainObj(m)) { errors.push(mw + ' must be an object'); return; }
        unknownKeys(m, 'mechanic', mw, errors);
        if (!isStrMin(m.statement, 6)) errors.push(mw + '.statement must state the mechanic (6+ words)');
        if (!isHttps(m.source)) errors.push(mw + '.source must be an https URL (a provider fact needs a citation)');
        if (!('verifiedAt' in m) || !(m.verifiedAt === null || ISO_DATE.test(String(m.verifiedAt)))) errors.push(mw + '.verifiedAt must be null (unchecked) or YYYY-MM-DD');
      });
    }
    // Provider facts without any citation are allowed only as framing; the reviewer is told.
    if (warnings && !(Array.isArray(d.mechanics) && d.mechanics.length)) warnings.push('Needs human review: ' + pw + ' states provider facts with no sourced mechanics');
  });
  if (warnings && DIALECTS.includes(primaryCloud) && !dp[primaryCloud]) warnings.push('Needs human review: ' + w + ' has no dialect for the primary cloud "' + primaryCloud + '"');
}

function validateBoardroom(it, where, errors, warnings) {
  const b = it.boardroom;
  const w = where + '.boardroom';
  if (!isPlainObj(b)) { errors.push(w + ' must be an object'); return; }
  unknownKeys(b, 'boardroom', w, errors);
  const optIds = (it.options || []).map((o) => o && o.id).filter(Boolean);
  if (!optIds.includes(b.modelAnswer)) errors.push(w + '.modelAnswer must be the id of one of the case options');

  const list = (arr, prefix, name, kind, min, max) => {
    if (!Array.isArray(arr) || arr.length < min || arr.length > max) { errors.push(w + '.' + name + ' needs ' + min + '–' + max + ' entries'); return false; }
    const seen = new Set();
    let ok = true;
    arr.forEach((x, i) => {
      const xw = w + '.' + name + '[' + i + ']';
      if (!isPlainObj(x)) { errors.push(xw + ' is not an object'); ok = false; return; }
      unknownKeys(x, kind, xw, errors);
      if (!new RegExp('^' + prefix + '-[a-z0-9-]{1,40}$').test(x.id || '')) { errors.push(xw + ': id must look like ' + prefix + '-<slug>'); ok = false; }
      if (seen.has(x.id)) { errors.push(xw + ': duplicate id ' + x.id); ok = false; }
      seen.add(x.id);
    });
    return ok;
  };

  let asmIds = [];
  if (list(b.assumptions, 'asm', 'assumptions', 'assumption', 1, 4)) {
    asmIds = b.assumptions.map((a) => a.id);
    b.assumptions.forEach((a, i) => { if (!isStrMin(a.statement, 6)) errors.push(w + '.assumptions[' + i + '].statement must state what you are betting on (6+ words)'); });
  }

  if (list(b.injects, 'inj', 'injects', 'inject', 1, 4)) {
    b.injects.forEach((x, i) => {
      const xw = w + '.injects[' + i + ']';
      if (!INJECT_STAGES.includes(x.stage)) errors.push(xw + '.stage must be one of ' + INJECT_STAGES.join(', '));
      if (x.stage === 'after-commit' && !(Number.isInteger(x.atMonth) && x.atMonth >= 1 && x.atMonth <= 36)) errors.push(xw + '.atMonth must be a whole month from 1 to 36 for an after-commit inject');
      if (x.stage !== 'after-commit' && x.atMonth !== undefined) errors.push(xw + '.atMonth only applies to after-commit injects');
      if (!isStrMin(x.fact, 6)) errors.push(xw + '.fact must be the new fact itself (6+ words)');
      if (!Array.isArray(x.breaksAssumptions) || !x.breaksAssumptions.length) errors.push(xw + '.breaksAssumptions must name at least one assumption it breaks (otherwise it is a gotcha, not a foreseeable shock)');
      else x.breaksAssumptions.forEach((a) => { if (!asmIds.includes(a)) errors.push(xw + '.breaksAssumptions: "' + a + '" is not a declared assumption'); });
      if (!Array.isArray(x.hurtsOptions) || !x.hurtsOptions.length) errors.push(xw + '.hurtsOptions must name at least one option the fact hurts');
      else x.hurtsOptions.forEach((o) => { if (!optIds.includes(o)) errors.push(xw + '.hurtsOptions: "' + o + '" is not an option id'); });
      if (x.stage === 'after-commit' && !listOf(x.escapeHatches, 1, 4, 3)) errors.push(xw + '.escapeHatches needs 1–4 moves a careful Day-1 call would have kept open');
      if (x.stage !== 'after-commit' && x.escapeHatches !== undefined && !listOf(x.escapeHatches, 1, 4, 3)) errors.push(xw + '.escapeHatches must be 1–4 short moves when present');
      if (x.probe !== undefined && !isStrMin(x.probe, 5)) errors.push(xw + '.probe must be the question you put back to the room (5+ words)');
      if (x.resolvesPrediction !== undefined && !isStrMin(x.resolvesPrediction, 5)) errors.push(xw + '.resolvesPrediction must say what a careful forecaster would have expected (5+ words)');
    });
    if (!b.injects.some((x) => x && (x.stage === 'commit' || x.stage === 'after-commit'))) errors.push(w + '.injects needs at least one at the commit stage or after it (the moment the call has to survive)');
    if (optIds.includes(b.modelAnswer) && !b.injects.some((x) => Array.isArray(x.hurtsOptions) && x.hurtsOptions.includes(b.modelAnswer))) errors.push(w + '.injects: at least one inject must hurt the model answer, or the case never forces a re-decision');
  }

  if (list(b.redFlags, 'rf', 'redFlags', 'redFlag', 2, 5)) {
    b.redFlags.forEach((x, i) => {
      const xw = w + '.redFlags[' + i + ']';
      if (!isStrMin(x.signal, 4)) errors.push(xw + '.signal must name the observable habit (4+ words)');
      if (!isStrMin(x.whyItMatters, 6)) errors.push(xw + '.whyItMatters must say what it costs at the ARB (6+ words)');
      if (x.whatGoodLooksLike !== undefined && !isStrMin(x.whatGoodLooksLike, 6)) errors.push(xw + '.whatGoodLooksLike must describe the contrasting behaviour (6+ words)');
    });
  }

  if (list(b.dissent, 'ds', 'dissent', 'dissent', 1, 3)) {
    b.dissent.forEach((x, i) => {
      const xw = w + '.dissent[' + i + ']';
      if (!optIds.includes(x.option)) errors.push(xw + '.option must be the id of the option the dissenter argues for');
      else if (x.option === b.modelAnswer) errors.push(xw + '.option is the model answer; dissent must argue for something else');
      if (!listOf(x.winsWhen, 1, 4, 4)) errors.push(xw + '.winsWhen needs 1–4 conditions under which the dissent wins (4+ words each)');
      if (!isStrMin(x.flipFact, 5)) errors.push(xw + '.flipFact must name the single fact that would flip the call (5+ words)');
      for (const f of ['position', 'strongestArgument', 'whatWouldMoveThem']) if (x[f] !== undefined && !isStrMin(x[f], 4)) errors.push(xw + '.' + f + ' must be 4+ words when present');
      if (x.role !== undefined && !isStr(x.role)) errors.push(xw + '.role must be text when present');
    });
  }

  if (list(b.hiddenEvidence, 'he', 'hiddenEvidence', 'hiddenEvidence', 1, 3)) {
    const visible = [it.context, (it.hyperscalerContext || {}).cloudSpecificHook].concat(it.evidenceAvailable || [], it.evidenceMissing || [],
      (b.injects || []).map((x) => x && x.fact), (b.redFlags || []).map((x) => x && x.signal)).join(' ');
    b.hiddenEvidence.forEach((x, i) => {
      const xw = w + '.hiddenEvidence[' + i + ']';
      if (!isStrMin(x.ask, 4)) errors.push(xw + '.ask must name the question or the person who holds the evidence (4+ words)');
      if (!isStrMin(x.fact, 5)) errors.push(xw + '.fact must say what the evidence shows (5+ words)');
      if (x.clue !== undefined && !isStrMin(x.clue, 5)) errors.push(xw + '.clue must be 5+ words when present');
      if (warnings && overlapShare(x.fact, visible) > 0.7) warnings.push('Needs human review: ' + xw + ' may already be given away elsewhere in the case');
    });
  }

  const q = b.quant;
  const qw = w + '.quant';
  if (!isPlainObj(q)) errors.push(qw + ' is required: the number the room will ask for');
  else {
    unknownKeys(q, 'quant', qw, errors);
    if (!isStrMin(q.question, 6)) errors.push(qw + '.question must be the number the room will ask for (6+ words)');
    if (q.formula !== undefined && !isStrMin(q.formula, 5)) errors.push(qw + '.formula must be a plain-language relationship (5+ words)');
    if (q.methods !== undefined && !(Array.isArray(q.methods) && q.methods.every((m) => QUANT_METHODS.includes(m)))) errors.push(qw + '.methods must come from ' + QUANT_METHODS.join(', '));
    for (const f of ['breakEven', 'sensitivity']) if (q[f] !== undefined && q[f] !== null && !isStrMin(q[f], 6)) errors.push(qw + '.' + f + ' must be text (6+ words) or null');
    if (!Array.isArray(q.givens) || q.givens.length < 2 || q.givens.length > 14) errors.push(qw + '.givens needs 2–14 named inputs');
    else q.givens.forEach((g, i) => {
      const gw = qw + '.givens[' + i + ']';
      if (!isPlainObj(g)) { errors.push(gw + ' must be an object'); return; }
      unknownKeys(g, 'given', gw, errors);
      if (!isStr(g.name)) errors.push(gw + '.name is required');
      if (!isStr(g.unit)) errors.push(gw + '.unit is required (what it is measured in)');
      if (!QUANT_BASES.includes(g.basis)) { errors.push(gw + '.basis must be one of ' + QUANT_BASES.join(', ') + ' (scenario facts need no URL; real-world prices do)'); return; }
      const num = typeof g.value === 'number' && Number.isFinite(g.value);
      if (g.basis === 'scenario' && (!num || (g.source != null))) errors.push(gw + ': a scenario given carries a number from the case and no source');
      if (g.basis === 'sourced' && (!num || !isHttps(g.source))) errors.push(gw + ': a sourced given carries a number and an https source');
      if (g.basis === 'unknown' && (g.value !== null || g.source != null)) errors.push(gw + ': an unknown given has value null and no source (never estimated)');
    });
  }

  if (b.dialects === undefined) errors.push(w + '.dialects is required: at least one provider dialect');
  else validateDialects(b.dialects, where, errors, warnings, it.hyperscalerContext && it.hyperscalerContext.primaryCloud);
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
