/* Stakeholder war-game: before a real ARB, CFO budget or security review, enter the proposal, draw the objections
 * each stakeholder is most likely to raise (from the review-board cards, matched to the proposal's words), write a
 * pre-answer to each, and export a one-page defensive brief. Pre-answers are scored with the same heuristics as the
 * ARB Simulator; nothing is generated unless the user asks the optional AI for a draft. Owns S.ws.wargame. */
const MEETINGS = {
  arb: { label: 'Architecture review board', mix: { ciso: 2, cfo: 2, 'platform-lead': 2, 'app-owner': 2 } },
  cfo: { label: 'CFO budget meeting', mix: { cfo: 4, ciso: 1, 'platform-lead': 1, 'app-owner': 1 } },
  security: { label: 'Security review', mix: { ciso: 4, cfo: 1, 'platform-lead': 1, 'app-owner': 1 } },
  steering: { label: 'Delivery steering group', mix: { 'app-owner': 3, 'platform-lead': 2, cfo: 1, ciso: 1 } },
};
/* Gaps a panel opens on when the proposal itself does not cover them. */
const EXPOSURES = [
  { id: 'cost', label: 'No cost figure', re: /(\$|€|£|usd|eur|gbp)\s?\d|\d+(\.\d+)?\s?(k|m|bn|million|thousand)\b|\b\d+\s?%\s*(saving|cheaper|reduction)|per (month|year|request|user)/i, persona: 'cfo', advice: 'State the one-off and run cost, and what it is compared against.' },
  { id: 'timing', label: 'No timeline or milestone', re: /\b(q[1-4]|quarter|by (end|mid|early)|\d+\s?(weeks?|months?|days?)|january|february|march|april|may|june|july|august|september|october|november|december|20\d\d|fy\d\d)\b/i, persona: 'app-owner', advice: 'Give the first milestone, the go-live date and what moves if it slips.' },
  { id: 'exit', label: 'No rollback or exit path', re: /\b(roll ?back|revert|exit|fallback|fall back|reversib|undo|back out|kill switch)\w*/i, persona: 'platform-lead', advice: 'Say how you back out, how long it takes and what it costs.' },
  { id: 'owner', label: 'No named owner', re: /\b(owner|owned by|accountable|raci|run by|on-?call|team will own)\b/i, persona: 'platform-lead', advice: 'Name the team that runs it on day two and who approves changes.' },
  { id: 'data', label: 'Data handling not described', re: /\b(classif\w*|encrypt\w*|residency|pii|kms|key management|data flow|retention)\b/i, persona: 'ciso', advice: 'Say where sensitive data lives, who can read it and how that is evidenced.', when: /\b(data|customer|personal|record|database|model|ai|llm|analytics)\b/i },
];
const GAP_ADVICE = {
  addresses: 'Answer the question head-on, in more than a sentence or two.',
  evidence: 'Add a number: a cost, a date, a percentage or a measured result.',
  tradeoff: 'Say what you give up, and why that is acceptable.',
  commitment: 'Name an owner, a date and the next checkpoint.',
};

function wargameBriefs() { return S.ws.wargame.briefs; }
function getBrief(id) { const b = wargameBriefs().find((x) => x.id === id); if (!b) throw new Error('Brief not found'); return b; }

