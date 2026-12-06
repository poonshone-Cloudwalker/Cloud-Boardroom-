/* Calibration ladder (Mentorship layer, feature 1): shows exemplar responses at
 * scores 1, 2 and 4 for the same case, so the user can read their own call against
 * a 4 and see the gap in their own words. The panel never tells the user what to
 * decide — it mirrors their judgment against calibrated examples.
 *
 * Ordering rule: exemplars are hidden until the user has self-rated all ten
 * dimensions. The panel appears between self-rating and the heuristic reveal.
 * Exemplars are generated-practice content in draft status until signed off. */

/* Compute the user's three weakest dimensions from their self-rating against the
 * heuristic estimate. Weakest = lowest self-rating; ties broken by largest gap
 * (estimate minus self), so a dimension where the user underestimates ranks higher. */
function weakestDimensions(d, n) {
  const self = (d.rubric || {}).self || {};
  const est = estimateDecision(d).est;
  return RUBRIC.map((r) => ({
    id: r.id, label: r.label,
    self: self[r.id] !== undefined && self[r.id] !== '' ? num(self[r.id]) : null,
    est: est[r.id],
    gap: (est[r.id] || 0) - (self[r.id] !== undefined && self[r.id] !== '' ? num(self[r.id]) : 0),
  }))
    .filter((x) => x.self !== null)
    .sort((a, b) => a.self - b.self || b.gap - a.gap)
    .slice(0, n || 3);
}

/* Render the calibration exemplars panel. Returns empty string when exemplars
 * must not be shown (ordering rule: not all rated, or no source case). */
function calibrationExemplarsPanel(d, src, rated) {
  if (rated < RUBRIC.length) return ''; // ordering rule: hidden until self-rating complete
  if (!src) return '';
  const exemplars = src.calibrationExemplars;
  if (!exemplars || !exemplars.length) {
    return '<div class="card" data-testid="cal-exemplars"><p class="muted small">No exemplars yet for this case.</p></div>';
  }
  const weak = weakestDimensions(d, 3);
  const weakIds = new Set(weak.map((w) => w.id));
  const state = (S.ui.calExemplars || {})[d.id] || {};
  const header = '<div class="card" data-testid="cal-exemplars"><h2>Compare with exemplars</h2>' +
    '<p class="small" data-testid="cal-exemplars-disclaimer">These are not the answer. They are what a 1, 2 and 4 look like. Your call is still yours.</p>';
  const cards = exemplars.map((ex) => {
    const expanded = !!state[ex.score];
    const kind = ex.score >= 3 ? 'ok' : ex.score >= 2 ? 'warn' : 'danger';
    const notes = ex.dimensionNotes || {};
    const noteItems = RUBRIC.filter((r) => weakIds.has(r.id)).map((r) =>
      '<li><strong>' + esc(r.label) + '</strong>: ' + esc(notes[r.id] || '') + '</li>'
    ).join('');
    return '<div class="card cal-exemplar" data-testid="cal-exemplar-' + ex.score + '">' +
      '<button type="button" class="cal-exemplar-header" data-action="toggleExemplar" data-id="' + esc(d.id) + '" data-score="' + ex.score + '" aria-expanded="' + expanded + '">' +
      pill(ex.score, kind) + ' ' + esc(ex.label) +
      '<span class="cal-exemplar-toggle" aria-hidden="true">' + (expanded ? '\u25BC' : '\u25B6') + '</span>' +
      '</button>' +
      (expanded ? '<div class="cal-exemplar-body"><p>' + escMultiline(ex.response) + '</p>' +
        (noteItems ? '<h4>Dimension notes (your weakest three)</h4><ul class="cal-exemplar-notes">' + noteItems + '</ul>' : '') +
        '</div>' : '') +
      '</div>';
  }).join('');
  return header + cards +
    '<button type="button" class="small" data-action="collapseExemplars" data-id="' + esc(d.id) + '">Back to my call</button></div>';
}

registerFeature({
  id: 'calibration',
  actions: {
    toggleExemplar(ds) {
      S.ui.calExemplars = S.ui.calExemplars || {};
      S.ui.calExemplars[ds.id] = S.ui.calExemplars[ds.id] || {};
      S.ui.calExemplars[ds.id][ds.score] = !S.ui.calExemplars[ds.id][ds.score];
      render();
    },
    collapseExemplars(ds) {
      S.ui.calExemplars = S.ui.calExemplars || {};
      S.ui.calExemplars[ds.id] = {};
      render();
    },
  },
});
