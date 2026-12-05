/* Encrypted backup: the workspace export, sealed with a passphrase the app never stores.
 * PBKDF2-SHA-256 (600,000 iterations) derives an AES-256-GCM key; GCM's tag means a wrong passphrase
 * or a changed byte fails loudly instead of restoring garbage. Runs offline with WebCrypto. */
const VAULT_FORMAT = 'cloud-boardroom-encrypted-backup';
const VAULT_ITERATIONS = 600000;
const VAULT_MIN_PASS = 12;

function vaultAvailable() { return !!(window.crypto && crypto.subtle && crypto.getRandomValues); }
function b64(bytes) { let s = ''; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(str) { const s = atob(str); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

async function vaultKey(pass, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function sealJson(obj, pass) {
  if (!vaultAvailable()) throw new Error('This browser does not offer WebCrypto here, so it cannot encrypt. Use the plain export and store it somewhere safe.');
  if (String(pass || '').length < VAULT_MIN_PASS) throw new Error('Use a passphrase of at least ' + VAULT_MIN_PASS + ' characters.');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await vaultKey(pass, salt, VAULT_ITERATIONS);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return { format: VAULT_FORMAT, version: 1, createdAt: new Date().toISOString(), appVersion: APP.version,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: VAULT_ITERATIONS, salt: b64(salt) }, cipher: { name: 'AES-GCM', iv: b64(iv) }, ciphertext: b64(ct) };
}

async function openJson(env, pass) {
  if (!env || env.format !== VAULT_FORMAT) throw new Error('Not an encrypted CLOUD BOARDROOM backup.');
  if (!vaultAvailable()) throw new Error('This browser does not offer WebCrypto here, so it cannot decrypt.');
  try {
    const key = await vaultKey(pass, unb64(env.kdf.salt), env.kdf.iterations);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.cipher.iv) }, key, unb64(env.ciphertext));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { throw new Error('Wrong passphrase, or the file has been changed.'); }
}
