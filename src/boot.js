/* Boot: storage, device settings, workspace (with migration), core pack + imported packs, first render. */
async function boot() {
  await storeInit();
  const device = await idbGet('device');
  if (device) S.device = Object.assign(S.device, device, { ai: Object.assign({}, S.device.ai, device.ai || {}) });
  else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) S.device.theme = 'dark';
  document.documentElement.dataset.theme = S.device.theme;

  const stored = await idbGet('ws');
  try { S.ws = stored ? migrateWs(stored) : defaultWs(); }
  catch (e) { S.ws = defaultWs(); flash('Stored workspace could not be read (' + e.message + '). Started fresh; your daily backups are still available in Settings & data.', 'error'); }

  loadCorePack();
  loadBundledPacks();
  S.packs = (await idbGet('packs')) || [];
  rebuildLibrary();
  const backups = (await idbGet('backups')) || [];
  S.backupsList = backups.map((b) => ({ day: b.day, at: b.at, decisions: (b.ws.decisions && b.ws.decisions.items || []).length }));

  for (const f of FEATURES) if (f.onBoot) await f.onBoot();
  wireEvents();
  onRoute();
  S.booted = true;
  if (stored) await flushSave(); // take today's backup on first open of the day
  document.getElementById('app').dataset.ready = 'true';
}

/* Test and debugging hooks: read-only view of state plus a way to wait for saves. No network, no telemetry. */
window.CloudBoardroom = { S, settle, redecisionQueue, validatePack, packChecksum, canonical, sha256, redactText, version: APP.version };

boot().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = '<div class="flash error" role="alert">CLOUD BOARDROOM failed to start: ' + esc(e.message) + '</div>';
});
