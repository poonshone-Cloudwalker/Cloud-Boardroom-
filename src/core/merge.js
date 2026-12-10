/* Merging saved work without losing any. Two different jobs:
 *   syncInto(base, mine, theirs)  another tab saved while this one was open. Three-way merge, in place.
 *   mergeImported(cur, inc)       a workspace file from another device or an older backup. Whole records. */
function isPlain(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function sameValue(a, b) { return a === b || (a !== undefined && b !== undefined && canonical(a) === canonical(b)); }
/* Nothing a person entered: empty text, unticked, or a container holding only such values. */
function isBlank(v) { return v == null || v === '' || v === false || (typeof v === 'object' && Object.values(v).every(isBlank)); }
function hasIds(arr) { return arr.every((x) => isPlain(x) && x.id); }
function ownKeys(o) { return Object.keys(o || {}).filter((k) => k !== '__proto__'); }

/* Bring another tab's changes (theirs) into this tab's live object (mine). base is what both started from.
 * Only fields the other tab changed are touched. If both changed the same field, this tab's value stays.
 * Works in place, so code holding a reference to a record keeps editing the real one. */
function syncInto(base, mine, theirs) {
  if (sameValue(theirs, base)) return mine;
  if (isPlain(mine) && isPlain(theirs)) {
    const b = isPlain(base) ? base : {};
    for (const k of new Set(ownKeys(mine).concat(ownKeys(theirs)))) {
      if (sameValue(theirs[k], b[k])) continue;
      if (theirs[k] === undefined) { if (sameValue(mine[k], b[k])) delete mine[k]; }
      else if (mine[k] === undefined) mine[k] = clone(theirs[k]);
      else mine[k] = syncInto(b[k], mine[k], theirs[k]);
    }
    return mine;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [];
    let out;
    if (hasIds(mine) && hasIds(theirs)) {
      const find = (arr, id) => arr.find((x) => x.id === id);
      out = [];
      for (const m of mine) {
        const t = find(theirs, m.id), o = find(b, m.id);
        if (t) out.push(syncInto(o, m, t));
        else if (!o || !sameValue(m, o)) out.push(m); // new here, or edited here after the other tab deleted it
      }
      for (const t of theirs) if (!find(mine, t.id) && !sameValue(t, find(b, t.id))) out.push(clone(t));
    } else if (sameValue(mine, base)) out = clone(theirs);
    else if (mine.length === theirs.length && (base === undefined || b.length === mine.length)) out = mine.map((m, i) => syncInto(b[i], m, theirs[i]));
    else out = mine.concat(clone(theirs.filter((t) => !b.some((x) => sameValue(x, t)) && !mine.some((x) => sameValue(x, t)))));
    mine.splice(0, mine.length, ...out);
    return mine;
  }
  return sameValue(mine, base) || (base === undefined && isBlank(mine)) ? clone(theirs) : mine;
}

/* Merge one feature's imported data. Records are kept whole, never blended: new ones are added, a blank one is
 * filled, and when both sides differ the later timestamp wins. With no later timestamp this device's copy stays,
 * and tally.kept counts it so the user can be told. */
function mergeImported(cur, inc, tally) {
  const stamp = (r) => String((isPlain(r) && (r.updatedAt || r.reviewedAt || r.at)) || '');
  const pick = (a, b) => {
    if (a === undefined || isBlank(a)) return b;
    if (isBlank(b) || sameValue(a, b)) return a;
    if (stamp(b) > stamp(a)) return b;
    tally.kept++;
    return a;
  };
  const out = Object.assign({}, cur);
  for (const k of ownKeys(inc)) {
    const a = cur[k], b = inc[k];
    if (Array.isArray(a) && Array.isArray(b)) {
      if (hasIds(a) && hasIds(b)) out[k] = a.map((x) => { const y = b.find((z) => z.id === x.id); return y ? pick(x, y) : x; }).concat(b.filter((y) => !a.some((x) => x.id === y.id)));
      else out[k] = a.concat(b.filter((y) => !a.some((x) => sameValue(x, y))));
    } else if (isPlain(a) && isPlain(b)) {
      out[k] = Object.assign({}, a);
      for (const id of ownKeys(b)) out[k][id] = pick(a[id], b[id]);
    } else if (typeof a === 'number' && typeof b === 'number') out[k] = Math.max(a, b); // counters never go backwards
    else out[k] = pick(a, b);
  }
  return out;
}