/* The k most likely objections per persona: proposal words that match card tags first, then the chosen panel level. */
function wargameSelect(text, meeting, level) {
  const t = String(text || '').toLowerCase();
  const mix = (MEETINGS[meeting] || MEETINGS.arb).mix;
  const out = [];
  for (const [persona, k] of Object.entries(mix)) {
    const ranked = S.lib.objections.filter((o) => o.persona === persona).map((o) => {
      const hits = (o.tags || []).filter((tag) => t.includes(String(tag).toLowerCase()));
      let s = hits.length * 2;
      for (const key of ['seniority', 'orgType']) if (level && level[key] && o[key] === level[key]) s += 1;
      s += (parseInt(sha256(o.id + meeting).slice(0, 4), 16) / 65536) * 0.5;
      return { o, s, hits };
    }).sort((a, b) => b.s - a.s).slice(0, k);
    for (const r of ranked) out.push({ cardId: r.o.id, persona, matched: r.hits.slice(0, 4), answer: '' });
  }
  return out;
}
function exposuresFor(text) {
  const t = String(text || '');
  return EXPOSURES.filter((e) => (!e.when || e.when.test(t)) && !e.re.test(t));
}
function preAnswerReview(c) {
  const o = libItem('objections', c.cardId);
  const dims = responseScores({ cardId: c.cardId, response: c.answer || '' });
  const verdict = personaVerdict({ cardId: c.cardId, response: c.answer || '' });
  const sc = o && o.stakeholderContext;
  const gaps = dims.filter((d) => d.score < 2).map((d) => d.id === 'stakeholder'
    ? (sc ? 'Speak to the ' + sc.stakeholder + "'s concerns" + ((sc.framingCues || []).length ? ' (' + sc.framingCues.slice(0, 3).join(', ') + ')' : '') + ', acknowledge their timing and offer a compromise.' : '')
    : GAP_ADVICE[d.id]).filter(Boolean);
  return { o, dims, verdict, gaps };
}
function briefReadiness(b) {
  const rows = b.cards.map(preAnswerReview);
  const blocks = rows.filter((r) => r.verdict.label === 'Blocks' || r.verdict.label === 'Unanswered').length;
  const more = rows.filter((r) => r.verdict.label === 'Wants more').length;
  return { rows, blocks, more, kind: blocks ? 'danger' : more ? 'warn' : 'ok', label: blocks ? 'Not ready' : more ? 'Nearly ready' : 'Ready',
    text: blocks ? plural(blocks, 'objection') + ' unanswered or likely to block.' : more ? plural(more, 'objection') + ' would draw a follow-up.' : 'Every likely objection has a pre-answer the panel should accept.' };
}

/* One-page brief as Markdown, redacted with the Portfolio terms before it leaves the device. */
function briefMarkdown(b) {
  const rd = briefReadiness(b);
  const ex = exposuresFor(b.proposal);
  const byPersona = {};
  b.cards.forEach((c, i) => { (byPersona[c.persona] = byPersona[c.persona] || []).push({ c, r: rd.rows[i] }); });
  const summary = String(b.proposal || '').trim().replace(/\s+/g, ' ');
  const lines = ['# Defensive brief: ' + b.title, '', '*' + (MEETINGS[b.meeting] || MEETINGS.arb).label + ' · prepared ' + todayISO() + ' · CLOUD BOARDROOM*', '',
    '**Proposal.** ' + (summary.length > 420 ? summary.slice(0, 417) + '…' : summary), '',
    '**Readiness: ' + rd.label + '.** ' + rd.text, ''];
  if (ex.length) lines.push('**Gaps the panel will probe first:**', '', ...ex.map((e) => '- ' + e.label + '. ' + e.advice), '');
  for (const [p, list] of Object.entries(byPersona)) {
    const sc = (list[0].r.o && list[0].r.o.stakeholderContext) || {};
    lines.push('## ' + (PANEL[p] || p), '');
    if (sc.budgetAuthority || sc.fiscalTiming) lines.push('*' + [sc.budgetAuthority, sc.fiscalTiming, sc.riskAppetite ? 'risk appetite ' + sc.riskAppetite : ''].filter(Boolean).map((x) => String(x).replace(/\.$/, '')).join(' · ') + '*', '');
    if ((sc.leverage || []).length) lines.push('Leverage: ' + sc.leverage.join('; ') + '.', '');
    for (const { c, r } of list) {
      const o = r.o || { prompt: '(card no longer in library)' };
      lines.push('**Q. ' + o.prompt + '**', '', (c.answer || '').trim() ? 'A. ' + c.answer.trim().replace(/\n+/g, ' ') : 'A. *Not yet answered.*');
      const fb = (o.stakeholderContext && o.stakeholderContext.compromiseExamples || [])[0];
      if (fb) lines.push('', 'Fallback if pushed: ' + fb + '.');
      if ((o.followUps || []).length) lines.push('', 'Expect next: ' + o.followUps[0]);
      lines.push('');
    }
  }
  const red = redactText(lines.join('\n'));
  return { md: red.text.replace(/\n{3,}/g, '\n\n') + '\n', redactions: Object.values(red.hits).reduce((s, n) => s + n, 0) };
}

