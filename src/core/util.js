/* Core utilities: escaping, ids, dates, canonical JSON, SHA-256, downloads. */
const APP = { name: 'CLOUD BOARDROOM', schema: 2, version: '1.1.0' };

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
}
/* Escape-by-default HTML. Every ${value} in html`...` is escaped unless it is itself html`...` or raw(...).
 * Arrays are joined; null, undefined and false render as nothing. Forgetting is safe: the default is escaped.
 *   html`<li>${item.title}</li>`             -> escaped text
 *   html`<ul>${items.map((x) => html`<li>${x}</li>`)}</ul>` -> nested, still safe
 *   raw(trustedMarkup)                       -> explicit opt-out, only for markup this code built itself */
class SafeHtml { constructor(s) { this.s = s; } toString() { return this.s; } }
function raw(s) { return new SafeHtml(String(s == null ? '' : s)); }
function htmlValue(v) {
  if (v instanceof SafeHtml) return v.s;
  if (Array.isArray(v)) return v.map(htmlValue).join('');
  if (v == null || v === false) return '';
  return esc(v);
}
function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += htmlValue(vals[i]) + strings[i + 1];
  return new SafeHtml(out);
}
/* Only https links are ever rendered as links; anything else (javascript:, data:, http:) becomes '#'. */
function safeUrl(u) { return /^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? String(u) : '#'; }

/* Escape, then keep line breaks readable. */
function escMultiline(v) { return esc(v).replace(/\n/g, '<br>'); }

function uid(prefix) {
  return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}
function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function num(v, d) { const n = parseFloat(v); return Number.isFinite(n) ? n : (d === undefined ? 0 : d); }

/* Local calendar dates as YYYY-MM-DD. */
function pad2(n) { return String(n).padStart(2, '0'); }
function todayISO(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d); dt.setDate(dt.getDate() + n);
  return todayISO(dt);
}
function daysBetween(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((new Date(pb[0], pb[1] - 1, pb[2]) - new Date(pa[0], pa[1] - 1, pa[2])) / 86400000);
}
function fmtDate(iso) { return iso ? String(iso).slice(0, 10) : '—'; }
function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
function words(t) { return String(t || '').trim().split(/\s+/).filter(Boolean).length; }

function downloadFile(name, text, type) {
  const blob = new Blob([text], { type: type || 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function readFileText(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(file); });
}

function announce(msg) {
  const el = document.getElementById('live');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 30);
}
