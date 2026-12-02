/* Local-only storage: IndexedDB, with seven daily backups.
 * Keys: ws (workspace), backups (array of {day, at, ws}), packs (imported pack envelopes), device (theme + AI settings). */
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
function idbSet(key, value) {
  if (!_db) { _mem[key] = clone(value); return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    const tx = _db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(value, key);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
}

async function storeInit() {
  try { _db = await idbOpen(); S.storage = 'indexeddb'; }
  catch (e) { _db = null; S.storage = 'memory'; }
}

/* Debounced save of the workspace. */
function save() {
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(() => { _savePromise = flushSave(); }, 120);
}
async function flushSave() {
  clearTimeout(_saveTimer);
  S.ws.updatedAt = new Date().toISOString();
  const snapshot = clone(S.ws);
  await idbSet('ws', snapshot);
  await backupDaily(snapshot);
}
/* Wait for any pending save (used by tests and before export). */
async function settle() { clearTimeout(_saveTimer); await _savePromise; await flushSave(); }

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
async function restoreBackup(day) {
  const b = ((await idbGet('backups')) || []).find((x) => x.day === day);
  if (!b) throw new Error('No backup for ' + day);
  S.ws = migrateWs(b.ws);
  await flushSave();
}

async function saveDevice() { await idbSet('device', S.device); }
async function savePacks() { await idbSet('packs', S.packs); }
