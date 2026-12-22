/* Peer benchmarks, shared by the app and tools/make-benchmark.js. There is no server: people opt in and export a
 * contribution file holding only numbers and ids (no text, no names, no dates finer than a quarter); whoever runs a
 * benchmark round aggregates the files with the tool into a checksummed benchmark pack, and each person imports it.
 * Privacy floor: a case is published only with at least BENCH_MIN_COHORT contributors, and a choice with fewer than
 * BENCH_MIN_BUCKET people is folded into "other". The app enforces the floor again on import. */
const BENCH_MIN_COHORT = 10;
const BENCH_MIN_BUCKET = 3;
const BENCH_ROLES = { 'principal-architect': 'Principal or chief architect', 'platform-lead': 'Platform or infrastructure head', ciso: 'CISO or security leader', 'vp-eng': 'VP or director of engineering', cto: 'CTO or CIO', other: 'Other' };
const BENCH_DIMS = ['framing', 'assumptions', 'options', 'tradeoffs', 'brownfield', 'risk', 'cost', 'reversibility', 'comms', 'ask']; // the RUBRIC ids in core/scoring.js

function benchCaseHash(c, hashFn) { return hashFn(c).slice(0, 16); }

/* Which of the case's injects hit a call, and which of the case's assumptions those injects break. */
function benchBreaks(c, chosen) {
  const b = c && (c.boardroom || (c.caseContext && c.caseContext.boardroom));
  const injects = (b && Array.isArray(b.injects) ? b.injects : []).filter((x) => x && Array.isArray(x.hurtsOptions) && x.hurtsOptions.includes(chosen));
  const asm = [];
  for (const x of injects) for (const a of (Array.isArray(x.breaksAssumptions) ? x.breaksAssumptions : [])) if (!asm.includes(a)) asm.push(a);
  return { hit: injects.length > 0, asm };
}

