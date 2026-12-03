/* Platform value: quantify platform friction and the value of governance defaults per period, with a
 * structured narrative instead of an uptime-and-deploy-count report. Owns S.ws.value.
 * Honesty rules: a blank metric is "unknown", never zero; every number says whether it was measured,
 * sampled or estimated, and where it came from; a change is shown only when both periods have a
 * measured or sampled value; the export carries an automatic data-quality footnote. */
const VALUE_BASIS = { measured: 'Measured', sampled: 'Sampled', estimate: 'Estimate' };
const FRICTION_METRICS = [
  { id: 'leadTimeFirstDeploy', label: 'New service to first production deploy', unit: 'days', better: 'lower' },
  { id: 'handoffsPerChange', label: 'Tickets or hand-offs per routine change', unit: 'count', better: 'lower' },
  { id: 'accessWaitHours', label: 'Wait for an environment or access', unit: 'hours', better: 'lower' },
  { id: 'goldenPathAdoption', label: 'New services on the golden path', unit: '%', better: 'higher' },
  { id: 'exceptionRequests', label: 'Guardrail exception requests', unit: 'per month', better: 'lower' },
  { id: 'devFriction', label: 'Developer-reported friction (survey: 1 none, 5 severe)', unit: '1–5', better: 'lower' },
];
const GOVERNANCE_METRICS = [
  { id: 'violationsBlocked', label: 'Violations stopped by preventive defaults', unit: 'count', better: 'context' },
  { id: 'autoRemediated', label: 'Misconfigurations fixed automatically', unit: 'count', better: 'context' },
  { id: 'compliantByDefault', label: 'Resources compliant at creation', unit: '%', better: 'higher' },
  { id: 'mttrHighFindings', label: 'Time to remediate high-severity findings', unit: 'days', better: 'lower' },
  { id: 'auditHoursSaved', label: 'Audit evidence hours saved', unit: 'hours', better: 'higher' },
];
const VALUE_NARRATIVE = [
  { id: 'headline', label: 'Headline', hint: 'One sentence an executive will remember.', min: 8 },
  { id: 'easier', label: 'What got easier for engineers', hint: 'Name the friction removed and the metric that shows it.', min: 20 },
  { id: 'harder', label: 'What got harder, or friction we added', hint: 'Every default costs someone something. Say who, and how much.', min: 15 },
  { id: 'prevented', label: 'What the defaults prevented', hint: 'Incidents, findings or rework avoided, and the evidence.', min: 20 },
  { id: 'cost', label: 'What it cost', hint: 'Platform effort, spend, exceptions granted.', min: 12 },
  { id: 'next', label: 'What we will change next', hint: 'One to three commitments, each with an owner.', min: 12 },
  { id: 'limits', label: 'What we are not claiming', hint: 'Limits of the data: unknown baselines, estimates, small samples.', min: 12 },
];
const VALUE_GROUPS = { friction: FRICTION_METRICS, governance: GOVERNANCE_METRICS };

function quarterOf(d) {
  const q = Math.floor(d.getMonth() / 3);
  const start = new Date(d.getFullYear(), q * 3, 1), end = new Date(d.getFullYear(), q * 3 + 3, 0);
  return { label: d.getFullYear() + '-Q' + (q + 1), start: todayISO(start), end: todayISO(end) };
}
function newPeriod() {
  const q = quarterOf(new Date());
  const metrics = {}; for (const g of Object.keys(VALUE_GROUPS)) { metrics[g] = {}; for (const m of VALUE_GROUPS[g]) metrics[g][m.id] = { value: '', basis: '', source: '' }; }
  const narrative = {}; VALUE_NARRATIVE.forEach((n) => { narrative[n.id] = ''; });
  return { id: uid('val'), label: q.label, start: q.start, end: q.end, metrics, narrative, createdAt: new Date().toISOString() };
}
function periods() { return S.ws.value.periods; }
function getPeriod(id) { const p = periods().find((x) => x.id === id); if (!p) throw new Error('Period not found'); return p; }
function previousPeriod(p) { return periods().filter((x) => x.id !== p.id && x.start < p.start).sort((a, b) => b.start.localeCompare(a.start))[0] || null; }

