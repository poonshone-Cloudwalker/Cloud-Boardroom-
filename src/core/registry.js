/* Feature registry, router, renderer and event delegation.
 * registerFeature({ id, wsKey, defaults, views, nav, actions, inputs, onBoot, mergeImport })
 * - views:   { viewId: (params) => htmlString }
 * - nav:     [{ view, group, label, order, badge: () => number }]
 * - actions: { name: (dataset, el, event) => void|Promise }   (from [data-action])
 * - inputs:  { name: (value, dataset, el, event) => boolean } (from [data-input]; return true to re-render)
 */
const FEATURES = [];
const VIEWS = {};
const ACTIONS = {};
const INPUTS = {};
const NAV = [];
const GROUPS = ['Command', 'Decide', 'Govern', 'Build', 'Prove', 'Data'];

const ICONS = {
  Command: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>',
  Decide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21v-7"/><path d="M12 14L6 6"/><path d="M12 14l6-8"/><path d="M4 8V4h4"/><path d="M20 8V4h-4"/></svg>',
  Govern: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 11h6M9 14h6"/></svg>',
  Build: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>',
  Prove: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21v-6h4v6"/><path d="M10 21V10h4v11"/><path d="M15 21v-8h4v8"/><path d="M12 3l1 2 2 .3-1.5 1.4.4 2.1L12 7.8l-1.9 1 .4-2.1L9 5.3l2-.3z"/></svg>',
  Data: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5V7M15.5 12H17M12 15.5V17M8.5 12H7"/></svg>',
};
/* Family mark: walking chevron (three ascending strokes) over a blueprint grid. */
const BRAND_MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="7" fill="#132A3A"/><path d="M1 11h30M1 21h30M11 1v30M21 1v30" stroke="#2F6FA0" stroke-width=".8" opacity=".7"/><path d="M7 23l4-4M13 21l5-6M19 18l6-9" stroke="#4B9CD3" stroke-width="3" stroke-linecap="round" fill="none"/></svg>';

function registerFeature(f) {
  if (!f || !f.id) throw new Error('registerFeature needs an id');
  if (FEATURES.some((x) => x.id === f.id)) throw new Error('Duplicate feature ' + f.id);
  FEATURES.push(f);
  if (f.wsKey) WS_KEYS[f.wsKey] = f.defaults || (() => ({}));
  for (const [k, v] of Object.entries(f.views || {})) { if (VIEWS[k]) throw new Error('Duplicate view ' + k); VIEWS[k] = v; }
  for (const [k, v] of Object.entries(f.actions || {})) { if (ACTIONS[k]) throw new Error('Duplicate action ' + k); ACTIONS[k] = v; }
  for (const [k, v] of Object.entries(f.inputs || {})) { if (INPUTS[k]) throw new Error('Duplicate input ' + k); INPUTS[k] = v; }
  for (const n of f.nav || []) NAV.push(n);
}

