/* Case library (pack decisions) and the 10-minute decision-under-time-pressure mode. */
const CLOUD_LABELS = { aws: 'AWS', gcp: 'Google Cloud', azure: 'Azure', multi: 'Multi-cloud', hybrid: 'Hybrid' };
const REV_LABELS = { 'one-way': 'one-way door', 'two-way': 'two-way door', staged: 'staged' };
/* Option facts from the Authoring Addendum: reversibility, exit cost, defer window and trigger. */
function optionFacts(o) {
  const bits = [];
  if (o.reversibilityClass) bits.push(pill(REV_LABELS[o.reversibilityClass] || o.reversibilityClass, o.reversibilityClass === 'one-way' ? 'warn' : ''));
  if (o.exitCost) bits.push(String(html`<span class="small muted">Exit cost: ${o.exitCost}</span>`));
  if (o.deferTrigger) bits.push(String(html`<span class="small muted">Defer up to ${o.deferWindowMonths || '?'} months; becomes a decision again when: ${o.deferTrigger}</span>`));
  return bits.length ? '<div class="row" style="margin-top:.25rem">' + bits.join(' ') + '</div>' : '';
}
/* The organisational picture a case carries: cloud, accountability, evidence, who loses. */
function caseContextHtml(c) {
  if (!c) return '';
  const h = c.hyperscalerContext;
  const li = (arr) => (arr || []).map((x) => html`<li>${x}</li>`);
  const parts = [];
  if (h) parts.push(html`<dt>Cloud</dt><dd>${raw(pill(CLOUD_LABELS[h.primaryCloud] || h.primaryCloud))}${h.secondaryCloud && h.secondaryCloud !== h.primaryCloud ? raw(' + ' + pill(CLOUD_LABELS[h.secondaryCloud] || h.secondaryCloud)) : ''} ${h.cloudSpecificHook}${h.secondaryCloudNote ? html`<div class="small muted">Other estate: ${h.secondaryCloudNote}</div>` : ''}</dd>`);
  if (c.rubricNotes && typeof c.rubricNotes.aiWorkload === 'boolean') parts.push(html`<dt>AI workload</dt><dd>${c.rubricNotes.aiWorkload ? 'Yes' : 'No'}${c.rubricNotes.aiWorkloadNote ? html` <span class="small muted">— ${c.rubricNotes.aiWorkloadNote.replace(/^\s*(yes|no)\b[.:,]?\s*/i, '')}</span>` : ''}</dd>`);
  if (c.accountableRole) parts.push(html`<dt>Accountable</dt><dd>${c.accountableRole}${(c.consultedRoles || []).length ? html` <span class="muted">· consult: ${c.consultedRoles.join(', ')}</span>` : ''}</dd>`);
  if ((c.evidenceAvailable || []).length) parts.push(html`<dt>Evidence you have</dt><dd><ul>${li(c.evidenceAvailable)}</ul></dd>`);
  if ((c.evidenceMissing || []).length) parts.push(html`<dt>Evidence you lack</dt><dd><ul>${li(c.evidenceMissing)}</ul></dd>`);
  if ((c.whoLoses || []).length) parts.push(html`<dt>Who loses</dt><dd><ul>${li(c.whoLoses)}</ul>${c.mitigationForLoser ? html`<span class="small muted">Mitigation: ${c.mitigationForLoser}</span>` : ''}</dd>`);
  return parts.length ? String(html`<dl class="kv small" data-testid="case-context">${parts}</dl>`) : '';
}
/* Schema 3: the rehearsal material a case carries beyond the brief — provider dialects, the number the
 * room will ask for, injects, red flags, recorded dissent, and evidence you would have to go and get. */
