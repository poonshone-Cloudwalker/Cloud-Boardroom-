/* Peer benchmarks (see core/benchmark.js for the privacy model). The app ships no peer data: numbers appear only
 * from a benchmark pack the user imports. Sharing is off until the user turns it on, and what is shared is a file
 * the user exports and sends on themselves, after seeing exactly what is in it. Owns S.ws.benchmarks. */

function benchState() { return S.ws.benchmarks; }
function benchContributorId() {
  const b = benchState();
  if (!/^[0-9a-f]{16}$/.test(b.contributorId || '')) {
    const a = new Uint8Array(8); crypto.getRandomValues(a);
    b.contributorId = Array.from(a, (x) => x.toString(16).padStart(2, '0')).join(''); save();
  }
  return b.contributorId;
}
/* Your latest recorded call on each library case, as benchmark numbers. No text leaves this function. */
function benchMyEntries() {
  const latest = {};
  for (const d of decisions()) {
    if (d.sample || !d.sourceCaseId || d.status === 'open') continue;
    if (!latest[d.sourceCaseId] || String(latest[d.sourceCaseId].decidedAt) < String(d.decidedAt)) latest[d.sourceCaseId] = d;
  }
  const out = [];
  for (const d of Object.values(latest)) {
    const c = libItem('decisions', d.sourceCaseId); if (!c) continue;
    const chosen = boardroomOptsFor(d).chosen; if (!chosen) continue;
    const dims = {};
    dimensionScores(estimateDecision(d), d.rubric.overrides).forEach((x) => { dims[x.id] = Math.max(0, Math.min(4, Math.round(num(x.score)))); });
    const ov = d.rubric.overrides || {};
    out.push({ caseId: c.id, caseHash: benchCaseHash(c, reviewHash), chosen, dims, selfRated: RUBRIC.every((r) => ov[r.id] !== undefined && ov[r.id] !== ''),
      assumptions: d.assumptions.length, assumptionsBroken: d.assumptions.filter((a) => a.status === 'false').length, timed: !!d.timed });
  }
  return out.sort((a, b) => a.caseId.localeCompare(b.caseId));
}
function benchContribution() {
  const b = benchState();
  const o = { format: 'cloud-boardroom-benchmark-contribution', version: 1, contributorId: benchContributorId(), period: quarterOf(new Date()).label, appVersion: APP.version, entries: benchMyEntries() };
  if (b.role) o.role = b.role;
  return o;
}
/* The newest imported pack that has this case. */
function benchFor(caseId) {
  const packs = (benchState().packs || []).filter((p) => p.cases && p.cases[caseId]).sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  return packs.length ? { pack: packs[0], x: packs[0].cases[caseId] } : null;
}
const pct = (n, of) => (of ? Math.round((100 * n) / of) : 0);