/* A metric's usable number, or null when unknown. Estimates are usable for display but never for change. */
function metricNumber(entry) { if (!entry || String(entry.value).trim() === '') return null; const n = parseFloat(entry.value); return Number.isFinite(n) ? n : null; }
function metricQuality(entry) {
  if (metricNumber(entry) === null) return 'unknown';
  if (!entry.basis) return 'basis-missing';
  if (entry.basis === 'estimate') return 'estimate';
  if (!String(entry.source || '').trim()) return 'source-missing';
  return 'ok';
}
function metricChange(def, cur, prev) {
  const comparable = (e) => metricNumber(e) !== null && (e.basis === 'measured' || e.basis === 'sampled');
  if (!prev) return { text: 'first period', kind: '' };
  if (!comparable(cur) || !comparable(prev)) return { text: 'no comparable baseline', kind: '' };
  const a = metricNumber(prev), b = metricNumber(cur), d = Math.round((b - a) * 100) / 100;
  if (d === 0) return { text: 'no change', kind: '' };
  const good = def.better === 'context' ? null : (def.better === 'lower' ? d < 0 : d > 0);
  return { text: (d > 0 ? '+' : '') + d + ' ' + def.unit + ' vs ' + prev.label, kind: good === null ? '' : good ? 'ok' : 'danger', good };
}

/* Facts from the user's own CLOUD BOARDROOM record inside the period window. */
function recordFacts(p) {
  const inP = (iso) => iso && String(iso).slice(0, 10) >= p.start && String(iso).slice(0, 10) <= p.end;
  const ds = decisions();
  const acc = ds.filter((d) => d.riskAcceptance.enabled && d.status !== 'open');
  return [
    ['Calls recorded', ds.filter((d) => inP(d.decidedAt)).length],
    ['Outcomes logged', ds.reduce((s, d) => s + d.outcomes.filter((o) => inP(o.date)).length, 0)],
    ['Calls re-decided', ds.reduce((s, d) => s + d.history.filter((h) => h.type === 'snapshot' && inP(h.at)).length, 0)],
    ['Risk acceptances active at period end', acc.filter((d) => d.riskAcceptance.status === 'active' && d.riskAcceptance.expiry >= p.end).length],
    ['Risk acceptances expired and not renewed', acc.filter((d) => d.riskAcceptance.status === 'active' && d.riskAcceptance.expiry < p.end).length],
    ['Risk acceptances renewed in period', acc.reduce((s, d) => s + d.riskAcceptance.renewals.filter((r) => inP(r.at)).length, 0)],
    ['Guardrails designed (all time)', S.ws.controls.designs.length],
  ];
}

