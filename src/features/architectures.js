/* Reference architecture library: enterprise-scale scenarios with constraints, a pack rubric,
 * a seven-section model answer and common pitfalls. Owns S.ws.architectures. */
function archAttempt(id) {
  const at = S.ws.architectures.attempts;
  if (!at[id]) at[id] = { sections: ['', '', '', '', '', '', ''], ratings: {}, revealed: [], ai: null, updatedAt: '' };
  return at[id];
}
const STOP = new Set(['cannot', 'should', 'without', 'within', 'their', 'there', 'which', 'months', 'company', 'existing', 'before', 'after', 'until', 'other', 'every']);
function constraintTerms(statement) { return Array.from(new Set(String(statement).toLowerCase().match(/[a-z][a-z-]{5,}/g) || [])).filter((w) => !STOP.has(w)); }
/* Brownfield fit for an architecture: how many constraints the relevant sections visibly engage with. */
function archBrownfieldFit(a, att, idx) {
  const list = a.brownfieldConstraints || [];
  const text = idx.map((i) => att.sections[i] || '').join(' ').toLowerCase();
  if (!list.length) return { score: 0, why: 'no brownfield constraints on this scenario' };
  const hit = list.filter((c) => constraintTerms(c.statement).filter((t) => text.includes(t)).length >= 2);
  let score = Math.round((4 * hit.length) / list.length);
  if (words(text) < 60) score = Math.min(score, 1);
  return { score, why: hit.length + ' of ' + list.length + ' brownfield constraints engaged with' + (words(text) < 60 ? ' (sections too short to judge)' : '') };
}
function archEstimates(a, att) {
  const est = {}, why = {};
  for (const r of a.rubric) {
    if (r.kind === 'brownfield-fit') { const f = archBrownfieldFit(a, att, r.sections || [1, 2, 6]); est[r.id] = f.score; why[r.id] = f.why; continue; }
    const idx = r.sections || [0, 1, 2, 3, 4, 5, 6];
    const w = idx.reduce((s, i) => s + words(att.sections[i]), 0);
    est[r.id] = w === 0 ? 0 : w < 40 ? 1 : w < 100 ? 2 : w < 200 ? 3 : 4;
    why[r.id] = w + ' words in ' + idx.map((i) => ARCH_SECTIONS[i]).join(', ');
  }
  return { est, why };
}
function archDims(a, att) {
  const e = archEstimates(a, att);
  return a.rubric.map((r) => { const o = att.ratings[r.id]; const has = o !== undefined && o !== ''; return { id: r.id, label: r.label, weight: r.weight, score: has ? num(o) : e.est[r.id], source: has ? 'you' : 'estimate', why: e.why[r.id] }; });
}

function viewArchs() {
  return pageHead('Reference architectures', S.lib.architectures.length + ' enterprise-scale scenarios. Write the seven sections, score against the rubric, then compare with a model answer.') +
    '<div class="grid">' + S.lib.architectures.map((a) => {
      const att = S.ws.architectures.attempts[a.id];
      const done = att ? att.sections.filter((x) => x.trim()).length : 0;
      return '<article class="card"><h3><a href="' + hrefFor('arch', { id: a.id }) + '">' + esc(a.title) + '</a></h3><div class="row">' + (a.persona ? pill(PERSONA_LABELS[a.persona] || a.persona) : '') + provenance(a) + (done ? pill(done + '/7 sections', done === 7 ? 'ok' : 'warn') : '') + '</div>' +
        '<p class="small" style="margin-top:.5rem">' + esc(String(a.scenario).slice(0, 170)) + '…</p></article>';
    }).join('') + '</div>';
}

