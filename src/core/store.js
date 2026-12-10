/* Local-only storage: IndexedDB, with seven daily backups.
 * Keys: ws (workspace), backups (array of {day, at, ws}),
 * safety (copies taken before a restore or import), packs (imported pack envelopes), device (theme + AI settings). */
const DB_NAME = 'cloud-boardroom';
const DB_STORE = 'kv';
const MAX_BACKUPS = 7;
let _db = null;
const _mem = {};      // fallback when IndexedDB is unavailable
let _saveTimer = null;
let _savePromise = Promise.resolve();

function idbOpen() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function idbGet(key) {
  if (!_db) return Promise.resolve(clone(_mem[key]));
  return new Promise((resolve, reject) => {
    const r = _db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(key);
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
}
/* A full disk aborts the transaction rather than raising an error on it, so both must reject. */
function txDone(tx, resolve, reject) {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error || new Error('The browser refused to store the data'));
}
function idbSet(key, value) {
  if (!_db) { _mem[key] = clone(value); return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    const tx = _db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(value, key);
    txDone(tx, resolve, reject);
  });
}

async function storeInit() {
  try { _db = await idbOpen(); S.storage = 'indexeddb'; }
  catch (e) { _db = null; S.storage = 'memory'; }
}

/* What this tab last read from or wrote to storage. If storage has moved on, another tab saved. */
let _base = null;
let _rev = null;
let _channel = null;
function markSynced(ws) { _base = clone(ws); _rev = ws.updatedAt; }

/* Save, or (write = false) just pick up another tab's changes. Reading, merging and writing happen in one
 * transaction, so no other tab can save in between and have its work overwritten. */
function commitWs(write) {
  if (!_db) { if (write) { S.ws.updatedAt = new Date().toISOString(); _mem.ws = clone(S.ws); } return Promise.resolve(false); }
  return new Promise((resolve, reject) => {
    let merged = false, failure = null, written = null;
    const tx = _db.transaction(DB_STORE, 'readwrite');
    const os = tx.objectStore(DB_STORE);
    // Only a completed transaction counts as saved: a full disk can still cancel it after the put succeeds.
    txDone(tx, () => { if (written) markSynced(written); resolve(merged); }, (e) => reject(failure || e));
    const req = os.get('ws');
    req.onsuccess = () => {
      try {
        const stored = req.result;
        if (stored && stored.updatedAt !== _rev) {
          const theirs = migrateWs(stored); // throws if a newer version of the app wrote it: never overwrite that
          merged = !_base || !sameValue(Object.assign({}, theirs, { updatedAt: '' }), Object.assign({}, _base, { updatedAt: '' }));
          if (merged) syncInto(_base || undefined, S.ws, theirs);
          if (!write) { _base = theirs; _rev = stored.updatedAt; }
        }
        if (!write) return;
        S.ws.updatedAt = new Date().toISOString();
        const snapshot = clone(S.ws);
        os.put(snapshot, 'ws');
        written = snapshot;
      } catch (e) { failure = e; tx.abort(); }
    };
  });
}

/* Problems with saving stay on screen until they are over. The banner sits outside #app, so showing it
 * never re-renders a form someone is typing in. */
function showSaveBanner() {
  const el = document.getElementById('save-banner');
  if (!el) return;
  let out = '';
  if (S.locked) out = html`<strong>Your saved work could not be opened, so it has been left untouched.</strong> ${S.locked.reason}. Nothing you do here is being saved. If you have a newer copy of this app, open that instead.
    <div class="row"><button type="button" data-action="downloadUnreadable">Download the saved data</button><button type="button" data-action="startFresh">Start fresh and keep a copy</button></div>`;
  else if (S.saveError) out = html`<strong>Your latest changes are not saved.</strong> ${S.saveError}. Keep this tab open and export your workspace now.
    <div class="row"><button type="button" data-action="retrySave">Try again</button><button type="button" data-action="exportWs">Export workspace</button></div>`;
  el.hidden = !out;
  el.innerHTML = String(out);
}
function setSaveError(e) {
  const msg = e ? (e.name === 'QuotaExceededError' ? 'This browser has run out of storage space' : String(e.message || e)) : null;
  if (msg === (S.saveError || null)) return;
  S.saveError = msg; showSaveBanner();
}

/* Debounced save of the workspace. */
function save() {
  _changes++;
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(flushSave, 120);
}
/* Save now, after any save already running. Returns true once stored. A failure never throws: it shows the
 * banner, and the work stays in memory. */
function flushSave() {
  clearTimeout(_saveTimer);
  _savePromise = _savePromise.then(writeNow);
  return _savePromise;
}
async function writeNow() {
  if (S.locked) return false;
  const upTo = _changes;
  try {
    const merged = await commitWs(true);
    _stored = upTo;
    if (merged && S.booted) render();
    await backupDaily(clone(S.ws));
    setSaveError(null);
  } catch (e) { console.warn('Save failed', e); setSaveError(e); return false; }
  if (_channel) _channel.postMessage('saved');
  askToKeepStorage();
  return true;
}
/* Pick up work saved in another tab, without writing anything. */
async function pullSaved() {
  if (S.locked || !S.booted) return;
  try { if (await commitWs(false)) render(); } catch (e) { setSaveError(e); }
}
/* A page that is closing cannot finish the read-merge-write save, but it can still start one plain write. So the
 * last edits go to a key of their own, where they cannot overwrite anything, and the next start merges them in. */
