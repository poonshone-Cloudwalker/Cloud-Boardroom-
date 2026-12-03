/* Executive comms arena: memo, board slide, the "no" to a VP, post-incident exec summary, cost pitch.
 * Scored on clarity, decision ask, risk framing and what was left out. Owns S.ws.comms. */
const COMMS_TYPES = { memo: 'One-page memo', 'board-slide': 'Board slide', 'no-to-vp': 'The "no" to a VP', 'post-incident': 'Post-incident exec summary', 'cost-pitch': 'Cost-reduction pitch' };
const COMMS_RUBRIC = [
  { id: 'clarity', label: 'Clarity', weight: 25 },
  { id: 'ask', label: 'Decision ask', weight: 20 },
  { id: 'risk', label: 'Risk framing', weight: 20 },
  { id: 'leftout', label: 'What was left out', weight: 15 },
  { id: 'stakeholder', label: 'Adapts to stakeholder leverage and timing', weight: 20 },
];
function commsAttempt(id) { const a = S.ws.comms.attempts; if (!a[id]) a[id] = { text: '', ratings: {}, revealed: false, ai: null }; return a[id]; }
function commsEstimate(text, limit, sc) {
  const w = words(text);
  const sentences = String(text).split(/[.!?]\s|\n/).filter((s) => s.trim()).length || 1;
  const avg = w / sentences;
  const est = {}, why = {};
  est.clarity = w === 0 ? 0 : w > limit * 1.25 ? 1 : w < limit * 0.25 ? 1 : avg <= 22 ? (/^(bottom line|recommendation|decision|ask|summary|tl;?dr)/im.test(text) ? 4 : 3) : 2;
  why.clarity = w + ' words (limit ' + limit + '), ' + Math.round(avg) + ' words per sentence';
  const ask = /\b(approve|decide|decision|ask|request|sign off|fund|agree|endorse)\b/i.test(text);
  est.ask = !ask ? 0 : /\b(by|before|on)\s+(\w+day|\d|end|q[1-4]|the next)/i.test(text) ? 4 : /\b(i am asking|we ask|we request|i recommend|decision needed)\b/i.test(text) ? 3 : 2;
  why.ask = ask ? 'ask present' : 'no explicit ask found';
  const rk = (String(text).match(/\b(risk|exposure|impact|likelihood|mitigat|downside|if we don.t|worst case|customers? affected)\b/gi) || []).length;
  est.risk = rk === 0 ? 0 : rk < 2 ? 1 : rk < 4 ? 2 : rk < 6 ? 3 : 4; why.risk = rk + ' risk references';
  const lo = /\b(out of scope|not in scope|not covered|left out|not included|deliberately|does not (address|cover|include)|not asking|not in this|not on this|parked|separately)\b/i.test(text);
  est.leftout = lo ? 3 + (/\bbecause\b/i.test(text) ? 1 : 0) : 0; why.leftout = lo ? 'states what is out of scope' : 'nothing said about what was left out';
  const sf = stakeholderFit(text, sc); est.stakeholder = sf.score; why.stakeholder = sf.why;
  return { est, why };
}

