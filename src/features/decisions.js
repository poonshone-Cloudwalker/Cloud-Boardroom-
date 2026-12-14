/* Decision Studio: context, options, weighted criteria, decision, consequences, assumptions,
 * revisit trigger, rubric + panel verdict, outcomes, history. Owns S.ws.decisions. */
const PERSONA_LABELS = { strategy: 'Strategy', platform: 'Platform / ops', security: 'Security' };
const STATUS_LABELS = { open: 'Open', decided: 'Decided', revisited: 'Revisited', superseded: 'Superseded' };
const STATUS_KIND = { open: 'warn', decided: 'ok', revisited: 'ok', superseded: '' };

function decisions() { return S.ws.decisions.items; }
function getDec(id) { const d = decisions().find((x) => x.id === id); if (!d) throw new Error('Decision not found'); return d; }
function touch(d) { d.updatedAt = new Date().toISOString(); save(); }

function newDecisionObj(seed) {
  const o1 = uid('opt'), o2 = uid('opt'), o3 = uid('opt');
  return normalizeDecision(Object.assign({
    id: uid('dec'), title: 'New decision', persona: 'strategy',
    options: [{ id: o1, name: 'Option A', notes: '', violates: [] }, { id: o2, name: 'Option B', notes: '', violates: [] }, { id: o3, name: 'Defer / keep status quo', notes: '', violates: [] }],
    criteria: [{ id: uid('cr'), name: 'Business value', weight: 40 }, { id: uid('cr'), name: 'Risk', weight: 30 }, { id: uid('cr'), name: 'Cost to run', weight: 30 }],
  }, seed || {}));
}

function triggerSummary(t) {
  if (!t) return 'No revisit trigger';
  if (t.type === 'date') return t.date ? 'Revisit on ' + t.date : 'No revisit date set';
  if (t.type === 'metric') return t.metric.name ? 'When ' + t.metric.name + ' ' + t.metric.op + ' ' + t.metric.threshold + (t.metric.current !== '' ? ' (now ' + t.metric.current + ')' : '') : 'No metric set';
  return t.event.desc ? 'On event: ' + t.event.desc + (t.event.occurred ? ' (occurred)' : '') : 'No event set';
}
const LENSES = [
  { id: 'security', label: 'Security lens (CISO)', hint: 'Exposure, controls, who could be harmed, what you are accepting.' },
  { id: 'finance', label: 'Finance lens (CFO)', hint: 'Run cost, unit cost, commitment or stranded-cost exposure.' },
  { id: 'architecture', label: 'Architecture and operability lens (platform lead)', hint: 'Who runs it, failure modes, fit with standards and paved roads.' },
];
const LENS_MIN_WORDS = 12;
const BF_TYPE_LABELS = { 'legacy-dependency': 'Legacy dependency', 'contractual-lock-in': 'Contractual lock-in', 'm-and-a': 'M&A reality', 'skill-gap': 'Team skill gap' };
const BF_MIN_WORDS = 12;
function brownfieldGaps(d) {
  const list = d.brownfield.filter((c) => String(c.statement).trim());
  if (!list.length) return ['state at least one brownfield constraint (legacy, contractual, M&A or skills)'];
  const open = list.filter((c) => words(c.response) < BF_MIN_WORDS);
  return open.length ? ['say how the call works within ' + plural(open.length, 'brownfield constraint')] : [];
}
function missingLenses(d) { return LENSES.filter((l) => words((d.lenses || {})[l.id]) < LENS_MIN_WORDS).map((l) => l.label.split(' (')[0]); }
function acceptanceProblems(ra) {
  const p = [];
  if (!ra.expiry) p.push('an expiry date');
  else if (daysBetween(todayISO(), ra.expiry) > ACCEPTANCE_MAX_DAYS) p.push('an expiry within ' + ACCEPTANCE_MAX_DAYS + ' days');
  else if (daysBetween(todayISO(), ra.expiry) < 1) p.push('an expiry in the future');
  if (!String(ra.owner).trim()) p.push('a named risk owner');
  if (words(ra.compensating) < 5) p.push('compensating controls');
  return p;
}
function hasTrigger(t) { return (t.type === 'date' && t.date) || (t.type === 'metric' && t.metric.name && t.metric.threshold !== '') || (t.type === 'event' && t.event.desc); }

function decisionArtifact(d) {
  return { brownfield: d.brownfield, lenses: d.lenses, riskAcceptance: d.riskAcceptance, title: d.title, context: d.context, options: d.options, criteria: d.criteria, scores: d.scores, chosen: d.chosen, rationale: d.rationale, consequences: d.consequences, reversibility: d.reversibility, decisionAsk: d.decisionAsk, assumptions: d.assumptions.map((a) => a.text) };
}
function decisionAsText(d) {
  const opt = (id) => (d.options.find((o) => o.id === id) || {}).name || '(none)';
  return ['Decision: ' + d.title, 'Context: ' + d.context,
    'Options: ' + d.options.map((o) => o.name + (o.notes ? ' — ' + o.notes : '')).join('; '),
    'Criteria: ' + d.criteria.map((c) => c.name + ' (' + c.weight + ')').join(', '),
    'Weighted totals: ' + optionTotals(d).map((t) => t.name + ' ' + t.total).join(', '),
    'Chosen: ' + opt(d.chosen), 'Rationale: ' + d.rationale, 'Consequences: ' + d.consequences,
    'Reversibility: ' + d.reversibility, 'Decision ask: ' + d.decisionAsk,
    'Brownfield constraints: ' + (d.brownfield.map((c) => '[' + (BF_TYPE_LABELS[c.type] || c.type) + (c.negotiable ? ', negotiable' : ', fixed') + '] ' + c.statement + ' — response: ' + (c.response || '(none)')).join('; ') || 'none stated'),
    'Security lens: ' + d.lenses.security, 'Finance lens: ' + d.lenses.finance, 'Architecture lens: ' + d.lenses.architecture,
    (d.riskAcceptance.enabled ? 'Risk acceptance: expires ' + d.riskAcceptance.expiry + ', owner ' + d.riskAcceptance.owner + ', compensating: ' + d.riskAcceptance.compensating : 'Risk acceptance: none'),
    'Assumptions: ' + d.assumptions.map((a) => a.text + ' [' + a.status + ']').join('; '),
    'Revisit trigger: ' + triggerSummary(d.revisitTrigger)].join('\n');
}