/* Routing: #/view?key=value */
function parseHash() {
  // Only "#/view" hashes are routes; anything else (e.g. an in-page anchor) keeps the current route.
  if (location.hash && !location.hash.startsWith('#/')) return { view: S.route, params: S.params || {} };
  const h = location.hash.replace(/^#\/?/, '');
  const [view, qs] = h.split('?');
  const params = {};
  if (qs) for (const part of qs.split('&')) { const [k, v] = part.split('='); if (k) params[decodeURIComponent(k)] = decodeURIComponent(v || ''); }
  return { view: VIEWS[view] ? view : 'command', params };
}
function hrefFor(view, params) {
  const q = Object.entries(params || {}).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  return '#/' + view + (q ? '?' + q : '');
}
function go(view, params) {
  const target = hrefFor(view, params);
  if (location.hash === target) { S.route = view; S.params = params || {}; render(true); }
  else location.hash = target;
}
function navFor(view) { return NAV.find((n) => n.view === view) || NAV.find((n) => (n.also || []).includes(view)); }

function renderNav() {
  const current = navFor(S.route);
  const groups = GROUPS.map((g) => {
    const items = NAV.filter((n) => n.group === g).sort((a, b) => (a.order || 0) - (b.order || 0));
    const links = items.map((n) => {
      const badge = n.badge ? n.badge() : 0;
      const cur = current && current.view === n.view;
      return '<a class="navlink" href="' + hrefFor(n.view) + '"' + (cur ? ' aria-current="page"' : '') + '><span>' + esc(n.label) + '</span>' +
        (badge ? '<span class="count" aria-label="' + esc(badge + ' due') + '">' + esc(badge) + '</span>' : '') + '</a>';
    }).join('');
    return '<div class="navgroup"><h2>' + ICONS[g] + esc(g) + '</h2>' + links + '</div>';
  }).join('');
  const curGroup = current ? current.group : 'Command';
  const bottom = GROUPS.map((g) => {
    const first = NAV.filter((n) => n.group === g).sort((a, b) => (a.order || 0) - (b.order || 0))[0];
    return '<a href="' + hrefFor(first ? first.view : 'command') + '"' + (g === curGroup ? ' aria-current="true"' : '') + '>' + ICONS[g] + '<span>' + esc(g) + '</span></a>';
  }).join('');
  const sub = NAV.filter((n) => n.group === curGroup).sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((n) => '<a href="' + hrefFor(n.view) + '"' + (current && current.view === n.view ? ' aria-current="page"' : '') + '>' + esc(n.label) + '</a>').join('');
  return { side: '<nav class="sidenav" aria-label="Sections">' + groups + '</nav>', bottom: '<nav class="bottomnav" aria-label="Section groups">' + bottom + '</nav>', sub: '<nav class="subnav" aria-label="' + esc(curGroup) + ' pages">' + sub + '</nav>' };
}

/* Render the whole app; preserve focus and caret for in-place re-renders. */
function render(routeChanged) {
  const app = document.getElementById('app');
  const active = document.activeElement;
  const keep = !routeChanged && active && active.id ? { id: active.id, start: active.selectionStart, end: active.selectionEnd, scroll: window.scrollY } : null;
  let body;
  try { body = VIEWS[S.route](S.params || {}); }
  catch (e) { console.error(e); body = '<div class="flash error" role="alert">This view failed to render: ' + esc(e.message) + '</div>'; }
  const nav = renderNav();
  const fl = S.flash ? '<div class="flash ' + esc(S.flash.kind) + '" role="' + (S.flash.kind === 'error' ? 'alert' : 'status') + '">' + esc(S.flash.msg) + '</div>' : '';
  app.innerHTML =
    '<div class="layout">' +
      '<header class="topbar"><a class="brand" href="#/command">' + BRAND_MARK + '<span>CLOUD BOARDROOM <small>· decide, defend, learn</small></span></a>' +
      '<span class="spacer"></span><span class="badge-offline" title="Everything stays on this device">Local-only' + (S.storage === 'memory' ? ' · not persisted' : '') + '</span>' +
      '<button type="button" data-action="toggleTheme" aria-label="Switch to ' + (S.device.theme === 'dark' ? 'light' : 'dark') + ' theme">' + (S.device.theme === 'dark' ? 'Light' : 'Dark') + '</button></header>' +
      nav.side +
      '<main id="main" tabindex="-1">' + nav.sub + fl + aiPreviewPanel() + body + '</main>' +
      nav.bottom +
    '</div>';
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.focus({ preventScroll: true }); try { if (keep.start != null) el.setSelectionRange(keep.start, keep.end); } catch (e) { /* not a text input */ } }
    window.scrollTo(0, keep.scroll);
  } else if (routeChanged) {
    const main = document.getElementById('main');
    if (main && S.booted) main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function onRoute() {
  const r = parseHash();
  const changed = r.view !== S.route || JSON.stringify(r.params) !== JSON.stringify(S.params);
  S.route = r.view; S.params = r.params;
  if (changed) S.flash = null;
  render(true);
  const n = navFor(S.route);
  if (S.booted) announce((n ? n.label : 'Page') + ' loaded');
}

function wireEvents() {
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el) return;
    const fn = ACTIONS[el.dataset.action];
    if (!fn) return;
    ev.preventDefault();
    try { await fn(el.dataset, el, ev); }
    catch (e) { if (!e.cancelled) console.error(e); flash(e.message || String(e), e.cancelled ? 'info' : 'error'); render(); }
  });
  const onInput = (ev) => {
    const el = ev.target.closest('[data-input]');
    if (!el) return;
    const fn = INPUTS[el.dataset.input];
    if (!fn) return;
    const value = el.type === 'checkbox' ? el.checked : el.value;
    let rerender = false;
    try { rerender = fn(value, el.dataset, el, ev); }
    catch (e) { console.error(e); flash(e.message || String(e), 'error'); rerender = true; }
    if (rerender) render();
  };
  const onChangeOnly = (t) => t.tagName === 'SELECT' || ['file', 'checkbox', 'radio', 'date'].includes(t.type);
  document.addEventListener('input', (ev) => { if (!onChangeOnly(ev.target)) onInput(ev); });
  document.addEventListener('change', (ev) => { if (onChangeOnly(ev.target)) onInput(ev); });
  document.addEventListener('submit', (ev) => ev.preventDefault());
  window.addEventListener('hashchange', onRoute);
}

