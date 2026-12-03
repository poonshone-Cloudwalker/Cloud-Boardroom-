/* ARB Simulator: you present, a skeptical panel of four personas objects. Static objection cards by default;
 * AI follow-ups are optional and labelled. Responses are rubric-scored; the panel verdict is per persona. */
const PANEL = { ciso: 'CISO', cfo: 'CFO', 'platform-lead': 'Platform lead', 'app-owner': 'App owner' };

/* Shared stakeholder-context panel for ARB cards and comms prompts. */
function stakeholderHtml(sc) {
  if (!sc) return '';
  const li = (arr) => (arr || []).map((x) => html`<li>${x}</li>`);
  return String(html`<details class="verdict" data-testid="stakeholder" open><summary>Stakeholder context: ${sc.stakeholder} · risk appetite ${sc.riskAppetite}</summary>
    <dl class="kv small"><dt>Budget authority</dt><dd>${sc.budgetAuthority}</dd><dt>Fiscal timing</dt><dd>${sc.fiscalTiming}</dd>
    <dt>Incentives</dt><dd><ul>${li(sc.incentives)}</ul></dd><dt>Their leverage</dt><dd><ul>${li(sc.leverage)}</ul></dd></dl>
    <p class="small muted">Scored on how well you adapt your framing and compromise to this leverage and timing.</p></details>`);
}
const SENIORITY_LABELS = { director: 'Director', vp: 'VP', 'c-suite': 'C-suite', board: 'Board' };
const ORG_LABELS = { 'regulated-bank': 'Regulated bank', 'scale-up': 'Scale-up', 'public-sector': 'Public sector', manufacturer: 'Manufacturer', healthcare: 'Healthcare', retail: 'Retail' };
function levelPills(o) { return (o.seniority ? pill(SENIORITY_LABELS[o.seniority] || o.seniority) : '') + (o.orgType ? pill(ORG_LABELS[o.orgType] || o.orgType) : ''); }
const RESPONSE_RUBRIC = [
  { id: 'addresses', label: 'Addresses the concern' },
  { id: 'evidence', label: 'Evidence or data' },
  { id: 'tradeoff', label: 'Owns the trade-off' },
  { id: 'commitment', label: 'Commitment and next step' },
  { id: 'stakeholder', label: 'Adapts to stakeholder leverage and timing' },
];

function objectionCardHtml(o, extra) {
  return String(html`<article class="card" data-testid="objection"><div class="row">${raw(pill(PANEL[o.persona] || o.persona, 'gold') + pill(o.objectionType) + levelPills(o) + provenance(o))}</div>
    <p style="margin-top:.5rem"><strong>${o.prompt}</strong></p>${raw(stakeholderHtml(o.stakeholderContext))}
    ${o.followUps && o.followUps.length ? html`<div class="small"><span class="muted">Follow-ups they will ask:</span><ul>${o.followUps.map((f) => html`<li>${f}</li>`)}</ul></div>` : ''}${raw(extra || '')}</article>`);
}

/* Pick one card per persona: tag matches against the subject, plus weakness targeting. */
function selectObjections(text, dims, seed, level) {
  level = level || {};
  const t = String(text || '').toLowerCase();
  const weak = dims ? dims.slice().sort((a, b) => a.score - b.score).slice(0, 3).map((x) => x.id) : [];
  const out = [];
  for (const persona of Object.keys(PANEL)) {
    let cards = S.lib.objections.filter((o) => o.persona === persona);
    // A chosen panel level narrows the pool to matching cards whenever any exist; otherwise it falls back to all.
    for (const key of ['seniority', 'orgType']) if (level[key]) { const m = cards.filter((o) => o[key] === level[key]); if (m.length) cards = m; }
    if (!cards.length) continue;
    const scored = cards.map((o) => {
      let s = 0;
      for (const tag of o.tags || []) if (t.includes(String(tag).toLowerCase())) s += 2;
      for (const d of o.targets || []) if (weak.includes(d)) s += 1.5;
      s += (parseInt(sha256(o.id + (seed || '')).slice(0, 4), 16) / 65536) * 0.9; // deterministic tie-break
      return { o, s };
    }).sort((a, b) => b.s - a.s);
    out.push(scored[0].o);
  }
  return out;
}

