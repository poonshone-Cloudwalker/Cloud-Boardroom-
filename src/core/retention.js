/* Retention engine for decisions: the re-decision queue.
 * A decision enters the queue when its revisit trigger fires, an assumption is marked false,
 * new pack content contradicts or updates its source case, or a scheduled re-check is due.
 * Re-checks use CloudWalker's interval pattern (same day, 1, 3, 7, 14, 30 days), keyed to decisions. */
const REVIEW_INTERVALS = [0, 1, 3, 7, 14, 30];
const ACCEPTANCE_WARN_DAYS = 30;
const ACCEPTANCE_MAX_DAYS = 365;

function compareMetric(current, op, threshold) {
  if (current === '' || current == null || threshold === '' || threshold == null) return false;
  const c = parseFloat(current), t = parseFloat(threshold);
  if (!Number.isFinite(c) || !Number.isFinite(t)) return false;
  return op === '>=' ? c >= t : op === '<=' ? c <= t : op === '>' ? c > t : op === '<' ? c < t : c === t;
}

/* All reasons a decision should be reconsidered today, acknowledged or not. */
function decisionReasons(d, today) {
  today = today || todayISO();
  const reasons = [];
  if (d.status === 'superseded') return reasons;
  if (d.status === 'decided' || d.status === 'revisited') {
    const t = d.revisitTrigger || {};
    if (t.type === 'date' && t.date && t.date <= today) reasons.push({ key: 'date:' + t.date, kind: 'trigger', text: 'Revisit date reached (' + t.date + ')' });
    if (t.type === 'metric' && compareMetric(t.metric.current, t.metric.op, t.metric.threshold)) reasons.push({ key: 'metric:' + t.metric.op + t.metric.threshold + '@' + t.metric.current, kind: 'trigger', text: 'Metric threshold crossed: ' + (t.metric.name || 'metric') + ' is ' + t.metric.current + ' (trigger ' + t.metric.op + ' ' + t.metric.threshold + ')' });
    if (t.type === 'event' && t.event.occurred) reasons.push({ key: 'event:' + (t.event.desc || '').slice(0, 40), kind: 'trigger', text: 'Trigger event occurred: ' + (t.event.desc || 'event') });
    if (d.review && d.review.due && d.review.due <= today) reasons.push({ key: 'review:' + d.review.due, kind: 'review', text: 'Scheduled re-check (' + REVIEW_INTERVALS[d.review.step] + '-day interval)' });
  }
  const ra = d.riskAcceptance;
  if (ra && ra.enabled && ra.status === 'active' && ra.expiry && d.status !== 'open') {
    const left = daysBetween(today, ra.expiry);
    if (left < 0) reasons.push({ key: 'acceptance-expired:' + ra.expiry, kind: 'acceptance', text: 'Risk acceptance EXPIRED on ' + ra.expiry + '. Renew with fresh justification or close it.' });
    else if (left <= ACCEPTANCE_WARN_DAYS) reasons.push({ key: 'acceptance-due:' + ra.expiry, kind: 'acceptance', text: 'Risk acceptance expires in ' + plural(left, 'day') + ' (' + ra.expiry + '). Owner: ' + (ra.owner || 'unassigned') + '.' });
  }
  for (const a of d.assumptions || []) if (a.status === 'false') reasons.push({ key: 'assumption:' + a.id, kind: 'assumption', text: 'Assumption no longer holds: ' + a.text });
  if (d.sourceCaseId) {
    const src = libItem('decisions', d.sourceCaseId);
    if (src && src._src && d.sourcePublishedAt && String(src._src.publishedAt) > String(d.sourcePublishedAt))
      reasons.push({ key: 'pack:' + d.sourceCaseId + '@' + src._src.packVersion, kind: 'pack', text: 'Source case updated by pack "' + src._src.packId + '" ' + src._src.packVersion });
    for (const c of S.lib.decisions) for (const x of c.contradicts || [])
      if (x.caseId === d.sourceCaseId) reasons.push({ key: 'contradicts:' + c.id, kind: 'pack', text: 'New pack content contradicts this call: ' + (x.note || c.title) });
  }
  return reasons;
}
/* Acceptance reasons are never acknowledged by "still holds": they clear only by renewal or closure. */
function openReasons(d, today) { return decisionReasons(d, today).filter((r) => r.kind === 'acceptance' || !(d.acks || {})[r.key]); }

/* The re-decision queue: decisions with unacknowledged reasons, oldest trigger first. */
function redecisionQueue(today) {
  const items = (S.ws.decisions.items || []).map((d) => ({ d, reasons: openReasons(d, today) })).filter((x) => x.reasons.length);
  return items.sort((a, b) => String(a.d.decidedAt || a.d.createdAt).localeCompare(String(b.d.decidedAt || b.d.createdAt)));
}

function ackReasons(d, today) {
  for (const r of decisionReasons(d, today)) if (r.kind !== 'acceptance') d.acks[r.key] = today || todayISO();
}

/* "Still holds": acknowledge and schedule the next re-check on the interval ladder. */
function markStillHolds(d) {
  const today = todayISO();
  const hadTrigger = decisionReasons(d, today).length > 0;
  ackReasons(d, today);
  const step = d.review ? Math.min(d.review.step + 1, REVIEW_INTERVALS.length - 1) : 1;
  d.review = { step, due: addDays(today, REVIEW_INTERVALS[step]), last: today };
  d.history.push({ at: new Date().toISOString(), type: 'check', note: 'Re-checked: still holds' + (hadTrigger ? '' : ' (no open trigger)') + '. Next re-check ' + d.review.due + '.' });
  d.updatedAt = new Date().toISOString();
}

/* Snapshot the decision before re-deciding. */
function snapshotDecision(d, note) {
  const snap = clone(d); delete snap.history; delete snap.ai;
  d.history.push({ at: new Date().toISOString(), type: 'snapshot', note: note || 'Re-decision started', snapshot: snap });
}