const DIALECT_LABELS = { aws: 'AWS', gcp: 'Google Cloud', azure: 'Azure', alibaba: 'Alibaba Cloud' };
const INJECT_LABELS = { framing: 'while framing', options: 'while choosing', commit: 'at the commit', 'after-commit': 'after the call' };
function caseBoardroomHtml(c) {
  const b = c && (c.boardroom || (c.caseContext && c.caseContext.boardroom));
  if (!b) return '';
  const parts = [];
  if (b.dialectPacks) {
    parts.push('<h3>Provider dialects</h3><p class="small muted">The same decision reads differently on each cloud. Pick the dialect of the estate you actually run.</p>' +
      '<div class="grid" data-testid="boardroom-dialects">' + Object.entries(b.dialectPacks).map(([k, d]) =>
        '<div class="card" style="margin:0"><div class="row">' + pill(DIALECT_LABELS[k] || k) + '</div>' +
        '<div class="row small" style="margin-top:.35rem">' + (d.services || []).map((s) => pill(s)).join(' ') + '</div>' +
        '<p class="small" style="margin-top:.4rem"><strong>Constraint.</strong> ' + esc(d.constraint) + '</p>' +
        '<p class="small"><strong>Defensible call.</strong> ' + esc(d.defensibleAnswer) + '</p>' +
        '<p class="small"><strong>Trap.</strong> ' + esc(d.trap) + '</p></div>').join('') + '</div>');
  }
  const q = b.quantitativeModel;
  if (q) {
    parts.push('<h3>The number the room will ask for</h3><div data-testid="boardroom-model"><p><strong>' + esc(q.question) + '</strong></p>' +
      '<p class="small"><strong>Model.</strong> <code>' + esc(q.formula) + '</code></p>' +
      '<ul class="small">' + (q.inputs || []).map((x) => '<li>' + esc(x.name) + ' <span class="muted">(' + esc(x.unit) + ')</span></li>').join('') + '</ul>' +
      (q.breakEven ? '<p class="small"><strong>Break-even.</strong> ' + esc(q.breakEven) + '</p>' : '') +
      (q.sensitivity ? '<p class="small"><strong>What moves it.</strong> ' + esc(q.sensitivity) + '</p>' : '') + '</div>');
  }
  if ((b.injects || []).length) {
    parts.push('<h3>Injects</h3><p class="small muted">What the room says next. Answer the probe, then say whether it changes the call.</p><ol data-testid="boardroom-injects">' +
      b.injects.map((x) => '<li>' + pill(INJECT_LABELS[x.stage] || x.stage) + ' <strong>' + esc(x.prompt) + '</strong>' +
        '<div class="small">Changes: ' + esc(x.implication) + '</div><div class="small muted">You ask back: ' + esc(x.probe) + '</div></li>').join('') + '</ol>');
  }
  if ((b.redFlags || []).length) {
    parts.push('<h3>Red flags in an answer</h3><ul data-testid="boardroom-redflags">' + b.redFlags.map((x) =>
      '<li><strong>' + esc(x.signal) + '</strong><div class="small">Why it costs you: ' + esc(x.whyItMatters) + '</div>' +
      '<div class="small muted">Instead: ' + esc(x.whatGoodLooksLike) + '</div></li>').join('') + '</ul>');
  }
  if ((b.dissent || []).length) {
    parts.push('<h3>Recorded dissent</h3><ul data-testid="boardroom-dissent">' + b.dissent.map((x) =>
      '<li>' + pill(x.role) + ' <strong>' + esc(x.position) + '</strong><div class="small">Their best case: ' + esc(x.strongestArgument) + '</div>' +
      '<div class="small muted">What would move them: ' + esc(x.whatWouldMoveThem) + '</div></li>').join('') + '</ul>');
  }
  if ((b.hiddenEvidence || []).length) {
    parts.push('<details data-testid="boardroom-hidden"><summary>Evidence you would have to go and get (' + b.hiddenEvidence.length + ')</summary><ul>' +
      b.hiddenEvidence.map((x) => '<li><strong>' + esc(x.clue) + '</strong><div class="small">It would change: ' + esc(x.reveals) + '</div>' +
        '<div class="small muted">Where to look: ' + esc(x.howToFind) + '</div></li>').join('') + '</ul></details>');
  }
  return '<details class="card" data-testid="case-boardroom"><summary>Boardroom pack — the pressure this case is built for</summary>' + parts.join('') + '</details>';
}

const TIMED_MS = 10 * 60 * 1000;
let _timedInterval = null;

