/* Settings & data: theme, workspace export/import, backups, content updates (pack import with dry run), optional AI. */
function workspaceExport() {
  return { format: 'cloud-boardroom-workspace', schema: APP.schema, appVersion: APP.version, exportedAt: new Date().toISOString(), ws: clone(S.ws) };
}

/* Merge an imported workspace into the current one. Features may provide mergeImport(current, incoming, tally);
 * otherwise mergeImported() applies. Everything is checked before anything changes.
 * Returns { kept }: records that differ on both sides where this device's copy stayed. */
function importWorkspace(obj) {
  const src = obj && obj.format === 'cloud-boardroom-workspace' ? obj.ws : obj;
  if (!isPlain(src) || !Object.keys(src).some((k) => WS_KEYS[k])) throw new Error('This is not a CLOUD BOARDROOM workspace file');
  const incoming = migrateWs(src);
  const damaged = (what) => new Error('The file is damaged (' + what + '). Nothing was imported');
  for (const k of Object.keys(WS_KEYS)) {
    if (!isPlain(incoming[k])) throw damaged(k);
    const want = WS_KEYS[k]();
    for (const f of Object.keys(want)) {
      const v = incoming[k][f];
      if (v == null) incoming[k][f] = want[f];
      else if (Array.isArray(v) !== Array.isArray(want[f]) || typeof v !== typeof want[f]) throw damaged(k + '.' + f);
    }
  }
  const tally = { kept: 0 }, next = {};
  for (const f of FEATURES) if (f.wsKey) next[f.wsKey] = (f.mergeImport || mergeImported)(S.ws[f.wsKey], incoming[f.wsKey], tally);
  Object.assign(S.ws, next);
  return tally;
}
/* Import as the user sees it: keep a safety copy, merge, save, and say what happened. */
async function importAndSave(obj, label) {
  await addSafetyCopy('Before importing a workspace', S.ws);
  const { kept } = importWorkspace(obj);
  const ok = await flushSave();
  flash(label + (kept ? ' ' + plural(kept, 'item') + ' differed on both sides, so this device\'s version was kept.' : '') + (ok ? '' : ' It is not saved yet.'), ok ? 'info' : 'error');
}
FEATURES.find((f) => f.id === 'decisions').mergeImport = (cur, inc) => {
  const byId = new Map(cur.items.map((d) => [d.id, d]));
  for (const d of inc.items) { const ex = byId.get(d.id); if (!ex || String(d.updatedAt) > String(ex.updatedAt)) byId.set(d.id, normalizeDecision(d)); }
  return Object.assign({}, cur, { items: Array.from(byId.values()) });
};

/* Encrypted backup: download and restore. The passphrase lives only in the form field, never in state. */
function encryptedBackupHtml() {
  const last = S.device.lastEncryptedBackup;
  const pend = S.ui.vaultPending;
  if (!vaultAvailable()) return '<h3>Encrypted backup</h3><p class="small muted">This browser does not offer encryption on this page. Use Export workspace and keep the file somewhere safe.</p>';
  return '<h3>Encrypted backup</h3><p class="small">One file you can keep in cloud storage or on a USB key. It is sealed with a passphrase (AES-256-GCM, PBKDF2) that this app never stores: lose the passphrase and the backup cannot be opened by anyone, including you.</p>' +
    '<p class="small muted" data-testid="last-encrypted">' + (last ? 'Last encrypted backup from this device: ' + esc(fmtDate(last)) + '.' : 'No encrypted backup made from this device yet.') + '</p>' +
    (pend ? '<div class="card" data-testid="vault-restore"><p><strong>Encrypted backup selected</strong> <span class="muted small">(made ' + esc(fmtDate(pend.createdAt)) + ')</span>. Enter its passphrase to decrypt and merge it into this workspace.</p>' +
      '<label for="vault-open-pass">Passphrase</label><input type="password" id="vault-open-pass" autocomplete="off">' +
      '<div class="row"><button type="button" class="primary" data-action="vaultOpen">Decrypt and import</button><button type="button" data-action="vaultCancel">Cancel</button></div></div>' : '') +
    '<div class="grid"><div><label for="vault-pass">Passphrase <span class="hint">at least ' + VAULT_MIN_PASS + ' characters</span></label><input type="password" id="vault-pass" autocomplete="new-password"></div>' +
    '<div><label for="vault-pass2">Repeat it</label><input type="password" id="vault-pass2" autocomplete="new-password"></div></div>' +
    '<div class="row"><button type="button" data-action="vaultSeal">Download encrypted backup</button><span class="small muted">To restore, use Import workspace and pick the backup file.</span></div>';
}

