/* Rigor review: a portfolio view over your own decisions that ties the rigor checklist
 * (core/scoring.js) to review progress. Each decision shows how many of its 40 rigor
 * checks pass and a review state (draft / reviewed / stale), so you can see where the
 * architect's logic is thin and what you have signed off. Sign-offs are per decision,
 * keyed by content hash (canonical.js reviewHash); edit the decision and the sign-off
 * goes stale until you review it again. Owns S.ws.rigorReviews. */
const RIGOR_TOTAL = 40; // 10 dimensions x 4 checks

function rigorOf(d) {
  const e = estimateDecision(d);
  let pass = 0;
  const dims = [];
  for (const r of RUBRIC) { const p = e.est[r.id] || 0; pass += p; dims.push({ id: r.id, label: r.label, pass: p, total: 4 }); }
  return { pass, total: RIGOR_TOTAL, pct: Math.round((pass / RIGOR_TOTAL) * 100), dims };
}

function effectiveRigorReview(d) {
  const items = (S.ws.rigorReviews && S.ws.rigorReviews.items) || {};
  const so = items[d.id];
  if (!so) return { state: 'draft' };
  return so.hash === reviewHash(d) ? { state: 'reviewed', at: so.at, by: so.by || '' } : { state: 'stale', at: so.at, by: so.by || '' };
}

function viewRigor() {
  const rows = decisions().map((d) => ({ d, r: rigorOf(d), rv: effectiveRigorReview(d) }));
  const reviewed = rows.filter((x) => x.rv.state === 'reviewed').length;
  const avg = rows.length ? Math.round(rows.reduce((s, x) => s + x.r.pct, 0) / rows.length) : 0;
  const dimAvg = RUBRIC.map((r) => {
    const sum = rows.reduce((s, x) => s + (x.r.dims.find((dd) => dd.id === r.id) || { pass: 0 }).pass, 0);
    return { id: r.id, label: r.label, avg: rows.length ? sum / rows.length : 0 };
  }).sort((a, b) => a.avg - b.avg).slice(0, 3);

  let h = pageHead('Rigor review', 'Track the rigor checklist across every decision. The score counts how many of the 40 structural checks pass; it reads the write-up, not whether the call was right. Sign off a decision when you have reviewed its logic.');
  h += '<section class="card"><p class="small" data-testid="rigor-summary">' +
    esc(rows.length + ' decision' + (rows.length === 1 ? '' : 's') + ' · ' + reviewed + ' reviewed · ' + (rows.length - reviewed) + ' to review · average rigor ' + avg + '%') + '</p>';
  if (dimAvg.length) h += '<p class="small muted">Weakest dimensions: ' + dimAvg.map((d) => esc(d.label) + ' (' + d.avg.toFixed(1) + '/4)').join(', ') + '.</p>';
  h += '</section>';

  if (!rows.length) {
    h += '<section class="card">' + emptyState('No decisions yet. Create one in Decision Studio to see its rigor checklist here.') + '</section>';
    return h;
  }

  h += '<div class="card table-wrap"><table data-testid="rigor-table"><thead><tr><th>Decision</th><th>Rigor</th><th>Weakest dimension</th><th>Review</th><th></th></tr></thead><tbody>';
  for (const { d, r, rv } of rows) {
    const weak = r.dims.slice().sort((a, b) => a.pass - b.pass)[0];
    const stPill = rv.state === 'reviewed' ? pill('reviewed ' + fmtDate(rv.at), 'ok') : rv.state === 'stale' ? pill('stale', 'danger') : pill('draft', 'warn');
    h += '<tr><td><a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a></td>' +
      '<td><strong>' + r.pass + '</strong>/' + r.total + ' <span class="small muted">(' + r.pct + '%)</span></td>' +
      '<td>' + (weak ? esc(weak.label) + ' <span class="small muted">(' + weak.pass + '/4)</span>' : '') + '</td>' +
      '<td>' + stPill + '</td>' +
      '<td>' + (rv.state === 'reviewed'
        ? '<button type="button" class="link" data-action="rigorRevoke" data-id="' + esc(d.id) + '">Revoke</button>'
        : '<button type="button" data-action="rigorMark" data-id="' + esc(d.id) + '">' + (rv.state === 'stale' ? 'Review again' : 'Mark reviewed') + '</button>') + '</td></tr>';
  }
  h += '</tbody></table></div>';

  h += '<details class="card"><summary>How the rigor score is calculated</summary><p class="small muted">Each of ten dimensions has four structural checks (problem framing, assumptions, options, trade-offs, brownfield fit, risk, cost, reversibility, comms, decision ask). A check passes when the write-up contains the structure it asks for. The score is the number that pass out of 40. It never judges whether the call was right; only outcomes can do that. Edit a decision and its review sign-off goes stale until you review it again.</p></details>';
  return h;
}

registerFeature({
  id: 'rigor',
  wsKey: 'rigorReviews',
  defaults: () => ({ items: {} }),
  views: { rigor: viewRigor },
  nav: [{ view: 'rigor', group: 'Prove', label: 'Rigor review', order: 2, badge: () => decisions().filter((d) => effectiveRigorReview(d).state !== 'reviewed').length }],
  actions: {
    rigorMark(ds) {
      const d = getDec(ds.id);
      if (!d) throw new Error('Decision not found');
      S.ws.rigorReviews.items = S.ws.rigorReviews.items || {};
      const by = (S.ws.reviews && S.ws.reviews.reviewer) || '';
      S.ws.rigorReviews.items[d.id] = { id: d.id, at: todayISO(), hash: reviewHash(d), by };
      save(); flash('Marked reviewed: ' + d.title + '.'); render();
    },
    rigorRevoke(ds) {
      const d = getDec(ds.id);
      if (!d) throw new Error('Decision not found');
      if (S.ws.rigorReviews && S.ws.rigorReviews.items) delete S.ws.rigorReviews.items[d.id];
      save(); flash('Review sign-off revoked.'); render();
    },
  },
});