/* Narrative and data-quality checks. Returns [{ kind, text }]. */
function valueChecks(p) {
  const out = [];
  const all = Object.keys(VALUE_GROUPS).flatMap((g) => VALUE_GROUPS[g].map((m) => ({ g, m, e: p.metrics[g][m.id] })));
  const q = (k) => all.filter((x) => metricQuality(x.e) === k);
  const known = all.length - q('unknown').length;
  if (!known) out.push({ kind: 'danger', text: 'No friction or governance metric is known yet. A value report needs at least one measured number.' });
  if (q('basis-missing').length) out.push({ kind: 'danger', text: 'Say whether these were measured, sampled or estimated: ' + q('basis-missing').map((x) => x.m.label).join('; ') + '.' });
  if (q('source-missing').length) out.push({ kind: 'warn', text: 'Name the source for: ' + q('source-missing').map((x) => x.m.label).join('; ') + '.' });
  if (q('estimate').length) out.push({ kind: 'warn', text: plural(q('estimate').length, 'metric') + ' are estimates; they are labelled as such and never used to compute change.' });
  for (const n of VALUE_NARRATIVE) if (words(p.narrative[n.id]) < n.min) out.push({ kind: n.id === 'harder' || n.id === 'limits' ? 'danger' : 'warn', text: '"' + n.label + '" is ' + (words(p.narrative[n.id]) ? 'thin' : 'empty') + (n.id === 'harder' ? ': a report that admits no friction will not be trusted.' : n.id === 'limits' ? ': say what the data cannot show.' : '.') });
  const story = VALUE_NARRATIVE.map((n) => p.narrative[n.id]).join(' ');
  if (/\b(uptime|availability|nines|deploy(ment)?s? (per|count|frequency)|number of deploys)\b/i.test(story) && known < 2)
    out.push({ kind: 'warn', text: 'This reads as an uptime and deploy-count report. Lead with friction removed and what the defaults prevented.' });
  const worse = all.map((x) => ({ x, c: metricChange(x.m, x.e, previousPeriod(p) && previousPeriod(p).metrics[x.g][x.m.id] && Object.assign({ label: previousPeriod(p).label }, previousPeriod(p).metrics[x.g][x.m.id])) })).filter((y) => y.c.good === false);
  if (worse.length && words(p.narrative.harder) < 15) out.push({ kind: 'danger', text: 'Got worse but not explained in "What got harder": ' + worse.map((y) => y.x.m.label).join('; ') + '.' });
  if (!out.length) out.push({ kind: 'ok', text: 'Complete: every section is written, metrics carry a basis and source, and the limits are stated.' });
  return out;
}

