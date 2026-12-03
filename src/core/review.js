/* Review status, resolved honestly. An item counts as reviewed only when a named person signed off on
 * exactly this content: the stored fingerprint must equal reviewHash(item) now. Change the content and the
 * sign-off goes stale and the item is treated as draft until someone reviews it again.
 *   reviewed       pack item with reviewStatus reviewed/published, reviewedBy, reviewedAt and a matching reviewedHash
 *   signed         your local sign-off on this device, matching the current content, not yet published in a pack
 *   signoff-stale  your local sign-off, but the content changed after you signed
 *   stale          a pack says reviewed, but the content no longer matches what was reviewed
 *   draft          nobody has signed off */
const _rvHash = new WeakMap();
const _rvCol = new WeakMap();
function currentReviewHash(item) { let h = _rvHash.get(item); if (!h) { h = reviewHash(item); _rvHash.set(item, h); } return h; }
function reviewKey(collection, id) { return collection + '/' + id; }
function collectionOfItem(item) {
  if (_rvCol.has(item)) return _rvCol.get(item);
  const col = COLLECTIONS.find((k) => (S.lib[k] || []).includes(item)) || null;
  if (col) _rvCol.set(item, col);
  return col;
}
function effectiveReview(item, collection) {
  if (!item) return { state: 'draft' };
  const h = currentReviewHash(item);
  const packSays = item.reviewStatus === 'reviewed' || item.reviewStatus === 'published';
  if (packSays && item.reviewedBy && item.reviewedAt && item.reviewedHash === h) return { state: 'reviewed', by: item.reviewedBy, at: item.reviewedAt, note: item.reviewNote || '' };
  const col = collection || collectionOfItem(item);
  const so = col && S.ws && S.ws.reviews ? S.ws.reviews.items[reviewKey(col, item.id)] : null;
  if (so) return so.hash === h ? { state: 'signed', by: so.reviewedBy, at: so.reviewedAt, note: so.note || '' } : { state: 'signoff-stale', by: so.reviewedBy, at: so.reviewedAt };
  if (packSays) return { state: 'stale', by: item.reviewedBy, at: item.reviewedAt };
  return { state: 'draft' };
}
function isReviewed(item, collection) { const s = effectiveReview(item, collection).state; return s === 'reviewed' || s === 'signed'; }
function reviewPills(item, collection) {
  const r = effectiveReview(item, collection);
  if (r.state === 'reviewed') return pill('reviewed by ' + r.by + ' · ' + fmtDate(r.at), 'ok');
  if (r.state === 'signed') return pill('signed off by ' + r.by + ' · ' + fmtDate(r.at) + ' · not yet published', 'ok');
  if (r.state === 'signoff-stale') return pill('draft', 'warn') + pill('your sign-off is stale: content changed after ' + fmtDate(r.at), 'danger');
  if (r.state === 'stale') return pill('draft', 'warn') + pill('review stale: content changed after ' + (r.by || 'the reviewer') + ' signed', 'danger');
  return pill('draft', 'warn');
}