/* Small view helpers shared by features. */
function pageHead(title, lead) { return String(html`<h1>${title}</h1>${lead ? html`<p class="muted">${lead}</p>` : ''}`); }
function pill(text, kind) { return String(html`<span class="pill ${kind || ''}">${text}</span>`); }
/* Provenance badge: one consistent origin + review status + (optional) verified date + source link
 * on every library item, so a principal/CISO can see at a glance what a case or control is and is not.
 * opts.verified=false omits the verified-date pill; opts.sources=false omits source links; opts.pack=true
 * includes the pack id/version when the item came from a content pack. */
function reviewKind(s) { return s === 'published' || s === 'reviewed' ? 'ok' : 'warn'; }
function reviewPill(s) { return pill(s, reviewKind(s)); }
function provenance(item, opts) {
  opts = opts || {};
  if (!item) return '';
  const origin = item.origin === 'sanitized-real' ? 'sanitized' : item.origin === 'synthetic-case' ? 'synthetic case' : 'generated practice';
  const parts = [pill(origin), reviewPill(item.reviewStatus)];
  if (opts.verified !== false) {
    // Only a verified claim earns the green badge. Checking that a framework category id exists
    // (categoryIdVerifiedAt / csfCategoriesCheckedAt) is not verification of the mapping, so it never counts here.
    const v = item.verification || {};
    if (item.verified === true && item.lastVerified) parts.push(pill('verified ' + fmtDate(item.lastVerified), 'ok'));
    else if (item.mappingVerified === true && (v.cisMappingVerifiedAt || v.cisMappingCheckedAt)) parts.push(pill('mapping verified ' + fmtDate(v.cisMappingVerifiedAt || v.cisMappingCheckedAt), 'ok'));
    else if (item.reviewStatus === 'reviewed' || item.reviewStatus === 'published') { if (item.reviewedAt) parts.push(pill('reviewed ' + fmtDate(item.reviewedAt), 'ok')); }
  }
  if (opts.sources !== false) {
    const srcs = (Array.isArray(item.sources) ? item.sources : (item.source || item.sourceUrl ? [item.source || item.sourceUrl] : [])).filter((u) => safeUrl(u) !== '#');
    if (srcs.length) parts.push(String(html`<span class="prov-src"><a href="${safeUrl(srcs[0])}" rel="noopener noreferrer" target="_blank">source</a>${srcs.length > 1 ? html` <span class="muted">+${srcs.length - 1}</span>` : ''}</span>`));
  }
  if (opts.pack && item._src) parts.push(pill('pack ' + item._src.packId + ' ' + item._src.packVersion));
  return String(html`<span class="prov">${raw(parts.join(''))}</span>`);
}
function emptyState(msg) { return String(html`<div class="empty">${msg}</div>`); }
function bar(value, max, kind) { const pct = max ? clamp(Math.round(value / max * 100), 0, 100) : 0; return '<div class="bar ' + esc(kind || '') + '" role="img" aria-label="' + esc(value + ' of ' + max) + '"><span style="width:' + pct + '%"></span></div>'; }
