/* Guardrail Designer and control map for one framework pair: NIST CSF 2.0 + CIS Controls v8.1.
 * Mappings ship as candidates with verified:false; coverage and evidence are yours and start empty.
 * Owns S.ws.controls. */
const COVERAGE = [['', 'Unknown'], ['none', 'None'], ['partial', 'Partial'], ['full', 'Full']];
const GUARD_TYPES = { preventive: 'Preventive', detective: 'Detective', reactive: 'Reactive' };

function rowState(id) { const r = S.ws.controls.rows; if (!r[id]) r[id] = { coverage: '', evidence: '', owner: '', verified: false, lastVerified: '' }; return r[id]; }

function viewControlMap() {
  const all = S.lib.controlMappings;
  const st = S.ws.controls.rows;
  const f = S.ui.controlsFilter || {};
  const rows = all.filter((r) => !f.verified || (st[r.id] || {}).verified || r.verified);
  const known = rows.filter((r) => (st[r.id] || {}).coverage).length;
  return '<p class="muted">Rows are NIST CSF 2.0 categories with candidate CIS Controls v8.1 links. Candidates are unverified until you confirm them against the official mapping; coverage and evidence start empty and stay empty until you know.</p>' +
    '<label class="filter-toggle"><input type="checkbox" data-input="controlsFilter" data-field="verified"' + (f.verified ? ' checked' : '') + '> Verified only</label>' +
    '<p class="small" data-testid="map-summary">' + known + ' of ' + rows.length + ' shown categories have a known coverage level. ' + (rows.length - known) + ' unknown.</p>' +
    '<div class="table-wrap card"><table data-testid="control-map"><thead><tr><th>CSF 2.0 category</th><th>Candidate CIS v8.1 controls</th><th>Mapping</th><th>Your coverage</th><th>Evidence / owner</th></tr></thead><tbody>' +
    rows.map((r) => {
      const s = st[r.id] || {};
      const verified = s.verified || r.verified;
      return '<tr><td><strong>' + esc(r.csfCategory) + '</strong> ' + esc(r.csfName) + '<div class="small muted">' + esc(r.csfFunction) + '</div></td>' +
        '<td>' + (r.cisControls || []).map((c) => esc('CIS ' + c.id + ' ' + c.name)).join('<br>') + '</td>' +
        '<td>' + provenance(r, { verified: false, sources: false }) + '<div style="margin:.25rem 0">' + (verified ? pill('verified ' + (s.lastVerified || r.lastVerified || ''), 'ok') : pill('needs verification', 'warn')) + '</div>' +
          '<label class="inline small"><input type="checkbox" data-input="ctlField" data-id="' + esc(r.id) + '" data-field="verified"' + (s.verified ? ' checked' : '') + '> I verified this</label>' +
          ((r.sources || []).length ? '<div class="small">' + r.sources.map((u) => String(html`<a href="${safeUrl(u)}" rel="noopener noreferrer" target="_blank">source</a>`)).join(' · ') + '</div>' : '') + '</td>' +
        '<td><select aria-label="' + esc('Coverage for ' + r.csfCategory) + '" id="cov-' + esc(r.id) + '" data-input="ctlField" data-id="' + esc(r.id) + '" data-field="coverage">' + COVERAGE.map(([k, v]) => '<option value="' + k + '"' + ((s.coverage || '') === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></td>' +
        '<td><input type="text" aria-label="' + esc('Evidence for ' + r.csfCategory) + '" id="ev-' + esc(r.id) + '" placeholder="Evidence link or note" data-input="ctlField" data-id="' + esc(r.id) + '" data-field="evidence" value="' + esc(s.evidence || '') + '">' +
          '<input type="text" aria-label="' + esc('Owner for ' + r.csfCategory) + '" id="ow-' + esc(r.id) + '" placeholder="Owner" data-input="ctlField" data-id="' + esc(r.id) + '" data-field="owner" value="' + esc(s.owner || '') + '" style="margin-top:.25rem"></td></tr>';
    }).join('') + '</tbody></table></div>';
}

function viewGuardrailLib() {
  return '<div class="grid">' + S.lib.guardrails.map((g) => '<article class="card"><h3>' + esc(g.title) + '</h3><div class="row">' + pill(GUARD_TYPES[g.type] || g.type, g.type === 'preventive' ? 'ok' : g.type === 'detective' ? 'warn' : '') + provenance(g) + '</div>' +
    '<p class="small" style="margin-top:.5rem">' + esc(g.intent) + '</p>' +
    '<p class="small muted">CSF: ' + esc((g.frameworkRefs.csf || []).join(', ')) + ' · CIS: ' + esc((g.frameworkRefs.cis || []).map((x) => 'CIS ' + x).join(', ')) + ' ' + (g.mappingVerified ? pill('mapping verified', 'ok') : pill('mapping unverified', 'warn')) + '</p>' +
    (g.examples || []).map((e) => '<details><summary>Example (' + esc(e.language) + ')</summary><pre>' + esc(e.code) + '</pre>' + (e.note ? '<p class="small muted">' + esc(e.note) + '</p>' : '') + '</details>').join('') +
    '<button type="button" data-action="guardFromLib" data-id="' + esc(g.id) + '">Adapt in Guardrail Designer</button></article>').join('') + '</div>';
}

function viewGuardDesigner() {
  const list = S.ws.controls.designs;
  const cats = S.lib.controlMappings;
  const form = (g) => {
    const id = esc(g.id);
    return '<article class="card" data-testid="guard-design"><label for="g-name-' + id + '">Name</label><input type="text" id="g-name-' + id + '" data-input="guardField" data-id="' + id + '" data-field="name" value="' + esc(g.name) + '">' +
      '<div class="grid"><div><label for="g-type-' + id + '">Type</label><select id="g-type-' + id + '" data-input="guardField" data-id="' + id + '" data-field="type">' + Object.entries(GUARD_TYPES).map(([k, v]) => '<option value="' + k + '"' + (g.type === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>' +
      '<div><label for="g-mode-' + id + '">Enforcement</label><select id="g-mode-' + id + '" data-input="guardField" data-id="' + id + '" data-field="enforcement">' + [['audit', 'Audit only'], ['enforce', 'Enforce'], ['auto-remediate', 'Auto-remediate']].map(([k, v]) => '<option value="' + k + '"' + (g.enforcement === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>' +
      '<div><label for="g-owner-' + id + '">Owner</label><input type="text" id="g-owner-' + id + '" data-input="guardField" data-id="' + id + '" data-field="owner" value="' + esc(g.owner) + '"></div></div>' +
      '<label for="g-intent-' + id + '">Intent and scope</label><textarea id="g-intent-' + id + '" data-input="guardField" data-id="' + id + '" data-field="intent">' + esc(g.intent) + '</textarea>' +
      '<label for="g-policy-' + id + '">Policy as code</label><textarea id="g-policy-' + id + '" class="mono tall" data-input="guardField" data-id="' + id + '" data-field="policy">' + esc(g.policy) + '</textarea>' +
      '<label for="g-exc-' + id + '">Exception process</label><input type="text" id="g-exc-' + id + '" data-input="guardField" data-id="' + id + '" data-field="exceptionProcess" value="' + esc(g.exceptionProcess) + '">' +
      '<fieldset style="border:none;padding:0;margin-top:.5rem"><legend><strong>Maps to NIST CSF 2.0 categories</strong></legend><div class="row">' + cats.map((c) => '<label class="inline small"><input type="checkbox" data-input="guardCsf" data-id="' + id + '" data-cat="' + esc(c.csfCategory) + '"' + (g.csf.includes(c.csfCategory) ? ' checked' : '') + '> ' + esc(c.csfCategory) + '</label>').join('') + '</div></fieldset>' +
      '<p class="small ' + (g.csf.length ? 'muted' : '') + '" style="' + (g.csf.length ? '' : 'color:var(--danger)') + '">' + (g.csf.length ? 'Mapped to ' + esc(g.csf.join(', ')) + '. Candidate CIS links: ' + esc(Array.from(new Set(cats.filter((c) => g.csf.includes(c.csfCategory)).flatMap((c) => c.cisControls.map((x) => 'CIS ' + x.id)))).join(', ') || '—') + ' (unverified).' : 'Not mapped to any control category yet.') + '</p>' +
      '<div class="row"><button type="button" class="danger" data-action="guardDelete" data-id="' + id + '">Delete guardrail</button></div></article>';
  };
  return '<p class="muted">Design preventive, detective and reactive guardrails as policy-as-code, mapped to the control framework.</p><div class="row" style="margin-bottom:1rem"><button type="button" class="primary" data-action="guardNew">New guardrail</button></div>' +
    (list.length ? list.slice().reverse().map(form).join('') : emptyState('No guardrails designed yet. Start one, or adapt an example from the library tab.'));
}

function viewControls(p) {
  const tab = p.tab || 'map';
  const tabs = [['map', 'Control map'], ['library', 'Guardrail examples'], ['designer', 'Guardrail Designer']];
  return pageHead('Guardrails and control map', 'One framework pair for v1: NIST CSF 2.0 and CIS Controls v8.1. Unknowns stay empty.') +
    '<div class="tabs" role="tablist">' + tabs.map(([k, v]) => '<button type="button" role="tab" aria-selected="' + (tab === k) + '" data-action="ctlTab" data-tab="' + k + '">' + esc(v) + '</button>').join('') + '</div>' +
    '<div role="tabpanel">' + (tab === 'map' ? viewControlMap() : tab === 'library' ? viewGuardrailLib() : viewGuardDesigner()) + '</div>';
}

function newGuard(seed) { return Object.assign({ id: uid('gr'), name: 'New guardrail', type: 'preventive', enforcement: 'audit', owner: '', intent: '', policy: '', exceptionProcess: '', csf: [], cis: [], createdAt: new Date().toISOString() }, seed || {}); }

registerFeature({
  id: 'controls',
  wsKey: 'controls',
  defaults: () => ({ rows: {}, designs: [] }),
  views: { controls: viewControls },
  nav: [{ view: 'controls', group: 'Govern', label: 'Guardrails & control map', order: 2 }],
  inputs: {
    ctlField(v, ds) { const s = rowState(ds.id); s[ds.field] = v; if (ds.field === 'verified') s.lastVerified = v ? todayISO() : ''; save(); return ds.field === 'verified' || ds.field === 'coverage'; },
    controlsFilter(v, ds) { S.ui.controlsFilter = S.ui.controlsFilter || {}; S.ui.controlsFilter[ds.field] = v; return true; },
    guardField(v, ds) { const g = S.ws.controls.designs.find((x) => x.id === ds.id); g[ds.field] = v; save(); return ['type', 'enforcement'].includes(ds.field); },
    guardCsf(v, ds) { const g = S.ws.controls.designs.find((x) => x.id === ds.id); g.csf = v ? Array.from(new Set(g.csf.concat(ds.cat))) : g.csf.filter((c) => c !== ds.cat); save(); return true; },
  },
  actions: {
    ctlTab(ds) { go('controls', { tab: ds.tab }); },
    guardNew() { S.ws.controls.designs.push(newGuard()); save(); go('controls', { tab: 'designer' }); },
    guardFromLib(ds) {
      const g = libItem('guardrails', ds.id);
      S.ws.controls.designs.push(newGuard({ name: g.title, type: g.type, intent: g.intent, policy: (g.examples[0] || {}).code || '', csf: (g.frameworkRefs.csf || []).slice(), cis: (g.frameworkRefs.cis || []).slice(), fromLibrary: g.id }));
      save(); flash('Copied into Guardrail Designer.'); go('controls', { tab: 'designer' });
    },
    guardDelete(ds) { S.ws.controls.designs = S.ws.controls.designs.filter((g) => g.id !== ds.id); save(); render(); },
  },
});
