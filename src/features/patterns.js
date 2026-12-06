/* Pattern report (Mentorship layer, feature 2): the history comparison engine.
 * Analyzes the user's own decision history to surface recurring patterns in
 * how they frame, decide, and account for their calls. It compares self-ratings
 * against heuristic estimates across decisions, and breaks down persona, outcome,
 * reversibility, risk-acceptance, brownfield and trigger patterns.
 *
 * Threshold: a full report needs at least 10 recorded (non-open, non-sample)
 * decisions. Below that, the view shows a progress prompt so the user knows
 * what to do, rather than over-reading a pattern from three calls.
 *
 * The report never tells the user what to decide. It mirrors their own history
 * back at them so they can see their habits — the dimensions they consistently
 * skate on, the personas they hide in, the assumptions that keep breaking. */

const PATTERN_MIN = 10;

/* Decisions that count toward the pattern report: recorded (not open) and not
 * the built-in sample, which would skew every pattern toward its scripted answer. */
function patternDecisions() {
  return decisions().filter((d) => d.status !== 'open' && !d.sample);
}

/* Effective dimension scores for a decision: the user's override if set, else the
 * heuristic estimate. Uses the same merge logic as the rubric panel. */
function patternDimScores(d) {
  return dimensionScores(estimateDecision(d), d.rubric.overrides || {});
}

/* Average score per dimension across all pattern-eligible decisions. Returns
 * [{ id, label, weight, avg, count }] sorted by avg descending. */
function dimensionAverages(list) {
  const scored = list.filter((d) => {
    const dims = patternDimScores(d);
    return dims.some((x) => x.score > 0);
  });
  return RUBRIC.map((r) => {
    const vals = scored.map((d) => patternDimScores(d).find((x) => x.id === r.id).score);
    const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
    return { id: r.id, label: r.label, weight: r.weight, avg: Math.round(avg * 10) / 10, count: vals.length };
  }).sort((a, b) => b.avg - a.avg);
}

/* Calibration gaps: for each decision with self-ratings, compare self vs estimate
 * per dimension. Returns [{ id, label, gap, count }] where gap is the average
 * (self - estimate). Positive = overestimates, negative = underestimates. */
function calibrationGaps(list) {
  const withSelf = list.filter((d) => d.rubric && d.rubric.self && Object.keys(d.rubric.self).length);
  return RUBRIC.map((r) => {
    const pairs = withSelf
      .map((d) => { const self = d.rubric.self[r.id]; const est = estimateDecision(d).est[r.id]; return self !== undefined && self !== '' ? { self: num(self), est } : null; })
      .filter(Boolean);
    const gap = pairs.length ? pairs.reduce((s, p) => s + (p.self - p.est), 0) / pairs.length : 0;
    return { id: r.id, label: r.label, gap: Math.round(gap * 10) / 10, count: pairs.length };
  }).filter((x) => x.count > 0).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
}

/* Outcome analysis: how many decisions have outcomes, and how often an assumption
 * was the thing that broke. */
function outcomeStats(list) {
  const withOutcomes = list.filter((d) => d.outcomes.length > 0);
  const totalOutcomes = withOutcomes.reduce((s, d) => s + d.outcomes.length, 0);
  const brokeAssumption = withOutcomes.reduce((s, d) => s + d.outcomes.filter((o) => o.wrongAssumptionId || o.wrongAssumption).length, 0);
  return { decisions: withOutcomes.length, totalOutcomes, brokeAssumption, rate: totalOutcomes ? Math.round((brokeAssumption / totalOutcomes) * 100) : 0 };
}

/* Reversibility pattern: scan the reversibility text across decisions. */
function reversibilityStats(list) {
  let oneWay = 0, twoWay = 0, unstated = 0;
  for (const d of list) {
    const rv = String(d.reversibility || '').toLowerCase();
    if (/\b(one-way|irreversible)\b/.test(rv)) oneWay++;
    else if (/\b(two-way|reversible)\b/.test(rv)) twoWay++;
    else unstated++;
  }
  return { oneWay, twoWay, unstated };
}