function benchQuantiles(vals) {
  const v = vals.slice().sort((a, b) => a - b);
  const at = (p) => { if (!v.length) return null; const i = (v.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return Math.round((v[lo] + (v[hi] - v[lo]) * (i - lo)) * 10) / 10; };
  return { p25: at(0.25), median: at(0.5), p75: at(0.75) };
}

/* Check one contribution file against the library. Returns the usable entries and the reasons others were dropped. */
function benchCheckContribution(obj, casesById, hashFn) {
  const errors = [], entries = [];
  if (!obj || obj.format !== 'cloud-boardroom-benchmark-contribution') return { errors: ['not a benchmark contribution'], entries };
  if (!/^[0-9a-f]{16}$/.test(String(obj.contributorId))) errors.push('contributorId must be 16 hex characters');
  if (!/^\d{4}-Q[1-4]$/.test(String(obj.period))) errors.push('period must look like 2026-Q4');
  if (obj.role !== undefined && obj.role !== '' && !Object.prototype.hasOwnProperty.call(BENCH_ROLES, obj.role)) errors.push('unknown role');
  const allowedTop = ['format', 'version', 'contributorId', 'period', 'role', 'appVersion', 'entries'];
  for (const k of Object.keys(obj)) if (!allowedTop.includes(k)) errors.push('unexpected field ' + k);
  if (errors.length) return { errors, entries };
  for (const e of Array.isArray(obj.entries) ? obj.entries : []) {
    const c = casesById[e && e.caseId];
    const allowed = ['caseId', 'caseHash', 'chosen', 'dims', 'selfRated', 'assumptions', 'assumptionsBroken', 'timed'];
    if (!e || typeof e !== 'object' || Object.keys(e).some((k) => !allowed.includes(k))) { errors.push('entry with unexpected fields'); continue; }
    if (!c) { errors.push(e.caseId + ': not in the case library'); continue; }
    if (e.caseHash !== benchCaseHash(c, hashFn)) { errors.push(e.caseId + ': made on a different version of the case'); continue; }
    if (!(c.options || []).some((o) => o.id === e.chosen)) { errors.push(e.caseId + ': chosen option not in the case'); continue; }
    const dims = e.dims && typeof e.dims === 'object' ? e.dims : {};
    if (Object.keys(dims).some((k) => !BENCH_DIMS.includes(k) || !Number.isInteger(dims[k]) || dims[k] < 0 || dims[k] > 4)) { errors.push(e.caseId + ': dimension scores must be whole numbers 0–4'); continue; }
    if (![e.assumptions, e.assumptionsBroken].every((n) => Number.isInteger(n) && n >= 0 && n <= 50) || e.assumptionsBroken > e.assumptions) { errors.push(e.caseId + ': bad assumption counts'); continue; }
    entries.push(Object.assign({}, e, { contributorId: obj.contributorId, period: obj.period, role: obj.role || '' }));
  }
  return { errors, entries };
}

/* Aggregate contributions into a benchmark pack. One entry per contributor and case: the latest period wins. */
function benchAggregate(contribs, cases, opts, hashFn, canonicalFn, sha256Fn) {
  const k = Math.max(BENCH_MIN_COHORT, opts.k || 0);
  const byId = {}; for (const c of cases) byId[c.id] = c;
  const latest = {}, rejected = [];
  for (const obj of contribs) {
    const r = benchCheckContribution(obj, byId, hashFn);
    rejected.push(...r.errors);
    for (const e of r.entries) { const key = e.contributorId + '|' + e.caseId; if (!latest[key] || latest[key].period <= e.period) latest[key] = e; }
  }
  const grouped = {};
  for (const e of Object.values(latest)) (grouped[e.caseId] = grouped[e.caseId] || []).push(e);
  const out = {}, suppressed = [];
  for (const [id, list] of Object.entries(grouped).sort()) {
    if (list.length < k) { suppressed.push(id + ' (' + list.length + ' < ' + k + ')'); continue; }
    const c = byId[id];
    const counts = {};
    list.forEach((e) => { counts[e.chosen] = (counts[e.chosen] || 0) + 1; });
    const choices = {}; let other = 0;
    for (const [o, n] of Object.entries(counts)) { if (n >= BENCH_MIN_BUCKET) choices[o] = n; else other += n; }
    const asm = {};
    list.forEach((e) => { for (const a of benchBreaks(c, e.chosen).asm) asm[a] = (asm[a] || 0) + 1; });
    const dims = {};
    for (const d of BENCH_DIMS) { const v = list.map((e) => e.dims[d]).filter((x) => Number.isInteger(x)); if (v.length >= k) dims[d] = benchQuantiles(v); }
    out[id] = {
      caseHash: benchCaseHash(c, hashFn), n: list.length, choices, other,
      hitByInject: list.filter((e) => benchBreaks(c, e.chosen).hit).length,
      assumptionsBroken: asm,
      ownAssumptionsBroken: list.filter((e) => e.assumptionsBroken > 0).length,
      selfRated: list.filter((e) => e.selfRated).length,
      dims,
    };
  }
  const roles = {};
  new Set(Object.values(latest).map((e) => e.contributorId + '|' + e.role)).forEach((x) => { const r = x.split('|')[1] || 'unstated'; roles[r] = (roles[r] || 0) + 1; });
  const contributors = new Set(Object.values(latest).map((e) => e.contributorId)).size;
  const pack = { format: 'cloud-boardroom-benchmark', benchmarkId: opts.id, version: opts.version || '1.0.0', title: opts.title, publishedAt: opts.publishedAt, minCohort: k, minBucket: BENCH_MIN_BUCKET, contributors, roles: Object.fromEntries(Object.entries(roles).filter(([, n]) => n >= BENCH_MIN_BUCKET)), cases: out };
  pack.checksum = { alg: 'SHA-256', value: sha256Fn(canonicalFn({ cases: pack.cases, contributors: pack.contributors, roles: pack.roles, minCohort: pack.minCohort })) };
  return { pack, rejected, suppressed };
}

/* Check an imported benchmark pack. Cases below the privacy floor are dropped, whatever the pack claims. */
function benchValidatePack(p, canonicalFn, sha256Fn) {
  const errors = [], warnings = [];
  if (!p || p.format !== 'cloud-boardroom-benchmark') return { ok: false, errors: ['not a CLOUD BOARDROOM benchmark pack'], warnings, cases: {} };
  for (const f of ['benchmarkId', 'title', 'publishedAt', 'version']) if (!p[f] || typeof p[f] !== 'string') errors.push('missing ' + f);
  if (!p.cases || typeof p.cases !== 'object' || Array.isArray(p.cases)) errors.push('missing cases');
  if (!p.checksum || p.checksum.alg !== 'SHA-256' || p.checksum.value !== sha256Fn(canonicalFn({ cases: p.cases, contributors: p.contributors, roles: p.roles, minCohort: p.minCohort }))) errors.push('checksum mismatch: the pack was altered or is incomplete');
  const cases = {};
  if (!errors.length) {
    const floor = Math.max(BENCH_MIN_COHORT, Number.isInteger(p.minCohort) ? p.minCohort : 0);
    for (const [id, x] of Object.entries(p.cases)) {
      const okNums = x && Number.isInteger(x.n) && x.n > 0 && x.choices && typeof x.choices === 'object' && Object.values(x.choices).every((n) => Number.isInteger(n) && n >= 0) && Number.isInteger(x.hitByInject) && x.hitByInject <= x.n;
      if (!okNums) { warnings.push(id + ': malformed, skipped'); continue; }
      if (x.n < floor) { warnings.push(id + ': only ' + x.n + ' contributors, below the privacy floor of ' + floor + ', skipped'); continue; }
      if (Object.values(x.choices).some((n) => n > 0 && n < BENCH_MIN_BUCKET)) { warnings.push(id + ': a choice with fewer than ' + BENCH_MIN_BUCKET + ' people, skipped'); continue; }
      cases[id] = x;
    }
    if (!Object.keys(cases).length) errors.push('no case meets the privacy floor');
  }
  return { ok: !errors.length, errors, warnings, cases };
}

if (typeof module === 'object' && module && module.exports) module.exports = { BENCH_MIN_COHORT, BENCH_MIN_BUCKET, BENCH_ROLES, BENCH_DIMS, benchCaseHash, benchBreaks, benchQuantiles, benchCheckContribution, benchAggregate, benchValidatePack };