function viewComms() {
  const f = S.ui.commsType || '';
  const list = S.lib.artifacts.filter((a) => !f || a.type === f);
  return pageHead('Executive comms arena', S.lib.artifacts.length + ' prompts with exemplars. Write it, score it on four dimensions, then compare.') +
    '<div class="card"><label for="cm-type">Type</label><select id="cm-type" data-input="commsType"><option value="">All</option>' + Object.entries(COMMS_TYPES).map(([k, v]) => '<option value="' + k + '"' + (f === k ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select></div>' +
    '<div class="grid">' + list.map((a) => { const at = S.ws.comms.attempts[a.id]; return '<article class="card" data-testid="comms-card"><h3><a href="' + hrefFor('comm', { id: a.id }) + '">' + esc(a.title) + '</a></h3><div class="row">' + pill(COMMS_TYPES[a.type] || a.type) + levelPills(a) + provenance(a) + (at && at.text ? pill(words(at.text) + ' words', 'ok') : '') + '</div><p class="small" style="margin-top:.5rem">' + esc(String(a.prompt).slice(0, 150)) + '…</p></article>'; }).join('') + '</div>';
}

function viewComm(p) {
  const a = libItem('artifacts', p.id);
  if (!a) return pageHead('Prompt not found') + '<p><a href="' + hrefFor('comms') + '">Back</a></p>';
  const at = S.ws.comms.attempts[a.id] || { text: '', ratings: {}, revealed: false };
  const rubric = a.rubric && a.rubric.length ? a.rubric : COMMS_RUBRIC;
  const e = commsEstimate(at.text, a.wordLimit || 300, a.stakeholderContext);
  const dims = rubric.map((r) => { const o = at.ratings[r.id]; const has = o !== undefined && o !== ''; return { id: r.id, label: r.label, weight: r.weight, score: has ? num(o) : (e.est[r.id] || 0), source: has ? 'you' : 'estimate', why: e.why[r.id] }; });
  const low = dims.slice().sort((x, y) => x.score - y.score)[0];
  const min = Math.min(...dims.map((x) => x.score));
  const v = min <= 1 ? { kind: 'danger', label: 'Priority review', text: 'An executive would stall on "' + low.label + '".' } : min >= 3 ? { kind: 'ok', label: 'Ready to send', text: 'Lands in one read. Weakest: "' + low.label + '".' } : { kind: 'warn', label: 'Borderline', text: 'Tighten "' + low.label + '".' };
  const aiHash = artifactHash({ id: a.id, text: at.text });
  return '<p><a href="' + hrefFor('comms') + '">← Executive comms arena</a></p>' + pageHead(a.title) + signoffPanel('artifacts', a) +
    '<div class="row" style="margin-bottom:1rem">' + pill(COMMS_TYPES[a.type] || a.type) + levelPills(a) + provenance(a, { pack: true, review: false }) + pill('Audience: ' + a.audience) + pill('Limit ' + (a.wordLimit || 300) + ' words') + '</div>' +
    '<section class="card"><h2>The prompt</h2><p>' + escMultiline(a.prompt) + '</p>' + stakeholderHtml(a.stakeholderContext) + '</section>' +
    '<section class="card"><label for="comm-text">Your draft <span class="hint" id="comm-wc">' + words(at.text) + ' words</span></label><textarea id="comm-text" class="tall" data-input="commText" data-id="' + esc(a.id) + '">' + esc(at.text) + '</textarea>' +
      '<div class="row" style="margin-top:.5rem"><button type="button" data-action="commRescore" data-id="' + esc(a.id) + '">Score it</button><button type="button" data-action="addToPortfolio" data-kind="comm" data-ref="' + esc(a.id) + '">Add to Portfolio</button>' + (aiConfigured() ? '<button type="button" data-action="commAi" data-id="' + esc(a.id) + '">Ask AI reviewer</button>' : '') + '</div></section>' +
    '<section class="card"><h2>Rubric and Panel Verdict</h2><div data-testid="comm-rubric">' + rubricPanel(dims, 'commRate', 'cr-' + a.id, a.id) + '</div>' +
      '<div class="verdict ' + v.kind + '"><strong>Would the executive act on this?</strong> ' + pill(v.label, v.kind) + '<div>' + esc(v.text) + '</div></div>' + aiBox(at.ai, aiHash, 'commAiMarkWrong', a.id) + '</section>' +
    (at.revealed ? '<section class="card" data-testid="exemplar"><h2>Exemplar</h2><p class="muted small">One strong version. Yours can differ and be better.</p><div>' + escMultiline(a.exemplar) + '</div></section>' : '<button type="button" data-action="commReveal" data-id="' + esc(a.id) + '">Show the exemplar</button>');
}

registerFeature({
  id: 'comms',
  wsKey: 'comms',
  defaults: () => ({ attempts: {} }),
  views: { comms: viewComms, comm: viewComm },
  nav: [{ view: 'comms', group: 'Prove', label: 'Executive comms arena', order: 1, also: ['comm'] }],
  inputs: {
    commsType(v) { S.ui.commsType = v; return true; },
    commText(v, ds) { const at = commsAttempt(ds.id); at.text = v; save(); const wc = document.getElementById('comm-wc'); if (wc) wc.textContent = words(v) + ' words'; return false; },
    commRate(v, ds) { const at = commsAttempt(ds.ref); if (v === '') delete at.ratings[ds.dim]; else at.ratings[ds.dim] = num(v); save(); return true; },
  },
  actions: {
    commRescore() { save(); render(); announce('Scored.'); },
    commReveal(ds) { commsAttempt(ds.id).revealed = true; save(); render(); },
    async commAi(ds) {
      const a = libItem('artifacts', ds.id); const at = commsAttempt(ds.id);
      const sc = a.stakeholderContext || {};
      const res = await aiCall('You are a time-poor executive (' + a.audience + '). Budget authority: ' + (sc.budgetAuthority || 'n/a') + '. Timing: ' + (sc.fiscalTiming || 'n/a') + '. Incentives: ' + (sc.incentives || []).join('; ') + '. In under 120 words: what you understood, whether the framing fits your position and timing, what you would ask next, and the one sentence to cut.', 'Prompt: ' + a.prompt + '\nDraft:\n' + at.text);
      at.ai = aiResultRecord(res, artifactHash({ id: a.id, text: at.text })); save(); render();
    },
    commAiMarkWrong(ds) { const at = commsAttempt(ds.ref); if (at.ai) at.ai.markedWrong = !at.ai.markedWrong; save(); render(); },
  },
});