/* Revisit trigger type distribution. */
function triggerStats(list) {
  const counts = { date: 0, metric: 0, event: 0, none: 0 };
  for (const d of list) {
    const t = d.revisitTrigger || {};
    if (t.type === 'date' && t.date) counts.date++;
    else if (t.type === 'metric' && t.metric && t.metric.name) counts.metric++;
    else if (t.type === 'event' && t.event && t.event.desc) counts.event++;
    else counts.none++;
  }
  return counts;
}

/* Render a single pattern insight card with a heading, an optional verdict tone,
 * and optional drill-down links. */
function patternCard(testId, title, tone, body) {
  return '<section class="card" data-testid="' + esc(testId) + '">' +
    '<h2>' + esc(title) + '</h2>' + (tone ? '<div class="verdict ' + esc(tone) + '">' : '<div>') + body + '</div></section>';
}

/* Build a drill-down link to the Decision Studio, filtered by persona. */
function studioLink(persona, label) {
  return '<button type="button" class="small" data-action="patternFilter" data-persona="' + esc(persona || '') + '">' + esc(label) + '</button>';
}

function viewPatterns() {
  const list = patternDecisions();
  const total = decisions().length;
  const progress = list.length;

  /* Below the threshold: show a progress card instead of over-reading a pattern
   * from a handful of calls. */
  if (progress < PATTERN_MIN) {
    return pageHead('Pattern report', 'Your own decision history, compared against itself. Patterns emerge from enough calls — not from three.') +
      patternCard('pattern-threshold', 'Not enough decisions yet', 'warn',
        '<p>You have <strong>' + progress + '</strong> recorded decision' + (progress === 1 ? '' : 's') + '. A pattern report needs at least ' + PATTERN_MIN + ' so it does not over-read a habit from a handful of calls.</p>' +
        '<div class="bar" role="img" aria-label="' + progress + ' of ' + PATTERN_MIN + ' decisions recorded"><span style="width:' + Math.round((progress / PATTERN_MIN) * 100) + '%"></span></div>' +
        '<p class="small muted" style="margin-top:.5rem">' + Math.max(0, PATTERN_MIN - progress) + ' more to go. Each recorded call with a revisit trigger counts.</p>' +
        '<div class="row" style="margin-top:.5rem"><a class="btn" href="' + hrefFor('studio') + '">Open Decision Studio</a>' +
        '<a class="btn" href="' + hrefFor('cases') + '">Start from a case</a></div>');
  }

  /* ---- Dimension patterns ---- */
  const dimAvg = dimensionAverages(list);
  const strongest = dimAvg[0];
  const weakest = dimAvg[dimAvg.length - 1];
  const dimRows = dimAvg.map((d) => {
    const kind = d.avg >= 3 ? 'ok' : d.avg >= 2 ? 'warn' : 'danger';
    return '<div class="dim"><div><strong>' + esc(d.label) + '</strong> <span class="muted small">· weight ' + d.weight + '</span></div>' +
      bar(d.avg, 4, kind) + '<span class="small">' + esc(d.avg) + '/4</span></div>';
  }).join('');
  const dimTone = weakest && weakest.avg <= 1 ? 'danger' : weakest && weakest.avg < 2.5 ? 'warn' : 'ok';
  const dimBody = '<p class="small">Your average score per dimension across ' + plural(list.length, 'recorded decision') + '. This reads the structure of your write-ups, not whether each call was right — only outcomes can say that.</p>' +
    dimRows +
    (strongest && weakest && strongest.id !== weakest.id ?
      '<p class="small" style="margin-top:.5rem">Strongest: <strong>' + esc(strongest.label) + '</strong> (' + strongest.avg + '/4). Weakest: <strong>' + esc(weakest.label) + '</strong> (' + weakest.avg + '/4). Read the weakest section of your next call before you record it.</p>' : '');

  /* ---- Calibration gaps ---- */
  const gaps = calibrationGaps(list);
  const gapRows = gaps.length ? gaps.map((g) => {
    const tone = g.gap >= 2 ? 'warn' : g.gap <= -2 ? 'danger' : '';
    return '<tr><th scope="row">' + esc(g.label) + '</th><td>' + (g.gap > 0 ? '+' : '') + esc(g.gap) + '</td><td>' +
      (tone ? pill(tone === 'warn' ? 'overestimates' : 'underestimates', tone) : pill('calibrated', 'ok')) + '</td><td>' + g.count + '</td></tr>';
  }).join('') : '';
  const worstGap = gaps.find((g) => Math.abs(g.gap) >= 2);
  const gapBody = gaps.length ?
    '<div class="table-wrap"><table><thead><tr><th scope="col">Dimension</th><th scope="col">Avg gap</th><th scope="col">Reading</th><th scope="col">Decisions</th></tr></thead><tbody>' + gapRows + '</tbody></table></div>' +
    (worstGap ? '<p class="small" style="margin-top:.5rem">You consistently ' + (worstGap.gap > 0 ? 'overestimate' : 'underestimate') + ' yourself on <strong>' + esc(worstGap.label) + '</strong> (avg gap ' + (worstGap.gap > 0 ? '+' : '') + worstGap.gap + '). A gap of two or more means your self-rating and the structure of what you wrote disagree — either the write-up does not show what you know, or the checklist is missing something.</p>' : '<p class="small muted">Your self-ratings track the estimates within one point everywhere. That is good calibration.</p>')
    : '<p class="muted small">No self-ratings recorded yet. Rate your own write-up before revealing the estimates on your next decision to populate this section.</p>';

  /* ---- Persona distribution ---- */
  const personaCounts = {};
  for (const d of list) personaCounts[d.persona] = (personaCounts[d.persona] || 0) + 1;
  const personaEntries = Object.entries(personaCounts).sort((a, b) => b[1] - a[1]);
  const topPersona = personaEntries[0];
  const personaBars = personaEntries.map(([k, n]) => {
    const pct = Math.round((n / list.length) * 100);
    return '<div class="dim"><div>' + pill(PERSONA_LABELS[k] || k) + '</div>' + bar(n, list.length, '') + '<span class="small">' + esc(n) + ' (' + pct + '%)</span></div>';
  }).join('');
  const personaBody = personaBars +
    (topPersona && topPersona[1] > list.length * 0.6 ?
      '<p class="small" style="margin-top:.5rem">You decide as <strong>' + esc(PERSONA_LABELS[topPersona[0]]) + '</strong> in ' + Math.round((topPersona[1] / list.length) * 100) + '% of your calls. Every decision is read by all three roles — try framing your next one from a different seat.</p>' : '') +
    '<div class="row" style="margin-top:.5rem">' + studioLink(topPersona[0], 'See my ' + (PERSONA_LABELS[topPersona[0]] || '') + ' decisions') + '</div>';

  /* ---- Outcome patterns ---- */
  const oc = outcomeStats(list);
  const outcomeBody =
    '<div class="grid">' +
      '<div><div class="muted small">Decisions with outcomes</div><div style="font-size:1.4rem;font-weight:700">' + oc.decisions + ' / ' + list.length + '</div></div>' +
      '<div><div class="muted small">Outcomes logged</div><div style="font-size:1.4rem;font-weight:700">' + oc.totalOutcomes + '</div></div>' +
      '<div><div class="muted small">Where an assumption broke</div><div style="font-size:1.4rem;font-weight:700">' + oc.brokeAssumption + (oc.totalOutcomes ? ' <span class="muted small">(' + oc.rate + '%)</span>' : '') + '</div></div>' +
    '</div>' +
    (oc.totalOutcomes ?
      '<p class="small" style="margin-top:.5rem">' + (oc.rate >= 50 ? 'More often than not, an assumption you stated turned out to be wrong. That is the most valuable signal here — it tells you which beliefs to stress-test before the next call.' : oc.rate > 0 ? 'Some of your outcomes traced back to a broken assumption. Keep logging them — the pattern sharpens with each one.' : 'Your assumptions have held so far. Keep logging outcomes so this stays honest.') + '</p>'
      : '<p class="muted small">No outcomes logged yet. Outcomes are the most valuable thing you record — without them, this report only reads structure, not whether your calls were right.</p>') +
    '<div class="row" style="margin-top:.5rem"><a class="btn" href="' + hrefFor('log') + '">Open the Outcome Log</a></div>';

  /* ---- Reversibility patterns ---- */
  const rev = reversibilityStats(list);
  const revBody = '<div class="grid">' +
    '<div><div class="muted small">One-way doors</div><div style="font-size:1.4rem;font-weight:700">' + rev.oneWay + '</div></div>' +
    '<div><div class="muted small">Two-way doors</div><div style="font-size:1.4rem;font-weight:700">' + rev.twoWay + '</div></div>' +
    '<div><div class="muted small">Not stated</div><div style="font-size:1.4rem;font-weight:700">' + rev.unstated + '</div></div>' +
    '</div>' +
    (rev.unstated > list.length * 0.3 ? '<p class="small" style="margin-top:.5rem" data-testid="rev-gap">' + rev.unstated + ' of ' + list.length + ' calls do not say whether the door is one-way or two-way. State it on your next call — it changes how much evidence you need before deciding.</p>' : '');

  /* ---- Risk acceptance patterns ---- */
  const accepted = list.filter((d) => d.riskAcceptance && d.riskAcceptance.enabled).length;
  const raBody = '<p class="small">' + accepted + ' of ' + list.length + ' recorded calls accept a risk instead of fixing it (' + Math.round((accepted / list.length) * 100) + '%).' +
    (accepted > list.length * 0.4 ? ' That is a high share. Accepting risk is sometimes right, but a pattern this frequent is worth a second read — are these acceptances, or deferrals dressed up as acceptances?' : '') + '</p>';

  /* ---- Trigger patterns ---- */
  const tr = triggerStats(list);
  const triggerBody = '<div class="grid">' +
    '<div><div class="muted small">Date triggers</div><div style="font-size:1.4rem;font-weight:700">' + tr.date + '</div></div>' +
    '<div><div class="muted small">Metric triggers</div><div style="font-size:1.4rem;font-weight:700">' + tr.metric + '</div></div>' +
    '<div><div class="muted small">Event triggers</div><div style="font-size:1.4rem;font-weight:700">' + tr.event + '</div></div>' +
    '<div><div class="muted small">No trigger set</div><div style="font-size:1.4rem;font-weight:700">' + tr.none + '</div></div>' +
    '</div>' +
    (tr.date > list.length * 0.7 ? '<p class="small" style="margin-top:.5rem">You rely on date triggers. A date reminds you to look again, but a metric trigger fires when the world actually changed — try one on your next call.</p>' : '');

  return pageHead('Pattern report', 'Your own decision history, compared against itself. This mirrors your habits — it does not tell you what to decide.') +
    '<p class="small muted" data-testid="pattern-count">Based on ' + plural(progress, 'recorded decision') + ' of ' + total + ' total.</p>' +
    patternCard('pattern-dimensions', 'Dimension patterns', dimTone, dimBody) +
    patternCard('pattern-calibration', 'Calibration: your ratings vs the estimates', worstGap ? (worstGap.gap > 0 ? 'warn' : 'danger') : 'ok', gapBody) +
    patternCard('pattern-persona', 'Persona distribution', topPersona && topPersona[1] > list.length * 0.6 ? 'warn' : '', personaBody) +
    patternCard('pattern-outcomes', 'Outcome patterns', oc.totalOutcomes ? (oc.rate >= 50 ? 'warn' : 'ok') : '', outcomeBody) +
    patternCard('pattern-reversibility', 'Reversibility patterns', rev.unstated > list.length * 0.3 ? 'warn' : '', revBody) +
    patternCard('pattern-risk', 'Risk acceptance patterns', accepted > list.length * 0.4 ? 'warn' : '', raBody) +
    patternCard('pattern-triggers', 'Revisit trigger patterns', tr.date > list.length * 0.7 ? 'warn' : '', triggerBody) +
    '<p class="small muted">Patterns are read from the structure of your write-ups and your own ratings. Only outcomes can tell you whether a call was good. The more decisions you record, the sharper this gets.</p>';
}

registerFeature({
  id: 'patterns',
  views: { patterns: viewPatterns },
  nav: [{ view: 'patterns', group: 'Command', label: 'Pattern report', order: 3 }],
  actions: {
    /* Drill-down: set the Decision Studio filter and navigate there. */
    patternFilter(ds) {
      S.ws.decisions.filter = S.ws.decisions.filter || {};
      if (ds.persona) S.ws.decisions.filter.persona = ds.persona;
      else S.ws.decisions.filter.persona = '';
      save();
      go('studio');
    },
  },
});
