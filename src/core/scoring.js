/* Scoring model. Rubric dimensions with weights summing to 100; output is dimension scores plus
 * panel verdicts, never a single pass mark. Offline estimates are heuristics from structure and are
 * labelled as estimates; the user's own rating overrides them. No answer key is ever consulted. */
const RUBRIC = [
  { id: 'framing', label: 'Problem framing', weight: 10, hint: 'States the problem, scope, constraints and who is affected.' },
  { id: 'assumptions', label: 'Assumptions stated', weight: 10, hint: 'Names the assumptions the call rests on and how you would know they broke.' },
  { id: 'options', label: 'Option coverage', weight: 10, hint: 'At least three real options, including do-nothing or defer.' },
  { id: 'tradeoffs', label: 'Trade-off reasoning', weight: 12, hint: 'Weighted criteria, honest scores, and what would change the answer.' },
  { id: 'brownfield', label: 'Brownfield fit', weight: 12, hint: 'Works within the legacy, contractual, M&A and skills constraints instead of assuming a greenfield rewrite.' },
  { id: 'risk', label: 'Risk and compliance', weight: 10, hint: 'Security, compliance and failure exposure, with mitigations.' },
  { id: 'cost', label: 'Cost and operability', weight: 10, hint: 'Run cost, toil, on-call and who operates it.' },
  { id: 'reversibility', label: 'Reversibility', weight: 9, hint: 'One-way or two-way door, exit cost, and the point of no return.' },
  { id: 'comms', label: 'Executive communication', weight: 8, hint: 'A busy executive gets the point in one read.' },
  { id: 'ask', label: 'Decision ask', weight: 9, hint: 'A specific ask: who decides what, by when.' },
];
/* Weights must sum to 100; checked at load so a bad edit fails the build's tests, not a user's score. */
if (RUBRIC.reduce((s, r) => s + r.weight, 0) !== 100) throw new Error('RUBRIC weights must sum to 100');
const RUBRIC_ANCHORS = ['0 · missing', '1 · thin', '2 · partial', '3 · solid', '4 · exemplary'];

const KW = {
  risk: /\b(risk|compliance|control|security|exposure|audit|breach|regulat|threat|blast radius|mitigat|exception)/gi,
  cost: /\b(cost|spend|budget|run rate|unit econom|finops|toil|on-?call|operat|headcount|licen[cs]e|egress)/gi,
  change: /\b(would change|change (my|the) (mind|answer)|unless|if .* then|flip|sensitiv|tipping point)/i,
  ask: /\b(approve|decide|sign|fund|agree|endorse|by (mon|tue|wed|thu|fri|sat|sun|end|q[1-4]|\d)|deadline|owner)/i,
  defer: /\b(status quo|do nothing|defer|baseline|wait|keep current|no change)\b/i,
};
const countKw = (re, text) => (String(text || '').match(re) || []).length;
const CHALLENGE_RE = /\b(challenge|renegotiat|escalat|exception|waiver|buy out|early termination)\w*/i;
const COMPROMISE_RE = /\b(phase|pilot|instead|alternatively|compromise|smaller version|first step|offset|defer to|next fiscal|trade)\w*/i;

/* Brownfield fit. Decisions carry brownfield[] = [{ id, type, statement, negotiable, response }] (copied from the
 * case or added by the user) and options[].violates[]. A strong answer writes how the call works within each
 * constraint. Choosing an option that breaks a non-negotiable constraint caps the score at 1 unless the response
 * explicitly plans to challenge that constraint (renegotiate, escalate, seek an exception). */
