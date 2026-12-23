/* Impact ledger: for promotion and annual-review season, a counted record of the calls you made in a period, built
 * only from your own decision log and platform-value periods. Every number is a count of records you kept;
 * nothing is estimated. NDA-safe by default: decision titles become generic labels, free text is redacted with the
 * Portfolio rules and terms, and a manifest says what was removed. Sample decisions are never counted. */
const LEDGER_MIN_TRADEOFF_WORDS = 8;

function ledgerDefaults() {
  const to = todayISO();
  const d = new Date(); d.setFullYear(d.getFullYear() - 1);
  return { from: d.toISOString().slice(0, 10), to, generic: true };
}
function ledgerOpts() { return Object.assign(ledgerDefaults(), S.ui.ledger || {}); }
const inRange = (iso, o) => { const day = String(iso || '').slice(0, 10); return !!day && day >= o.from && day <= o.to; };

/* What a call contributes. Each figure is a count of something the user recorded. */
function ledgerFacts(d) {
  const ra = d.riskAcceptance || {};
  const closed = (d.history || []).filter((h) => h.type === 'acceptance-closed').pop();
  const closedDay = closed ? String(closed.at).slice(0, 10) : '';
  return {
    tradeoff: words(d.consequences) >= LEDGER_MIN_TRADEOFF_WORDS,
    lenses: missingLenses(d).length === 0,
    accepted: !!ra.enabled,
    retiredEarly: !!ra.enabled && ra.status === 'closed' && !!ra.expiry && !!closedDay && closedDay <= ra.expiry,
    renewals: ra.enabled ? (ra.renewals || []).length : 0,
    lapsed: !!ra.enabled && ra.status === 'active' && !!ra.expiry && ra.expiry < todayISO(),
    brokenAssumptions: (d.assumptions || []).filter((a) => a.status === 'false').length,
    revisited: d.status === 'revisited' || d.status === 'superseded',
    outcomes: (d.outcomes || []).length,
  };
}
function ledgerData(o) {
  const calls = decisions().filter((d) => !d.sample && d.status !== 'open' && inRange(d.decidedAt, o))
    .sort((a, b) => String(a.decidedAt).localeCompare(String(b.decidedAt)));
  const rows = calls.map((d) => ({ d, f: ledgerFacts(d) }));
  const sum = (k) => rows.reduce((s, r) => s + (typeof r.f[k] === 'number' ? r.f[k] : r.f[k] ? 1 : 0), 0);
  const byPersona = {};
  rows.forEach((r) => { byPersona[r.d.persona] = (byPersona[r.d.persona] || 0) + 1; });
  const totals = { calls: rows.length, tradeoffs: sum('tradeoff'), lenses: sum('lenses'), accepted: sum('accepted'), retiredEarly: sum('retiredEarly'), renewals: sum('renewals'), lapsed: sum('lapsed'), brokenAssumptions: sum('brokenAssumptions'), revisited: sum('revisited'), outcomes: sum('outcomes'), withOutcome: rows.filter((r) => r.f.outcomes).length };
  const value = ((S.ws.value && S.ws.value.periods) || []).filter((p) => (inRange(p.start, o) || inRange(p.end, o)) && String((p.narrative || {}).headline || '').trim());
  return { o, rows, totals, byPersona, value };
}
function ledgerLabel(d, i, o) {
  if (!o.generic) return d.title;
  return (PERSONA_LABELS[d.persona] || d.persona) + ' call ' + (i + 1) + ' (' + String(d.decidedAt).slice(0, 7) + ')';
}
const LEDGER_HEADLINES = [
  ['calls', 'architectural call made and recorded', 'architectural calls made and recorded'],
  ['tradeoffs', 'call with the trade-off written down', 'calls with the trade-off written down'],
  ['lenses', 'call weighed through all three lenses: security, finance and operability', 'calls weighed through all three lenses: security, finance and operability'],
  ['accepted', 'risk acceptance taken with an owner and an expiry date', 'risk acceptances taken with an owner and an expiry date'],
  ['retiredEarly', 'risk acceptance closed on or before its expiry date', 'risk acceptances closed on or before their expiry date'],
  ['renewals', 'acceptance renewal, with a fresh written justification', 'acceptance renewals, each with a fresh written justification'],
  ['brokenAssumptions', 'assumption caught as no longer true', 'assumptions caught as no longer true'],
  ['revisited', 'call re-decided or superseded when the evidence changed', 'calls re-decided or superseded when the evidence changed'],
  ['withOutcome', 'call with the outcome logged and the lesson written down', 'calls with the outcome logged and the lesson written down'],
];
const headlineText = (h, n) => (n === 1 ? h[1] : h[2]);