/* Restoring replaces the whole workspace, so it asks once. */
function restoreButtons(action, ref) {
  if (S.ui.confirmRestore !== ref) return '<button type="button" data-action="askRestore" data-ref="' + esc(ref) + '">Restore</button>';
  return '<span class="small">Replace everything you have now? A safety copy is kept.</span> <button type="button" class="primary" data-action="' + action + '" data-ref="' + esc(ref) + '">Yes, restore</button> <button type="button" data-action="cancelRestore">Cancel</button>';
}

function viewSettings() {
  const core = S.packStatus.core || {};
  const bundled = S.bundledPacks || [];
  const pv = S.ui.packPreview;
  const ai = S.device.ai;
  const backups = S.backupsList || [], safety = S.safetyList || [];
  const diffList = (arr, cls) => arr.length ? '<ul class="' + cls + '">' + arr.slice(0, 60).map((x) => '<li>' + esc(x.collection + ': ' + x.title) + (x.reason ? ' <span class="muted small">(' + esc(x.reason) + ')</span>' : '') + '</li>').join('') + (arr.length > 60 ? '<li>…and ' + (arr.length - 60) + ' more</li>' : '') + '</ul>' : '<p class="muted small">None.</p>';
  return pageHead('Settings & data', 'Everything stays on this device. No account, no server, no telemetry.') +
    '<section class="card"><h2>Appearance</h2><div class="row">' + ['light', 'dark'].map((t) => '<label class="inline"><input type="radio" name="theme" data-input="setTheme" value="' + t + '"' + (S.device.theme === t ? ' checked' : '') + '> ' + (t === 'light' ? 'Light' : 'Dark') + '</label>').join('') + '</div>' +
      '<p class="small muted">Fonts: the app uses your system font stack. No web fonts are bundled, so typography varies a little by device.</p></section>' +

    '<section class="card"><h2>Workspace</h2><p class="small muted">Your decisions, outcomes, attempts and settings for redaction. The AI key is never included.</p>' +
      '<div class="row"><button type="button" data-action="exportWs">Export workspace</button><label class="btn" for="ws-file">Import workspace…</label><input type="file" id="ws-file" accept="application/json,.json" data-input="wsFile" class="sr-only"></div>' +
      encryptedBackupHtml() +
      '<h3>Daily backups (last ' + MAX_BACKUPS + ')</h3><p class="small muted">These live in this browser. Clearing site data removes them, so keep an encrypted backup somewhere else too.</p>' + (backups.length ? '<ul data-testid="backups">' + backups.slice().reverse().map((b) => '<li>' + esc(b.day) + ' · ' + plural(b.decisions, 'decision') + ' ' + restoreButtons('restoreBackup', b.day) + '</li>').join('') + '</ul>' : '<p class="muted small">No backups yet. One is kept per day, automatically.</p>') +
      (safety.length ? '<h3>Safety copies</h3><p class="small muted">Taken automatically just before a restore or an import, so you can go back.</p><ul data-testid="safety">' + safety.slice().reverse().map((c) => '<li>' + esc(new Date(c.at).toLocaleString() + ' · ' + c.reason) + ' ' + (c.raw ? '<button type="button" data-action="downloadSafety" data-ref="' + esc(c.id) + '">Download</button>' : esc('· ' + plural(c.decisions, 'decision')) + ' ' + restoreButtons('restoreSafety', c.id)) + '</li>').join('') + '</ul>' : '') + '</section>' +

    '<section class="card"><h2>Content updates</h2>' +
      '<p class="small" data-testid="core-pack">Core pack ' + esc(core.packVersion || '?') + ': ' + (core.ok ? pill('checksum verified', 'ok') : pill('not verified', 'danger')) + ' <span class="mono small">' + esc(String(core.checksum || '').slice(0, 16)) + '…</span></p>' +
      (bundled.length ? '<h3>Bundled packs (included automatically)</h3>' + bundled.map((p) => {
        const st = S.packStatus[p.packId] || {};
        const cnt = Object.entries(st.counts || {}).filter(([, v]) => v).map(([k, v]) => v + ' ' + k).join(', ');
        return '<p class="small" data-testid="bundled-pack">' + pill('bundled', 'ok') + ' ' + esc(p.title + ' · ' + p.packId + ' ' + p.packVersion + ' · published ' + p.publishedAt) + ' ' + (st.ok ? pill('checksum verified', 'ok') : pill('not verified', 'danger')) + (cnt ? ' <span class="muted">' + esc(cnt) + '</span>' : '') + '</p>';
      }).join('') : '') +
      '<label class="btn" for="pack-file">Import a content pack…</label><input type="file" id="pack-file" accept="application/json,.json" data-input="packFile" class="sr-only">' +
      (pv ? '<div class="card" style="margin-top:1rem" data-testid="pack-preview"><h3>Dry run: ' + esc(pv.env.title || pv.env.packId || 'pack') + ' ' + esc(pv.env.packVersion || '') + '</h3>' +
        (pv.validation.ok ? '<p>' + pill('checksum verified', 'ok') + ' ' + pill('valid', 'ok') + '</p>' : '<div class="flash error" role="alert"><strong>Rejected.</strong><ul>' + pv.validation.errors.slice(0, 20).map((e) => '<li>' + esc(e) + '</li>').join('') + '</ul></div>') +
        (pv.validation.warnings.length ? '<ul class="small">' + pv.validation.warnings.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '') +
        (pv.diff ? '<div class="grid"><div><h4 class="diff-added">Added (' + pv.diff.added.length + ')</h4>' + diffList(pv.diff.added, 'diff-added') + '</div><div><h4 class="diff-changed">Changed (' + pv.diff.changed.length + ')</h4>' + diffList(pv.diff.changed, 'diff-changed') + '</div><div><h4 class="diff-unchanged">Unchanged (' + pv.diff.unchanged.length + ')</h4><p class="small muted">' + pv.diff.unchanged.length + ' item(s)</p>' + (pv.diff.skipped.length ? '<h4>Skipped (' + pv.diff.skipped.length + ')</h4>' + diffList(pv.diff.skipped, '') : '') + '</div></div>' : '') +
        '<div class="row"><button type="button" class="primary" data-action="mergePack"' + (pv.validation.ok ? '' : ' disabled') + '>Merge into library</button><button type="button" data-action="cancelPack">Cancel</button></div></div>' : '') +
      '<h3>Installed packs</h3>' + (S.packs.length ? '<ul>' + S.packs.map((p) => {
        const alsoBundled = bundled.some((b) => b.packId === p.packId);
        return '<li>' + esc(p.title + ' · ' + p.packId + ' ' + p.packVersion + ' · published ' + p.publishedAt) + (alsoBundled ? ' <span class="muted small">(also bundled — content already included)</span>' : '') + ' <button type="button" data-action="removePack" data-id="' + esc(p.packId) + '">Remove</button></li>';
      }).join('') + '</ul>' : '<p class="muted small">Only the core pack and bundled packs.</p>') + '</section>' +

    '<section class="card"><h2>Optional AI</h2><p class="small">Off by default. The app is fully usable without it. With your own key, AI feedback is labelled as AI, can be marked wrong, and goes stale when you edit. Text is redacted before it is sent. ' +
      '<strong>The key is stored on this device only and is never exported.</strong></p>' +
      '<div class="grid"><div><label for="ai-provider">Provider</label><select id="ai-provider" data-input="aiField" data-field="provider"><option value="anthropic"' + (ai.provider === 'anthropic' ? ' selected' : '') + '>Anthropic</option><option value="openai"' + (ai.provider === 'openai' ? ' selected' : '') + '>OpenAI-compatible</option><option value="proxy"' + (ai.provider === 'proxy' ? ' selected' : '') + '>Proxy (OpenAI-compatible)</option></select></div>' +
      '<div><label for="ai-model">Model <span class="hint">as named by your provider</span></label><input type="text" id="ai-model" data-input="aiField" data-field="model" value="' + esc(ai.model) + '"></div>' +
      '<div><label for="ai-base">Endpoint URL <span class="hint">' + (ai.provider === 'anthropic' ? 'optional' : 'required, https') + '</span></label><input type="url" id="ai-base" data-input="aiField" data-field="baseUrl" value="' + esc(ai.baseUrl) + '" placeholder="https://"></div>' +
      '<div><label for="ai-key">API key</label><input type="password" id="ai-key" autocomplete="off" data-input="aiField" data-field="key" value="' + esc(ai.key) + '"><p class="hint" data-testid="key-disclosure">Stored <strong>unencrypted</strong> in this browser\'s storage on this device. Anyone with access to this browser profile can read it. Never exported. Use a key with a spending limit, and remove it when you are done.</p></div></div>' +
      '<p class="small" data-testid="redaction-disclosure"><strong>Redaction is pattern-based.</strong> Before anything is sent it replaces email addresses, IP addresses, 12-digit account ids, ARNs, access keys, GUIDs, host names, phone numbers, company names with a legal suffix, and your own redaction terms. It cannot recognise every person, customer or project name: add those as redaction terms in Portfolio.</p>' +
      '<label class="inline"><input type="checkbox" id="ai-preview" data-input="aiField" data-field="previewBeforeSend"' + (ai.previewBeforeSend !== false ? ' checked' : '') + '> Show me exactly what will be sent, and wait for my approval, before every AI request (recommended)</label>' +
      '<div class="row" style="margin-top:.5rem">' + (aiConfigured() ? pill('AI on', 'ai') : pill('AI off')) + '<button type="button" data-action="clearAiKey">Remove key from this device</button></div></section>' +

    '<section class="card"><h2>Reset</h2>' + (S.ui.confirmReset ? '<p>This deletes every decision, outcome, backup, safety copy and imported pack on this device, and your AI key. Export first if you want to keep anything.</p><div class="row"><button type="button" class="danger" data-action="resetAll">Delete everything on this device</button><button type="button" data-action="cancelReset">Cancel</button></div>' : '<button type="button" class="danger" data-action="askReset">Reset all data…</button>') + '</section>' +
    '<p class="small muted">CLOUD BOARDROOM ' + esc(APP.version) + ' · workspace schema ' + APP.schema + ' · cases are synthetic or generated practice and marked draft.</p>';
}