/* ---------- Views ---------- */
function viewStudio() {
  const f = S.ws.decisions.filter || {};
  const q = (f.q || '').toLowerCase();
  const list = decisions().filter((d) => (!f.status || d.status === f.status) && (!f.persona || d.persona === f.persona) && (!q || (d.title + ' ' + d.context).toLowerCase().includes(q)))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const queued = new Set(redecisionQueue().map((x) => x.d.id));
  const cards = list.map((d) => {
    const chosen = (d.options.find((o) => o.id === d.chosen) || {}).name;
    return '<article class="card"><h3><a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a></h3>' +
      '<div class="row">' + pill(STATUS_LABELS[d.status], STATUS_KIND[d.status]) + pill(PERSONA_LABELS[d.persona] || d.persona) + (queued.has(d.id) ? pill('In re-decision queue', 'danger') : '') + (d.outcomes.length ? pill(plural(d.outcomes.length, 'outcome'), 'gold') : '') + '</div>' +
      '<p class="small muted" style="margin-top:.5rem">' + esc(chosen ? 'Call: ' + chosen : 'No call yet') + ' · ' + esc(triggerSummary(d.revisitTrigger)) + '</p></article>';
  }).join('');
  return pageHead('Decision Studio', 'Frame the call, weigh the options, state your assumptions, set the trigger that would make you look again.') +
    '<div class="row" style="margin-bottom:1rem"><button type="button" class="primary" data-action="newDecision">New decision</button><a class="btn" href="' + hrefFor('cases') + '">Start from a case</a></div>' +
    '<div class="card"><div class="grid">' +
      '<div><label for="df-q">Search</label><input id="df-q" type="search" data-input="decFilter" data-field="q" value="' + esc(f.q || '') + '"></div>' +
      '<div><label for="df-status">Status</label><select id="df-status" data-input="decFilter" data-field="status"><option value="">All</option>' + Object.entries(STATUS_LABELS).map(([k, v]) => '<option value="' + k + '"' + (f.status === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>' +
      '<div><label for="df-persona">Persona</label><select id="df-persona" data-input="decFilter" data-field="persona"><option value="">All</option>' + Object.entries(PERSONA_LABELS).map(([k, v]) => '<option value="' + k + '"' + (f.persona === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>' +
    '</div></div>' +
    (cards ? '<div class="grid">' + cards + '</div>' : emptyState(decisions().length ? 'No decisions match these filters.' : 'No decisions yet. Create one, or start from one of the ' + S.lib.decisions.length + ' cases.'));
}

function viewDecision(p) {
  const d = decisions().find((x) => x.id === p.id);
  if (!d) return pageHead('Decision not found') + '<p><a href="' + hrefFor('studio') + '">Back to Decision Studio</a></p>';
  const id = d.id;
  const ws = weightSum(d);
  const totals = optionTotals(d);
  const best = totals.slice().sort((a, b) => b.total - a.total)[0];
  const reasons = openReasons(d);
  const src = d.sourceCaseId ? libItem('decisions', d.sourceCaseId) : null;

  const opts = d.options.map((o, i) => '<div class="row" style="margin-bottom:.5rem">' +
    '<input type="text" id="opt-name-' + esc(o.id) + '" aria-label="Option ' + (i + 1) + ' name" data-input="optField" data-id="' + esc(id) + '" data-opt="' + esc(o.id) + '" data-field="name" value="' + esc(o.name) + '" style="flex:1 1 200px">' +
    '<input type="text" id="opt-notes-' + esc(o.id) + '" aria-label="Option ' + (i + 1) + ' notes" placeholder="Notes" data-input="optField" data-id="' + esc(id) + '" data-opt="' + esc(o.id) + '" data-field="notes" value="' + esc(o.notes || '') + '" style="flex:2 1 260px">' +
    '<button type="button" data-action="removeOption" data-id="' + esc(id) + '" data-opt="' + esc(o.id) + '" aria-label="Remove option ' + esc(o.name) + '"' + (d.options.length <= 2 ? ' disabled' : '') + '>Remove</button></div>').join('');

  const crits = d.criteria.map((c, i) => '<div class="row" style="margin-bottom:.5rem">' +
    '<input type="text" id="crit-name-' + esc(c.id) + '" aria-label="Criterion ' + (i + 1) + ' name" data-input="critField" data-id="' + esc(id) + '" data-crit="' + esc(c.id) + '" data-field="name" value="' + esc(c.name) + '" style="flex:2 1 220px">' +
    '<label class="inline">Weight <input type="number" min="0" max="100" step="1" id="crit-w-' + esc(c.id) + '" data-input="critField" data-id="' + esc(id) + '" data-crit="' + esc(c.id) + '" data-field="weight" value="' + esc(c.weight) + '" style="width:90px"></label>' +
    '<button type="button" data-action="removeCriterion" data-id="' + esc(id) + '" data-crit="' + esc(c.id) + '" aria-label="Remove criterion ' + esc(c.name) + '"' + (d.criteria.length <= 2 ? ' disabled' : '') + '>Remove</button></div>').join('');

  const matrix = '<div class="table-wrap"><table class="matrix" data-testid="matrix"><thead><tr><th scope="col">Option</th>' + d.criteria.map((c) => '<th scope="col">' + esc(c.name) + ' <span class="muted">(' + esc(c.weight) + ')</span></th>').join('') + '<th scope="col">Weighted</th></tr></thead><tbody>' +
    d.options.map((o) => {
      const t = totals.find((x) => x.id === o.id);
      return '<tr><th scope="row">' + esc(o.name) + (best && best.id === o.id && best.total > 0 ? ' ' + pill('leads', 'ok') : '') + '</th>' + d.criteria.map((c) => {
        const v = ((d.scores[o.id] || {})[c.id]);
        return '<td><input type="number" min="0" max="5" step="1" id="sc-' + esc(o.id) + '-' + esc(c.id) + '" aria-label="' + esc(o.name + ' on ' + c.name + ', 0 to 5') + '" data-input="scoreCell" data-id="' + esc(id) + '" data-opt="' + esc(o.id) + '" data-crit="' + esc(c.id) + '" value="' + esc(v == null ? '' : v) + '"></td>';
      }).join('') + '<td data-testid="total-' + esc(o.id) + '"><strong>' + esc(t.total) + '</strong>' + bar(t.total, 100) + '</td></tr>';
    }).join('') + '</tbody></table></div>';

  const flips = whatWouldChange(d);
  const flipHtml = ws !== 100 ? '<p class="muted">Weights must sum to 100 to compute this.</p>' : flips.length ? '<ul data-testid="flips">' + flips.map((x) => '<li>' + esc(x.text) + '</li>').join('') + '</ul>' : '<p class="muted">Score the options to see what would flip the leader.</p>';

  const assumptions = d.assumptions.map((a, i) => '<div class="row" style="margin-bottom:.5rem">' +
    '<input type="text" id="as-' + esc(a.id) + '" aria-label="Assumption ' + (i + 1) + '" data-input="assumpField" data-id="' + esc(id) + '" data-as="' + esc(a.id) + '" data-field="text" value="' + esc(a.text) + '" style="flex:3 1 280px">' +
    '<select id="as-st-' + esc(a.id) + '" aria-label="Status of assumption ' + (i + 1) + '" data-input="assumpField" data-id="' + esc(id) + '" data-as="' + esc(a.id) + '" data-field="status" style="width:auto">' +
      [['holding', 'Holding'], ['unknown', 'Unknown'], ['false', 'No longer true']].map(([k, v]) => '<option value="' + k + '"' + (a.status === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' +
    '<button type="button" data-action="removeAssumption" data-id="' + esc(id) + '" data-as="' + esc(a.id) + '" aria-label="Remove assumption ' + (i + 1) + '">Remove</button></div>').join('');

  const t = d.revisitTrigger;
  const trig = '<fieldset style="border:none;padding:0;margin:0"><legend class="sr-only">Trigger type</legend><div class="row">' +
    [['date', 'A date'], ['metric', 'A metric threshold'], ['event', 'An event']].map(([k, v]) => '<label class="inline"><input type="radio" name="trig-type" data-input="trigField" data-id="' + esc(id) + '" data-field="type" value="' + k + '"' + (t.type === k ? ' checked' : '') + '> ' + v + '</label>').join('') + '</div></fieldset>' +
    (t.type === 'date' ? '<label for="trig-date">Revisit on</label><input type="date" id="trig-date" data-input="trigField" data-id="' + esc(id) + '" data-field="date" value="' + esc(t.date) + '" style="max-width:220px">' : '') +
    (t.type === 'metric' ? '<div class="grid"><div><label for="trig-mname">Metric</label><input type="text" id="trig-mname" placeholder="e.g. monthly egress spend (USD)" data-input="trigField" data-id="' + esc(id) + '" data-field="metric.name" value="' + esc(t.metric.name) + '"></div>' +
      '<div><label for="trig-mop">Fires when</label><select id="trig-mop" data-input="trigField" data-id="' + esc(id) + '" data-field="metric.op">' + ['>=', '>', '<=', '<', '='].map((o) => '<option' + (t.metric.op === o ? ' selected' : '') + '>' + o + '</option>').join('') + '</select></div>' +
      '<div><label for="trig-mthr">Threshold</label><input type="number" id="trig-mthr" data-input="trigField" data-id="' + esc(id) + '" data-field="metric.threshold" value="' + esc(t.metric.threshold) + '"></div>' +
      '<div><label for="trig-mcur">Current value <span class="hint">update as it moves</span></label><input type="number" id="trig-mcur" data-input="trigField" data-id="' + esc(id) + '" data-field="metric.current" value="' + esc(t.metric.current) + '"></div></div>' : '') +
    (t.type === 'event' ? '<label for="trig-ev">Event</label><input type="text" id="trig-ev" placeholder="e.g. primary vendor announces price change" data-input="trigField" data-id="' + esc(id) + '" data-field="event.desc" value="' + esc(t.event.desc) + '">' +
      '<label class="inline"><input type="checkbox" id="trig-occ" data-input="trigField" data-id="' + esc(id) + '" data-field="event.occurred"' + (t.event.occurred ? ' checked' : '') + '> The event has occurred</label>' : '');

  const est = estimateDecision(d);
  const dims = dimensionScores(est, d.rubric.overrides);
  const verdicts = panelVerdicts(dims);
  const aiHash = artifactHash(decisionArtifact(d));

  const od = (S.ui.outcome && S.ui.outcome[id]) || {};
  const outcomes = d.outcomes.map((o) => {
    const wa = d.assumptions.find((a) => a.id === o.wrongAssumptionId);
    return '<li><strong>' + esc(fmtDate(o.date)) + '</strong> — ' + esc(o.whatHappened) + '<div class="small"><span class="muted">Assumption that was wrong:</span> ' + esc(wa ? wa.text : (o.wrongAssumption || 'none')) + '</div><div class="small"><span class="muted">Would decide differently:</span> ' + esc(o.wouldChange) + '</div></li>';
  }).join('');

  const history = d.history.slice().reverse().map((h) => '<li><span class="muted small">' + esc(fmtDate(h.at)) + '</span> ' + esc(h.note) +
    (h.snapshot ? ' <details><summary>Snapshot: ' + esc(h.snapshot.title) + '</summary><pre>' + esc(decisionAsText(normalizeDecision(clone(h.snapshot)))) + '</pre></details>' : '') + '</li>').join('');

  const section = (n, title, inner, extraAttr) => '<section class="card"' + (extraAttr || '') + '><h2>' + n + '. ' + esc(title) + '</h2>' + inner + '</section>';

  return '<p><a href="' + hrefFor('studio') + '">← Decision Studio</a></p>' +
    '<div class="row"><label for="dec-title" class="sr-only">Decision title</label><input type="text" id="dec-title" data-input="decField" data-id="' + esc(id) + '" data-field="title" value="' + esc(d.title) + '" style="font-size:1.3rem;font-weight:700;flex:1 1 300px"></div>' +
    '<div class="row" style="margin:.5rem 0 1rem">' + pill(STATUS_LABELS[d.status], STATUS_KIND[d.status]) +
      '<label class="inline">Persona <select id="dec-persona" data-input="decField" data-id="' + esc(id) + '" data-field="persona" style="width:auto">' + Object.entries(PERSONA_LABELS).map(([k, v]) => '<option value="' + k + '"' + (d.persona === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' +
      (src ? pill('From case: ' + src.title) + provenance(src, { verified: false, sources: false }) : '') + '</div>' +
    (d.sample ? '<div class="verdict warn" data-testid="sample-banner"><strong>Sample call.</strong> Fictional, loaded to show the loop. The outcome draft below is filled in for you. <button type="button" data-action="removeSample">Remove the sample</button></div>' : '') +
    (reasons.length ? '<div class="card queue-item" role="region" aria-label="Re-decision reasons"><h2>In the Re-decision Queue</h2><ul>' + reasons.map((r) => '<li>' + esc(r.text) + '</li>').join('') + '</ul>' + queueButtons(d) + '</div>' : '') +
    (d.caseContext && caseContextHtml(d.caseContext) ? '<details class="card" open data-testid="from-case"><summary>From the case: cloud, accountability, evidence, who loses</summary>' + caseContextHtml(d.caseContext) + caseBoardroomHtml(d.caseContext, boardroomOptsFor(d)) + '</details>' : '') +
    section(1, 'Context', '<label for="dec-context">Problem, scope and constraints</label><textarea id="dec-context" class="tall" data-input="decField" data-id="' + esc(id) + '" data-field="context">' + esc(d.context) + '</textarea>') +
    section(2, 'Options', opts + '<button type="button" data-action="addOption" data-id="' + esc(id) + '">Add option</button>') +
    section(3, 'Weighted criteria', crits + '<div class="row"><button type="button" data-action="addCriterion" data-id="' + esc(id) + '">Add criterion</button><button type="button" data-action="normalizeWeights" data-id="' + esc(id) + '">Normalise weights to 100</button>' +
      '<span data-testid="weight-sum" class="' + (ws === 100 ? 'muted' : '') + '" style="' + (ws === 100 ? '' : 'color:var(--danger);font-weight:600') + '">Weights sum to ' + esc(ws) + (ws === 100 ? '' : ' — must be 100') + '</span></div>') +
    section(4, 'Trade-off simulator', '<p class="muted small">Score each option 0–5 per criterion. Weighted totals are out of 100.</p>' + matrix + '<h3>What would change the answer?</h3>' + flipHtml) +
    section(5, 'Decision and consequences',
      '<label for="dec-chosen">Your call</label><select id="dec-chosen" data-input="decField" data-id="' + esc(id) + '" data-field="chosen"><option value="">— not decided —</option>' + d.options.map((o) => '<option value="' + esc(o.id) + '"' + (d.chosen === o.id ? ' selected' : '') + '>' + esc(o.name) + '</option>').join('') + '</select>' +
      (d.chosen && best && best.id !== d.chosen && best.total > 0 ? '<p class="small" style="color:var(--warn)">Your call differs from the weighted leader. That can be right; say why in the rationale.</p>' : '') +
      (function () { const co = d.options.find((o) => o.id === d.chosen); return co && (co.reversibilityClass || co.exitCost) ? '<div data-testid="chosen-facts" class="small">Your call, per the case: ' + optionFacts(co) + '</div>' : ''; })() +
      '<label for="dec-rationale">Rationale <span class="hint">include what would change your mind</span></label><textarea id="dec-rationale" data-input="decField" data-id="' + esc(id) + '" data-field="rationale">' + esc(d.rationale) + '</textarea>' +
      '<label for="dec-consequences">Consequences <span class="hint">risk, cost, operability, who carries it</span></label><textarea id="dec-consequences" data-input="decField" data-id="' + esc(id) + '" data-field="consequences">' + esc(d.consequences) + '</textarea>' +
      '<label for="dec-reversibility">Reversibility <span class="hint">one-way or two-way door, exit cost</span></label><textarea id="dec-reversibility" data-input="decField" data-id="' + esc(id) + '" data-field="reversibility">' + esc(d.reversibility) + '</textarea>' +
      '<label for="dec-ask">Decision ask <span class="hint">who decides what, by when</span></label><input type="text" id="dec-ask" data-input="decField" data-id="' + esc(id) + '" data-field="decisionAsk" value="' + esc(d.decisionAsk) + '">') +
    section('5a', 'Brownfield constraints', '<p class="muted small">Real estates are not greenfield. Name what you cannot change — legacy dependencies, contracts, M&A commitments, skill gaps — mark which options would break each one, and say how your call works within it. Breaking a non-negotiable constraint caps Brownfield fit unless you plan to challenge it.</p>' +
      (d.brownfield.length ? d.brownfield.map((c, i) => {
        const cid = esc(c.id), base = ' data-id="' + esc(id) + '" data-bf="' + cid + '"';
        return '<div class="card" data-testid="bf-item" style="box-shadow:none"><div class="grid">' +
          '<div><label for="bf-type-' + cid + '">Type</label><select id="bf-type-' + cid + '" data-input="bfField"' + base + ' data-field="type">' + Object.entries(BF_TYPE_LABELS).map(([k, v]) => '<option value="' + k + '"' + (c.type === k ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select></div>' +
          '<div><label for="bf-h-' + cid + '">Horizon (months) <span class="hint">blank if unknown</span></label><input type="number" min="1" id="bf-h-' + cid + '" data-input="bfField"' + base + ' data-field="horizonMonths" value="' + esc(c.horizonMonths == null ? '' : c.horizonMonths) + '"></div>' +
          '<div><label for="bf-o-' + cid + '">Owner</label><input type="text" id="bf-o-' + cid + '" data-input="bfField"' + base + ' data-field="owner" value="' + esc(c.owner || '') + '"></div></div>' +
          '<label for="bf-s-' + cid + '">Constraint ' + (i + 1) + '</label><input type="text" id="bf-s-' + cid + '" data-input="bfField"' + base + ' data-field="statement" value="' + esc(c.statement) + '" placeholder="e.g. Core billing database cannot be rewritten for 24 months">' +
          '<div class="row"><label class="inline"><input type="checkbox" id="bf-n-' + cid + '" data-input="bfField"' + base + ' data-field="negotiable"' + (c.negotiable ? ' checked' : '') + '> Negotiable</label>' +
          '<span class="small muted">Breaks it:</span>' + d.options.map((o) => '<label class="inline small"><input type="checkbox" data-input="bfViolates"' + base + ' data-opt="' + esc(o.id) + '"' + ((o.violates || []).includes(c.id) ? ' checked' : '') + '> ' + esc(o.name) + '</label>').join('') + '</div>' +
          '<label for="bf-r-' + cid + '">How does your call work within this? <span class="hint">or how you will challenge it</span></label><textarea id="bf-r-' + cid + '" data-input="bfField"' + base + ' data-field="response">' + esc(c.response) + '</textarea>' +
          '<button type="button" data-action="removeBrownfield"' + base + '>Remove constraint</button></div>';
      }).join('') : emptyState('No brownfield constraints yet. Every real decision has some.')) +
      '<button type="button" data-action="addBrownfield" data-id="' + esc(id) + '">Add constraint</button>' +
      '<p class="small" data-testid="bf-fit" style="margin-top:.5rem">Brownfield fit: ' + esc(brownfieldFit(d).why) + '</p>', ' data-testid="brownfield"') +
    section('5b', 'Cross-role trade-offs', '<p class="muted small">Every call is read by security, finance and architecture. Address all three in at least ' + LENS_MIN_WORDS + ' words each before recording the call. This is what separates a decision from documentation theater.</p>' +
      LENSES.map((l) => '<label for="lens-' + l.id + '">' + esc(l.label) + ' <span class="hint">' + esc(l.hint) + '</span></label><textarea id="lens-' + l.id + '" data-input="lensField" data-id="' + esc(id) + '" data-field="' + l.id + '">' + esc(d.lenses[l.id]) + '</textarea>').join('') +
      (missingLenses(d).length ? '<p class="small" data-testid="lens-gap" style="color:var(--warn)">Not yet addressed: ' + esc(missingLenses(d).join(', ')) + '.</p>' : '<p class="small muted" data-testid="lens-gap">All three lenses addressed.</p>'), ' data-testid="lenses"') +
    section('5c', 'Risk acceptance', '<label class="inline"><input type="checkbox" id="ra-on" data-input="raField" data-id="' + esc(id) + '" data-field="enabled"' + (d.riskAcceptance.enabled ? ' checked' : '') + '> This call accepts a risk instead of fixing it</label>' +
      (d.riskAcceptance.enabled ? '<p class="muted small">Acceptances expire. Within ' + ACCEPTANCE_WARN_DAYS + ' days of expiry the call returns to the Re-decision Queue and cannot be snoozed: renew it with fresh justification or close it.</p>' +
        '<div class="grid"><div><label for="ra-expiry">Expires on <span class="hint">max ' + ACCEPTANCE_MAX_DAYS + ' days out</span></label><input type="date" id="ra-expiry" data-input="raField" data-id="' + esc(id) + '" data-field="expiry" value="' + esc(d.riskAcceptance.expiry) + '"></div>' +
        '<div><label for="ra-owner">Risk owner</label><input type="text" id="ra-owner" data-input="raField" data-id="' + esc(id) + '" data-field="owner" value="' + esc(d.riskAcceptance.owner) + '"></div></div>' +
        '<label for="ra-comp">Compensating controls</label><textarea id="ra-comp" data-input="raField" data-id="' + esc(id) + '" data-field="compensating">' + esc(d.riskAcceptance.compensating) + '</textarea>' +
        '<p class="small" data-testid="ra-status">' + (d.riskAcceptance.status === 'closed' ? pill('Closed', 'ok') : d.riskAcceptance.expiry ? pill('Active until ' + d.riskAcceptance.expiry, daysBetween(todayISO(), d.riskAcceptance.expiry) < 0 ? 'danger' : 'warn') : pill('No expiry set', 'danger')) +
          (d.riskAcceptance.renewals.length ? ' · renewed ' + plural(d.riskAcceptance.renewals.length, 'time') : '') + '</p>' +
        (d.status !== 'open' && d.riskAcceptance.status === 'active' ? '<details' + (S.ui.renew && S.ui.renew[id] ? ' open' : '') + '><summary>Renew or close this acceptance</summary>' +
          '<label for="rn-expiry">New expiry</label><input type="date" id="rn-expiry" data-input="renewField" data-id="' + esc(id) + '" data-field="expiry" value="' + esc(((S.ui.renew || {})[id] || {}).expiry || '') + '">' +
          '<label for="rn-why">Why is the risk still acceptable? What changed since the last approval?</label><textarea id="rn-why" data-input="renewField" data-id="' + esc(id) + '" data-field="why">' + esc(((S.ui.renew || {})[id] || {}).why || '') + '</textarea>' +
          '<div class="row" style="margin-top:.5rem"><button type="button" class="primary" data-action="renewAcceptance" data-id="' + esc(id) + '">Renew acceptance</button><button type="button" data-action="closeAcceptance" data-id="' + esc(id) + '">Close: risk remediated or no longer accepted</button></div></details>' : '') : ''), ' data-testid="risk-acceptance"') +
    section(6, 'Assumptions', '<p class="muted small">Every call rests on assumptions. Mark one "No longer true" and the decision returns to the Re-decision Queue.</p>' + (assumptions || emptyState('No assumptions stated yet.')) + '<button type="button" data-action="addAssumption" data-id="' + esc(id) + '">Add assumption</button>') +
    section(7, 'Revisit trigger', trig +
      (function () { const co = d.options.find((o) => o.id === d.chosen); return co && co.deferTrigger ? String(html`<div class="verdict warn" data-testid="defer-hint">You chose to defer. Per the case, this becomes a decision again when: <strong>${co.deferTrigger}</strong> (window: ${co.deferWindowMonths || '?'} months). <button type="button" data-action="useDeferTrigger" data-id="${d.id}">Set the revisit date to the end of the window</button></div>`) : ''; })() + '<p class="small muted" style="margin-top:.5rem" data-testid="trigger-summary">' + esc(triggerSummary(t)) + '</p>' + (calendarEvents([d]).length ? '<button type="button" data-action="calendarOne" data-id="' + esc(d.id) + '">Add to my calendar</button>' : '')) +
    '<div class="row" style="margin-bottom:1rem">' +
      (d.status === 'open' ? '<button type="button" class="primary" data-action="markDecided" data-id="' + esc(id) + '">Record the call</button>' : '') +
      (d.status !== 'superseded' && d.status !== 'open' ? '<button type="button" data-action="redecide" data-id="' + esc(id) + '">Re-decide</button>' : '') +
      (d.status !== 'superseded' ? '<button type="button" data-action="supersede" data-id="' + esc(id) + '">Mark superseded</button>' : '') +
      '<a class="btn" href="' + hrefFor('arb', { subject: 'decision:' + id }) + '">Present to the ARB Simulator</a>' +
      '<button type="button" data-action="addToPortfolio" data-kind="decision" data-ref="' + esc(id) + '">Add to Portfolio</button>' +
    '</div>' +
   section(8, 'Rigor checklist, rubric & panel verdict', (rubricBlind(d) ? calibrationPanel(d, src) : rigorChecklistHtml(d) + '<p class="small" data-testid="checklist-note"><strong>This checks the structure of your write-up, not whether the call is right.</strong> Each dimension has four plain checks; its estimate is how many pass. Only outcomes can tell you whether the call was good. Set your own rating to override any estimate. A call that differs from any model answer can score well.</p>' +
     calibrationResult(d, est) +
      '<div data-testid="rubric">' + rubricPanel(dims, 'decRubric', 'dr-' + id, id) + '</div><h3>Panel Verdict</h3><div data-testid="verdicts">' + verdictBlock(verdicts) + '</div>') +
      '<div class="row" style="margin-top:.5rem"><button type="button" data-action="rescoreDecision" data-id="' + esc(id) + '">Re-score</button>' + (d.rubric.scoredAt ? '<span class="muted small">Last scored ' + esc(fmtDate(d.rubric.scoredAt)) + '</span>' : '') +
      (aiConfigured() ? '<button type="button" data-action="decAiReview" data-id="' + esc(id) + '">Ask AI reviewer</button>' : '<span class="muted small">Optional AI review is off. Add your own key in Settings & data.</span>') + '</div>' +
      aiBox(d.ai, aiHash, 'decAiMarkWrong', id), ' data-testid="rubric-section"') +
    section(9, 'Outcome Log', '<p class="muted small">What actually happened. Three questions, every time.</p>' + (outcomes ? '<ol data-testid="outcomes">' + outcomes + '</ol>' : '') +
      '<label for="oc-what-' + esc(id) + '">What happened?</label><textarea id="oc-what-' + esc(id) + '" data-input="outcomeDraft" data-id="' + esc(id) + '" data-field="what">' + esc(od.what || '') + '</textarea>' +
      '<label for="oc-wrong-' + esc(id) + '">Which assumption was wrong?</label><select id="oc-wrong-' + esc(id) + '" data-input="outcomeDraft" data-id="' + esc(id) + '" data-field="wrong"><option value="">None — the assumptions held</option>' + d.assumptions.map((a) => '<option value="' + esc(a.id) + '"' + (od.wrong === a.id ? ' selected' : '') + '>' + esc(a.text || '(blank)') + '</option>').join('') + '<option value="__other"' + (od.wrong === '__other' ? ' selected' : '') + '>One I did not write down…</option></select>' +
      (od.wrong === '__other' ? '<label for="oc-other-' + esc(id) + '">The unstated assumption</label><input type="text" id="oc-other-' + esc(id) + '" data-input="outcomeDraft" data-id="' + esc(id) + '" data-field="other" value="' + esc(od.other || '') + '">' : '') +
      '<label for="oc-diff-' + esc(id) + '">What would you decide differently?</label><textarea id="oc-diff-' + esc(id) + '" data-input="outcomeDraft" data-id="' + esc(id) + '" data-field="diff">' + esc(od.diff || '') + '</textarea>' +
      '<div class="row" style="margin-top:.5rem"><button type="button" class="primary" data-action="saveOutcome" data-id="' + esc(id) + '">Log outcome</button></div>', ' id="outcome-' + esc(id) + '"') +
    (src && d.status !== 'open' ? section(10, 'Compare with one defensible answer', '<p class="muted small">This is one defensible answer, not an answer key. Yours can differ and still be right.</p><h3>Model justification</h3><p>' + escMultiline(src.modelJustification) + '</p><h3>Pre-mortem</h3><p>' + escMultiline(src.preMortem) + '</p>' + (src.rubricNotes ? '<h3>What brownfield fit looks like here</h3><p>' + escMultiline(src.rubricNotes.brownfieldFit) + '</p>' : '')) :
      src ? '<p class="muted small">Record your call to compare it with one defensible answer for this case.</p>' : '') +
    (history ? '<details class="card"><summary>History (' + d.history.length + ')</summary><ul>' + history + '</ul></details>' : '') +
    '<div class="row" style="margin-top:1rem">' + (S.ui.confirmDelete === id ? '<button type="button" class="danger" data-action="deleteDecision" data-id="' + esc(id) + '">Confirm: delete this decision permanently</button><button type="button" data-action="cancelDelete">Cancel</button>' : '<button type="button" class="danger" data-action="askDelete" data-id="' + esc(id) + '">Delete decision</button>') + '</div>';
}

/* Score-first calibration: while a call is open and unrated, the user rates the write-up before the
 * heuristic estimates and panel verdicts are shown, then sees where the two disagree. */
function rubricBlind(d) {
  const r = d.rubric || {};
  return d.status === 'open' && r.revealed !== true && !Object.keys(r.overrides || {}).length;
}
function calibrationPanel(d, src) {
  const self = (d.rubric || {}).self || {};
  const rated = RUBRIC.filter((r) => self[r.id] !== undefined && self[r.id] !== '').length;
  const rows = RUBRIC.map((r) => '<div class="dim"><div><strong>' + esc(r.label) + '</strong> <span class="muted small">· weight ' + r.weight + '</span><div class="hint">' + esc(r.hint) + '</div></div>' +
    '<select id="self-' + esc(d.id) + '-' + esc(r.id) + '" data-input="selfScore" data-id="' + esc(d.id) + '" data-dim="' + esc(r.id) + '" aria-label="Your own rating for ' + esc(r.label) + '"><option value="">Rate it…</option>' +
    RUBRIC_ANCHORS.map((a, i) => '<option value="' + i + '"' + (String(self[r.id]) === String(i) ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select></div>').join('');
  const example = src && src.modelJustification ? '<details class="card" data-testid="worked-example"><summary>Worked example: the case\'s model answer</summary><p class="small muted">One defensible answer, not an answer key. Use it to calibrate what a 3 or 4 reads like on framing, trade-offs and the ask.</p><p>' + esc(src.modelJustification) + '</p></details>' : '';
  return '<div data-testid="calibration"><p><strong>Rate your own write-up first.</strong> The checklist results and panel verdicts stay hidden until you do, so you can see where your judgment and the structure of what you wrote disagree.</p>' + example + rows + calibrationExemplarsPanel(d, src, rated) +
    '<div class="row" style="margin-top:.5rem"><button type="button" class="primary" data-action="revealRubric" data-id="' + esc(d.id) + '"' + (rated < RUBRIC.length ? ' disabled' : '') + '>Reveal the estimates</button>' +
    '<span class="muted small" data-testid="self-count">' + rated + ' of ' + RUBRIC.length + ' rated</span>' +
    '<button type="button" data-action="revealRubric" data-id="' + esc(d.id) + '" data-skip="1">Skip and show the estimates</button></div></div>';
}
function calibrationResult(d, est) {
  const self = (d.rubric || {}).self || {};
  const base = dimensionScores(est, {});
  const rows = base.filter((x) => self[x.id] !== undefined && self[x.id] !== '').map((x) => ({ x, you: num(self[x.id]), gap: num(self[x.id]) - x.score }));
  if (!rows.length) return '';
  const high = rows.filter((r) => r.gap >= 2).map((r) => r.x.label), low = rows.filter((r) => r.gap <= -2).map((r) => r.x.label);
  const summary = high.length || low.length ? (high.length ? 'You rated yourself well above the estimate on ' + high.join(', ') + '. ' : '') + (low.length ? 'You rated yourself well below it on ' + low.join(', ') + '. ' : '') + 'A gap of two or more is worth a second read of that section: either the write-up doesn\'t show what you know, or the checklist is missing something.'
    : 'Your ratings and the estimates are within one point everywhere.';
  return '<details class="card" open data-testid="calibration-result"><summary>Your ratings against the estimates</summary><div class="table-wrap"><table><thead><tr><th scope="col">Dimension</th><th scope="col">You</th><th scope="col">Estimate</th><th scope="col">Gap</th></tr></thead><tbody>' +
    rows.map((r) => '<tr><th scope="row">' + esc(r.x.label) + '</th><td>' + r.you + '</td><td>' + r.x.score + '</td><td>' + (Math.abs(r.gap) >= 2 ? pill((r.gap > 0 ? '+' : '') + r.gap, 'warn') : esc((r.gap > 0 ? '+' : '') + r.gap)) + '</td></tr>').join('') + '</tbody></table></div>' +
    '<p class="small" data-testid="calibration-summary">' + esc(summary) + ' Neither number is the truth; the checklist only reads structure.</p>' +
    '<button type="button" data-action="adoptSelfScores" data-id="' + esc(d.id) + '">Use my ratings</button></details>';
}

function queueButtons(d) {
  const id = esc(d.id);
  const acc = openReasons(d).some((r) => r.kind === 'acceptance');
  return '<div class="row">' + (acc ? '<a class="btn primary" href="' + hrefFor('decision', { id: d.id }) + '">Renew or close the acceptance</a>' : '<button type="button" data-action="stillHolds" data-id="' + id + '">Still holds</button>') +
    '<button type="button" class="primary" data-action="redecide" data-id="' + id + '">Re-decide</button>' +
    '<a class="btn" href="' + hrefFor('decision', { id: d.id }) + '#outcome-' + id + '" data-action="gotoOutcome" data-id="' + id + '">Log outcome</a>' +
    '<button type="button" data-action="supersede" data-id="' + id + '">Supersede</button></div>';
}

/* Outcome Log: the personal decision log, browse / filter / export. */
function viewLog() {
  const f = S.ws.decisions.logFilter || {};
  const q = (f.q || '').toLowerCase();
  const all = decisions();
  const list = all.filter((d) => (!f.status || d.status === f.status) && (!f.persona || d.persona === f.persona) && (!f.outcomes || d.outcomes.length > 0) && (!q || (d.title + ' ' + d.rationale + ' ' + d.outcomes.map((o) => o.whatHappened).join(' ')).toLowerCase().includes(q)))
    .sort((a, b) => String(b.decidedAt || b.createdAt).localeCompare(String(a.decidedAt || a.createdAt)));
  const outcomes = all.reduce((s, d) => s + d.outcomes.length, 0);
  const wrong = all.reduce((s, d) => s + d.outcomes.filter((o) => o.wrongAssumptionId || o.wrongAssumption).length, 0);
  const decided = all.filter((d) => d.status !== 'open').length;
  const rows = list.map((d) => {
    const chosen = (d.options.find((o) => o.id === d.chosen) || {}).name || '—';
    const falseA = d.assumptions.filter((a) => a.status === 'false').length;
    return '<tr><td><a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a>' + (d.sample ? ' ' + pill('Sample', 'warn') : '') + '<div class="small muted">' + esc(PERSONA_LABELS[d.persona]) + '</div></td><td>' + esc(fmtDate(d.decidedAt)) + '</td><td>' + esc(chosen) + '</td><td>' + pill(STATUS_LABELS[d.status], STATUS_KIND[d.status]) + '</td>' +
      '<td>' + esc(d.assumptions.length) + (falseA ? ' <span class="pill danger">' + falseA + ' false</span>' : '') + '</td><td>' + (d.outcomes.length ? '<details><summary>' + plural(d.outcomes.length, 'outcome') + '</summary>' + d.outcomes.map((o) => '<p class="small">' + esc(fmtDate(o.date) + ': ' + o.whatHappened) + '<br><span class="muted">Differently: </span>' + esc(o.wouldChange) + '</p>').join('') + '</details>' : '<span class="muted">none yet</span>') + '</td></tr>';
  }).join('');
  return pageHead('Outcome Log', 'Your decision-and-outcome record. The calls you made, what happened, and which assumptions broke.') +
    '<div class="grid" style="margin-bottom:1rem">' +
      '<div class="card"><div class="muted small">Calls recorded</div><div style="font-size:1.6rem;font-weight:700">' + decided + '</div></div>' +
      '<div class="card"><div class="muted small">Outcomes logged</div><div style="font-size:1.6rem;font-weight:700" data-testid="outcome-count">' + outcomes + '</div></div>' +
      '<div class="card"><div class="muted small">Outcomes where an assumption broke</div><div style="font-size:1.6rem;font-weight:700">' + wrong + (outcomes ? ' <span class="muted small">of ' + outcomes + '</span>' : '') + '</div></div>' +
    '</div>' +
    '<div class="card"><div class="grid">' +
      '<div><label for="lf-q">Search</label><input id="lf-q" type="search" data-input="logFilter" data-field="q" value="' + esc(f.q || '') + '"></div>' +
      '<div><label for="lf-status">Status</label><select id="lf-status" data-input="logFilter" data-field="status"><option value="">All</option>' + Object.entries(STATUS_LABELS).map(([k, v]) => '<option value="' + k + '"' + (f.status === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>' +
      '<div><label for="lf-persona">Persona</label><select id="lf-persona" data-input="logFilter" data-field="persona"><option value="">All</option>' + Object.entries(PERSONA_LABELS).map(([k, v]) => '<option value="' + k + '"' + (f.persona === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>' +
      '<div><label class="inline" style="margin-top:1.9rem"><input type="checkbox" id="lf-outcomes" data-input="logFilter" data-field="outcomes"' + (f.outcomes ? ' checked' : '') + '> Only with outcomes</label></div>' +
    '</div><div class="row" style="margin-top:.75rem"><button type="button" data-action="exportLog" data-format="md">Export as Markdown</button><button type="button" data-action="exportLog" data-format="json">Export as JSON</button>' +
    '<label class="inline"><input type="checkbox" id="lf-redact" data-input="logFilter" data-field="redact"' + (f.redact !== false ? ' checked' : '') + '> Redact on export</label></div></div>' +
    (rows ? '<div class="card table-wrap"><table data-testid="log-table"><thead><tr><th>Decision</th><th>Decided</th><th>Call</th><th>Status</th><th>Assumptions</th><th>Outcomes</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : emptyState(all.length ? 'Nothing matches these filters.' : 'Your Outcome Log fills up as you record calls and log what happened.'));
}

function logMarkdown(list) {
  return '# Outcome Log — CLOUD BOARDROOM\n\nExported ' + todayISO() + '. ' + plural(list.length, 'decision') + '.\n\n' + list.map((d) => {
    const chosen = (d.options.find((o) => o.id === d.chosen) || {}).name || '—';
    return '## ' + d.title + '\n\n- Status: ' + STATUS_LABELS[d.status] + '\n- Persona: ' + PERSONA_LABELS[d.persona] + '\n- Decided: ' + fmtDate(d.decidedAt) + '\n- Call: ' + chosen + '\n- Revisit trigger: ' + triggerSummary(d.revisitTrigger) + '\n\n' +
      '**Rationale.** ' + (d.rationale || '—') + '\n\n**Assumptions**\n\n' + (d.assumptions.map((a) => '- ' + a.text + ' (' + a.status + ')').join('\n') || '- none') + '\n\n' +
      '**Outcomes**\n\n' + (d.outcomes.map((o) => {
        const wa = d.assumptions.find((a) => a.id === o.wrongAssumptionId);
        return '- ' + fmtDate(o.date) + ': ' + o.whatHappened + '\n  - Wrong assumption: ' + (wa ? wa.text : o.wrongAssumption || 'none') + '\n  - Would decide differently: ' + o.wouldChange;
      }).join('\n') || '- none yet') + '\n';
  }).join('\n');
}

/* Refresh only the rubric and verdicts after typing, so estimates stay current without re-rendering the page under the cursor. */
let _rubricTimer = null;
function scheduleRubricRefresh(id) {
  clearTimeout(_rubricTimer);
  _rubricTimer = setTimeout(() => {
    const d = decisions().find((x) => x.id === id);
    const r = document.querySelector('[data-testid="rubric"]'), v = document.querySelector('[data-testid="verdicts"]');
    if (!d || !r || !v || S.route !== 'decision') return;
    const dims = dimensionScores(estimateDecision(d), d.rubric.overrides);
    r.innerHTML = rubricPanel(dims, 'decRubric', 'dr-' + id, id);
    v.innerHTML = verdictBlock(panelVerdicts(dims));
    const rc = document.querySelector('[data-testid="rigor-checklist"]'); if (rc) rc.outerHTML = rigorChecklistHtml(d);
  }, 250);
}

/* ---------- Mutations ---------- */
function setPath(obj, path, value) { const ks = path.split('.'); let o = obj; for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]]; o[ks[ks.length - 1]] = value; }

registerFeature({
  id: 'decisions',
  wsKey: 'decisions',
  defaults: () => ({ items: [], filter: {}, logFilter: { redact: true } }),
  views: { studio: viewStudio, decision: viewDecision, log: viewLog },
  nav: [
    { view: 'studio', group: 'Decide', label: 'Decision Studio', order: 1, also: ['decision'] },
    { view: 'log', group: 'Command', label: 'Outcome Log', order: 2 },
  ],
  inputs: {
    decFilter(v, ds) { S.ws.decisions.filter[ds.field] = v; save(); return true; },
    logFilter(v, ds) { S.ws.decisions.logFilter[ds.field] = v; save(); return true; },
    decField(v, ds) { const d = getDec(ds.id); d[ds.field] = v; touch(d); scheduleRubricRefresh(d.id); return ['title', 'chosen', 'persona'].includes(ds.field); },
    optField(v, ds) { const d = getDec(ds.id); d.options.find((o) => o.id === ds.opt)[ds.field] = v; touch(d); scheduleRubricRefresh(d.id); return ds.field === 'name'; },
    critField(v, ds) { const d = getDec(ds.id); const c = d.criteria.find((x) => x.id === ds.crit); c[ds.field] = ds.field === 'weight' ? clamp(Math.round(num(v)), 0, 100) : v; touch(d); return true; },
    scoreCell(v, ds) {
      const d = getDec(ds.id); d.scores[ds.opt] = d.scores[ds.opt] || {};
      if (v === '') delete d.scores[ds.opt][ds.crit]; else d.scores[ds.opt][ds.crit] = clamp(Math.round(num(v)), 0, 5);
      touch(d); return true;
    },
    assumpField(v, ds) { const d = getDec(ds.id); d.assumptions.find((a) => a.id === ds.as)[ds.field] = v; touch(d); scheduleRubricRefresh(d.id); return ds.field === 'status'; },
    trigField(v, ds) {
      const d = getDec(ds.id);
      setPath(d.revisitTrigger, ds.field, ds.field === 'event.occurred' ? !!v : v);
      if (ds.field === 'event.occurred' && !v) Object.keys(d.acks).filter((k) => k.startsWith('event:')).forEach((k) => delete d.acks[k]);
      touch(d); scheduleRubricRefresh(d.id); return ['type', 'event.occurred', 'metric.current', 'metric.op', 'date'].includes(ds.field);
    },
    bfField(v, ds) {
      const d = getDec(ds.id); const c = d.brownfield.find((x) => x.id === ds.bf);
      c[ds.field] = ds.field === 'negotiable' ? !!v : ds.field === 'horizonMonths' ? (v === '' ? null : Math.max(1, Math.round(num(v)))) : v;
      touch(d); scheduleRubricRefresh(d.id);
      const fit = document.querySelector('[data-testid="bf-fit"]'); if (fit) fit.textContent = 'Brownfield fit: ' + brownfieldFit(d).why;
      return ds.field === 'negotiable' || ds.field === 'type';
    },
    bfViolates(v, ds) {
      const d = getDec(ds.id); const o = d.options.find((x) => x.id === ds.opt);
      o.violates = v ? Array.from(new Set((o.violates || []).concat(ds.bf))) : (o.violates || []).filter((x) => x !== ds.bf);
      touch(d); return true;
    },
    lensField(v, ds) { const d = getDec(ds.id); d.lenses[ds.field] = v; touch(d); scheduleRubricRefresh(d.id); const g = document.querySelector('[data-testid="lens-gap"]'); if (g) { const m = missingLenses(d); g.textContent = m.length ? 'Not yet addressed: ' + m.join(', ') + '.' : 'All three lenses addressed.'; } return false; },
    raField(v, ds) { const d = getDec(ds.id); d.riskAcceptance[ds.field] = v; touch(d); return ds.field === 'enabled' || ds.field === 'expiry'; },
    renewField(v, ds) { S.ui.renew = S.ui.renew || {}; S.ui.renew[ds.id] = S.ui.renew[ds.id] || {}; S.ui.renew[ds.id][ds.field] = v; return false; },
    selfScore(v, ds) { const d = getDec(ds.id); d.rubric.self = d.rubric.self || {}; if (v === '') delete d.rubric.self[ds.dim]; else d.rubric.self[ds.dim] = num(v); touch(d); return true; },
    decRubric(v, ds) { const d = getDec(ds.ref); d.rubric.overrides = d.rubric.overrides || {}; if (v === '') delete d.rubric.overrides[ds.dim]; else d.rubric.overrides[ds.dim] = num(v); touch(d); return true; },
    outcomeDraft(v, ds) { S.ui.outcome = S.ui.outcome || {}; S.ui.outcome[ds.id] = S.ui.outcome[ds.id] || {}; S.ui.outcome[ds.id][ds.field] = v; return ds.field === 'wrong'; },
  },
  actions: {
    newDecision() { const d = newDecisionObj(); decisions().push(d); save(); go('decision', { id: d.id }); },
    addOption(ds) { const d = getDec(ds.id); d.options.push({ id: uid('opt'), name: 'Option ' + String.fromCharCode(65 + d.options.length), notes: '', violates: [] }); touch(d); render(); },
    removeOption(ds) { const d = getDec(ds.id); if (d.options.length <= 2) return; d.options = d.options.filter((o) => o.id !== ds.opt); delete d.scores[ds.opt]; if (d.chosen === ds.opt) d.chosen = ''; touch(d); render(); },
    addCriterion(ds) { const d = getDec(ds.id); d.criteria.push({ id: uid('cr'), name: 'New criterion', weight: 0 }); touch(d); render(); },
    removeCriterion(ds) { const d = getDec(ds.id); if (d.criteria.length <= 2) return; d.criteria = d.criteria.filter((c) => c.id !== ds.crit); for (const o of Object.keys(d.scores)) delete d.scores[o][ds.crit]; touch(d); render(); },
    normalizeWeights(ds) {
      const d = getDec(ds.id); const sum = weightSum(d);
      if (!sum) d.criteria.forEach((c) => { c.weight = Math.floor(100 / d.criteria.length); });
      else d.criteria.forEach((c) => { c.weight = Math.round(num(c.weight) / sum * 100); });
      const diff = 100 - weightSum(d); d.criteria[0].weight += diff;
      touch(d); render();
    },
    addAssumption(ds) { const d = getDec(ds.id); const a = { id: uid('as'), text: '', status: 'holding' }; d.assumptions.push(a); touch(d); render(); const el = document.getElementById('as-' + a.id); if (el) el.focus(); },
    removeAssumption(ds) { const d = getDec(ds.id); d.assumptions = d.assumptions.filter((a) => a.id !== ds.as); touch(d); render(); },
    markDecided(ds) {
      const d = getDec(ds.id);
      const problems = [];
      if (!d.chosen) problems.push('pick an option');
      if (!d.assumptions.some((a) => a.text.trim())) problems.push('state at least one assumption');
      if (!hasTrigger(d.revisitTrigger)) problems.push('set a revisit trigger');
      brownfieldGaps(d).forEach((g) => problems.push(g));
      const ml = missingLenses(d); if (ml.length) problems.push('address the ' + ml.join(', ') + ' lens' + (ml.length > 1 ? 'es' : ''));
      if (d.riskAcceptance.enabled) { const rp = acceptanceProblems(d.riskAcceptance); if (rp.length) problems.push('give the risk acceptance ' + rp.join(', ')); }
      if (problems.length) { flash('Before recording the call: ' + problems.join(', ') + '.', 'error'); render(); return; }
      d.status = 'decided'; d.decidedAt = new Date().toISOString();
      d.history.push({ at: d.decidedAt, type: 'decided', note: 'Call recorded: ' + (d.options.find((o) => o.id === d.chosen) || {}).name + '. ' + triggerSummary(d.revisitTrigger) + '.' });
      touch(d); flash('Call recorded. It will return to the Re-decision Queue when its trigger fires.'); render();
    },
    redecide(ds) {
      const d = getDec(ds.id);
      snapshotDecision(d, 'Re-decision started' + (openReasons(d).length ? ': ' + openReasons(d).map((r) => r.text).join('; ') : ''));
      ackReasons(d); d.status = 'revisited'; d.review = null;
      touch(d); flash('Snapshot saved. Update the call, its assumptions and set a new revisit trigger.');
      go('decision', { id: d.id });
    },
    supersede(ds) { const d = getDec(ds.id); snapshotDecision(d, 'Superseded'); d.status = 'superseded'; touch(d); flash('Marked superseded. It stays in your Outcome Log.'); render(); },
    stillHolds(ds) { const d = getDec(ds.id); markStillHolds(d); touch(d); flash('Still holds. Next re-check ' + d.review.due + '.'); render(); },
    gotoOutcome(ds) { go('decision', { id: ds.id }); setTimeout(() => { const el = document.getElementById('oc-what-' + ds.id); if (el) { el.scrollIntoView(); el.focus(); } }, 0); },
    revealRubric(ds) { const d = getDec(ds.id); d.rubric.revealed = true; d.rubric.revealedAt = new Date().toISOString(); touch(d); render(); const el = document.querySelector('[data-testid="rubric-section"]'); if (el) el.scrollIntoView(); },
    adoptSelfScores(ds) { const d = getDec(ds.id); d.rubric.overrides = Object.assign({}, d.rubric.overrides || {}, d.rubric.self || {}); touch(d); flash('Your ratings now override the estimates.'); render(); },
    rescoreDecision(ds) { const d = getDec(ds.id); d.rubric.scoredAt = new Date().toISOString(); d.rubric.dims = dimensionScores(estimateDecision(d), d.rubric.overrides).map((x) => ({ id: x.id, score: x.score, source: x.source })); touch(d); flash('Re-scored.'); render(); },
    saveOutcome(ds) {
      const d = getDec(ds.id); const od = (S.ui.outcome || {})[ds.id] || {};
      if (!String(od.what || '').trim() || !String(od.diff || '').trim()) { flash('Say what happened and what you would decide differently.', 'error'); render(); return; }
      const o = { id: uid('oc'), date: new Date().toISOString(), whatHappened: od.what.trim(), wrongAssumptionId: od.wrong && od.wrong !== '__other' ? od.wrong : '', wrongAssumption: od.wrong === '__other' ? String(od.other || '').trim() : '', wouldChange: od.diff.trim() };
      if (o.wrongAssumptionId) { const a = d.assumptions.find((x) => x.id === o.wrongAssumptionId); if (a) a.status = 'false'; }
      d.outcomes.push(o);
      d.history.push({ at: o.date, type: 'outcome', note: 'Outcome logged: ' + o.whatHappened.slice(0, 80) });
      delete S.ui.outcome[ds.id];
      touch(d); flash('Outcome logged.'); render();
    },
    useDeferTrigger(ds) {
      const d = getDec(ds.id); const co = d.options.find((o) => o.id === d.chosen);
      if (!co || !co.deferWindowMonths) return;
      const dt = new Date(); dt.setMonth(dt.getMonth() + co.deferWindowMonths);
      d.revisitTrigger.type = 'date'; d.revisitTrigger.date = todayISO(dt);
      if (!d.assumptions.some((a) => a.text.startsWith('Deferral holds until: '))) d.assumptions.push({ id: uid('as'), text: 'Deferral holds until: ' + co.deferTrigger, status: 'holding' });
      touch(d); flash('Revisit date set to ' + d.revisitTrigger.date + ', the end of the defer window.'); render();
    },
    addBrownfield(ds) { const d = getDec(ds.id); const c = { id: uid('bf'), type: 'legacy-dependency', statement: '', negotiable: false, horizonMonths: null, owner: '', response: '' }; d.brownfield.push(c); touch(d); render(); const el = document.getElementById('bf-s-' + c.id); if (el) el.focus(); },
    removeBrownfield(ds) { const d = getDec(ds.id); d.brownfield = d.brownfield.filter((c) => c.id !== ds.bf); d.options.forEach((o) => { o.violates = (o.violates || []).filter((x) => x !== ds.bf); }); touch(d); render(); },
    renewAcceptance(ds) {
      const d = getDec(ds.id); const r = (S.ui.renew || {})[ds.id] || {};
      const p = acceptanceProblems(Object.assign({}, d.riskAcceptance, { expiry: r.expiry || '' }));
      if (words(r.why) < 10) p.push('a fresh justification of at least 10 words');
      if (p.length) { flash('To renew, give ' + p.join(', ') + '.', 'error'); render(); return; }
      d.riskAcceptance.renewals.push({ at: new Date().toISOString(), from: d.riskAcceptance.expiry, to: r.expiry, why: r.why.trim() });
      d.history.push({ at: new Date().toISOString(), type: 'renewal', note: 'Risk acceptance renewed from ' + d.riskAcceptance.expiry + ' to ' + r.expiry + ': ' + r.why.trim().slice(0, 120) });
      d.riskAcceptance.expiry = r.expiry; delete S.ui.renew[ds.id];
      touch(d); flash('Acceptance renewed until ' + r.expiry + '. The renewal and its justification are in the history.'); render();
    },
    closeAcceptance(ds) {
      const d = getDec(ds.id); d.riskAcceptance.status = 'closed';
      d.history.push({ at: new Date().toISOString(), type: 'acceptance-closed', note: 'Risk acceptance closed.' });
      touch(d); flash('Risk acceptance closed.'); render();
    },
    askDelete(ds) { S.ui.confirmDelete = ds.id; render(); },
    cancelDelete() { S.ui.confirmDelete = null; render(); },
    deleteDecision(ds) { S.ws.decisions.items = decisions().filter((d) => d.id !== ds.id); S.ui.confirmDelete = null; save(); flash('Decision deleted.'); go('studio'); },
    async decAiReview(ds) {
      const d = getDec(ds.id);
      flash('Asking the AI reviewer…'); render();
      const res = await aiCall('You are a skeptical principal-architect peer reviewing a cloud decision record. Be direct. List: (1) the weakest assumption, (2) the question an architecture review board would ask first, (3) what would change the answer. Under 200 words. No praise.', decisionAsText(d));
      d.ai = aiResultRecord(res, artifactHash(decisionArtifact(d)));
      touch(d); flash('AI review added. It is labelled AI and goes stale if you edit the decision.'); render();
    },
    decAiMarkWrong(ds) { const d = getDec(ds.ref); if (d.ai) d.ai.markedWrong = !d.ai.markedWrong; touch(d); render(); },
    async exportLog(ds) {
      await settle();
      const f = S.ws.decisions.logFilter || {};
      let list = clone(decisions());
      let manifest = [];
      if (f.redact !== false) { const r = redactObject(list); list = r.value; manifest = r.manifest; }
      if (ds.format === 'json') downloadFile('outcome-log-' + todayISO() + '.json', JSON.stringify({ format: 'cloud-boardroom-outcome-log', exportedAt: new Date().toISOString(), redacted: f.redact !== false, redactionManifest: manifest, decisions: list }, null, 2));
      else downloadFile('outcome-log-' + todayISO() + '.md', logMarkdown(list.map(normalizeDecision)), 'text/markdown');
      flash('Outcome Log exported' + (f.redact !== false ? ' with ' + manifest.reduce((s, m) => s + m.count, 0) + ' redaction(s).' : '.')); render();
    },
  },
});