function viewWargame() {
  const briefs = wargameBriefs().slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const f = S.ui.wargame || {};
  const attempts = Object.keys(S.ws.architectures.attempts || {});
  const lv = f.level || {};
  return pageHead('Stakeholder war-game', 'Before a real review board or budget meeting: describe what you will propose, get the objections each stakeholder is most likely to raise, pre-answer them, and export a one-page defensive brief.') +
    String(html`<section class="card"><h2>New brief</h2>
      <label for="wg-from">Start from <span class="hint">optional: copies its text into the proposal</span></label>
      <select id="wg-from" data-input="wgFrom"><option value="">— nothing, I will write it —</option>${decisions().map((d) => html`<option value="decision:${d.id}">Decision: ${d.title}</option>`)}${attempts.map((id) => { const a = libItem('architectures', id); return a ? html`<option value="arch:${id}">Architecture: ${a.title}</option>` : ''; })}</select>
      <label for="wg-title">Title</label><input type="text" id="wg-title" data-input="wgField" data-field="title" value="${f.title || ''}">
      <label for="wg-proposal">Proposed architecture or decision <span class="hint">what you will put in front of them: scope, cost, timeline, rollback, owner</span></label>
      <textarea id="wg-proposal" class="tall" data-input="wgField" data-field="proposal">${f.proposal || ''}</textarea>
      <div class="grid"><div><label for="wg-meeting">Meeting</label><select id="wg-meeting" data-input="wgField" data-field="meeting">${Object.entries(MEETINGS).map(([k, m]) => html`<option value="${k}"${(f.meeting || 'arb') === k ? raw(' selected') : ''}>${m.label}</option>`)}</select></div>
      <div><label for="wg-sen">Their seniority</label><select id="wg-sen" data-input="wgLevel" data-field="seniority"><option value="">Any</option>${Object.entries(SENIORITY_LABELS).map(([k, v]) => html`<option value="${k}"${lv.seniority === k ? raw(' selected') : ''}>${v}</option>`)}</select></div>
      <div><label for="wg-org">Organisation type</label><select id="wg-org" data-input="wgLevel" data-field="orgType"><option value="">Any</option>${Object.entries(ORG_LABELS).map(([k, v]) => html`<option value="${k}"${lv.orgType === k ? raw(' selected') : ''}>${v}</option>`)}</select></div></div>
      <div class="row" style="margin-top:.75rem"><button type="button" class="primary" data-action="wgCreate">Draw the objections</button></div></section>
      <h2>Your briefs</h2>${briefs.length ? html`<ul data-testid="wg-list">${briefs.map((b) => { const r = briefReadiness(b); return html`<li><a href="${hrefFor('wargameBrief', { id: b.id })}">${b.title}</a> ${raw(pill(r.label, r.kind))} <span class="muted small">${(MEETINGS[b.meeting] || MEETINGS.arb).label} · ${fmtDate(b.createdAt)}</span></li>`; })}</ul>` : raw(emptyState('No briefs yet.'))}`);
}