function ledgerMarkdownRaw(L) {
  const t = L.totals;
  const head = ['# Impact ledger', '', '*' + L.o.from + ' to ' + L.o.to + ' · generated ' + todayISO() + ' with CLOUD BOARDROOM*', '',
    'Every figure below counts entries in a personal decision log kept at the time of each call. Nothing is estimated.', '', '## Summary', '',
    ...LEDGER_HEADLINES.filter(([k]) => k === 'calls' || t[k]).map((h) => '- **' + t[h[0]] + '** ' + headlineText(h, t[h[0]])),
    t.lapsed ? '- **' + t.lapsed + '** ' + (t.lapsed === 1 ? 'risk acceptance' : 'risk acceptances') + ' past expiry and still open (listed below, not hidden)' : '',
    '', 'By area: ' + (Object.entries(L.byPersona).map(([p, n]) => (PERSONA_LABELS[p] || p) + ' ' + n).join(', ') || 'none') + '.'];
  const entries = L.rows.map(({ d, f }, i) => {
    const chosen = (d.options.find((x) => x.id === d.chosen) || {}).name || '—';
    const ra = d.riskAcceptance || {};
    const acc = !f.accepted ? '' : f.retiredEarly ? 'Risk accepted, closed before its ' + ra.expiry + ' expiry' : ra.status === 'closed' ? 'Risk accepted, closed after expiry' : f.lapsed ? 'Risk accepted, past its ' + ra.expiry + ' expiry and still open' : 'Risk accepted until ' + ra.expiry + (f.renewals ? ', renewed ' + plural(f.renewals, 'time') : '');
    const last = (d.outcomes || [])[d.outcomes.length - 1];
    return ['### ' + ledgerLabel(d, i, L.o), '', '- Decided: ' + String(d.decidedAt).slice(0, 10) + ' · ' + STATUS_LABELS[d.status],
      '- Call: ' + chosen, f.tradeoff ? '- Trade-off accepted: ' + String(d.consequences).trim().replace(/\s+/g, ' ') : '- Trade-off: not written down',
      acc ? '- ' + acc : '', f.brokenAssumptions ? '- ' + plural(f.brokenAssumptions, 'assumption') + ' found no longer true' : '',
      last ? '- Outcome: ' + last.whatHappened.replace(/\s+/g, ' ') + ' Lesson: ' + last.wouldChange.replace(/\s+/g, ' ') : ''].filter(Boolean).join('\n');
  });
  const value = L.value.map((p) => '- ' + p.label + ': ' + p.narrative.headline.trim());
  return head.filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n') + '\n\n## Calls\n\n' + (entries.join('\n\n') || 'No calls recorded in this period.') +
    (value.length ? '\n\n## Platform value reported in this period\n\n' + value.join('\n') : '') + '\n';
}
function buildLedgerExport(o) {
  const L = ledgerData(o);
  const red = redactObject({ md: ledgerMarkdownRaw(L) }, null, 'ledger');
  const totals = {};
  red.manifest.forEach((m) => { totals[m.rule] = (totals[m.rule] || 0) + m.count; });
  const file = 'impact-ledger-' + o.from + '-to-' + o.to + '.md';
  const manifest = {
    format: 'cloud-boardroom-redaction-manifest', generatedAt: new Date().toISOString(), file,
    titles: o.generic ? 'replaced with generic labels' : 'kept, then redacted',
    rulesApplied: REDACTION_RULES.map((r) => ({ id: r.id, label: r.label })).concat([{ id: 'term', label: 'Your redaction terms (' + redactionTerms().length + ')' }]),
    totals, removed: red.manifest.length,
    note: 'Counts what kind of data was removed. Removed values are never written to this manifest.',
  };
  return { L, md: red.value.md, manifest, file };
}