function estimateResponse(text, sc) {
  const w = words(text);
  const sf = stakeholderFit(text, sc);
  return {
    stakeholder: sf.score, _stakeholderWhy: sf.why,
    addresses: w === 0 ? 0 : w < 20 ? 1 : w < 50 ? 2 : w < 160 ? 3 : 4,
    evidence: Math.min(4, (String(text).match(/\d+(\.\d+)?\s*(%|ms|x|k|m|days?|hours?|usd|\$|percent)|\$\s?\d/gi) || []).length + (/\b(measured|data|benchmark|pilot|incident|dashboard|slo)\b/i.test(text) ? 1 : 0)),
    tradeoff: Math.min(4, (String(text).match(/\b(trade-?off|downside|accept|cost of|at the expense|but|we lose|risk we take)\b/gi) || []).length),
    commitment: Math.min(4, (String(text).match(/\b(will|by (end|q[1-4]|\w+day|\d)|owner|next step|commit|review on|checkpoint)\b/gi) || []).length),
  };
}
function responseScores(card) {
  const obj = libItem('objections', card.cardId);
  const est = estimateResponse(card.response || '', obj && obj.stakeholderContext);
  return RESPONSE_RUBRIC.map((r) => { const o = (card.ratings || {})[r.id]; const has = o !== undefined && o !== ''; return { id: r.id, label: r.label, score: has ? num(o) : est[r.id], source: has ? 'you' : 'estimate', why: r.id === 'stakeholder' ? est._stakeholderWhy : '' }; });
}
function personaVerdict(card) {
  if (!String(card.response || '').trim()) return { kind: 'danger', label: 'Unanswered' };
  const sc = responseScores(card); const avg = sc.reduce((s, x) => s + x.score, 0) / sc.length; const min = Math.min(...sc.map((x) => x.score));
  return avg >= 3 && min >= 2 ? { kind: 'ok', label: 'Satisfied' } : avg >= 2 ? { kind: 'warn', label: 'Wants more' } : { kind: 'danger', label: 'Blocks' };
}

function subjectFor(ref) {
  if (!ref) return null;
  const [kind, id] = ref.split(':');
  if (kind === 'decision') { const d = decisions().find((x) => x.id === id); return d ? { ref, title: d.title, text: decisionAsText(d), dims: dimensionScores(estimateDecision(d), d.rubric.overrides) } : null; }
  if (kind === 'arch') { const a = libItem('architectures', id); const at = (S.ws.architectures.attempts || {})[id]; return a ? { ref, title: a.title, text: a.title + ' ' + a.scenario + ' ' + ((at && at.sections) || []).join(' '), dims: null } : null; }
  return null;
}

function viewArb(p) {
  const sessions = S.ws.arb.sessions.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const pre = p.subject || '';
  const attempts = Object.keys(S.ws.architectures.attempts || {});
  return pageHead('ARB Simulator', 'Present a decision or architecture. A skeptical panel — CISO, CFO, platform lead, app owner — each raises one objection. Answer them; the panel gives its verdict by persona.') +
    '<section class="card"><h2>Convene the panel</h2><label for="arb-subject">What are you presenting?</label><select id="arb-subject" data-input="arbSubject">' +
      '<option value="">— choose —</option>' +
      decisions().map((d) => '<option value="decision:' + esc(d.id) + '"' + (pre === 'decision:' + d.id ? ' selected' : '') + '>Decision: ' + esc(d.title) + '</option>').join('') +
      attempts.map((id) => { const a = libItem('architectures', id); return a ? '<option value="arch:' + esc(id) + '"' + (pre === 'arch:' + id ? ' selected' : '') + '>Architecture: ' + esc(a.title) + '</option>' : ''; }).join('') +
      '<option value="pitch"' + (pre === 'pitch' ? ' selected' : '') + '>A pitch I will paste here</option></select>' +
    ((S.ui.arbSubject || pre) === 'pitch' ? '<label for="arb-pitch">Your pitch</label><textarea id="arb-pitch" class="tall" data-input="arbPitch">' + esc(S.ui.arbPitch || '') + '</textarea>' : '') +
    (function () { const lv = S.ws.arb.level || {}; return String(html`<div class="grid" style="margin-top:.5rem"><div><label for="arb-sen">Panel seniority <span class="hint">cards at this level are preferred</span></label><select id="arb-sen" data-input="arbLevel" data-field="seniority"><option value="">Any</option>${Object.entries(SENIORITY_LABELS).map(([k, v]) => html`<option value="${k}"${lv.seniority === k ? raw(' selected') : ''}>${v}</option>`)}</select></div>
      <div><label for="arb-org">Organisation type</label><select id="arb-org" data-input="arbLevel" data-field="orgType"><option value="">Any</option>${Object.entries(ORG_LABELS).map(([k, v]) => html`<option value="${k}"${lv.orgType === k ? raw(' selected') : ''}>${v}</option>`)}</select></div></div>`); })() +
    '<div class="row" style="margin-top:.75rem"><button type="button" class="primary" data-action="convenePanel">Convene the panel</button>' + (aiConfigured() ? pill('AI panel available', 'ai') : '<span class="muted small">Static objection cards. Optional AI follow-ups need your own key in Settings & data.</span>') + '</div></section>' +
    '<h2>Past sessions</h2>' + (sessions.length ? '<ul>' + sessions.map((s) => '<li><a href="' + hrefFor('arbSession', { id: s.id }) + '">' + esc(s.subjectTitle) + '</a> <span class="muted small">' + esc(fmtDate(s.createdAt)) + '</span></li>').join('') + '</ul>' : '<p class="muted">None yet.</p>');
}

