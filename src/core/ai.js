/* Optional AI, bring-your-own-key. Off unless a key is set on this device.
 * Everything sent is redacted first. Results are labelled AI, can be marked wrong,
 * and go stale when the artifact they describe changes (hash comparison). */
function aiConfigured() { const a = S.device.ai || {}; return !!(a.key && a.model && (a.provider === 'anthropic' || a.baseUrl)); }

/* Pre-send preview: shows exactly what will leave the device (after redaction) and waits for the user.
 * On by default; can be switched off in Settings & data. Nothing is sent if the user cancels. */
function aiConfirmSend(text) {
  if (S.device.ai.previewBeforeSend === false) return Promise.resolve(true);
  return new Promise((resolve) => { S.ui.aiPreview = { text, resolve }; render(); const b = document.querySelector('[data-action="aiPreviewSend"]'); if (b) b.focus(); });
}
function aiPreviewPanel() {
  const p = S.ui.aiPreview;
  if (!p) return '';
  return String(html`<section class="card" role="dialog" aria-modal="false" aria-labelledby="aip-h" data-testid="ai-preview" style="border:2px solid var(--primary)">
    <h2 id="aip-h">Review what will be sent to the AI provider</h2>
    <p class="small">This is the exact text, after redaction. Redaction is pattern-based and cannot recognise every person, customer or project name. If anything here should not leave this device, cancel and add it to your redaction terms in Portfolio.</p>
    <pre data-testid="ai-preview-text" style="max-height:40vh;overflow:auto">${p.text}</pre>
    <div class="row"><button type="button" class="primary" data-action="aiPreviewSend">Send to provider</button><button type="button" data-action="aiPreviewCancel">Cancel — send nothing</button></div></section>`);
}

async function aiCall(system, userText) {
  const a = S.device.ai;
  if (!aiConfigured()) throw new Error('AI is not configured. Add a provider, model and key in Settings & data.');
  const red = redactText(userText);
  if (!(await aiConfirmSend(red.text))) { const e = new Error('AI request cancelled. Nothing was sent.'); e.cancelled = true; throw e; }
  let url, headers, body, pick;
  if (a.provider === 'anthropic') {
    url = a.baseUrl || 'https://api.anthropic.com/v1/messages';
    headers = { 'content-type': 'application/json', 'x-api-key': a.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
    body = { model: a.model, max_tokens: 900, system, messages: [{ role: 'user', content: red.text }] };
    pick = (j) => (j.content || []).map((c) => c.text || '').join('\n');
  } else {
    url = a.baseUrl.replace(/\/$/, '') + (/\/chat\/completions$/.test(a.baseUrl) ? '' : '/chat/completions');
    headers = { 'content-type': 'application/json', authorization: 'Bearer ' + a.key };
    body = { model: a.model, max_tokens: 900, messages: [{ role: 'system', content: system }, { role: 'user', content: red.text }] };
    pick = (j) => ((j.choices || [])[0] || {}).message ? j.choices[0].message.content : '';
  }
  if (!/^https:\/\//.test(url)) throw new Error('AI endpoint must use https');
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!res.ok) throw new Error('AI request failed: HTTP ' + res.status);
  const text = pick(await res.json());
  return { text: String(text || '').trim(), redactions: red.hits };
}

/* Hash of the fields an AI result describes, to detect staleness. */
function artifactHash(obj) { return sha256(canonical(obj)); }

function aiResultRecord(result, hash) {
  return { text: result.text, at: new Date().toISOString(), hash, provider: S.device.ai.provider, model: S.device.ai.model, markedWrong: false, redactions: result.redactions };
}

/* Render a stored AI result with labels. */
function aiBox(ai, currentHash, markAction, ref) {
  if (!ai) return '';
  const stale = ai.hash !== currentHash;
  const red = Object.entries(ai.redactions || {}).map(([k, v]) => k + '×' + v).join(', ');
  return '<div class="ai-box' + (stale ? ' stale' : '') + '" data-testid="ai-box">' +
    '<div class="row">' + pill('AI', 'ai') + (stale ? pill('Stale — the artifact changed after this feedback', 'warn') : '') + (ai.markedWrong ? pill('Marked wrong by you', 'danger') : '') +
    '<span class="muted small">' + esc(ai.model + ' · ' + fmtDate(ai.at)) + (red ? ' · redacted before sending: ' + esc(red) : '') + '</span></div>' +
    '<div style="margin-top:.5rem">' + escMultiline(ai.text) + '</div>' +
    '<div class="row" style="margin-top:.5rem"><button type="button" data-action="' + esc(markAction) + '" data-ref="' + esc(ref) + '">' + (ai.markedWrong ? 'Unmark' : 'Mark AI feedback wrong') + '</button></div></div>';
}