/* Shown on a case page once you have made your own call on it. */
function benchCasePanel(c, mine) {
  const hit = benchFor(c.id);
  if (!hit) return '';
  const decided = mine.filter((d) => d.status !== 'open' && !d.sample).sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt)))[0];
  if (!decided) return String(html`<section class="card" data-testid="bench-panel"><h2>Peers</h2><p class="muted">${hit.x.n} peers have made this call. Their results open after you make yours, so they test your judgment instead of steering it.</p></section>`);
  const { pack, x } = hit;
  const my = boardroomOptsFor(decided).chosen;
  const b = brObj(c.boardroom) || {};
  const optName = (id) => ((c.options || []).find((o) => o.id === id) || {}).name || id;
  const asmText = (id) => ((brArr(b.assumptions).find((a) => a && a.id === id) || {}).statement) || id;
  const stale = x.caseHash !== benchCaseHash(c, reviewHash);
  const myBreaks = benchBreaks(c, my);
  const myDims = dimensionScores(estimateDecision(decided), decided.rubric.overrides);
  const rows = Object.entries(x.choices).sort((a, b2) => b2[1] - a[1]);
  return String(html`<section class="card" data-testid="bench-panel"><h2>Peers: ${x.n} people made this call</h2>
    <p class="small muted">From the benchmark pack "${pack.title}" (${pack.publishedAt}). Contributors opted in and shared only numbers; no case with fewer than ${Math.max(BENCH_MIN_COHORT, pack.minCohort || 0)} people is published.</p>
    ${stale ? raw(pill('Built on an earlier version of this case', 'warn')) : ''}
    <h3>What they chose</h3><table class="small" data-testid="bench-choices"><tbody>${rows.map(([o, n]) => html`<tr><td>${optName(o)} ${o === my ? raw(pill('your call', 'gold')) : ''} ${b.modelAnswer === o ? raw(pill('model answer')) : ''}${raw(bar(n, x.n, o === my ? 'ok' : ''))}</td><td>${pct(n, x.n)}%</td></tr>`)}${x.other ? html`<tr><td class="muted">Other choices (fewer than ${BENCH_MIN_BUCKET} people each)</td><td>${pct(x.other, x.n)}%</td></tr>` : ''}</tbody></table>
    ${x.choices[my] === undefined ? html`<p class="small">Your call is rare in this group${x.other ? ': it is among the "other" choices' : ''}.</p>` : ''}
    <h3>Where their assumptions broke</h3>
    <p class="small" data-testid="bench-hit">An inject from the room hit the call of <strong>${pct(x.hitByInject, x.n)}%</strong> of peers. ${myBreaks.hit ? 'It hit yours too.' : 'It did not hit yours.'} ${x.ownAssumptionsBroken ? html`${pct(x.ownAssumptionsBroken, x.n)}% later marked one of their own assumptions no longer true.` : ''}</p>
    ${Object.keys(x.assumptionsBroken || {}).length ? html`<ul class="small" data-testid="bench-asm">${Object.entries(x.assumptionsBroken).sort((a, b2) => b2[1] - a[1]).map(([a, n]) => html`<li>Broke for <strong>${pct(n, x.n)}%</strong>: ${asmText(a)} ${myBreaks.asm.includes(a) ? raw(pill('broke for you too', 'warn')) : ''}</li>`)}</ul>` : ''}
    ${Object.keys(x.dims || {}).length ? html`<h3>How the reasoning scored</h3><table class="small" data-testid="bench-dims"><thead><tr><th scope="col">Dimension</th><th scope="col">You</th><th scope="col">Peer median (middle half)</th></tr></thead><tbody>${myDims.filter((d) => x.dims[d.id]).map((d) => { const q = x.dims[d.id]; return html`<tr><td>${d.label}</td><td>${Math.round(d.score)}</td><td>${q.median} (${q.p25}–${q.p75})</td></tr>`; })}</tbody></table>
      <p class="small muted">${pct(x.selfRated || 0, x.n)}% of peers rated themselves on every dimension; the rest are heuristic estimates, like yours where you have not rated.</p>` : ''}</section>`);
}