function brownfieldFit(d) {
  const list = (d.brownfield || []).filter((c) => String(c.statement || '').trim());
  if (!list.length) return { score: 0, why: 'no brownfield constraints stated — real estates always have some' };
  const addressed = list.filter((c) => words(c.response) >= 12);
  const chosen = (d.options || []).find((o) => o.id === d.chosen);
  const broken = chosen ? (chosen.violates || []).map((id) => list.find((c) => c.id === id)).filter(Boolean) : [];
  const hardBroken = broken.filter((c) => !c.negotiable && !CHALLENGE_RE.test(c.response || ''));
  let score = Math.round((3 * addressed.length) / list.length) + (chosen && !broken.length ? 1 : 0);
  score = Math.min(4, score);
  if (hardBroken.length) score = Math.min(score, 1);
  const why = addressed.length + ' of ' + list.length + ' constraints addressed' +
    (hardBroken.length ? '; your call breaks a non-negotiable constraint without a plan to challenge it ("' + hardBroken[0].statement.slice(0, 60) + '…")' :
      broken.length ? '; your call breaks ' + plural(broken.length, 'constraint') + ', each with a plan to negotiate, challenge or close it' : chosen ? '; your call respects every constraint' : '');
  return { score, why };
}

/* Stakeholder adaptation for ARB responses and exec comms, against an item's stakeholderContext.
 * Offline heuristic: framing cues used, a compromise offered, timing acknowledged. The user's rating overrides. */
function stakeholderFit(text, sc) {
  const t = String(text || '').toLowerCase();
  if (!sc || !t.trim()) return { score: 0, why: t.trim() ? 'no stakeholder context on this item' : 'nothing written yet' };
  const cues = (sc.framingCues || []).filter((c) => t.includes(c));
  const compromise = COMPROMISE_RE.test(t);
  const timing = /\b(quarter|q[1-4]|fiscal|this year|next year|freeze|budget cycle|year end|by \w+day)\b/.test(t);
  const score = Math.min(4, (cues.length >= 3 ? 2 : cues.length >= 1 ? 1 : 0) + (compromise ? 1 : 0) + (timing ? 1 : 0));
  return { score, why: plural(cues.length, 'framing cue') + ' for the ' + sc.stakeholder + (compromise ? ', compromise offered' : ', no compromise offered') + (timing ? ', timing acknowledged' : ', timing ignored') };
}

/* Weighted score per option on a 0–100 scale. */
function optionTotals(d) {
  const crit = d.criteria || [];
  return (d.options || []).map((o) => {
    let total = 0;
    for (const c of crit) total += (num(c.weight) * num(((d.scores || {})[o.id] || {})[c.id])) / 5;
    return { id: o.id, name: o.name, total: Math.round(total * 10) / 10 };
  });
}
function weightSum(d) { return (d.criteria || []).reduce((s, c) => s + num(c.weight), 0); }
function allScored(d) { return (d.options || []).length > 0 && (d.options || []).every((o) => (d.criteria || []).every((c) => ((d.scores || {})[o.id] || {})[c.id] !== undefined && ((d.scores || {})[o.id] || {})[c.id] !== '')); }

/* "What would change the answer?": smallest weight shifts and score changes that flip the leader. */
function whatWouldChange(d) {
  const totals = optionTotals(d).sort((a, b) => b.total - a.total);
  if (totals.length < 2 || weightSum(d) !== 100) return [];
  const top = totals[0];
  const sc = (oid, cid) => num(((d.scores || {})[oid] || {})[cid]);
  const flips = [];
  for (const ch of totals.slice(1)) {
    const gap = top.total - ch.total;
    for (const c of d.criteria) {
      const w = num(c.weight);
      // Weight flip: set criterion weight to x, rescale others proportionally.
      if (w < 100) {
        const dc = sc(top.id, c.id) - sc(ch.id, c.id);
        let R = 0;
        for (const o of d.criteria) if (o.id !== c.id) R += num(o.weight) * (sc(top.id, o.id) - sc(ch.id, o.id));
        R = R / (100 - w);
        if (dc - R !== 0) {
          const x = (-100 * R) / (dc - R);
          if (x > 0 && x < 100 && Math.abs(x - w) >= 1) flips.push({ kind: 'weight', challenger: ch.name, criterion: c.name, from: w, to: Math.round(x), distance: Math.abs(x - w), text: 'If "' + c.name + '" weighed ' + Math.round(x) + ' instead of ' + w + ', "' + ch.name + '" would lead.' });
        }
      }
      // Score flip: how much the challenger must improve on this criterion.
      if (w > 0 && gap > 0) {
        const need = Math.ceil((gap * 5) / w * 10) / 10;
        const cur = sc(ch.id, c.id);
        if (cur + need <= 5) flips.push({ kind: 'score', challenger: ch.name, criterion: c.name, from: cur, to: Math.min(5, Math.ceil((cur + need) * 10) / 10), distance: need * 4, text: 'If "' + ch.name + '" scored ' + Math.min(5, Math.ceil((cur + need) * 10) / 10) + ' (not ' + cur + ') on "' + c.name + '", it would lead.' });
      }
    }
  }
  return flips.sort((a, b) => a.distance - b.distance).slice(0, 5);
}