function viewCases() {
  const f = S.ui.caseFilter || { persona: '', q: '' };
  const q = (f.q || '').toLowerCase();
  const list = S.lib.decisions.filter((c) => (!f.persona || c.persona === f.persona) && (!q || (c.title + ' ' + c.context + ' ' + (c.tags || []).join(' ')).toLowerCase().includes(q)) && (!f.verified || isReviewed(c, 'decisions')));
  const order = { strategy: 0, platform: 1, security: 2 };
  list.sort((a, b) => order[a.persona] - order[b.persona]);
  const started = new Set(decisions().map((d) => d.sourceCaseId));
  return pageHead('Case library', S.lib.decisions.length + ' practice cases. Each has a model justification and a pre-mortem — one defensible answer, never an answer key. The organisations are fictional; the real content of this app is your own calls.') +
    '<div class="card"><div class="grid"><div><label for="cf-q">Search</label><input id="cf-q" type="search" data-input="caseFilter" data-field="q" value="' + esc(f.q || '') + '"></div>' +
    '<div><label for="cf-p">Persona</label><select id="cf-p" data-input="caseFilter" data-field="persona"><option value="">All</option>' + Object.entries(PERSONA_LABELS).map(([k, v]) => '<option value="' + k + '"' + (f.persona === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div><div><label class="filter-toggle" for="cf-v"><input id="cf-v" type="checkbox" data-input="caseFilter" data-field="verified"' + (f.verified ? ' checked' : '') + '> Reviewed only</label></div></div>' +
    '<p class="small muted" style="margin-top:.5rem" data-testid="case-count">' + plural(list.length, 'case') + ' shown</p></div>' +
    '<div class="grid">' + list.map((c) => '<article class="card" data-testid="case-card"><h3><a href="' + hrefFor('case', { id: c.id }) + '">' + esc(c.title) + '</a></h3>' +
      '<div class="row">' + pill(PERSONA_LABELS[c.persona]) + (c.hyperscalerContext ? pill(CLOUD_LABELS[c.hyperscalerContext.primaryCloud] || c.hyperscalerContext.primaryCloud) : '') + provenance(c) + (started.has(c.id) ? pill('started', 'ok') : '') + '</div>' +
      '<p class="small" style="margin-top:.5rem">' + esc(String(c.context).slice(0, 180)) + '…</p></article>').join('') + '</div>';
}

function viewCase(p) {
  const c = libItem('decisions', p.id);
  if (!c) return pageHead('Case not found') + '<p><a href="' + hrefFor('cases') + '">Back to cases</a></p>';
  const mine = decisions().filter((d) => d.sourceCaseId === c.id);
  return '<p><a href="' + hrefFor('cases') + '">← Case library</a></p>' + pageHead(c.title) +
    '<div class="row" style="margin-bottom:1rem">' + pill(PERSONA_LABELS[c.persona]) + provenance(c, { pack: true, review: false }) + '</div>' +
    signoffPanel('decisions', c) +
    '<section class="card"><h2>Context</h2><p>' + escMultiline(c.context) + '</p>' +
    caseContextHtml(c) +
    '<h3>Options</h3><ul data-testid="case-options">' + c.options.map((o) => '<li><strong>' + esc(o.name) + '</strong>' + (o.summary ? ' — ' + esc(o.summary) : '') + optionFacts(o) + '</li>').join('') + '</ul>' +
    (c.criteria.some((x) => x.description) ? '<h3>Suggested criteria</h3><ul data-testid="case-criteria">' + c.criteria.map((x) => String(html`<li><strong>${x.name}</strong> (${x.weight})${x.description ? html` — ${x.description}` : ''}</li>`)).join('') + '</ul>'
      : '<h3>Suggested criteria</h3><p>' + c.criteria.map((x) => esc(x.name) + ' (' + esc(x.weight) + ')').join(' · ') + '</p>') +
    ((c.brownfieldConstraints || []).length ? '<h3>Brownfield constraints</h3><ul data-testid="case-bf">' + c.brownfieldConstraints.map((b) => '<li>' + pill(BF_TYPE_LABELS[b.type] || b.type) + ' ' + pill(b.negotiable ? 'negotiable' : 'fixed', b.negotiable ? '' : 'warn') + ' ' + esc(b.statement) + (b.horizonMonths ? ' <span class="muted small">(' + b.horizonMonths + ' months)</span>' : '') + '</li>').join('') + '</ul>' : '') +
    '<p class="small muted">Suggested revisit trigger: ' + esc((c.revisitTrigger && c.revisitTrigger.suggestion) || '—') + '</p></section>' +
    caseBoardroomHtml(c) +
    '<div class="row"><button type="button" class="primary" data-action="startCase" data-case="' + esc(c.id) + '">Work it in Decision Studio</button>' +
    '<button type="button" data-action="startTimed" data-case="' + esc(c.id) + '">Decide under time pressure (10 min)</button></div>' +
    (mine.length ? '<section class="card" style="margin-top:1rem"><h2>Your attempts</h2><ul>' + mine.map((d) => '<li><a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a> ' + pill(STATUS_LABELS[d.status], STATUS_KIND[d.status]) + '</li>').join('') + '</ul></section>' : '') +
    '<details class="card" style="margin-top:1rem"><summary>Reveal one defensible answer now (skips your own reasoning)</summary><h3>Model justification</h3><p>' + escMultiline(c.modelJustification) + '</p><h3>Pre-mortem</h3><p>' + escMultiline(c.preMortem) + '</p>' + (c.rubricNotes ? '<h3>What brownfield fit looks like here</h3><p>' + escMultiline(c.rubricNotes.brownfieldFit) + '</p>' : '') + '</details>';
}

function decisionFromCase(c) {
  const map = {};
  const pick = (o, keys) => { const r = {}; keys.forEach((k) => { if (o[k] !== undefined) r[k] = o[k]; }); return r; };
  const options = c.options.map((o) => { const id = uid('opt'); map[o.id] = id; return Object.assign({ id, name: o.name, notes: o.summary || '', violates: (o.violates || []).slice() }, pick(o, ['reversibilityClass', 'exitCost', 'defer', 'deferWindowMonths', 'deferTrigger'])); });
  const caseContext = pick(c, ['hyperscalerContext', 'whoLoses', 'mitigationForLoser', 'accountableRole', 'consultedRoles', 'evidenceAvailable', 'evidenceMissing', 'timePressurePrompt', 'boardroom']);
  const brownfield = (c.brownfieldConstraints || []).map((b) => Object.assign({}, b, { response: '' }));
  const criteria = c.criteria.map((x) => ({ id: uid('cr'), name: x.name, weight: x.weight }));
  return { d: newDecisionObj({ title: c.title, persona: c.persona, context: c.context, options, criteria, brownfield, caseContext, sourceCaseId: c.id, sourcePublishedAt: (c._src && c._src.publishedAt) || '', tags: c.tags || [] }), map };
}

function timedRemaining() { const t = S.ui.timed; return t ? Math.max(0, TIMED_MS - (Date.now() - t.startedAt)) : 0; }
function fmtClock(ms) { const s = Math.ceil(ms / 1000); return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60); }

function viewTimed() {
  const t = S.ui.timed;
  if (!t) return pageHead('Decide under time pressure') + '<p>Pick a case from the <a href="' + hrefFor('cases') + '">Case library</a> and choose “Decide under time pressure”.</p>';
  const c = libItem('decisions', t.caseId);
  if (t.done) {
    const d = decisions().find((x) => x.id === t.decId);
    const probes = t.probes || [];
    return pageHead('What the panel would probe', t.timedOut ? 'Time ran out. ' + (d ? 'Your call was recorded as it stood.' : 'No call was made — the panel would start there.') : 'Call recorded in ' + fmtClock(t.elapsed) + '.') +
      (d ? '<p><a class="btn primary" href="' + hrefFor('decision', { id: d.id }) + '">Open the decision in Decision Studio</a></p><p class="small muted">A default revisit date 30 days out was set. Change it in the studio.</p>' : '') +
      '<div data-testid="probes">' + probes.map((o) => objectionCardHtml(o)).join('') + '</div>' +
      '<p><button type="button" data-action="endTimed">Done</button></p>';
  }
  const rem = timedRemaining();
  const can = t.chosen && String(t.assumptions || '').trim() && String(t.check || '').trim();
  return pageHead('Decide under time pressure', c ? c.title : '') +
    '<div class="card row" style="justify-content:space-between"><div><div class="muted small">Time left</div><div id="timer" class="timer' + (rem < 60000 ? ' low' : '') + '" role="timer" aria-live="off">' + fmtClock(rem) + '</div></div>' +
    (c && c.timePressurePrompt ? '<div style="max-width:520px" data-testid="time-pressure"><strong>' + esc(c.timePressurePrompt) + '</strong><div class="muted small">Pick an option, state your assumptions, and name one thing you would check with 24 more hours.</div></div></div>'
      : '<div class="muted small" style="max-width:420px">Pick an option, state your assumptions, and name one thing you would check with 24 more hours. Then see what the panel would probe.</div></div>') +
    (c ? '<section class="card"><h2>Context</h2><p>' + escMultiline(c.context) + '</p></section>' : '') +
    '<section class="card"><h2>Your call</h2><fieldset style="border:none;padding:0"><legend class="sr-only">Options</legend>' + (c ? c.options.map((o) => '<label class="inline" style="display:flex"><input type="radio" name="timed-opt" data-input="timedField" data-field="chosen" value="' + esc(o.id) + '"' + (t.chosen === o.id ? ' checked' : '') + '> <span><strong>' + esc(o.name) + '</strong>' + (o.summary ? ' — ' + esc(o.summary) : '') + '</span></label>').join('') : '') + '</fieldset>' +
    '<label for="timed-assumptions">Assumptions <span class="hint">one per line — required</span></label><textarea id="timed-assumptions" data-input="timedField" data-field="assumptions">' + esc(t.assumptions || '') + '</textarea>' +
    '<label for="timed-check">One thing you would check with 24 more hours <span class="hint">required — it is saved as an open assumption</span></label><input type="text" id="timed-check" data-input="timedField" data-field="check" value="' + esc(t.check || '') + '">' +
    '<label for="timed-rationale">One-paragraph rationale</label><textarea id="timed-rationale" data-input="timedField" data-field="rationale">' + esc(t.rationale || '') + '</textarea>' +
    '<div class="row" style="margin-top:.75rem"><button type="button" class="primary" id="timed-submit" data-action="submitTimed"' + (can ? '' : ' disabled') + '>Make the call</button><button type="button" data-action="endTimed">Abandon</button></div></section>';
}

function finishTimed(timedOut) {
  const t = S.ui.timed; if (!t || t.done) return;
  clearInterval(_timedInterval); _timedInterval = null;
  const c = libItem('decisions', t.caseId);
  const assumptions = String(t.assumptions || '').split('\n').map((x) => x.trim()).filter(Boolean);
  let dec = null;
  if (c && t.chosen && assumptions.length) {
    const { d, map } = decisionFromCase(c);
    d.chosen = map[t.chosen]; d.rationale = t.rationale || '';
    d.assumptions = assumptions.map((text) => ({ id: uid('as'), text, status: 'holding' }));
    if (String(t.check || '').trim()) d.assumptions.push({ id: uid('as'), text: 'To check: ' + t.check.trim(), status: 'unknown' });
    d.revisitTrigger.type = 'date'; d.revisitTrigger.date = addDays(todayISO(), 30);
    d.status = 'decided'; d.decidedAt = new Date().toISOString(); d.timed = { seconds: Math.round((Date.now() - t.startedAt) / 1000), timedOut: !!timedOut, checkNext: String(t.check || '').trim() };
    d.history.push({ at: d.decidedAt, type: 'decided', note: 'Call made under time pressure in ' + fmtClock(Date.now() - t.startedAt) + '.' });
    decisions().push(d); save(); dec = d;
  }
  const subject = (c ? c.title + ' ' + c.context : '') + ' ' + (t.rationale || '') + ' ' + assumptions.join(' ');
  t.probes = selectObjections(subject, dec ? dimensionScores(estimateDecision(dec), {}) : null);
  t.done = true; t.timedOut = !!timedOut; t.elapsed = Date.now() - t.startedAt; t.decId = dec && dec.id;
  if (S.route === 'timed') render();
}

function tickTimed() {
  if (!S.ui.timed || S.ui.timed.done) { clearInterval(_timedInterval); _timedInterval = null; return; }
  const rem = timedRemaining();
  const el = document.getElementById('timer');
  if (el) { el.textContent = fmtClock(rem); el.classList.toggle('low', rem < 60000); }
  if (rem <= 0) { finishTimed(true); announce('Time is up.'); }
}

registerFeature({
  id: 'cases',
  views: { cases: viewCases, case: viewCase, timed: viewTimed },
  nav: [{ view: 'cases', group: 'Decide', label: 'Case library', order: 2, also: ['case', 'timed'] }],
  inputs: {
    caseFilter(v, ds) { S.ui.caseFilter = S.ui.caseFilter || {}; S.ui.caseFilter[ds.field] = v; return true; },
    timedField(v, ds) {
      S.ui.timed[ds.field] = v;
      const btn = document.getElementById('timed-submit');
      if (btn) btn.disabled = !(S.ui.timed.chosen && String(S.ui.timed.assumptions || '').trim() && String(S.ui.timed.check || '').trim());
      return false;
    },
  },
  actions: {
    startCase(ds) { const c = libItem('decisions', ds.case); const { d } = decisionFromCase(c); decisions().push(d); save(); flash('Case copied into Decision Studio. Weigh it your way.'); go('decision', { id: d.id }); },
    startTimed(ds) {
      S.ui.timed = { caseId: ds.case, startedAt: Date.now(), chosen: '', assumptions: '', rationale: '', done: false };
      clearInterval(_timedInterval); _timedInterval = setInterval(tickTimed, 1000);
      go('timed');
    },
    submitTimed() { const t = S.ui.timed; if (!t || !t.chosen || !String(t.assumptions || '').trim() || !String(t.check || '').trim()) { flash('Pick an option, state at least one assumption, and name one thing you would check with 24 more hours.', 'error'); render(); return; } finishTimed(false); render(); },
    endTimed() { clearInterval(_timedInterval); _timedInterval = null; S.ui.timed = null; go('cases'); },
  },
});
