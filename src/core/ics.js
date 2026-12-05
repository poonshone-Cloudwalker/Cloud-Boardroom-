/* Calendar invites for revisit triggers. The app is offline and cannot send reminders, so it hands
 * the dates to the user's own calendar instead: date triggers, scheduled re-checks and risk-acceptance
 * expiries become all-day events in one .ics file. Titles only, no decision content beyond the title. */
function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
function icsFold(line) { const out = []; let s = line; while (s.length > 74) { out.push(s.slice(0, 74)); s = ' ' + s.slice(74); } out.push(s); return out.join('\r\n'); }

/* Every dated thing that will bring a decision back, from today on. */
function calendarEvents(list, today) {
  today = today || todayISO();
  const ev = [];
  for (const d of list) {
    if (d.status === 'open' || d.status === 'superseded') continue;
    const t = d.revisitTrigger || {};
    if (t.type === 'date' && t.date && t.date >= today) ev.push({ key: d.id + '-date-' + t.date, date: t.date, title: 'Revisit: ' + d.title, note: 'Revisit date for this call. Open CLOUD BOARDROOM: still holds, re-decide, or log the outcome.' });
    if (d.review && d.review.due && d.review.due >= today) ev.push({ key: d.id + '-review-' + d.review.due, date: d.review.due, title: 'Re-check: ' + d.title, note: 'Scheduled re-check of this call in CLOUD BOARDROOM.' });
    const ra = d.riskAcceptance || {};
    if (ra.enabled && ra.status === 'active' && ra.expiry && ra.expiry >= today) {
      ev.push({ key: d.id + '-ra-' + ra.expiry, date: ra.expiry, title: 'Risk acceptance expires: ' + d.title, note: 'Renew with fresh justification or close it. Owner: ' + (ra.owner || 'unassigned') + '.' });
      const warn = addDays(ra.expiry, -ACCEPTANCE_WARN_DAYS);
      if (warn >= today) ev.push({ key: d.id + '-ra-warn-' + ra.expiry, date: warn, title: 'Risk acceptance due in ' + ACCEPTANCE_WARN_DAYS + ' days: ' + d.title, note: 'Start the renewal or closure now.' });
    }
  }
  return ev.sort((a, b) => a.date.localeCompare(b.date));
}

function icsCalendar(events) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CLOUD BOARDROOM//Revisit triggers//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of events) {
    const day = e.date.replace(/-/g, ''), next = addDays(e.date, 1).replace(/-/g, '');
    lines.push('BEGIN:VEVENT', 'UID:' + icsEscape(e.key) + '@cloud-boardroom.local', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + day, 'DTEND;VALUE=DATE:' + next,
      icsFold('SUMMARY:' + icsEscape(e.title)), icsFold('DESCRIPTION:' + icsEscape(e.note)), 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT9H', icsFold('DESCRIPTION:' + icsEscape(e.title)), 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

function downloadCalendar(list, name) {
  const ev = calendarEvents(list);
  if (!ev.length) { flash('No upcoming dates to add. Metric and event triggers have no date; set a date trigger or a re-check to get one.', 'error'); render(); return; }
  downloadFile(name, icsCalendar(ev), 'text/calendar');
  flash('Calendar file with ' + plural(ev.length, 'date') + ' downloaded. Open it to add the reminders to your calendar. Only decision titles are included.'); render();
}