/* Offline estimates for a decision, 0–4 per dimension, with the signal that produced each. */
/* Rigor checklist for a decision: four plain checks per dimension, and the estimate is the number that
 * pass (0-4). It checks the structure of the write-up, not whether the call is right; only outcomes can
 * say that. Every check is shown to the user, so nothing is a hidden verdict. Length alone never passes
 * a check except where the check is about length (a rationale short enough to read in one pass). */
const MITIGATION_RE = /\b(mitigat|control|compensat|monitor|runbook|rollback|guardrail|isolat|least privilege|segment|encrypt)/i;
const EXPOSURE_RE = /\b(risk|exposure|threat|breach|blast radius|compliance|audit|regulat|vulnerab|failure|outage)/i;
const RUNCOST_RE = /\b(cost|spend|run rate|budget|licen[cs]e|unit econom|finops|egress|commit)/i;
const OPERATE_RE = /\b(on-?call|operat|toil|headcount|owner|team|support|maintain)/i;
function decisionChecks(d) {
  const L = d.lenses || {};
  const ctx = String(d.context || ''), rat = String(d.rationale || ''), cons = String(d.consequences || ''), rv = String(d.reversibility || ''), ask = String(d.decisionAsk || '');
  const as = (d.assumptions || []).filter((a) => String(a.text || '').trim());
  const nO = (d.options || []).length, nC = (d.criteria || []).length, ws = weightSum(d);
  const rw = words(rat);
  const trig = d.revisitTrigger || {};
  const hasTrig = !!((trig.type === 'date' && trig.date) || (trig.type === 'metric' && trig.metric && trig.metric.name && trig.metric.threshold !== '') || (trig.type === 'event' && trig.event && trig.event.desc));
  const bfList = (d.brownfield || []).filter((c) => String(c.statement || '').trim());
  const bfAddr = bfList.filter((c) => words(c.response) >= 12).length;
  const chosen = (d.options || []).find((o) => o.id === d.chosen);
  const broken = chosen ? (chosen.violates || []).filter((id) => bfList.some((c) => c.id === id)) : [];
  const C = (label, ok) => ({ label, ok: !!ok });
  return {
    framing: [C('States the problem in at least 25 words', words(ctx) >= 25), C('Names a constraint (must, cannot, budget, deadline…)', /\b(must|cannot|can't|constraint|limit|deadline|budget|fixed|frozen|contract)/i.test(ctx)),
      C('Names the scope (only, in scope, excluding…)', /\b(scope|only|excluding|limited to|out of scope|in scope)\b/i.test(ctx)), C('Names who is affected', /\b(customer|user|team|staff|stakeholder|board|business unit|owner|partner|regulator)/i.test(ctx))],
    assumptions: [C('At least one assumption (' + plural(as.length, 'assumption') + ' so far)', as.length >= 1), C('Three or more assumptions', as.length >= 3),
      C('Each assumption is specific (six words or more)', as.length && as.every((a) => words(a.text) >= 6)), C('A revisit trigger is set', hasTrig)],
    options: [C('At least two options', nO >= 2), C('Three or more options', nO >= 3), C('Includes do-nothing or defer', (d.options || []).some((o) => KW.defer.test(o.name + ' ' + (o.notes || '')))),
      C('Every option has a note on what it means', nO && (d.options || []).every((o) => String(o.notes || o.summary || '').trim()))],
    tradeoffs: [C('Three or more criteria', nC >= 3), C('Weights sum to 100 (now ' + ws + ')', ws === 100), C('Every option is scored', allScored(d)), C('The rationale says what would change the answer', KW.change.test(rat))],
    brownfield: [C('At least one brownfield constraint stated', bfList.length >= 1), C('Half or more of the constraints have a response', bfList.length && bfAddr * 2 >= bfList.length),
      C('Every constraint has a response', bfList.length && bfAddr === bfList.length), C('Your call breaks no constraint', chosen && bfList.length && !broken.length)],
    risk: [C('Security lens addressed', words(L.security) >= LENS_MIN_WORDS_SCORING), C('Names an exposure (risk, breach, failure, audit…)', EXPOSURE_RE.test([L.security, cons, rat].join(' '))),
      C('Names a mitigation or control', MITIGATION_RE.test([L.security, cons, rat].join(' '))), C('Consequences cover what could go wrong', EXPOSURE_RE.test(cons))],
    cost: [C('Finance lens addressed', words(L.finance) >= LENS_MIN_WORDS_SCORING), C('Names run cost or commitment', RUNCOST_RE.test([L.finance, cons, rat].join(' '))),
      C('Names who operates it', OPERATE_RE.test([L.finance, L.architecture, cons].join(' '))), C('Consequences cover cost or operability', RUNCOST_RE.test(cons) || OPERATE_RE.test(cons))],
    reversibility: [C('Reversibility stated', words(rv) >= 5), C('Says one-way or two-way door', /\b(one-way|two-way|irreversible|reversible)\b/i.test(rv)),
      C('Names an exit cost or rollback', /\b(exit|rollback|roll back|undo|unwind|back out|revert)/i.test(rv)), C('Names the point of no return', /\b(point of no return|once|after|until|becomes|lock-?in)\b/i.test(rv))],
    comms: [C('A call is chosen', !!chosen), C('Rationale of at least 25 words', rw >= 25), C('Rationale short enough for one read (220 words or fewer)', rw > 0 && rw <= 220), C('Rationale says why (because, so that…)', /\b(because|so that|since|which means|in order to)\b/i.test(rat))],
    ask: [C('A decision ask is stated', words(ask) >= 3), C('Names the action (approve, fund, decide…)', /\b(approve|decide|fund|sign|agree|endorse|accept)/i.test(ask)),
      C('Names who decides or owns it', /\b(owner|cfo|cto|ciso|ceo|board|committee|lead|head|vp|director|chief|arb|council)\b/i.test(ask)), C('Gives a date or deadline', /\b(by|before|deadline|until)\b|\b(mon|tues|wednes|thurs|fri)day\b|\d{4}-\d{2}-\d{2}|\bq[1-4]\b/i.test(ask))],
  };
}
const LENS_MIN_WORDS_SCORING = 12;

function estimateDecision(d) {
  const checks = decisionChecks(d);
  const est = {}, why = {};
  for (const r of RUBRIC) {
    const list = checks[r.id];
    est[r.id] = list.filter((c) => c.ok).length;
    why[r.id] = est[r.id] + ' of ' + list.length + ' checks pass';
  }
  const bf = brownfieldFit(d);
  if (bf.score <= 1 && est.brownfield > 1 && /non-negotiable/.test(bf.why)) { est.brownfield = 1; why.brownfield += '; capped at 1: ' + bf.why.split('; ').slice(1).join('; '); }
  return { est, why, checks };
}

/* Merge estimate with the user's own ratings. */
function dimensionScores(estimates, overrides) {
  return RUBRIC.map((r) => {
    const o = overrides && overrides[r.id];
    const has = o !== undefined && o !== '' && o !== null;
    return { id: r.id, label: r.label, weight: r.weight, score: has ? num(o) : estimates.est[r.id], estimate: estimates.est[r.id], source: has ? 'you' : 'estimate', why: estimates.why[r.id], checks: estimates.checks ? estimates.checks[r.id] : null };
  });
}

/* Panel verdicts: plain-language, dimension-driven, never a pass mark. */
function panelVerdicts(dims) {
  const by = Object.fromEntries(dims.map((x) => [x.id, x.score]));
  const lowest = (ids) => ids.map((id) => dims.find((x) => x.id === id)).sort((a, b) => a.score - b.score)[0];
  const verdict = (title, ids) => {
    const low = lowest(ids);
    const min = Math.min(...ids.map((i) => by[i]));
    const avg = ids.reduce((s, i) => s + by[i], 0) / ids.length;
    if (min <= 1) return { title, kind: 'danger', label: 'Priority review', text: 'Likely sent back. The panel would stop at "' + low.label + '" (' + low.score + '/4).' };
    if (min >= 3 && avg >= 3.2) return { title, kind: 'ok', label: 'Likely to pass', text: 'Defensible as written. Expect probing on "' + low.label + '", your weakest dimension.' };
    return { title, kind: 'warn', label: 'Borderline', text: 'Could go either way. Strengthen "' + low.label + '" (' + low.score + '/4) before you present.' };
  };
  return [
    verdict('Would this pass an ARB?', ['framing', 'options', 'tradeoffs', 'brownfield', 'reversibility', 'risk']),
    verdict('Would a CISO sign this risk acceptance?', ['risk', 'assumptions', 'reversibility', 'ask']),
    verdict('Would a CFO fund it?', ['cost', 'tradeoffs', 'comms', 'ask']),
  ];
}

/* Shared rubric panel renderer (dimension rows with estimate + your rating). */
function rubricPanel(dims, inputName, idPrefix, extra) {
  const rows = dims.map((x) => {
    const kind = x.score >= 3 ? 'ok' : x.score >= 2 ? 'warn' : 'danger';
    const sel = '<select id="' + esc(idPrefix + '-' + x.id) + '" data-input="' + esc(inputName) + '" data-dim="' + esc(x.id) + '"' + (extra ? ' data-ref="' + esc(extra) + '"' : '') + ' aria-label="Your rating for ' + esc(x.label) + '">' +
      '<option value="">estimate (' + x.score + ')</option>' + RUBRIC_ANCHORS.map((a, i) => '<option value="' + i + '"' + (x.source === 'you' && x.score === i ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select>';
    const checks = x.checks ? '<ul class="checks small" data-testid="checks-' + esc(x.id) + '">' + x.checks.map((c) => '<li class="' + (c.ok ? 'ok' : 'miss') + '"><span aria-hidden="true">' + (c.ok ? '✓' : '✗') + '</span> <span class="sr-only">' + (c.ok ? 'Passed: ' : 'Not yet: ') + '</span>' + esc(c.label) + '</li>').join('') + '</ul>' : '';
    const hint = x.checks ? (x.source === 'you' ? 'Your rating. Checklist: ' + x.why : 'Checklist: ' + x.why) : (x.source === 'you' ? 'Your rating' : 'Heuristic estimate, not a measurement — from: ' + (x.why || ''));
    return '<div class="dim"><div><strong>' + esc(x.label) + '</strong> <span class="muted small">· weight ' + x.weight + '</span><div class="hint">' + esc(hint) + '</div>' + checks + '</div>' + bar(x.score, 4, kind) + sel + '</div>';
  }).join('');
  return rows;
}
function verdictBlock(verdicts) {
  return String(html`${verdicts.map((v) => html`<div class="verdict ${v.kind}"><strong>${v.title}</strong> ${raw(pill(v.label, v.kind))}<div>${v.text}</div></div>`)}`);
}


/* Rigor checklist: concrete structure checks derived from the decision. Each is Met / Partial / Missing.
 * This checks the structure of the decision, not whether the call was right. No answer key is consulted; the
 * rubric and panel verdicts below stay dimension scores, never a pass mark. */
function rigorChecks(d) {
  const out = [];
  const ctx = String(d.context || '').trim();
  const ctxNamed = /scope|constraint|must|cannot|because|affected|stakeholder|owner/i.test(ctx);
  out.push({ id: 'framing', label: 'Problem framed', state: !ctx ? 'missing' : (ctx.length >= 120 && ctxNamed) ? 'met' : ctx.length >= 60 ? 'partial' : 'missing', detail: !ctx ? 'no context written' : ctx.length + ' characters' + (ctxNamed ? ' · names scope, constraints or who is affected' : ' · say the scope, constraints and who is affected') });
  const nA = (d.assumptions || []).filter(function (a) { return a.text.trim(); }).length;
  out.push({ id: 'assumptions', label: 'Assumptions named', state: nA >= 2 ? 'met' : nA === 1 ? 'partial' : 'missing', detail: plural(nA, 'assumption') + ' stated' });
  const nO = (d.options || []).length;
  const hasDefer = (d.options || []).some(function (o) { return KW.defer.test(o.name + ' ' + (o.notes || '')); });
  out.push({ id: 'options', label: 'Options considered', state: (nO >= 3 && hasDefer) ? 'met' : nO >= 2 ? 'partial' : 'missing', detail: plural(nO, 'option') + (hasDefer ? ' including a do-nothing or defer' : ' — add a do-nothing or defer option') });
  const ws = weightSum(d);
  out.push({ id: 'tradeoffs', label: 'Criteria weighted', state: (ws === 100 && allScored(d)) ? 'met' : ws === 100 ? 'partial' : 'missing', detail: 'weights sum ' + ws + (allScored(d) ? ' · all options scored' : ' · scoring incomplete') });
  const bf = brownfieldFit(d);
  out.push({ id: 'brownfield', label: 'Brownfield fit', state: bf.score >= 3 ? 'met' : bf.score >= 1 ? 'partial' : 'missing', detail: bf.why });
  const rk = countKw(KW.risk, [d.context, d.rationale, d.consequences, d.reversibility, (d.lenses || {}).security].join(' '));
  out.push({ id: 'risk', label: 'Risk and compliance', state: rk >= 2 ? 'met' : rk === 1 ? 'partial' : 'missing', detail: rk + ' risk or compliance references' });
  const rv = String(d.reversibility || '').trim();
  const rvNamed = /one-way|two-way|exit|rollback|lock-?in|point of no return/i.test(rv);
  out.push({ id: 'reversibility', label: 'Reversibility stated', state: (rv && rvNamed && rv.length >= 80) ? 'met' : rv ? 'partial' : 'missing', detail: rv ? rv.length + ' characters' + (rvNamed ? ' · names the door and exit' : ' · say one-way or two-way door and the exit cost') : 'reversibility not stated' });
  const ask = String(d.decisionAsk || '').trim();
  const askDated = /\b(by|before|deadline|owner|approve|fund|decide)\b/i.test(ask);
  out.push({ id: 'ask', label: 'Decision ask', state: (ask && askDated) ? 'met' : ask ? 'partial' : 'missing', detail: ask ? 'ask stated' + (askDated ? ' · with owner or date' : ' · add who decides what, by when') : 'no decision ask' });
  const trig = d.revisitTrigger || {};
  const hasTrig = (trig.type === 'date' && trig.date) || (trig.type === 'metric' && trig.metric.name && trig.metric.threshold !== '') || (trig.type === 'event' && trig.event.desc);
  out.push({ id: 'revisit', label: 'Revisit trigger set', state: hasTrig ? 'met' : 'missing', detail: hasTrig ? 'trigger set' : 'no revisit trigger — set a date, metric or event' });
  const rw = words(d.rationale);
  out.push({ id: 'comms', label: 'Rationale written', state: rw >= 60 ? 'met' : rw >= 25 ? 'partial' : 'missing', detail: rw + ' words of rationale' });
  return out;
}
function rigorChecklistHtml(d) {
  const checks = rigorChecks(d);
  const met = checks.filter(function (c) { return c.state === 'met'; }).length;
  const rows = checks.map(function (c) {
    const label = c.state === 'met' ? 'Met' : c.state === 'partial' ? 'Partial' : 'Missing';
    const kind = c.state === 'met' ? 'ok' : c.state === 'partial' ? 'warn' : 'danger';
    return '<div class="dim"><div><strong>' + esc(c.label) + '</strong><div class="hint">' + esc(c.detail) + '</div></div>' + pill(label, kind) + '</div>';
  }).join('');
  return '<div data-testid="rigor-checklist"><p class="muted small">Rigor checklist — checks the structure of your decision, not whether your call was right. ' + met + ' of ' + checks.length + ' met.</p>' + rows + '</div>';
}
