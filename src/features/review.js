/* Content review: a named reviewer signs off library items on this device; sign-offs export as a
 * review pack (reviewStatus "reviewed" + reviewedBy/reviewedAt/reviewedHash) that can be imported here
 * or applied to the repository with tools/apply-reviews.js. Owns S.ws.reviews. */
const REVIEW_COLLECTION_LABELS = { decisions: 'Case', architectures: 'Architecture', objections: 'Objection card', artifacts: 'Comms prompt', guardrails: 'Guardrail', controlMappings: 'Control-map row' };
const REVIEW_STATE_LABELS = { draft: 'Draft', signed: 'Signed off (not yet published)', reviewed: 'Reviewed (published)', 'signoff-stale': 'Your sign-off is stale', stale: 'Review stale' };

function itemTitle(col, it) {
  if (col === 'controlMappings') return it.csfCategory + ' ' + it.csfName;
  if (col === 'objections') return (PANEL[it.persona] || it.persona) + ': ' + it.prompt;
  return it.title || it.id;
}
function itemHref(col, it) {
  return col === 'decisions' ? hrefFor('case', { id: it.id }) : col === 'architectures' ? hrefFor('arch', { id: it.id }) : col === 'artifacts' ? hrefFor('comm', { id: it.id }) : '';
}
/* What the reviewer must read, for items without their own page. */
function itemReadable(col, it) {
  if (col === 'objections') return html`<p>${it.prompt}</p><ul>${(it.followUps || []).map((f) => html`<li>${f}</li>`)}</ul><p class="small"><strong>What good looks like:</strong> ${it.whatGoodLooksLike}</p>${raw(stakeholderHtml(it.stakeholderContext))}`;
  if (col === 'guardrails') return html`<p>${it.intent}</p>${(it.examples || []).map((e) => html`<pre>${e.code}</pre><p class="small muted">${e.note}</p>`)}`;
  if (col === 'controlMappings') return html`<p>${it.csfFunction} · ${it.csfCategory} ${it.csfName}</p><p class="small">Candidate CIS: ${(it.cisControls || []).map((c) => 'CIS ' + c.id + ' ' + c.name).join('; ') || 'none'}</p><p class="small muted">${it.note}</p>`;
  return '';
}

/* Inline sign-off panel, used on the review page and on case, architecture and comms pages. */
function signoffPanel(col, it) {
  const key = reviewKey(col, it.id);
  const r = effectiveReview(it, col);
  const mine = S.ws.reviews.items[key];
  if (S.ui.signing === key) {
    return String(html`<div class="card" data-testid="signoff-form" style="box-shadow:none;border-color:var(--primary)">
      <p class="small">You are signing off <strong>${itemTitle(col, it)}</strong> ${S.ws.reviews.reviewer ? html`as <strong>${S.ws.reviews.reviewer}</strong>` : 'under the name you enter below'}. Your sign-off records this exact content; if it changes later, the sign-off goes stale.</p>
      ${S.ws.reviews.reviewer ? '' : html`<label for="rv-name-inline">Your name</label><input type="text" id="rv-name-inline" data-input="reviewerName" value="">`}
      <label for="rv-note">Review note <span class="hint">optional: what you checked, caveats</span></label><textarea id="rv-note" data-input="signNote">${S.ui.signNote || ''}</textarea>
      <label class="inline"><input type="checkbox" id="rv-ack" data-input="signAck"${S.ui.signAck ? ' checked' : ''}> I have read this item in full, including its model answer, exemplar or policy text, and it is accurate and fit to use.</label>
      <div class="row"><button type="button" class="primary" data-action="signConfirm" data-col="${col}" data-id="${it.id}">Sign off</button><button type="button" data-action="signCancel">Cancel</button></div></div>`);
  }
  return String(html`<div class="row" data-testid="signoff">${raw(reviewPills(it, col))}
    ${r.state === 'reviewed' || r.state === 'signed' ? '' : html`<button type="button" data-action="signStart" data-key="${key}">${r.state === 'signoff-stale' ? 'Review again and sign off' : 'Sign off as reviewed'}</button>`}
    ${mine ? html`<button type="button" class="link" data-action="signRevoke" data-key="${key}">Revoke my sign-off</button>` : ''}</div>`);
}

function reviewRows() {
  const rows = [];
  for (const col of COLLECTIONS) for (const it of S.lib[col] || []) rows.push({ col, it, r: effectiveReview(it, col) });
  return rows;
}