function metricTable(p, g) {
  const prev = previousPeriod(p);
  return '<div class="table-wrap"><table data-testid="metrics-' + g + '"><thead><tr><th>Metric</th><th>Value</th><th>Basis</th><th>Source</th><th>Change</th></tr></thead><tbody>' +
    VALUE_GROUPS[g].map((m) => {
      const e = p.metrics[g][m.id];
      const pe = prev ? Object.assign({ label: prev.label }, prev.metrics[g][m.id]) : null;
      const c = metricChange(m, e, pe);
      const qa = metricQuality(e);
      const base = ' data-id="' + esc(p.id) + '" data-group="' + g + '" data-metric="' + m.id + '"';
      return '<tr><td>' + esc(m.label) + '<div class="small muted">' + esc(m.unit) + ' · ' + (m.better === 'context' ? 'read in context' : m.better + ' is better') + '</div></td>' +
        '<td><input type="number" step="any" id="vm-' + g + '-' + m.id + '" aria-label="' + esc(m.label) + '" placeholder="unknown"' + base + ' data-input="valueMetric" data-field="value" value="' + esc(e.value) + '" style="width:110px"></td>' +
        '<td><select id="vb-' + g + '-' + m.id + '" aria-label="' + esc('Basis for ' + m.label) + '"' + base + ' data-input="valueMetric" data-field="basis" style="min-width:135px"><option value="">—</option>' + Object.entries(VALUE_BASIS).map(([k, v]) => '<option value="' + k + '"' + (e.basis === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></td>' +
        '<td><input type="text" id="vs-' + g + '-' + m.id + '" aria-label="' + esc('Source for ' + m.label) + '" placeholder="e.g. pipeline analytics"' + base + ' data-input="valueMetric" data-field="source" value="' + esc(e.source) + '"></td>' +
        '<td data-testid="change-' + m.id + '">' + (qa === 'unknown' ? pill('unknown') : qa === 'estimate' ? pill('estimate', 'warn') + ' ' : '') + (qa === 'unknown' ? '' : (c.kind ? pill(c.text, c.kind) : '<span class="small muted">' + esc(c.text) + '</span>')) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

function viewValue() {
  const list = periods().slice().sort((a, b) => b.start.localeCompare(a.start));
  return pageHead('Platform value', 'Show what the platform and its guardrails are worth: friction removed, problems prevented, what it cost — not uptime and deploy counts.') +
    '<div class="row" style="margin-bottom:1rem"><button type="button" class="primary" data-action="valueNew">New period</button></div>' +
    (list.length ? '<div class="grid">' + list.map((p) => {
      const known = Object.keys(VALUE_GROUPS).reduce((s, g) => s + VALUE_GROUPS[g].filter((m) => metricQuality(p.metrics[g][m.id]) !== 'unknown').length, 0);
      const total = FRICTION_METRICS.length + GOVERNANCE_METRICS.length;
      return '<article class="card" data-testid="value-card"><h3><a href="' + hrefFor('valuePeriod', { id: p.id }) + '">' + esc(p.label) + '</a></h3><p class="small muted">' + esc(p.start + ' to ' + p.end) + '</p><p class="small">' + known + ' of ' + total + ' metrics known' + (p.narrative.headline ? ' · ' + esc(p.narrative.headline.slice(0, 90)) : '') + '</p></article>';
    }).join('') + '</div>' : emptyState('No periods yet. Start one per quarter; the second period shows what changed.'));
}

function viewValuePeriod(params) {
  const p = periods().find((x) => x.id === params.id);
  if (!p) return pageHead('Period not found') + '<p><a href="' + hrefFor('value') + '">Back</a></p>';
  const id = esc(p.id);
  const checks = valueChecks(p);
  return '<p><a href="' + hrefFor('value') + '">← Platform value</a></p>' + pageHead('Platform value: ' + p.label) +
    '<section class="card"><h2>1. Period</h2><div class="grid">' +
      '<div><label for="vp-label">Label</label><input type="text" id="vp-label" data-input="valuePeriodField" data-id="' + id + '" data-field="label" value="' + esc(p.label) + '"></div>' +
      '<div><label for="vp-start">Start</label><input type="date" id="vp-start" data-input="valuePeriodField" data-id="' + id + '" data-field="start" value="' + esc(p.start) + '"></div>' +
      '<div><label for="vp-end">End</label><input type="date" id="vp-end" data-input="valuePeriodField" data-id="' + id + '" data-field="end" value="' + esc(p.end) + '"></div></div>' +
      '<p class="small muted">Leave a metric blank if you do not know it. Blank shows as unknown, never as zero. Change is shown only when both periods have a measured or sampled value.</p></section>' +
    '<section class="card"><h2>2. Platform friction</h2>' + metricTable(p, 'friction') + '</section>' +
    '<section class="card"><h2>3. Value of governance defaults</h2>' + metricTable(p, 'governance') + '</section>' +
    '<section class="card"><h2>4. From your CLOUD BOARDROOM record</h2><p class="small muted">Counted from your decisions, risk acceptances and guardrail designs in this period. Read-only.</p><dl class="kv" data-testid="record-facts">' +
      recordFacts(p).map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl></section>' +
    '<section class="card"><h2>5. Structured narrative</h2>' + VALUE_NARRATIVE.map((n) =>
      '<label for="vn-' + n.id + '">' + esc(n.label) + ' <span class="hint">' + esc(n.hint) + '</span></label><textarea id="vn-' + n.id + '" data-input="valueNarr" data-id="' + id + '" data-field="' + n.id + '"' + (n.id === 'headline' ? ' style="min-height:60px"' : '') + '>' + esc(p.narrative[n.id]) + '</textarea>').join('') + '</section>' +
    '<section class="card"><h2>6. Narrative check</h2><div data-testid="value-checks">' + checks.map((c) => '<div class="verdict ' + esc(c.kind) + '">' + esc(c.text) + '</div>').join('') + '</div>' +
      '<div class="row" style="margin-top:.5rem"><button type="button" data-action="valueRecheck">Re-check</button><button type="button" class="primary" data-action="valueExport" data-id="' + id + '">Export one-pager (redacted)</button>' +
      '<button type="button" data-action="addToPortfolio" data-kind="value" data-ref="' + id + '">Add to Portfolio</button></div></section>' +
    '<div class="row">' + (S.ui.confirmValueDelete === p.id ? '<button type="button" class="danger" data-action="valueDelete" data-id="' + id + '">Confirm: delete this period</button><button type="button" data-action="valueCancelDelete">Cancel</button>' : '<button type="button" class="danger" data-action="valueAskDelete" data-id="' + id + '">Delete period</button>') + '</div>';
}

/* One-pager text (Markdown), used by export and by the Portfolio. */
function valueMarkdown(p) {
  const prev = previousPeriod(p);
  const row = (g, m) => {
    const e = p.metrics[g][m.id], qa = metricQuality(e);
    const c = metricChange(m, e, prev ? Object.assign({ label: prev.label }, prev.metrics[g][m.id]) : null);
    return '| ' + m.label + ' | ' + (qa === 'unknown' ? 'unknown' : e.value + ' ' + m.unit + (e.basis === 'estimate' ? ' (estimate)' : '')) + ' | ' + (qa === 'unknown' ? '—' : c.text) + ' | ' + (e.source || '—') + ' |';
  };
  const table = (g) => '| Metric | Value | Change | Source |\n|---|---|---|---|\n' + VALUE_GROUPS[g].map((m) => row(g, m)).join('\n');
  const all = Object.keys(VALUE_GROUPS).flatMap((g) => VALUE_GROUPS[g].map((m) => ({ m, q: metricQuality(p.metrics[g][m.id]) })));
  const unknown = all.filter((x) => x.q === 'unknown').map((x) => x.m.label), est = all.filter((x) => x.q === 'estimate').map((x) => x.m.label);
  return '# Platform value — ' + p.label + '\n\n' + (p.narrative.headline || '') + '\n\n' +
    VALUE_NARRATIVE.filter((n) => n.id !== 'headline').map((n) => '## ' + n.label + '\n\n' + (p.narrative[n.id] || '—')).join('\n\n') +
    '\n\n## Platform friction\n\n' + table('friction') + '\n\n## Value of governance defaults\n\n' + table('governance') +
    '\n\n## Data quality\n\n- Period: ' + p.start + ' to ' + p.end + '.\n- Unknown (not measured, not estimated): ' + (unknown.join('; ') || 'none') + '.\n- Estimates (labelled, excluded from change): ' + (est.join('; ') || 'none') +
    '.\n- Change is shown only where both periods have a measured or sampled value.\n\nGenerated by CLOUD BOARDROOM.\n';
}

registerFeature({
  id: 'value',
  wsKey: 'value',
  defaults: () => ({ periods: [] }),
  views: { value: viewValue, valuePeriod: viewValuePeriod },
  nav: [{ view: 'value', group: 'Prove', label: 'Platform value', order: 2, also: ['valuePeriod'] }],
  inputs: {
    valuePeriodField(v, ds) { const p = getPeriod(ds.id); p[ds.field] = v; save(); return ds.field !== 'label'; },
    valueMetric(v, ds) { const p = getPeriod(ds.id); p.metrics[ds.group][ds.metric][ds.field] = v; save(); return ds.field === 'basis' || ds.field === 'value'; },
    valueNarr(v, ds) { const p = getPeriod(ds.id); p.narrative[ds.field] = v; save(); return false; },
  },
  actions: {
    valueNew() { const p = newPeriod(); const prev = periods().filter((x) => x.label === p.label); if (prev.length) p.label += ' (' + (prev.length + 1) + ')'; periods().push(p); save(); go('valuePeriod', { id: p.id }); },
    valueRecheck() { render(); announce('Checked.'); },
    async valueExport(ds) {
      await settle();
      const p = getPeriod(ds.id);
      const red = redactText(valueMarkdown(p));
      downloadFile('platform-value-' + p.label.replace(/[^\w-]+/g, '-') + '.md', red.text, 'text/markdown');
      const n = Object.values(red.hits).reduce((s, x) => s + x, 0);
      flash('Exported the one-pager' + (n ? ' with ' + n + ' redaction(s).' : '.')); render();
    },
    valueAskDelete(ds) { S.ui.confirmValueDelete = ds.id; render(); },
    valueCancelDelete() { S.ui.confirmValueDelete = null; render(); },
    valueDelete(ds) { S.ws.value.periods = periods().filter((p) => p.id !== ds.id); S.ui.confirmValueDelete = null; save(); go('value'); },
  },
});
