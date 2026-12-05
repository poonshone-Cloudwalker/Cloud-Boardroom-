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
function estimateDecision(d) {
  const L = d.lenses || {};
  const text = [d.context, d.rationale, d.consequences, d.reversibility, L.security, L.finance, L.architecture].join(' ');
  const est = {}, why = {};
  const ctxLen = String(d.context || '').length;
  est.framing = ctxLen === 0 ? 0 : ctxLen < 120 ? 1 : ctxLen < 300 ? 2 : (/constraint|scope|must|cannot|because/i.test(d.context) ? 4 : 3);
  why.framing = ctxLen + ' characters of context';
  const nA = (d.assumptions || []).filter((a) => a.text.trim()).length;
  const trig = d.revisitTrigger || {};
  const hasTrigger = (trig.type === 'date' && trig.date) || (trig.type === 'metric' && trig.metric.name && trig.metric.threshold !== '') || (trig.type === 'event' && trig.event.desc);
  est.assumptions = Math.min(4, Math.min(3, nA) + (hasTrigger && nA ? 1 : 0));
  why.assumptions = plural(nA, 'assumption') + (hasTrigger ? ', revisit trigger set' : ', no revisit trigger');
  const nO = (d.options || []).length;
  const hasDefer = (d.options || []).some((o) => KW.defer.test(o.name + ' ' + (o.notes || '')));
  est.options = Math.min(4, (nO >= 3 ? 3 : nO) + (hasDefer && nO >= 3 ? 1 : 0));
  why.options = plural(nO, 'option') + (hasDefer ? ' including a do-nothing/defer option' : '');
  const ws = weightSum(d), nC = (d.criteria || []).length;
  est.tradeoffs = (nC >= 3 && ws === 100 && allScored(d) ? 3 : nC >= 2 && ws === 100 ? 2 : nC ? 1 : 0) + (KW.change.test(d.rationale || '') ? 1 : 0);
  est.tradeoffs = Math.min(4, est.tradeoffs);
  why.tradeoffs = plural(nC, 'criterion').replace('criterions', 'criteria') + ', weights sum ' + ws + (allScored(d) ? ', all options scored' : ', scoring incomplete');
  const rk = countKw(KW.risk, text); est.risk = rk === 0 ? 0 : rk < 2 ? 1 : rk < 4 ? 2 : rk < 7 ? 3 : 4; why.risk = rk + ' risk/compliance references';
  const ck = countKw(KW.cost, text); est.cost = ck === 0 ? 0 : ck < 2 ? 1 : ck < 4 ? 2 : ck < 7 ? 3 : 4; why.cost = ck + ' cost/operability references';
  const rv = String(d.reversibility || '');
  est.reversibility = !rv ? 0 : rv.length < 40 ? 1 : /one-way|two-way|exit|rollback|lock-?in|point of no return/i.test(rv) ? (rv.length > 140 ? 4 : 3) : 2;
  why.reversibility = rv ? rv.length + ' characters on reversibility' : 'reversibility not stated';
  const rw = words(d.rationale);
  est.comms = rw === 0 ? 0 : rw < 25 ? 1 : rw > 400 ? 2 : (d.chosen ? 3 : 2) + (rw <= 220 && d.decisionAsk ? 1 : 0);
  est.comms = Math.min(4, est.comms);
  why.comms = rw + ' words of rationale';
  const ask = String(d.decisionAsk || '');
  est.ask = !ask ? 0 : ask.length < 20 ? 1 : KW.ask.test(ask) ? (/\b(by|before)\b/i.test(ask) ? 4 : 3) : 2;
  why.ask = ask ? 'ask stated' + (/\b(by|before)\b/i.test(ask) ? ' with a date' : '') : 'no decision ask';
  const bf = brownfieldFit(d); est.brownfield = bf.score; why.brownfield = bf.why;
  return { est, why };
}

/* Merge estimate with the user's own ratings. */
function dimensionScores(estimates, overrides) {
  return RUBRIC.map((r) => {
    const o = overrides && overrides[r.id];
    const has = o !== undefined && o !== '' && o !== null;
    return { id: r.id, label: r.label, weight: r.weight, score: has ? num(o) : estimates.est[r.id], source: has ? 'you' : 'estimate', why: estimates.why[r.id] };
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
    return '<div class="dim"><div><strong>' + esc(x.label) + '</strong> <span class="muted small">· weight ' + x.weight + '</span><div class="hint">' + esc(x.source === 'you' ? 'Your rating' : 'Heuristic estimate, not a measurement — from: ' + (x.why || '')) + '</div></div>' + bar(x.score, 4, kind) + sel + '</div>';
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