const UNSAVED = 'unsaved-';
let _changes = 0, _stored = 0;   // edits made, and the edit count covered by the last successful save
const _tabId = uid('tab');
function keepUnsaved() {
  if (!_db || S.locked || _changes === _stored) return;
  try {
    const tx = _db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put({ base: _base, ws: S.ws }, UNSAVED + _tabId);
    if (tx.commit) tx.commit(); // a reload cancels any transaction that is still open
  } catch (e) { /* closing anyway */ }
}
function idbUnsavedKeys() {
  if (!_db) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const r = _db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAllKeys();
    r.onsuccess = () => resolve(r.result.filter((k) => String(k).startsWith(UNSAVED))); r.onerror = () => reject(r.error);
  });
}
function idbDelete(keys) {
  if (!_db || !keys.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = _db.transaction(DB_STORE, 'readwrite');
    keys.forEach((k) => tx.objectStore(DB_STORE).delete(k));
    txDone(tx, resolve, reject);
  });
}
/* On start: stored work wins where both changed the same field, because it may have been edited since. */
async function absorbUnsaved() {
  if (S.locked) return;
  try {
    const keys = await idbUnsavedKeys();
    for (const k of keys) { const u = await idbGet(k); if (u && u.ws) syncInto(u.base || undefined, S.ws, u.ws); }
    if (keys.length && await flushSave()) await idbDelete(keys);
  } catch (e) { console.warn('Could not recover the last edits', e); }
}
function watchOtherTabs() {
  window.addEventListener('pagehide', keepUnsaved);
  window.addEventListener('pageshow', (e) => { if (e.persisted) { idbDelete([UNSAVED + _tabId]).catch(() => {}); pullSaved().then(flushSave); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); else pullSaved(); });
  if (!('BroadcastChannel' in window)) return;
  _channel = new BroadcastChannel(DB_NAME);
  _channel.onmessage = (m) => { if (m.data === 'reset') { S.locked = { reason: 'All data was deleted in another tab' }; location.reload(); } else pullSaved(); };
}
/* Ask the browser not to clear this site's data on its own. Only once there is a real call worth keeping,
 * because some browsers show a prompt. */
let _askedToKeep = false;
function askToKeepStorage() {
  if (_askedToKeep || !navigator.storage || !navigator.storage.persist) return;
  if (!(S.ws.decisions.items || []).some((d) => !d.sample && d.status !== 'open')) return;
  _askedToKeep = true;
  navigator.storage.persist().catch(() => { /* the encrypted-backup reminder covers this */ });
}
/* Wait for any pending save (used by tests and before export). */
async function settle() { await flushSave(); }

async function backupDaily(snapshot) {
  const day = todayISO();
  let backups = (await idbGet('backups')) || [];
  const entry = { day, at: new Date().toISOString(), ws: snapshot };
  if (backups.length && backups[backups.length - 1].day === day) backups[backups.length - 1] = entry;
  else backups.push(entry);
  while (backups.length > MAX_BACKUPS) backups.shift();
  await idbSet('backups', backups);
  S.backupsList = backups.map((b) => ({ day: b.day, at: b.at, decisions: (b.ws.decisions && b.ws.decisions.items || []).length }));
}
async function listBackups() { return ((await idbGet('backups')) || []).map((b) => ({ day: b.day, at: b.at, decisions: (b.ws.decisions && b.ws.decisions.items || []).length })); }
/* Safety copies: taken just before anything replaces or merges into the workspace. Unreadable originals are
 * kept as they were (raw) and are never pushed out by newer copies. */
const MAX_SAFETY = 5;
function safetySummary(list) { return list.map((c) => ({ id: c.id, at: c.at, reason: c.reason, raw: !!c.raw, decisions: c.raw ? null : (c.ws.decisions.items || []).length })); }
async function addSafetyCopy(reason, ws, rawCopy) {
  const list = (await idbGet('safety')) || [];
  list.push({ id: uid('safe'), at: new Date().toISOString(), reason, raw: !!rawCopy, ws: clone(ws) });
  const normal = list.filter((c) => !c.raw);
  const drop = new Set(normal.slice(0, Math.max(0, normal.length - MAX_SAFETY)));
  const keep = list.filter((c) => !drop.has(c));
  await idbSet('safety', keep);
  S.safetyList = safetySummary(keep);
}
async function replaceWs(ws, reason) {
  const next = migrateWs(ws);
  await addSafetyCopy(reason, S.ws);
  S.ws = next;
  if (!(await flushSave())) throw new Error('Restored on screen, but it could not be saved');
}
async function restoreBackup(day) {
  const b = ((await idbGet('backups')) || []).find((x) => x.day === day);
  if (!b) throw new Error('No backup for ' + day);
  await replaceWs(b.ws, 'Before restoring the backup from ' + day);
}
async function getSafetyCopy(id) {
  const c = ((await idbGet('safety')) || []).find((x) => x.id === id);
  if (!c) throw new Error('Safety copy not found');
  return c;
}

async function saveDevice() { try { await idbSet('device', S.device); } catch (e) { setSaveError(e); } }
async function savePacks() { await idbSet('packs', S.packs); }
