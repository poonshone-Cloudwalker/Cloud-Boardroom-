/* Portfolio: curated evidence, exported with redaction plus a manifest of what was removed. Owns S.ws.portfolio. */
const KIND_LABELS = { decision: 'Decision', arch: 'Architecture', comm: 'Exec comms', arb: 'ARB session', value: 'Platform value', brief: 'Defensive brief' };

function portfolioItemData(it) {
  if (it.kind === 'decision') {
    const d = decisions().find((x) => x.id === it.ref); if (!d) return null;
    return { title: d.title, body: decisionAsText(d) + '\n\nOutcomes:\n' + (d.outcomes.map((o) => '- ' + fmtDate(o.date) + ': ' + o.whatHappened + ' | Would change: ' + o.wouldChange).join('\n') || '- none yet') };
  }
  if (it.kind === 'arch') {
    const a = libItem('architectures', it.ref); const at = S.ws.architectures.attempts[it.ref]; if (!a || !at) return null;
    return { title: a.title, body: ARCH_SECTIONS.map((n, i) => '### ' + n + '\n\n' + (at.sections[i] || '—')).join('\n\n') };
  }
  if (it.kind === 'comm') {
    const a = libItem('artifacts', it.ref); const at = S.ws.comms.attempts[it.ref]; if (!a || !at) return null;
    return { title: a.title + ' (' + (COMMS_TYPES[a.type] || a.type) + ')', body: at.text || '—' };
  }
  if (it.kind === 'value') {
    const p = S.ws.value.periods.find((x) => x.id === it.ref); if (!p) return null;
    return { title: 'Platform value: ' + p.label, body: valueMarkdown(p).replace(/^# .*\n\n/, '') };
  }
  if (it.kind === 'arb') {
    const s = S.ws.arb.sessions.find((x) => x.id === it.ref); if (!s) return null;
    return { title: 'ARB session: ' + s.subjectTitle, body: s.cards.map((c) => { const o = libItem('objections', c.cardId) || {}; return '**' + (PANEL[c.persona] || c.persona) + ':** ' + (o.prompt || '') + '\n\nResponse: ' + (c.response || '—') + '\n\nVerdict: ' + personaVerdict(c).label; }).join('\n\n') };
  }
  if (it.kind === 'brief') {
    const b = (S.ws.wargame.briefs || []).find((x) => x.id === it.ref); if (!b) return null;
    return { title: 'Defensive brief: ' + b.title, body: briefMarkdown(b).md.replace(/^# .*\n\n/, '') };
  }
  return null;
}

function buildPortfolioExport() {
  const items = S.ws.portfolio.items.map((it) => ({ it, data: portfolioItemData(it) })).filter((x) => x.data);
  const raw = items.map((x) => ({ kind: x.it.kind, title: x.data.title, note: x.it.note || '', body: x.data.body }));
  const red = redactObject(raw, null, 'items');
  const md = '# Portfolio — CLOUD BOARDROOM\n\nGenerated ' + todayISO() + '. Redacted before export; see the accompanying manifest.\n\n' +
    red.value.map((x) => '## ' + x.title + '\n\n*' + (KIND_LABELS[x.kind] || x.kind) + '*' + (x.note ? ' — ' + x.note : '') + '\n\n' + x.body).join('\n\n---\n\n') + '\n';
  const totals = {};
  red.manifest.forEach((m) => { totals[m.rule] = (totals[m.rule] || 0) + m.count; });
  const manifest = {
    format: 'cloud-boardroom-redaction-manifest', generatedAt: new Date().toISOString(),
    file: 'portfolio-' + todayISO() + '.md', itemCount: red.value.length,
    rulesApplied: REDACTION_RULES.map((r) => ({ id: r.id, label: r.label })).concat([{ id: 'term', label: 'Your redaction terms (' + redactionTerms().length + ')' }]),
    totals, removed: red.manifest,
    note: 'Lists where and what kind of data was removed. Removed values are never written to this manifest.',
  };
  return { md, manifest };
}

function viewPortfolio() {
  const items = S.ws.portfolio.items;
  const preview = items.length ? buildPortfolioExport().manifest : null;
  return pageHead('Portfolio', 'Curated evidence of your judgment. Everything is redacted before it leaves this device, with a manifest of what was removed.') +
    '<p class="small">Review or promotion season? The <a href="' + hrefFor('ledger') + '">Impact ledger</a> counts the calls you made in a period, using the same redaction.</p>' +
    (items.length ? '<div class="card table-wrap"><table data-testid="portfolio-table"><thead><tr><th>Item</th><th>Type</th><th>Note</th><th></th></tr></thead><tbody>' + items.map((it, i) => {
      const d = portfolioItemData(it);
      return '<tr><td>' + esc(d ? d.title : '(missing)') + '</td><td>' + esc(KIND_LABELS[it.kind]) + '</td><td><input type="text" aria-label="Note" id="pf-note-' + i + '" data-input="pfNote" data-idx="' + i + '" value="' + esc(it.note || '') + '"></td><td><button type="button" data-action="pfRemove" data-idx="' + i + '">Remove</button></td></tr>';
    }).join('') + '</tbody></table></div>' : emptyState('Add decisions, architectures, comms drafts or ARB sessions with their “Add to Portfolio” buttons.')) +
    '<section class="card"><h2>Redaction</h2><p class="small muted">Built-in rules: ' + esc(REDACTION_RULES.map((r) => r.label).join(', ')) + '. Add names, codenames and customer terms below (one per line).</p>' +
      '<label for="pf-terms">Your redaction terms</label><textarea id="pf-terms" data-input="redactTerms">' + esc((S.ws.redaction.terms || []).join('\n')) + '</textarea>' +
      (preview ? '<p class="small" data-testid="redaction-preview">Export preview: ' + esc(Object.entries(preview.totals).map(([k, v]) => v + ' ' + k).join(', ') || 'nothing to redact') + '.</p>' : '') +
      '<div class="row"><button type="button" class="primary" data-action="pfExport"' + (items.length ? '' : ' disabled') + '><span class="seal" aria-hidden="true">◆</span> Export redacted portfolio + manifest</button></div></section>';
}

registerFeature({
  id: 'portfolio',
  wsKey: 'portfolio',
  defaults: () => ({ items: [] }),
  mergeImport(cur, inc, tally) { // the same piece added on two devices has two ids: match on what it points to
    return mergeImported(cur, { items: inc.items.filter((y) => !cur.items.some((x) => x.kind === y.kind && x.ref === y.ref)) }, tally);
  },
  views: { portfolio: viewPortfolio },
  nav: [{ view: 'portfolio', group: 'Prove', label: 'Portfolio', order: 3 }],
  inputs: {
    pfNote(v, ds) { S.ws.portfolio.items[+ds.idx].note = v; save(); return false; },
    redactTerms(v) { S.ws.redaction.terms = v.split('\n').map((x) => x.trim()).filter(Boolean); save(); return false; },
  },
  actions: {
    addToPortfolio(ds) {
      if (S.ws.portfolio.items.some((x) => x.kind === ds.kind && x.ref === ds.ref)) { flash('Already in your Portfolio.'); render(); return; }
      S.ws.portfolio.items.push({ id: uid('pf'), kind: ds.kind, ref: ds.ref, addedAt: new Date().toISOString(), note: '' }); save(); flash('Added to Portfolio.'); render();
    },
    pfRemove(ds) { S.ws.portfolio.items.splice(+ds.idx, 1); save(); render(); },
    async pfExport() {
      await settle();
      const { md, manifest } = buildPortfolioExport();
      downloadFile(manifest.file, md, 'text/markdown');
      setTimeout(() => downloadFile('portfolio-' + todayISO() + '-redaction-manifest.json', JSON.stringify(manifest, null, 2)), 300);
      flash('Exported a redacted portfolio and its manifest (' + manifest.removed.reduce((s, m) => s + m.count, 0) + ' item(s) removed).'); render();
    },
  },
});

/* Redaction terms live in the workspace under their own key. */
registerFeature({ id: 'redaction', wsKey: 'redaction', defaults: () => ({ terms: [] }) });
