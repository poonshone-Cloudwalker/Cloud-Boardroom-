/* Socratic ARB panel (Mentorship layer, feature 4): uses the core pack exemplars
 * to offer counter-perspectives on the user's own decisions. Unlike the ARB
 * Simulator (generic objection cards matched by tags), this panel draws on the
 * calibration exemplars — the model answers for the same case — to frame Socratic
 * questions that surface where the user's approach differs from an exemplar.
 *
 * The panel never tells the user what to decide. It asks "What would change if you
 * framed it this way?" — the exemplar is the reference point, not the answer key.
 * Each panel persona (CISO, CFO, Platform lead, App owner) challenges the
 * dimension in their domain where the user's write-up is weakest, using the
 * exemplar's dimension note as the counter-perspective. */

/* Each panel persona "owns" a set of rubric dimensions. The counter-perspective
 * for a persona targets the weakest dimension in their domain that has an
 * exemplar note to draw on. */
const SOCRATIC_PERSONA_DIMS = {
  ciso: ['risk', 'assumptions', 'reversibility', 'brownfield'],
  cfo: ['cost', 'tradeoffs', 'ask', 'comms'],
  'platform-lead': ['brownfield', 'options', 'reversibility', 'framing'],
  'app-owner': ['framing', 'comms', 'ask', 'cost'],
};

/* Build one counter-perspective per persona from the exemplar's dimension notes.
 * Returns [] when the source case has no calibration exemplars. */
function socraticPerspectives(d, src) {
  const exemplars = (src && src.calibrationExemplars) || [];
  const strong = exemplars.find((e) => e.score === 4);
  if (!strong) return [];

  const dims = dimensionScores(estimateDecision(d), (d.rubric || {}).overrides);
  const notes = strong.dimensionNotes || {};
  const out = [];

  for (const [persona, dimIds] of Object.entries(SOCRATIC_PERSONA_DIMS)) {
    const personaDims = dims.filter((x) => dimIds.includes(x.id) && notes[x.id]);
    if (!personaDims.length) continue;
    // Weakest dimension in this persona's domain that has an exemplar note.
    const weakest = personaDims.slice().sort((a, b) => a.score - b.score)[0];
    out.push({
      persona,
      dimension: weakest.id,
      dimensionLabel: weakest.label,
      exemplarNote: notes[weakest.id],
      userScore: weakest.score,
      userWhy: weakest.why || '',
      kind: weakest.score <= 1 ? 'danger' : weakest.score <= 2 ? 'warn' : 'ok',
    });
  }
  return out;
}

/* Decisions eligible for the Socratic panel: those derived from a case that has
 * calibration exemplars. We check the source case, not the decision itself. */
function socraticEligibleDecisions() {
  return decisions().filter((d) => {
    if (!d.sourceCaseId) return false;
    const src = libItem('decisions', d.sourceCaseId);
    return src && src.calibrationExemplars && src.calibrationExemplars.length > 0;
  });
}

/* The landing view: pick an eligible decision and convene the Socratic panel. */
function viewSocratic() {
  const eligible = socraticEligibleDecisions();
  const sessions = (S.ws.socratic.sessions || []).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const selector = eligible.length ?
    '<select id="socratic-subject" data-input="socraticSubject">' +
    '<option value="">— choose a decision —</option>' +
    eligible.map((d) => '<option value="' + esc(d.id) + '">' + esc(d.title) + '</option>').join('') +
    '</select>' :
    '<p class="muted">No eligible decisions yet. Start a decision from one of the three cases that carry calibration exemplars — the panel needs them to generate counter-perspectives.</p>' +
    '<div class="row" style="margin-top:.5rem">' +
    S.lib.decisions.filter((c) => c.calibrationExemplars && c.calibrationExemplars.length).map((c) =>
      '<a class="btn" href="' + hrefFor('case', { id: c.id }) + '">' + esc(c.title) + '</a>'
    ).join('') + '</div>';

  return pageHead('Socratic ARB panel', 'A panel of four reads your decision against the exemplar for the same case. Each one challenges the dimension in their domain where your write-up is weakest — not to grade you, but to ask what would change if you framed it the way an exemplar did.') +
    '<section class="card" data-testid="socratic-setup">' +
    '<h2>Convene the panel</h2>' +
    '<label for="socratic-subject">Which decision?</label>' +
    selector +
    (eligible.length ? '<div class="row" style="margin-top:.75rem"><button type="button" class="primary" data-action="conveneSocratic">Convene the Socratic panel</button></div>' : '') +
    '</section>' +
    '<h2>Past sessions</h2>' +
    (sessions.length ?
      '<ul>' + sessions.map((s) => {
        const total = (s.perspectives || []).length;
        const done = (s.perspectives || []).filter((p) => String((s.responses || {})[p.persona] || '').trim()).length;
        const progress = total ? done + '/' + total + ' engaged' : '—';
        return '<li><a href="' + hrefFor('socraticSession', { id: s.id }) + '">' + esc(s.subjectTitle) + '</a> ' +
          '<span class="muted small">' + esc(fmtDate(s.createdAt)) + ' · ' + esc(progress) + '</span></li>';
      }).join('') + '</ul>'
      : '<p class="muted">None yet.</p>');
}

