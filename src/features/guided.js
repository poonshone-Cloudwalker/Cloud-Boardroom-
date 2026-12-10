/* Guided first-session run. A 10-minute walkthrough on one built-in case: read, decide, defend, get challenged,
 * and leave with a one-page memo. Nothing is sent anywhere; the memo and the saved decision stay on this device. */
const GUIDE_STEPS = ['Read', 'Decide', 'Defend', 'Challenged', 'Memo'];
const NL = String.fromCharCode(10);

function guideProg(step) {
  return '<div class="row" style="gap:.25rem;margin-bottom:1rem">' + GUIDE_STEPS.map(function (n, i) {
    const kind = i === step ? '' : i < step ? 'ok' : '';
    const mark = i === step ? ' \u25CF' : i < step ? ' \u2713' : '';
    return pill(n + mark, kind);
  }).join('') + '</div>';
}

function guideMemo(c, g) {
  const chosenOpt = (c.options.find(function (o) { return o.id === g.chosen; }) || {}).name || '\u2014';
  const assumptions = String(g.assumptions || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
  const probes = (g.probes || []).map(function (o) { return '- [' + (o.objectionType || o.persona || '') + '] ' + (o.prompt || '');
  });
  return [
    '# Decision memo: ' + c.title,
    '',
    'Source case: ' + c.title + ' \u00b7 ' + (PERSONA_LABELS[c.persona] || c.persona),
    'Date: ' + todayISO(),
    '',
    '## Your call',
    chosenOpt,
    '',
    '## Assumptions',
    assumptions.length ? assumptions.map(function (a) { return '- ' + a; }).join(NL) : '- (none)',
    '',
    '## Rationale',
    g.rationale || '(not written)',
    '',
    '## What would change my mind',
    g.changeMind || '(not written)',
    '',
    '## To check with 24 more hours',
    g.check || '(none)',
    '',
    '## What the panel would probe',
    probes.length ? probes.join(NL) : '- (none generated)',
    '',
    '## Revisit',
    'Set for ' + addDays(todayISO(), 30) + ' (30 days). Change it in Decision Studio.',
    ''
  ].join(NL);
}

function viewGuide() {
  const g = S.ui.guide;
  if (!g) {
    const starters = S.lib.decisions.filter(function (c) { return c.persona === 'strategy'; }).slice(0, 3);
    return pageHead('Guided first session', 'A 10-minute walkthrough: decide, defend, get challenged, and leave with a one-page memo.') +
      '<section class="card"><p>You will work one real case end to end. Nothing leaves this device.</p>' +
      '<h2>Pick a case</h2><ul data-testid="guide-picks">' + starters.map(function (c) { return '<li><button type="button" data-action="startGuide" data-case="' + esc(c.id) + '">' + esc(c.title) + '</button></li>'; }).join('') + '</ul>' +
      '<p class="small muted">Prefer to explore first? <a href="' + hrefFor('cases') + '">Browse the case library</a>.</p></section>';
  }
  const c = libItem('decisions', g.caseId);
  if (!c) { S.ui.guide = null; return viewGuide(); }
  if (g.step === 0) {
    return pageHead('Guided first session', c.title) + guideProg(0) +
      '<section class="card"><h2>1. Read the case</h2><p>' + escMultiline(c.context) + '</p>' + caseContextHtml(c) +
      '<h3>Options</h3><ul>' + c.options.map(function (o) { return '<li><strong>' + esc(o.name) + '</strong>' + (o.summary ? ' \u2014 ' + esc(o.summary) : '') + '</li>'; }).join('') + '</ul></section>' +
      '<div class="row"><button type="button" class="primary" data-action="guideNext">I have read it \u2192</button></div>';
  }
  if (g.step === 1) {
    const can = g.chosen && String(g.assumptions || '').trim();
    return pageHead('Guided first session', c.title) + guideProg(1) +
      '<section class="card"><h2>2. Make your call</h2><fieldset style="border:none;padding:0"><legend class="sr-only">Options</legend>' +
      c.options.map(function (o) { return '<label class="inline" style="display:flex"><input type="radio" name="guide-opt" data-input="guideField" data-field="chosen" value="' + esc(o.id) + '"' + (g.chosen === o.id ? ' checked' : '') + '> <span><strong>' + esc(o.name) + '</strong>' + (o.summary ? ' \u2014 ' + esc(o.summary) : '') + '</span></label>'; }).join('') + '</fieldset>' +
      '<label for="guide-assumptions">Assumptions your call rests on <span class="hint">one per line \u2014 required</span></label><textarea id="guide-assumptions" data-input="guideField" data-field="assumptions">' + esc(g.assumptions || '') + '</textarea></section>' +
      '<div class="row"><button type="button" data-action="guidePrev">Back</button> <button type="button" class="primary" id="guide-next" data-action="guideNext"' + (can ? '' : ' disabled') + '>Defend it \u2192</button></div>';
  }
  if (g.step === 2) {
    const can = String(g.check || '').trim();
    return pageHead('Guided first session', c.title) + guideProg(2) +
      '<section class="card"><h2>3. Defend it</h2>' +
      '<label for="guide-rationale">One-paragraph rationale</label><textarea id="guide-rationale" data-input="guideField" data-field="rationale">' + esc(g.rationale || '') + '</textarea>' +
      '<label for="guide-change">What would change your mind?</label><input type="text" id="guide-change" data-input="guideField" data-field="changeMind" value="' + esc(g.changeMind || '') + '">' +
      '<label for="guide-check">One thing you would check with 24 more hours <span class="hint">required \u2014 saved as an open assumption</span></label><input type="text" id="guide-check" data-input="guideField" data-field="check" value="' + esc(g.check || '') + '"></section>' +
      '<div class="row"><button type="button" data-action="guidePrev">Back</button> <button type="button" class="primary" id="guide-next" data-action="guideNext"' + (can ? '' : ' disabled') + '>See the panel\u2019s challenges \u2192</button></div>';
  }
  if (g.step === 3) {
    const probes = g.probes || [];
    return pageHead('Guided first session', c.title) + guideProg(3) +
      '<section class="card"><h2>4. What the panel would probe</h2><p class="muted small">One objection per persona, targeted at the weakest parts of your write-up.</p>' +
      '<div data-testid="probes">' + probes.map(function (o) { return objectionCardHtml(o); }).join('') + '</div></section>' +
      '<div class="row"><button type="button" data-action="guidePrev">Back</button> <button type="button" class="primary" data-action="guideNext">Write my memo \u2192</button></div>';
  }
  if (!g.memo) g.memo = guideMemo(c, g);
  return pageHead('Guided first session', c.title) + guideProg(4) +
    '<section class="card"><h2>5. Your one-page memo</h2><p class="muted small">This is the artifact. Keep it, or copy it out. The structure is what matters, not whether the call was right.</p>' +
    '<pre data-testid="guide-memo" style="white-space:pre-wrap;font-family:var(--font-mono);background:var(--muted);padding:1rem;border-radius:var(--radius)">' + esc(g.memo) + '</pre>' +
    '<div class="row" style="margin-top:.75rem"><button type="button" class="primary" data-action="guideKeep">Keep it in Decision Studio</button><button type="button" data-action="guideCopy">Copy memo</button><button type="button" data-action="guideDownload">Download</button></div>' +
    '<p class="small muted" style="margin-top:.5rem">Keeping it saves the decision with a 30-day revisit and opens it in the studio, where you can set a real trigger and log what actually happens.</p></section>' +
    '<div class="row"><button type="button" data-action="guidePrev">Back</button> <button type="button" data-action="guideRestart">Start over</button></div>';
}

registerFeature({
  id: 'guided',
  views: { guided: viewGuide },
  nav: [{ view: 'guided', group: 'Decide', label: 'Guided run', order: 3 }],
  inputs: {
    guideField(v, ds) {
      S.ui.guide[ds.field] = v;
      const btn = document.getElementById('guide-next');
      if (btn && S.ui.guide.step === 1) btn.disabled = !(S.ui.guide.chosen && String(S.ui.guide.assumptions || '').trim());
      if (btn && S.ui.guide.step === 2) btn.disabled = !String(S.ui.guide.check || '').trim();
      return false;
    },
  },
  actions: {
    startGuide(ds) { S.ui.guide = { caseId: ds.case, step: 0, chosen: '', assumptions: '', rationale: '', changeMind: '', check: '', probes: null, memo: '' }; go('guided'); },
    guideNext() {
      const g = S.ui.guide; if (!g) return;
      const c = libItem('decisions', g.caseId); if (!c) { S.ui.guide = null; render(); return; }
      if (g.step === 1 && !(g.chosen && String(g.assumptions || '').trim())) { flash('Pick an option and state at least one assumption.', 'error'); render(); return; }
      if (g.step === 2 && !String(g.check || '').trim()) { flash('Name one thing you would check with 24 more hours.', 'error'); render(); return; }
      if (g.step === 2) {
        const remap = decisionFromCase(c);
        remap.d.chosen = remap.map[g.chosen];
        remap.d.assumptions = String(g.assumptions || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).map(function (t) { return { id: uid('as'), text: t, status: 'holding' }; });
        remap.d.rationale = g.rationale || '';
        const subject = c.title + ' ' + c.context + ' ' + g.rationale + ' ' + g.assumptions;
        g.probes = selectObjections(subject, dimensionScores(estimateDecision(remap.d), {}));
      }
      g.step = Math.min(4, g.step + 1);
      render();
    },
    guidePrev() { const g = S.ui.guide; if (!g) return; g.step = Math.max(0, g.step - 1); render(); },
    guideRestart() { S.ui.guide = null; render(); },
    guideCopy() { const g = S.ui.guide; if (!g || !g.memo) return; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(g.memo).then(function () { flash('Memo copied.'); }, function () { flash('Copy failed.', 'error'); }); else flash('Clipboard unavailable in this browser.', 'error'); },
    guideDownload() {
      const g = S.ui.guide; if (!g || !g.memo) return;
      const blob = new Blob([g.memo], { type: 'text/markdown' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'decision-memo.md'; document.body.appendChild(a); a.click(); a.remove();
    },
    guideKeep() {
      const g = S.ui.guide; if (!g) return;
      const c = libItem('decisions', g.caseId); if (!c) { S.ui.guide = null; render(); return; }
      const remap = decisionFromCase(c);
      const d = remap.d;
      d.chosen = remap.map[g.chosen];
      const assumptions = String(g.assumptions || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).map(function (t) { return { id: uid('as'), text: t, status: 'holding' }; });
      if (String(g.check || '').trim()) assumptions.push({ id: uid('as'), text: 'To check: ' + g.check.trim(), status: 'unknown' });
      d.assumptions = assumptions;
      d.rationale = g.rationale || '';
      d.revisitTrigger.type = 'date'; d.revisitTrigger.date = addDays(todayISO(), 30);
      d.status = 'decided'; d.decidedAt = new Date().toISOString();
      d.history.push({ at: d.decidedAt, type: 'decided', note: 'Call made in the guided first session.' });
      decisions().push(d); save();
      S.ui.guide = null; flash('Saved to Decision Studio. A 30-day revisit was set.');
      go('decision', { id: d.id });
    },
  },
});