function viewArch(p) {
  const a = libItem('architectures', p.id);
  if (!a) return pageHead('Architecture not found') + '<p><a href="' + hrefFor('archs') + '">Back</a></p>';
  const att = S.ws.architectures.attempts[a.id] || { sections: ['', '', '', '', '', '', ''], ratings: {}, revealed: [] };
  const dims = archDims(a, att);
  const min = Math.min(...dims.map((x) => x.score)), avg = dims.reduce((s, x) => s + x.score, 0) / dims.length;
  const low = dims.slice().sort((x, y) => x.score - y.score)[0];
  const v = min <= 1 ? { kind: 'danger', label: 'Priority review', text: 'The panel would stop at "' + low.label + '".' } : min >= 3 && avg >= 3.2 ? { kind: 'ok', label: 'Likely to pass', text: 'Expect probing on "' + low.label + '".' } : { kind: 'warn', label: 'Borderline', text: 'Strengthen "' + low.label + '" before you present.' };
  const aiHash = artifactHash({ id: a.id, sections: att.sections });
  return '<p><a href="' + hrefFor('archs') + '">← Reference architectures</a></p>' + pageHead(a.title) + signoffPanel('architectures', a) +
    '<div class="row" style="margin-bottom:1rem">' + (a.persona ? pill(PERSONA_LABELS[a.persona] || a.persona) : '') + provenance(a, { pack: true, review: false }) + '</div>' +
    '<section class="card"><h2>Scenario</h2><p>' + escMultiline(a.scenario) + '</p><h3>Constraints</h3><ul>' + a.constraints.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul>' +
      ((a.brownfieldConstraints || []).length ? '<h3>Brownfield constraints <span class="hint">your design must work within these</span></h3><ul data-testid="arch-bf">' + a.brownfieldConstraints.map((b) => '<li>' + pill(BF_TYPE_LABELS[b.type] || b.type) + ' ' + pill(b.negotiable ? 'negotiable' : 'fixed', b.negotiable ? '' : 'warn') + ' ' + esc(b.statement) + '</li>').join('') + '</ul>' : '') + '</section>' +
    ARCH_SECTIONS.map((name, i) => '<section class="card"><h2>' + (i + 1) + '. ' + esc(name) + '</h2><label for="arch-s-' + i + '" class="sr-only">' + esc(name) + '</label><textarea id="arch-s-' + i + '" data-input="archSection" data-id="' + esc(a.id) + '" data-idx="' + i + '">' + esc(att.sections[i] || '') + '</textarea>' +
      ((att.revealed || []).includes(i) ? '<div class="verdict" data-testid="model-' + i + '"><strong>Model answer (one defensible version)</strong><p>' + escMultiline(a.modelAnswer[i]) + '</p></div>' : '<button type="button" class="link" data-action="archReveal" data-id="' + esc(a.id) + '" data-idx="' + i + '">Compare with the model answer for this section</button>') + '</section>').join('') +
    '<section class="card"><h2>Rubric and Panel Verdict</h2><p class="muted small">Weights from the pack rubric. Estimates reflect how much ground each section covers; set your own rating to override.</p>' +
      '<div data-testid="arch-rubric">' + rubricPanel(dims, 'archRate', 'ar-' + a.id, a.id) + '</div>' +
      '<div class="verdict ' + v.kind + '"><strong>Would this pass an ARB?</strong> ' + pill(v.label, v.kind) + '<div>' + esc(v.text) + '</div></div>' +
      '<div class="row"><button type="button" data-action="archRescore" data-id="' + esc(a.id) + '">Re-score</button><a class="btn" href="' + hrefFor('arb', { subject: 'arch:' + a.id }) + '">Present to the ARB Simulator</a><button type="button" data-action="addToPortfolio" data-kind="arch" data-ref="' + esc(a.id) + '">Add to Portfolio</button>' +
      (aiConfigured() ? '<button type="button" data-action="archAi" data-id="' + esc(a.id) + '">Ask AI reviewer</button>' : '') + '</div>' + aiBox(att.ai, aiHash, 'archAiMarkWrong', a.id) + '</section>' +
    '<details class="card"><summary>Common pitfalls</summary><ul>' + a.pitfalls.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></details>';
}

registerFeature({
  id: 'architectures',
  wsKey: 'architectures',
  defaults: () => ({ attempts: {} }),
  views: { archs: viewArchs, arch: viewArch },
  nav: [{ view: 'archs', group: 'Build', label: 'Reference architectures', order: 1, also: ['arch'] }],
  inputs: {
    archSection(v, ds) { const att = archAttempt(ds.id); att.sections[+ds.idx] = v; att.updatedAt = new Date().toISOString(); save(); return false; },
    archRate(v, ds) { const att = archAttempt(ds.ref); if (v === '') delete att.ratings[ds.dim]; else att.ratings[ds.dim] = num(v); save(); return true; },
  },
  actions: {
    archReveal(ds) { const att = archAttempt(ds.id); if (!att.revealed.includes(+ds.idx)) att.revealed.push(+ds.idx); save(); render(); },
    archRescore() { save(); flash('Re-scored.'); render(); },
    async archAi(ds) {
      const a = libItem('architectures', ds.id); const att = archAttempt(ds.id);
      const res = await aiCall('You are a distinguished cloud architect reviewing a reference architecture write-up. Name the two biggest gaps against the constraints and one question an ARB would ask. Under 200 words.', 'Scenario: ' + a.scenario + '\nConstraints: ' + a.constraints.join('; ') + '\n' + ARCH_SECTIONS.map((n, i) => n + ': ' + att.sections[i]).join('\n'));
      att.ai = aiResultRecord(res, artifactHash({ id: a.id, sections: att.sections })); save(); render();
    },
    archAiMarkWrong(ds) { const att = archAttempt(ds.ref); if (att.ai) att.ai.markedWrong = !att.ai.markedWrong; save(); render(); },
  },
});
