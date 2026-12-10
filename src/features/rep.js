/* Weekly Rep rotation (Mentorship layer, feature 3): picks one case from the
 * library each week as "This week's rep" — a practice case to work on that week.
 * Selection is deterministic from the ISO week number, so the same week always
 * produces the same rep. This makes the rotation testable: mocking the clock
 * to a known week yields a known case, with no randomness or stored state.
 *
 * The rep never tells the user what to decide. It surfaces one case and
 * encourages them to work it in Decision Studio, then compare with the model
 * answer — the same loop as the case library, but with the choice made for them
 * so there is always somewhere to start. */

/* ISO 8601 week number: the first week of the year is the one containing the
 * first Thursday. Returns { year, week } so callers can label and sequence. */
function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;          // Mon=1 .. Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);    // nearest Thursday
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return { year: d.getUTCFullYear(), week };
}

/* Deterministic case index for a given ISO week. The case list order is stable
 * (loaded from the core pack), so week % length cycles through every case. */
function repIndex(week, count) {
  return count ? ((week - 1) % count + count) % count : 0;
}

/* The case chosen as this week's rep, or null when the library is empty. */
function weeklyRep(now) {
  const cases = S.lib.decisions;
  if (!cases.length) return null;
  const { week } = isoWeek(now || new Date());
  return cases[repIndex(week, cases.length)];
}

/* The case chosen for an arbitrary offset (e.g. +1 for next week). */
function repAtOffset(offset, now) {
  const cases = S.lib.decisions;
  if (!cases.length) return null;
  const { week } = isoWeek(now || new Date());
  return cases[repIndex(week + offset, cases.length)];
}

function viewRep() {
  const now = new Date();
  const { year, week } = isoWeek(now);
  const rep = weeklyRep(now);
  const total = S.lib.decisions.length;

  if (!rep) {
    return pageHead('Weekly rep', 'One case each week, chosen for you. The library is still loading.') +
      '<section class="card"><p class="muted">No cases available yet. The core pack loads on boot — if this persists, check Settings & data.</p></section>';
  }

  const next = repAtOffset(1, now);
  const afterNext = repAtOffset(2, now);
  const started = decisions().filter((d) => d.sourceCaseId === rep.id);

  const upcoming = [next, afterNext].filter(Boolean).map((c, i) => {
    const w = repAtOffset(i + 1, now);
    return '<li><span class="muted small">Week ' + (week + i + 1) + ': </span><a href="' + hrefFor('case', { id: w.id }) + '">' + esc(w.title) + '</a></li>';
  }).join('');

  return pageHead('Weekly rep', 'One case each week, chosen for you so there is always somewhere to start. Work it your way, then compare with the model answer. The rotation is the same for everyone on the same week — it is not personalised, and it does not tell you what to decide.') +
    '<section class="card" data-testid="rep-current">' +
    '<div class="row" style="margin-bottom:.5rem">' +
      pill('Week ' + week + ' · ' + year, 'gold') +
      pill(PERSONA_LABELS[rep.persona] || rep.persona) +
      provenance(rep, { pack: true, review: false }) +
    '</div>' +
    '<h2 data-testid="rep-title">' + esc(rep.title) + '</h2>' +
    '<p>' + escMultiline(String(rep.context).slice(0, 300)) + (rep.context.length > 300 ? '…' : '') + '</p>' +
    (rep.hyperscalerContext ? '<div class="row" style="margin-top:.5rem">' + pill(CLOUD_LABELS[rep.hyperscalerContext.primaryCloud] || rep.hyperscalerContext.primaryCloud) + '</div>' : '') +
    '<div class="row" style="margin-top:.75rem">' +
      '<button type="button" class="primary" data-action="startRep" data-case="' + esc(rep.id) + '">Work it in Decision Studio</button>' +
      '<a class="btn" href="' + hrefFor('case', { id: rep.id }) + '">Read the full case</a>' +
    '</div>' +
    (started.length ? '<p class="small muted" style="margin-top:.75rem" data-testid="rep-attempts">You have worked this rep ' + plural(started.length, 'time') + '. <a href="' + hrefFor('decision', { id: started[0].id }) + '">Open your last attempt</a>.</p>' : '') +
    '</section>' +
    '<section class="card" data-testid="rep-upcoming">' +
    '<h2>Coming up</h2>' +
    '<p class="small muted">The rotation cycles through all ' + total + ' cases deterministically. Each ISO week maps to one case, so the same week always picks the same one.</p>' +
    '<ul>' + upcoming + '</ul>' +
    '</section>';
}

registerFeature({
  id: 'rep',
  views: { rep: viewRep },
  nav: [{ view: 'rep', group: 'Decide', label: 'Weekly rep', order: 3 }],
  actions: {
    /* Same as startCase: copy the case into Decision Studio. */
    startRep(ds) {
      const c = libItem('decisions', ds.case);
      if (!c) { flash('Case not found.', 'error'); render(); return; }
      const { d } = decisionFromCase(c);
      decisions().push(d);
      save();
      flash('This week\'s rep is in Decision Studio. Weigh it your way.');
      go('decision', { id: d.id });
    },
  },
});