async function handlePackFile(file) {
  const text = await readFileText(file);
  let env;
  try { env = JSON.parse(text); } catch (e) { S.ui.packPreview = { env: { title: file.name }, validation: { ok: false, errors: ['Not valid JSON: ' + e.message], warnings: [] }, diff: null }; render(); return; }
  const validation = validatePack(env);
  S.ui.packPreview = { env, validation, diff: validation.ok ? diffPack(env, S.lib) : null };
  render();
}

registerFeature({
  id: 'settings',
  views: { settings: viewSettings },
  nav: [{ view: 'settings', group: 'Data', label: 'Settings & data', order: 1 }],
  inputs: {
    setTheme(v) { S.device.theme = v; document.documentElement.dataset.theme = v; saveDevice(); return true; },
    aiField(v, ds) { S.device.ai[ds.field] = v; saveDevice(); return ds.field === 'provider' || ds.field === 'previewBeforeSend'; },
    packFile(v, ds, el) { const f = el.files && el.files[0]; if (f) handlePackFile(f).catch((e) => { flash(e.message, 'error'); render(); }); el.value = ''; return false; },
    wsFile(v, ds, el) {
      const f = el.files && el.files[0]; el.value = '';
      if (!f) return false;
      readFileText(f).then((t) => {
        const obj = JSON.parse(t);
        if (obj && obj.format === VAULT_FORMAT) { S.ui.vaultPending = obj; flash('Encrypted backup selected. Enter its passphrase below.'); render(); const el = document.getElementById('vault-open-pass'); if (el) el.focus(); return; }
        return importAndSave(obj, 'Workspace imported and merged.').then(() => render());
      }).catch((e) => { flash('Import failed: ' + e.message, 'error'); render(); });
      return false;
    },
  },
  actions: {
    async exportWs() { await settle(); downloadFile('cloud-boardroom-workspace-' + todayISO() + '.json', JSON.stringify(workspaceExport(), null, 2)); flash('Workspace exported. Your AI key was not included.'); render(); },
    async vaultSeal() {
      const a = document.getElementById('vault-pass'), b = document.getElementById('vault-pass2');
      const pass = a ? a.value : '';
      if (pass !== (b ? b.value : '')) { flash('The two passphrases do not match.', 'error'); render(); return; }
      try {
        await settle();
        const env = await sealJson(workspaceExport(), pass);
        downloadFile('cloud-boardroom-encrypted-' + todayISO() + '.json', JSON.stringify(env));
        S.device.lastEncryptedBackup = new Date().toISOString(); saveDevice();
        flash('Encrypted backup downloaded. Store the passphrase separately: without it the file cannot be opened.');
      } catch (e) { flash(e.message, 'error'); }
      render();
    },
    async vaultOpen() {
      const env = S.ui.vaultPending; const el = document.getElementById('vault-open-pass');
      if (!env) return;
      try { const obj = await openJson(env, el ? el.value : ''); await importAndSave(obj, 'Encrypted backup decrypted and merged.'); S.ui.vaultPending = null; }
      catch (e) { flash(e.message, 'error'); }
      render();
    },
    vaultCancel() { S.ui.vaultPending = null; render(); },
    askRestore(ds) { S.ui.confirmRestore = ds.ref; render(); },
    cancelRestore() { S.ui.confirmRestore = null; render(); },
    async restoreBackup(ds) { S.ui.confirmRestore = null; await restoreBackup(ds.ref); flash('Restored the backup from ' + ds.ref + '. What you had before is under Safety copies.'); render(); },
    async restoreSafety(ds) { S.ui.confirmRestore = null; const c = await getSafetyCopy(ds.ref); await replaceWs(c.ws, 'Before restoring a safety copy'); flash('Safety copy restored. What you had before is under Safety copies.'); render(); },
    async downloadSafety(ds) { const c = await getSafetyCopy(ds.ref); downloadFile('cloud-boardroom-unreadable-' + todayISO() + '.json', JSON.stringify(c.ws, null, 2)); },
    downloadUnreadable() { downloadFile('cloud-boardroom-unreadable-' + todayISO() + '.json', JSON.stringify(S.locked.stored, null, 2)); },
    async startFresh() {
      await addSafetyCopy('Saved work this app could not read', S.locked.stored, true);
      await idbSet('ws', S.ws); markSynced(S.ws); S.locked = null; showSaveBanner(); await flushSave();
      flash('Started fresh. The original is kept in Settings & data, under Safety copies.'); render();
    },
    async retrySave() { if (await flushSave()) { flash('Saved.'); render(); } },
    async mergePack() {
      const pv = S.ui.packPreview; if (!pv || !pv.validation.ok) return;
      S.packs = S.packs.filter((p) => p.packId !== pv.env.packId).concat([pv.env]);
      await savePacks(); rebuildLibrary();
      flash('Merged ' + pv.diff.added.length + ' added and ' + pv.diff.changed.length + ' changed item(s) from "' + pv.env.title + '". Checksum verified.');
      S.ui.packPreview = null; render();
    },
    cancelPack() { S.ui.packPreview = null; render(); },
    async removePack(ds) { S.packs = S.packs.filter((p) => p.packId !== ds.id); await savePacks(); rebuildLibrary(); flash('Pack removed.'); render(); },
    async clearAiKey() { S.device.ai.key = ''; await saveDevice(); flash('AI key removed from this device.'); render(); },
    askReset() { S.ui.confirmReset = true; render(); },
    cancelReset() { S.ui.confirmReset = false; render(); },
    async resetAll() {
      clearTimeout(_saveTimer); await _savePromise; // a save still running must not put old data back
      S.ws = defaultWs(); S.packs = []; S.ui = {};
      S.device.ai = defaultAi(); delete S.device.lastEncryptedBackup;
      await idbSet('device', S.device); await savePacks(); await idbSet('safety', []); S.safetyList = [];
      await idbDelete(await idbUnsavedKeys()); _changes = _stored = 0;
      S.ws.updatedAt = new Date().toISOString(); await idbSet('ws', S.ws); markSynced(S.ws);
      await idbSet('backups', []); S.backupsList = []; S.locked = null; setSaveError(null); showSaveBanner();
      if (_channel) _channel.postMessage('reset');
      rebuildLibrary(); flash('All data on this device was deleted, including your AI key.'); render();
    },
  },
});