function viewReview() {
  const f = S.ui.reviewFilter || {};
  const rows = reviewRows();
  const counts = rows.reduce((m, x) => { m[x.r.state] = (m[x.r.state] || 0) + 1; return m; }, {});
  const shown = rows.filter((x) => (!f.col || x.col === f.col) && (!f.state || x.r.state === f.state));
  const exportable = rows.filter((x) => x.r.state === 'signed').length;
  return pageHead('Content review', 'Sign off library items you have read and stand behind. Only a named sign-off on the exact current content earns a "reviewed" badge.') +
    String(html`<section class="card"><label for="rv-name">Reviewer name <span class="hint">shown on every sign-off and in exported review packs</span></label>
      <input type="text" id="rv-name" data-input="reviewerName" value="${S.ws.reviews.reviewer}" style="max-width:420px">
      <p class="small" data-testid="review-counts">${Object.keys(REVIEW_STATE_LABELS).map((k) => (counts[k] || 0) + ' ' + REVIEW_STATE_LABELS[k].toLowerCase()).join(' · ')}</p>
      <div class="row"><button type="button" class="primary" data-action="exportReviews"${exportable ? '' : ' disabled'}>Export ${exportable} sign-off${exportable === 1 ? '' : 's'} as a review pack</button>
      <span class="small muted">Import the pack on another device, or apply it to the repository with <code>node tools/apply-reviews.js &lt;pack&gt;</code> so everyone sees the review.</span></div></section>
    <div class="card"><div class="grid">
      <div><label for="rf-col">Type</label><select id="rf-col" data-input="reviewFilter" data-field="col"><option value="">All</option>${Object.entries(REVIEW_COLLECTION_LABELS).map(([k, v]) => html`<option value="${k}"${f.col === k ? raw(' selected') : ''}>${v}</option>`)}</select></div>
      <div><label for="rf-state">Status</label><select id="rf-state" data-input="reviewFilter" data-field="state"><option value="">All</option>${Object.entries(REVIEW_STATE_LABELS).map(([k, v]) => html`<option value="${k}"${f.state === k ? raw(' selected') : ''}>${v}</option>`)}</select></div>
    </div><p class="small muted">${shown.length} item(s) shown</p></div>
    ${shown.map(({ col, it }) => { const href = itemHref(col, it); const body = itemReadable(col, it); return html`<article class="card" data-testid="review-item" data-key="${reviewKey(col, it.id)}">
      <div class="row">${raw(pill(REVIEW_COLLECTION_LABELS[col]))}${href ? html`<a href="${href}"><strong>${itemTitle(col, it)}</strong></a>` : html`<strong>${itemTitle(col, it)}</strong>`}</div>
      ${body ? html`<details><summary>Read the full item</summary>${body}</details>` : html`<p class="small muted">Open the item to read it in full before signing off.</p>`}
      ${raw(signoffPanel(col, it))}</article>`; })}`);
}

function buildReviewPack() {
  const content = {};
  const signed = reviewRows().filter((x) => x.r.state === 'signed');
  for (const { col, it, r } of signed) {
    const o = Object.assign({}, it); delete o._src;
    Object.assign(o, { reviewStatus: 'reviewed', reviewedBy: r.by, reviewedAt: r.at, reviewedHash: currentReviewHash(it) });
    if (r.note) o.reviewNote = r.note; else delete o.reviewNote;
    (content[col] = content[col] || []).push(o);
  }
  S.ws.reviews.exports = (S.ws.reviews.exports || 0) + 1;
  return {
    format: PACK_FORMAT, packId: 'core-reviews', packVersion: '1.0.' + S.ws.reviews.exports,
    title: 'Review sign-offs by ' + S.ws.reviews.reviewer, publishedAt: new Date().toISOString(), minAppSchema: APP.schema,
    checksum: { alg: 'SHA-256', value: packChecksum(content) }, content,
  };
}

registerFeature({
  id: 'review',
  wsKey: 'reviews',
  defaults: () => ({ reviewer: '', items: {}, exports: 0 }),
  views: { review: viewReview },
  nav: [{ view: 'review', group: 'Data', label: 'Content review', order: 2, badge: () => 0 }],
  inputs: {
    reviewerName(v) { S.ws.reviews.reviewer = String(v).trim(); save(); return false; },
    reviewFilter(v, ds) { S.ui.reviewFilter = S.ui.reviewFilter || {}; S.ui.reviewFilter[ds.field] = v; return true; },
    signNote(v) { S.ui.signNote = v; return false; },
    signAck(v) { S.ui.signAck = !!v; return false; },
  },
  actions: {
    signStart(ds) { S.ui.signing = ds.key; S.ui.signNote = ''; S.ui.signAck = false; render(); const el = document.getElementById('rv-note'); if (el) el.focus(); },
    signCancel() { S.ui.signing = null; render(); },
    signConfirm(ds) {
      const it = libItem(ds.col, ds.id);
      if (!it) throw new Error('Item not found');
      const problems = [];
      if (!S.ws.reviews.reviewer) problems.push('enter your reviewer name');
      if (!S.ui.signAck) problems.push('confirm you have read the item in full');
      if (problems.length) { flash('Before signing off: ' + problems.join(', ') + '.', 'error'); render(); return; }
      S.ws.reviews.items[reviewKey(ds.col, ds.id)] = { collection: ds.col, id: ds.id, title: itemTitle(ds.col, it), reviewedBy: S.ws.reviews.reviewer, reviewedAt: todayISO(), note: String(S.ui.signNote || '').trim(), hash: currentReviewHash(it) };
      S.ui.signing = null; save(); flash('Signed off. Export your sign-offs from Content review to publish them.'); render();
    },
    signRevoke(ds) { delete S.ws.reviews.items[ds.key]; save(); flash('Sign-off revoked.'); render(); },
    async exportReviews() {
      const pack = buildReviewPack();
      const v = validatePack(pack);
      if (!v.ok) throw new Error('Review pack failed validation: ' + v.errors.slice(0, 3).join('; '));
      await settle();
      downloadFile('cloud-boardroom-reviews-' + todayISO() + '.json', JSON.stringify(pack, null, 2));
      flash('Exported ' + Object.values(pack.content).reduce((s, a) => s + a.length, 0) + ' sign-off(s) as a review pack.'); render();
    },
  },
});