function viewWargameBrief(p) {
  const b = wargameBriefs().find((x) => x.id === p.id);
  if (!b) return pageHead('Brief not found') + '<p><a href="' + hrefFor('wargame') + '">Back</a></p>';
  const rd = briefReadiness(b);
  const ex = exposuresFor(b.proposal);
  return String(html`<p><a href="${hrefFor('wargame')}">← Stakeholder war-game</a></p>${raw(pageHead('Brief: ' + b.title, (MEETINGS[b.meeting] || MEETINGS.arb).label))}
    <div class="verdict ${rd.kind}" data-testid="wg-readiness"><strong>Readiness</strong> ${raw(pill(rd.label, rd.kind))}<div>${rd.text}</div></div>
    <details class="card"><summary>Proposal</summary><label for="wg-p-edit">Proposal</label><textarea id="wg-p-edit" class="tall" data-input="wgProposal" data-id="${b.id}">${b.proposal}</textarea></details>
    ${ex.length ? html`<section class="card" data-testid="wg-exposures"><h2>Gaps the panel will probe first</h2><ul>${ex.map((e) => html`<li><strong>${e.label}.</strong> ${e.advice} <span class="muted small">${PANEL[e.persona]} will open here.</span></li>`)}</ul></section>` : ''}
    <div class="row" style="margin:.5rem 0 1rem"><button type="button" class="primary" data-action="wgExport" data-id="${b.id}">Download one-page brief</button><button type="button" data-action="wgPrint">Print</button><button type="button" data-action="addToPortfolio" data-kind="brief" data-ref="${b.id}">Add to Portfolio</button>${S.ui.wgDel === b.id ? html`<button type="button" class="danger" data-action="wgDelete" data-id="${b.id}">Confirm: delete this brief</button><button type="button" data-action="wgDelCancel">Keep it</button>` : html`<button type="button" data-action="wgDelAsk" data-id="${b.id}">Delete brief</button>`}</div>
    ${raw(b.cards.map((c, i) => {
      const r = rd.rows[i];
      const o = r.o || { persona: c.persona, objectionType: '', prompt: '(card no longer in library)', followUps: [] };
      const sc = o.stakeholderContext || {};
      const hashNow = artifactHash({ prompt: o.prompt, proposal: b.proposal, answer: c.answer || '' });
      const inner = html`${c.matched && c.matched.length ? html`<p class="small muted">Drawn because your proposal mentions: ${c.matched.join(', ')}</p>` : ''}
        ${(sc.compromiseExamples || []).length ? html`<p class="small"><span class="muted">Compromises this stakeholder has accepted before:</span> ${sc.compromiseExamples.join('; ')}</p>` : ''}
        <label for="wg-a-${i}">Your pre-answer</label><textarea id="wg-a-${i}" data-input="wgAnswer" data-id="${b.id}" data-idx="${i}">${c.answer || ''}</textarea>
        <div class="verdict ${r.verdict.kind}" data-testid="wg-verdict"><strong>${PANEL[c.persona] || c.persona}:</strong> ${raw(pill(r.verdict.label, r.verdict.kind))}
        ${r.gaps.length && (c.answer || '').trim() ? html`<ul class="small">${r.gaps.map((g) => html`<li>${g}</li>`)}</ul>` : ''}<div class="hint">Heuristic estimate of how this answer lands, not a measurement.</div></div>
        ${o.whatGoodLooksLike ? html`<details><summary>What a strong answer usually covers</summary><p>${o.whatGoodLooksLike}</p></details>` : ''}
        ${aiConfigured() ? html`<button type="button" data-action="wgAiDraft" data-id="${b.id}" data-idx="${i}">Ask the AI for a draft pre-answer</button>` : ''}${raw(aiBox(c.ai, hashNow, 'wgAiMarkWrong', b.id + '|' + i))}`;
      return objectionCardHtml(o, String(inner));
    }).join(''))}`);
}