function viewLedger() {
  const o = ledgerOpts();
  const { L, manifest } = buildLedgerExport(o);
  const t = L.totals;
  const samples = decisions().filter((d) => d.sample).length;
  return pageHead('Impact ledger', 'For promotion and review season: a counted, NDA-safe record of the calls you made in a period, built only from your decision log.') +
    String(html`<section class="card"><div class="grid"><div><label for="lg-from">From</label><input type="date" id="lg-from" data-input="ledgerOpt" data-field="from" value="${o.from}"></div>
      <div><label for="lg-to">To</label><input type="date" id="lg-to" data-input="ledgerOpt" data-field="to" value="${o.to}"></div></div>
      <label class="inline"><input type="checkbox" id="lg-generic" data-input="ledgerOpt" data-field="generic"${o.generic ? raw(' checked') : ''}> Replace decision titles with generic labels, such as "Security call 2 (2026-05)" <span class="hint">recommended for anything that leaves your employer</span></label></section>
    <section class="card" data-testid="ledger-summary"><h2>${o.from} to ${o.to}</h2>
      ${t.calls ? html`<ul>${LEDGER_HEADLINES.filter(([k]) => k === 'calls' || t[k]).map((h) => html`<li><strong>${t[h[0]]}</strong> ${headlineText(h, t[h[0]])}</li>`)}${t.lapsed ? html`<li><strong>${t.lapsed}</strong> ${t.lapsed === 1 ? 'risk acceptance' : 'risk acceptances'} past expiry and still open ${raw(pill('shown in the export', 'warn'))}</li>` : ''}</ul>`
        : raw(emptyState('No calls recorded in this period. The ledger counts decisions you have recorded with "Record the call".'))}
      ${samples ? html`<p class="small muted">${plural(samples, 'sample decision')} not counted.</p>` : ''}
      ${L.value.length ? html`<p class="small">Also included: ${plural(L.value.length, 'platform-value period')} with a headline.</p>` : ''}
      <p class="small muted" data-testid="ledger-redaction">Before export: ${Object.entries(manifest.totals).map(([k, v]) => v + ' ' + k).join(', ') || 'nothing to redact'}. Add names and codenames to redact under Portfolio → Redaction.</p>
      <div class="row"><button type="button" class="primary" data-action="ledgerExport"${t.calls ? '' : raw(' disabled')}><span class="seal" aria-hidden="true">◆</span> Export impact ledger + manifest</button></div></section>
    ${t.calls ? html`<details class="card"><summary>Preview the export</summary><pre class="small" data-testid="ledger-preview" style="white-space:pre-wrap">${buildLedgerExport(o).md}</pre></details>` : ''}`);
}

registerFeature({
  id: 'ledger',
  views: { ledger: viewLedger },
  nav: [{ view: 'ledger', group: 'Prove', label: 'Impact ledger', order: 4 }],
  inputs: {
    ledgerOpt(v, ds) {
      S.ui.ledger = Object.assign(ledgerOpts(), S.ui.ledger || {});
      S.ui.ledger[ds.field] = ds.field === 'generic' ? !!v : v;
      return true;
    },
  },
  actions: {
    async ledgerExport() {
      await settle();
      const o = ledgerOpts();
      if (o.from > o.to) { flash('The start date is after the end date.', 'error'); render(); return; }
      const { md, manifest, file } = buildLedgerExport(o);
      downloadFile(file, md, 'text/markdown');
      setTimeout(() => downloadFile(file.replace(/\.md$/, '-redaction-manifest.json'), JSON.stringify(manifest, null, 2)), 300);
      flash('Exported your impact ledger and its redaction manifest.'); render();
    },
  },
});