function viewArbSession(p) {
  const s = S.ws.arb.sessions.find((x) => x.id === p.id);
  if (!s) return pageHead('Session not found') + '<p><a href="' + hrefFor('arb') + '">Back</a></p>';
  const verdicts = s.cards.map((c) => personaVerdict(c));
  const blockers = s.cards.filter((c, i) => verdicts[i].label === 'Blocks' || verdicts[i].label === 'Unanswered');
  const overall = blockers.length ? { kind: 'danger', label: 'Priority review', text: 'Sent back. ' + blockers.map((c) => PANEL[c.persona]).join(', ') + ' would not move forward yet.' }
    : verdicts.every((v) => v.label === 'Satisfied') ? { kind: 'ok', label: 'Likely to pass', text: 'Every persona is satisfied as answered.' }
    : { kind: 'warn', label: 'Borderline', text: 'No one blocks, but ' + s.cards.filter((c, i) => verdicts[i].label === 'Wants more').map((c) => PANEL[c.persona]).join(', ') + ' want more.' };
  const cardsHtml = s.cards.map((c, i) => {
    const o = libItem('objections', c.cardId) || { persona: c.persona, objectionType: '', prompt: '(card no longer in library)', followUps: [] };
    const dims = responseScores(c);
    const aiHashNow = artifactHash({ prompt: o.prompt, response: c.response || '' });
    const inner = '<label for="arb-r-' + i + '">Your response</label><textarea id="arb-r-' + i + '" data-input="arbResponse" data-session="' + esc(s.id) + '" data-idx="' + i + '">' + esc(c.response || '') + '</textarea>' +
      '<div style="margin-top:.5rem">' + dims.map((x) => '<div class="dim"><div><strong>' + esc(x.label) + '</strong><div class="hint">' + esc(x.source === 'you' ? 'Your rating' : 'Heuristic estimate, not a measurement' + (x.why ? ' — ' + x.why : '')) + '</div></div>' + bar(x.score, 4, x.score >= 3 ? 'ok' : x.score >= 2 ? 'warn' : 'danger') +
        '<select id="arb-d-' + i + '-' + x.id + '" aria-label="' + esc('Rating for ' + x.label) + '" data-input="arbRate" data-session="' + esc(s.id) + '" data-idx="' + i + '" data-dim="' + x.id + '"><option value="">estimate (' + x.score + ')</option>' + RUBRIC_ANCHORS.map((a, k) => '<option value="' + k + '"' + (x.source === 'you' && x.score === k ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select></div>').join('') + '</div>' +
      '<div class="verdict ' + verdicts[i].kind + '"><strong>' + esc(PANEL[c.persona]) + ':</strong> ' + pill(verdicts[i].label, verdicts[i].kind) + '</div>' +
      (o.whatGoodLooksLike ? '<details><summary>What a strong answer usually covers</summary><p>' + escMultiline(o.whatGoodLooksLike) + '</p></details>' : '') +
      (aiConfigured() ? '<button type="button" data-action="arbAiFollowUp" data-session="' + esc(s.id) + '" data-idx="' + i + '">Ask the AI ' + esc(PANEL[c.persona]) + ' for a follow-up</button>' : '') +
      aiBox(c.ai, aiHashNow, 'arbAiMarkWrong', s.id + '|' + i);
    return objectionCardHtml(o, inner);
  }).join('');
  return '<p><a href="' + hrefFor('arb') + '">← ARB Simulator</a></p>' + pageHead('ARB: ' + s.subjectTitle) +
    '<div class="verdict ' + overall.kind + '" data-testid="arb-verdict"><strong>Panel Verdict — would this pass an ARB?</strong> ' + pill(overall.label, overall.kind) + '<div>' + esc(overall.text) + '</div></div>' +
    '<div class="row" style="margin:.5rem 0 1rem"><button type="button" data-action="arbRescore" data-session="' + esc(s.id) + '">Re-score</button><button type="button" data-action="addToPortfolio" data-kind="arb" data-ref="' + esc(s.id) + '">Add to Portfolio</button></div>' +
    cardsHtml;
}

registerFeature({
  id: 'arb',
  wsKey: 'arb',
  defaults: () => ({ sessions: [] }),
  views: { arb: viewArb, arbSession: viewArbSession },
  nav: [{ view: 'arb', group: 'Govern', label: 'ARB Simulator', order: 1, also: ['arbSession'] }],
  inputs: {
    arbSubject(v) { S.ui.arbSubject = v; S.params.subject = v; return true; },
    arbPitch(v) { S.ui.arbPitch = v; return false; },
    arbLevel(v, ds) { S.ws.arb.level = S.ws.arb.level || {}; S.ws.arb.level[ds.field] = v; save(); return false; },
    arbResponse(v, ds) { const s = S.ws.arb.sessions.find((x) => x.id === ds.session); s.cards[+ds.idx].response = v; save(); return false; },
    arbRate(v, ds) { const s = S.ws.arb.sessions.find((x) => x.id === ds.session); const c = s.cards[+ds.idx]; c.ratings = c.ratings || {}; if (v === '') delete c.ratings[ds.dim]; else c.ratings[ds.dim] = num(v); save(); return true; },
  },
  actions: {
    convenePanel() {
      const ref = S.ui.arbSubject || S.params.subject || (document.getElementById('arb-subject') || {}).value;
      let subj;
      if (ref === 'pitch') { const t = S.ui.arbPitch || ''; if (!t.trim()) { flash('Paste your pitch first.', 'error'); render(); return; } subj = { ref: 'pitch', title: 'Pitch: ' + t.trim().split('\n')[0].slice(0, 60), text: t, dims: null }; }
      else subj = subjectFor(ref);
      if (!subj) { flash('Choose what you are presenting.', 'error'); render(); return; }
      const cards = selectObjections(subj.text, subj.dims, String(S.ws.arb.sessions.length), S.ws.arb.level);
      const s = { id: uid('arb'), subjectRef: subj.ref, subjectTitle: subj.title, pitch: subj.ref === 'pitch' ? subj.text : '', createdAt: new Date().toISOString(), cards: cards.map((o) => ({ cardId: o.id, persona: o.persona, response: '', ratings: {} })) };
      S.ws.arb.sessions.push(s); save(); go('arbSession', { id: s.id });
    },
    arbRescore() { save(); flash('Re-scored.'); render(); },
    async arbAiFollowUp(ds) {
      const s = S.ws.arb.sessions.find((x) => x.id === ds.session); const c = s.cards[+ds.idx]; const o = libItem('objections', c.cardId);
      const sc = o.stakeholderContext || {};
      const res = await aiCall('You are the ' + PANEL[c.persona] + ' on an enterprise architecture review board. Your budget authority: ' + (sc.budgetAuthority || 'n/a') + '. Timing: ' + (sc.fiscalTiming || 'n/a') + '. Risk appetite: ' + (sc.riskAppetite || 'n/a') + '. Incentives: ' + (sc.incentives || []).join('; ') + '. Ask ONE sharp follow-up question to the presenter\'s answer that uses your leverage, then one sentence on what would satisfy you. Under 80 words.', 'Objection: ' + o.prompt + '\nPresenter answer: ' + (c.response || '(no answer)'));
      c.ai = aiResultRecord(res, artifactHash({ prompt: o.prompt, response: c.response || '' })); save(); render();
    },
    arbAiMarkWrong(ds) { const [sid, i] = ds.ref.split('|'); const s = S.ws.arb.sessions.find((x) => x.id === sid); const c = s.cards[+i]; if (c.ai) c.ai.markedWrong = !c.ai.markedWrong; save(); render(); },
  },
});