registerFeature({
  id: 'wargame',
  wsKey: 'wargame',
  defaults: () => ({ briefs: [] }),
  views: { wargame: viewWargame, wargameBrief: viewWargameBrief },
  nav: [{ view: 'wargame', group: 'Govern', label: 'Stakeholder war-game', order: 1.5, also: ['wargameBrief'] }],
  inputs: {
    wgField(v, ds) { S.ui.wargame = S.ui.wargame || {}; S.ui.wargame[ds.field] = v; return false; },
    wgLevel(v, ds) { S.ui.wargame = S.ui.wargame || {}; S.ui.wargame.level = S.ui.wargame.level || {}; S.ui.wargame.level[ds.field] = v; return false; },
    wgFrom(v) {
      const subj = subjectFor(v);
      S.ui.wargame = S.ui.wargame || {};
      if (subj) { S.ui.wargame.title = subj.title; S.ui.wargame.proposal = subj.text; S.ui.wargame.sourceRef = subj.ref; }
      return true;
    },
    wgProposal(v, ds) { getBrief(ds.id).proposal = v; save(); return false; },
    wgAnswer(v, ds) { getBrief(ds.id).cards[+ds.idx].answer = v; save(); return false; },
  },
  actions: {
    wgCreate() {
      const f = S.ui.wargame || {};
      const proposal = String(f.proposal || '').trim();
      if (words(proposal) < 15) { flash('Describe the proposal in at least 15 words: scope, cost, timeline, rollback and owner.', 'error'); render(); return; }
      const meeting = MEETINGS[f.meeting] ? f.meeting : 'arb';
      const title = String(f.title || '').trim() || proposal.split('\n')[0].slice(0, 60);
      const b = { id: uid('wg'), title, meeting, level: Object.assign({}, f.level || {}), proposal, sourceRef: f.sourceRef || '', createdAt: new Date().toISOString(), cards: wargameSelect(proposal, meeting, f.level) };
      wargameBriefs().push(b); S.ui.wargame = {}; save(); go('wargameBrief', { id: b.id });
    },
    async wgExport(ds) {
      await settle();
      const b = getBrief(ds.id);
      const { md, redactions } = briefMarkdown(b);
      downloadFile('defensive-brief-' + todayISO() + '.md', md, 'text/markdown');
      flash('Downloaded the brief' + (redactions ? ', with ' + plural(redactions, 'redaction') + ' from your Portfolio terms and the built-in rules' : '') + '.'); render();
    },
    wgPrint() { window.print(); },
    wgDelAsk(ds) { S.ui.wgDel = ds.id; render(); },
    wgDelCancel() { S.ui.wgDel = null; render(); },
    wgDelete(ds) { S.ui.wgDel = null; S.ws.wargame.briefs = wargameBriefs().filter((x) => x.id !== ds.id); save(); flash('Brief deleted.'); go('wargame'); },
    async wgAiDraft(ds) {
      const b = getBrief(ds.id); const c = b.cards[+ds.idx]; const o = libItem('objections', c.cardId); const sc = (o && o.stakeholderContext) || {};
      const res = await aiCall('You help a senior cloud leader prepare for a ' + (MEETINGS[b.meeting] || MEETINGS.arb).label + '. The ' + (PANEL[c.persona] || c.persona) + ' has budget authority: ' + (sc.budgetAuthority || 'n/a') + '. Timing: ' + (sc.fiscalTiming || 'n/a') + '. Leverage: ' + (sc.leverage || []).join('; ') + '. Draft a pre-answer to their objection in under 120 words: answer directly, give one number, own one trade-off, offer one compromise, end with an owner and a date. Use only facts in the proposal; write [fill in] where a fact is missing.', 'Proposal: ' + b.proposal + '\nObjection: ' + (o ? o.prompt : ''));
      c.ai = aiResultRecord(res, artifactHash({ prompt: o ? o.prompt : '', proposal: b.proposal, answer: c.answer || '' })); save(); render();
    },
    wgAiMarkWrong(ds) { const [id, i] = ds.ref.split('|'); const c = getBrief(id).cards[+i]; if (c.ai) c.ai.markedWrong = !c.ai.markedWrong; save(); render(); },
  },
});