function viewBenchmarks() {
  const b = benchState();
  const packs = b.packs || [];
  const preview = b.optIn ? benchContribution() : null;
  const myCases = benchMyEntries();
  const compared = myCases.map((e) => ({ e, h: benchFor(e.caseId) })).filter((x) => x.h);
  return pageHead('Peer benchmarks', 'See how other senior architects made the same calls, and where their assumptions broke. The app ships no peer data and has no server: numbers come only from a benchmark pack you import, and sharing your own is opt-in.') +
    String(html`<section class="card" data-testid="bench-packs"><h2>Benchmark packs</h2>
      ${packs.length ? html`<ul>${packs.map((p) => html`<li><strong>${p.title}</strong> <span class="small muted">${p.publishedAt} · ${plural(p.contributors || 0, 'contributor')} · ${plural(Object.keys(p.cases).length, 'case')}</span> <button type="button" class="link" data-action="benchRemove" data-id="${p.benchmarkId}">Remove</button></li>`)}</ul>` : html`<p class="muted" data-testid="bench-none">No benchmark loaded. Import a pack from whoever runs a benchmark round for your community.</p>`}
      <label class="btn" for="bench-file">Import a benchmark pack…</label><input type="file" id="bench-file" accept="application/json,.json" data-input="benchFile" class="sr-only">
      ${S.ui.benchWarnings && S.ui.benchWarnings.length ? html`<details class="small"><summary>${plural(S.ui.benchWarnings.length, 'case')} skipped on import</summary><ul>${S.ui.benchWarnings.map((w) => html`<li>${w}</li>`)}</ul></details>` : ''}</section>
    ${compared.length ? html`<section class="card"><h2>Your calls against your peers</h2><table class="small" data-testid="bench-table"><thead><tr><th scope="col">Case</th><th scope="col">Peers</th><th scope="col">Chose as you did</th><th scope="col">Hit by an inject</th></tr></thead><tbody>${compared.map(({ e, h }) => { const c = libItem('decisions', e.caseId); return html`<tr><td><a href="${hrefFor('case', { id: e.caseId })}">${c ? c.title : e.caseId}</a></td><td>${h.x.n}</td><td>${h.x.choices[e.chosen] !== undefined ? pct(h.x.choices[e.chosen], h.x.n) + '%' : 'rare'}</td><td>${pct(h.x.hitByInject, h.x.n)}%</td></tr>`; })}</tbody></table></section>` : ''}
    <section class="card" data-testid="bench-share"><h2>Share your numbers (optional)</h2>
      <p class="small">Off by default. When on, you can export a contribution file and send it to whoever runs a benchmark round. It holds only numbers: for each library case you decided, the option you chose, your ten reasoning scores (0–4), how many assumptions you stated and how many broke. It has no text, no names, no company details, no decisions of your own outside the library, and no date finer than the quarter. A random id, kept on this device, lets a later file replace an earlier one.</p>
      <label class="inline"><input type="checkbox" id="bench-optin" data-input="benchOpt" data-field="optIn"${b.optIn ? raw(' checked') : ''}> I want to share my case numbers</label>
      ${b.optIn ? html`<label for="bench-role">Your role <span class="hint">optional; published only as a count when at least ${BENCH_MIN_BUCKET} people share it</span></label><select id="bench-role" data-input="benchOpt" data-field="role"><option value="">Prefer not to say</option>${Object.entries(BENCH_ROLES).map(([k, v]) => html`<option value="${k}"${b.role === k ? raw(' selected') : ''}>${v}</option>`)}</select>
        <p class="small">${preview.entries.length ? plural(preview.entries.length, 'case') + ' ready to share.' : 'No library cases decided yet. Work a case in Decision Studio and record the call.'}</p>
        <details><summary>Exactly what the file contains</summary><pre class="small" data-testid="bench-preview" style="white-space:pre-wrap">${JSON.stringify(preview, null, 2)}</pre></details>
        <div class="row"><button type="button" class="primary" data-action="benchExport"${preview.entries.length ? '' : raw(' disabled')}>Export my contribution</button><button type="button" data-action="benchNewId">Start a new anonymous id</button></div>` : ''}</section>`);
}

registerFeature({
  id: 'benchmarks',
  wsKey: 'benchmarks',
  defaults: () => ({ optIn: false, role: '', contributorId: '', packs: [] }),
  views: { benchmarks: viewBenchmarks },
  nav: [{ view: 'benchmarks', group: 'Prove', label: 'Peer benchmarks', order: 5 }],
  inputs: {
    benchOpt(v, ds) { benchState()[ds.field] = ds.field === 'optIn' ? !!v : v; save(); return true; },
    benchFile(v, ds, el) {
      const f = el.files && el.files[0]; el.value = '';
      if (!f) return false;
      readFileText(f).then((t) => {
        let p; try { p = JSON.parse(t); } catch (e) { throw new Error('That file is not JSON.'); }
        const r = benchValidatePack(p, canonical, sha256);
        if (!r.ok) throw new Error('Benchmark not imported: ' + r.errors.join('; ') + '.');
        const keep = Object.assign({}, p, { cases: r.cases });
        const b = benchState();
        b.packs = (b.packs || []).filter((x) => x.benchmarkId !== p.benchmarkId).concat([keep]);
        S.ui.benchWarnings = r.warnings; save();
        flash('Imported "' + p.title + '": ' + plural(Object.keys(r.cases).length, 'case') + ' with peer results. Checksum verified.'); render();
      }).catch((e) => { flash(e.message, 'error'); render(); });
      return false;
    },
  },
  actions: {
    async benchExport() {
      await settle();
      if (!benchState().optIn) return;
      const c = benchContribution();
      downloadFile('cloud-boardroom-benchmark-contribution-' + c.period + '.json', JSON.stringify(c, null, 2));
      flash('Exported ' + plural(c.entries.length, 'case') + '. Send the file to whoever runs the benchmark round.'); render();
    },
    benchNewId() { benchState().contributorId = ''; benchContributorId(); flash('New anonymous id. Files you export from now on cannot be linked to earlier ones.'); render(); },
    benchRemove(ds) { const b = benchState(); b.packs = (b.packs || []).filter((x) => x.benchmarkId !== ds.id); save(); flash('Benchmark removed.'); render(); },
  },
});