/* The session view: shows the counter-perspectives and lets the user respond. */
function viewSocraticSession(p) {
  const s = (S.ws.socratic.sessions || []).find((x) => x.id === p.id);
  if (!s) return pageHead('Session not found') + '<p><a href="' + hrefFor('socratic') + '">Back</a></p>';
  const d = decisions().find((x) => x.id === s.subjectRef);
  const src = d && d.sourceCaseId ? libItem('decisions', d.sourceCaseId) : null;
  const perspectives = s.perspectives || [];

  const engaged = perspectives.filter((p) => String((s.responses || {})[p.persona] || '').trim()).length;
  const summary = engaged === 0 ? 'No counter-perspectives engaged yet.' :
    engaged + ' of ' + perspectives.length + ' counter-perspectives engaged.';

  const cardsHtml = perspectives.map((p) => {
    const response = (s.responses || {})[p.persona] || '';
    const expanded = !!response || !!(s.expanded || {})[p.persona];
    const note = p.exemplarNote;
    const userAssessment = p.userScore <= 1 ? 'Your write-up barely addresses this (' + p.userScore + '/4)' :
      p.userScore <= 2 ? 'Your write-up is thin here (' + p.userScore + '/4)' :
      'Your write-up is solid here (' + p.userScore + '/4)';
    const question = p.userScore <= 2 ?
      'What would change in your call if you framed ' + p.dimensionLabel.toLowerCase() + ' the way the exemplar did?' :
      'The exemplar agrees with you here. Is there anything in their framing you would add to yours?';

    return '<article class="card" data-testid="socratic-card" data-persona="' + esc(p.persona) + '">' +
      '<div class="row">' + pill(PANEL[p.persona] || p.persona, 'gold') + pill(p.dimensionLabel, p.kind) + '</div>' +
      '<p class="small muted" style="margin-top:.5rem">Counter-perspective from the ' + esc(PANEL[p.persona] || p.persona) + ' on <strong>' + esc(p.dimensionLabel) + '</strong>.</p>' +
      '<blockquote data-testid="socratic-exemplar-note">' + escMultiline(note) + '</blockquote>' +
      '<p class="small">' + esc(userAssessment) + (p.userWhy ? ' — ' + esc(p.userWhy) : '') + '</p>' +
      '<p class="small" style="margin-top:.5rem"><strong>' + esc(question) + '</strong></p>' +
      '<label for="socratic-r-' + esc(p.persona) + '" class="small">Your reflection</label>' +
      '<textarea id="socratic-r-' + esc(p.persona) + '" data-input="socraticResponse" data-session="' + esc(s.id) + '" data-persona="' + esc(p.persona) + '" placeholder="What would change?">' + esc(response) + '</textarea>' +
      '</article>';
  }).join('');

  return '<p><a href="' + hrefFor('socratic') + '">← Socratic ARB panel</a></p>' +
    pageHead('Socratic panel: ' + s.subjectTitle) +
    '<div class="verdict" data-testid="socratic-summary"><strong>' + esc(summary) + '</strong> ' +
    'The panel uses exemplars — not an answer key — to ask where your framing differs. Your responses are yours; the panel does not score them.</div>' +
    (src ? '<details style="margin:.5rem 0"><summary class="small muted">The exemplar this panel draws on (' + esc(src.title) + ')</summary>' +
      '<p class="small muted">Exemplars are generated-practice content in draft status. They show what a 1, 2 and 4 look like — they are not the answer.</p></details>' : '') +
    '<div class="row" style="margin:.5rem 0 1rem"><a class="btn" href="' + (d ? hrefFor('decision', { id: d.id }) : hrefFor('socratic')) + '">Back to the decision</a></div>' +
    cardsHtml;
}

registerFeature({
  id: 'socratic',
  wsKey: 'socratic',
  defaults: () => ({ sessions: [] }),
  views: { socratic: viewSocratic, socraticSession: viewSocraticSession },
  nav: [{ view: 'socratic', group: 'Govern', label: 'Socratic panel', order: 2, also: ['socraticSession'] }],
  onBoot() {
    // Flush pending saves on tab close so the user's last response is not lost
    // to the 120ms debounce.  Registered once at boot; settle() is async-safe.
    window.addEventListener('pagehide', () => { try { settle(); } catch (e) { /* best effort */ } });
  },
  mergeImport(cur, inc) {
    const curSessions = (cur && cur.sessions) || [];
    const incSessions = (inc && inc.sessions) || [];
    const byId = new Map(curSessions.map((s) => [s.id, s]));
    for (const s of incSessions) { const ex = byId.get(s.id); if (!ex || String(s.createdAt) > String(ex.createdAt)) byId.set(s.id, s); }
    return { sessions: Array.from(byId.values()) };
  },
  inputs: {
    socraticSubject(v) { S.ui.socraticSubject = v; return false; },
    socraticResponse(v, ds) {
      const s = (S.ws.socratic.sessions || []).find((x) => x.id === ds.session);
      if (!s) return false;
      s.responses = s.responses || {};
      s.responses[ds.persona] = v;
      save();
      return true;
    },
  },
  actions: {
    conveneSocratic() {
      const id = S.ui.socraticSubject || (document.getElementById('socratic-subject') || {}).value;
      if (!id) { flash('Choose a decision first.', 'error'); render(); return; }
      const d = decisions().find((x) => x.id === id);
      if (!d) { flash('Decision not found.', 'error'); render(); return; }
      const src = d.sourceCaseId ? libItem('decisions', d.sourceCaseId) : null;
      if (!src || !src.calibrationExemplars || !src.calibrationExemplars.length) {
        flash('This decision has no exemplar to draw on. Start from a case with calibration exemplars.', 'error');
        render();
        return;
      }
      const perspectives = socraticPerspectives(d, src);
      if (!perspectives.length) { flash('No counter-perspectives could be generated.', 'error'); render(); return; }
      const session = {
        id: uid('socratic'),
        subjectRef: d.id,
        subjectTitle: d.title,
        sourceCaseId: d.sourceCaseId,
        createdAt: new Date().toISOString(),
        perspectives: perspectives,
        responses: {},
      };
      S.ws.socratic.sessions.push(session);
      save();
      go('socraticSession', { id: session.id });
    },
  },
});
