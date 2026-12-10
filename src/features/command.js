/* Command center: Re-decision Queue, open calls, upcoming triggers, recent outcomes. */
function viewCommand() {
  const queue = redecisionQueue();
  const all = decisions();
  const open = all.filter((d) => d.status === 'open');
  const today = todayISO();
  const upcoming = all.filter((d) => (d.status === 'decided' || d.status === 'revisited') && d.revisitTrigger.type === 'date' && d.revisitTrigger.date > today && daysBetween(today, d.revisitTrigger.date) <= 30)
    .sort((a, b) => a.revisitTrigger.date.localeCompare(b.revisitTrigger.date));
  const recheck = all.filter((d) => d.review && d.review.due > today).sort((a, b) => a.review.due.localeCompare(b.review.due));
  const recent = all.flatMap((d) => d.outcomes.map((o) => ({ d, o }))).sort((a, b) => String(b.o.date).localeCompare(String(a.o.date))).slice(0, 5);
  const core = S.packStatus.core || {};
  const acceptances = all.filter((d) => d.riskAcceptance.enabled && d.riskAcceptance.status === 'active' && d.riskAcceptance.expiry && d.status !== 'open').sort((a, b) => a.riskAcceptance.expiry.localeCompare(b.riskAcceptance.expiry));

  const queueHtml = queue.length ? queue.map(({ d, reasons }) => '<article class="card queue-item" data-testid="queue-item"><h3><a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a></h3>' +
    '<div class="row">' + (d.sample ? pill('Sample', 'warn') : '') + pill(STATUS_LABELS[d.status], STATUS_KIND[d.status]) + pill(PERSONA_LABELS[d.persona]) + '<span class="muted small">Decided ' + esc(fmtDate(d.decidedAt)) + '</span></div>' +
    '<ul>' + reasons.map((r) => '<li>' + esc(r.text) + '</li>').join('') + '</ul>' + queueButtons(d) + '</article>').join('')
    : emptyState(all.some((d) => d.status !== 'open') ? 'Nothing to re-decide today. Your calls are holding.' : 'Record a call with a revisit trigger and it will come back here when the trigger fires.');

  const starters = S.lib.decisions.filter((c) => c.persona === 'strategy').slice(0, 3);
  const welcome = all.length ? sampleGuide() : '<section class="card" data-testid="welcome"><h2>Start here</h2><p>You already make these decisions. CLOUD BOARDROOM is the tool that remembers them, scores them, and asks you to account for them later. It is a decision record that happens to have practice cases, not a quiz.</p>' +
    '<p>Make a call, write down what it rests on, and set the trigger that would make you look again. When the trigger fires, the call comes back here and asks what happened. To see that before you record a call of your own, load the sample: its trigger fires today.</p>' +
    '<div class="row"><button type="button" class="primary" data-action="startGuide" data-case="' + esc((starters[0] || {}).id || '') + '">Take the 10-minute guided run</button><button type="button" data-action="loadSample">See the loop with a sample call</button><button type="button" data-action="newDecision">New decision</button><a class="btn" href="' + hrefFor('cases') + '">Browse ' + S.lib.decisions.length + ' practice cases</a></div>' +
    (starters.length ? '<h3>Strategy cases to start with</h3><ul>' + starters.map((c) => '<li><a href="' + hrefFor('case', { id: c.id }) + '">' + esc(c.title) + '</a></li>').join('') + '</ul>' : '') + '</section>';

  const recorded = all.filter((d) => !d.sample && d.status !== 'open').length;
  const lastSealed = S.device.lastEncryptedBackup;
  const nudge = recorded && vaultAvailable() && (!lastSealed || daysBetween(String(lastSealed).slice(0, 10), today) > 30)
    ? '<div class="verdict warn" data-testid="backup-nudge">' + (lastSealed ? 'Your last encrypted backup is over 30 days old.' : 'You have ' + plural(recorded, 'recorded call') + ' and no encrypted backup.') + ' Everything lives in this browser; clearing it would lose your record. <a href="' + hrefFor('settings') + '">Make an encrypted backup</a></div>' : '';
  return pageHead('Command center', 'What needs a call, what needs a second look, and what your outcomes are teaching you.') + nudge + welcome +
    '<p class="small muted" data-testid="mentorship-line">The Mentorship layer shows you what a 4 looks like, what your own patterns are, and what a skeptical panel would ask. It does not tell you what to decide.</p>' +
    '<p class="small" data-testid="cal-exemplars-prompt">Three cases now have calibration exemplars. <a href="' + hrefFor('cases') + '">Compare your last call</a>.</p>' +
    '<p class="small" data-testid="pattern-report-prompt"><a href="' + hrefFor('patterns') + '">See your own patterns</a> — what your decision history says about how you decide.</p>' +
    '<p class="small" data-testid="rep-prompt"><a href="' + hrefFor('rep') + '">This week\'s rep</a> — one case chosen for you each week. Work it your way.</p>' +
    '<p class="small" data-testid="socratic-prompt"><a href="' + hrefFor('socratic') + '">Socratic ARB panel</a> — four panel roles challenge your decision against the exemplar for the same case.</p>' +
    '<section aria-labelledby="q-h"><h2 id="q-h">Re-decision Queue <span class="pill ' + (queue.length ? 'danger' : '') + '" data-testid="queue-count">' + queue.length + '</span></h2>' + queueHtml + '</section>' +
    '<div class="grid" style="margin-top:1rem">' +
      '<section class="card"><h2>Open decisions awaiting a call</h2>' + (open.length ? '<ul>' + open.map((d) => '<li><a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a></li>').join('') + '</ul>' : '<p class="muted">None open.</p>') + '</section>' +
      '<section class="card"><h2>Triggers in the next 30 days</h2>' + (upcoming.length || recheck.length ? '<ul>' + upcoming.map((d) => '<li>' + esc(d.revisitTrigger.date) + ' · <a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a></li>').join('') +
        recheck.map((d) => '<li>' + esc(d.review.due) + ' · re-check · <a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a></li>').join('') + '</ul>' : '<p class="muted">No date triggers coming up.</p>') + (calendarEvents(all).length ? '<button type="button" data-action="calendarAll">Add all revisit dates to my calendar</button>' : '') + '</section>' +
      '<section class="card" data-testid="acceptances"><h2>Risk acceptances</h2>' + (acceptances.length ? '<ul>' + acceptances.map((d) => { const left = daysBetween(today, d.riskAcceptance.expiry); return '<li><a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a> ' + pill(left < 0 ? 'expired' : left + ' days left', left < 0 ? 'danger' : left <= ACCEPTANCE_WARN_DAYS ? 'warn' : '') + '<div class="small muted">Owner: ' + esc(d.riskAcceptance.owner) + (d.riskAcceptance.renewals.length ? ' · renewed ' + d.riskAcceptance.renewals.length + '×' : '') + '</div></li>'; }).join('') + '</ul>' : '<p class="muted">No active risk acceptances.</p>') + '</section>' +
      '<section class="card"><h2>Recent outcomes</h2>' + (recent.length ? '<ul>' + recent.map(({ d, o }) => '<li><a href="' + hrefFor('decision', { id: d.id }) + '">' + esc(d.title) + '</a><div class="small muted">' + esc(o.whatHappened.slice(0, 120)) + '</div></li>').join('') + '</ul>' : '<p class="muted">No outcomes logged yet. Outcomes are the most valuable thing you record here.</p>') + '<a href="' + hrefFor('log') + '">Open the Outcome Log</a></section>' +
    '</div>' +
    '<p class="small muted" data-testid="core-status">Core pack ' + esc(core.packVersion || '') + ': ' + (core.ok ? 'checksum verified · ' + esc(Object.entries(core.counts || {}).map(([k, v]) => v + ' ' + k).join(', ')) : 'not loaded — ' + esc((core.errors || []).join('; '))) + '. Storage: ' + esc(S.storage === 'indexeddb' ? 'this device (IndexedDB)' : 'memory only, not persisted') + '.</p>';
}

registerFeature({
  id: 'command',
  views: { command: viewCommand },
  nav: [{ view: 'command', group: 'Command', label: 'Command center', order: 1, badge: () => redecisionQueue().length }],
  actions: {
    aiPreviewSend() { const p = S.ui.aiPreview; S.ui.aiPreview = null; if (p) p.resolve(true); flash('Sending to the AI provider…'); render(); },
    aiPreviewCancel() { const p = S.ui.aiPreview; S.ui.aiPreview = null; if (p) p.resolve(false); render(); },
    calendarAll() { downloadCalendar(decisions(), 'cloud-boardroom-revisits-' + todayISO() + '.ics'); },
    calendarOne(ds) { downloadCalendar([getDec(ds.id)], 'cloud-boardroom-revisit-' + todayISO() + '.ics'); },
    skipToMain() { const m = document.getElementById('main'); if (m) m.focus(); },
    toggleTheme() { S.device.theme = S.device.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = S.device.theme; saveDevice(); render(); },
  },
});
