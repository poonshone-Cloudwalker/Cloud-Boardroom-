/* Redaction before any AI call or portfolio export, and customer-data detection for pack import. */
const REDACTION_RULES = [
  { id: 'email', label: 'Email address', re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, token: '[EMAIL]' },
  { id: 'arn', label: 'Cloud resource ARN', re: /\barn:aws[a-z-]*:[a-z0-9-]*:[a-z0-9-]*:\d{0,12}:[^\s"'<>]+/gi, token: '[ARN]' },
  { id: 'access-key', label: 'Access key id', re: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, token: '[ACCESS-KEY]' },
  { id: 'guid', label: 'GUID (subscription / tenant id)', re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, token: '[GUID]' },
  { id: 'company', label: 'Company name with a legal suffix', re: /\b(?:[A-Z][\w&'-]*\s){1,3}(?:Inc|Incorporated|Ltd|Limited|LLC|LLP|PLC|plc|GmbH|AG|SA|S\.A\.|BV|NV|Pty|Corp|Corporation|Co\.)(?=[\s.,;:)]|$)\.?/g, token: '[COMPANY]' },
  { id: 'hostname', label: 'Host or domain name', re: /\b(?![\w.-]*\bexample\.(?:com|org|net)\b)(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|cloud|dev|app|internal|local|corp|gov|edu|uk|de|fr|eu|ca|au|in|jp|cn|us)\b/gi, token: '[HOST]' },
  { id: 'phone', label: 'Phone number', re: /(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, token: '[PHONE]' },
  { id: 'ipv4', label: 'IPv4 address', re: /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/g, token: '[IP]' },
  { id: 'account-id', label: '12-digit account id', re: /\b\d{12}\b/g, token: '[ACCOUNT-ID]' },
];

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/* User-defined terms (company names, codenames, people) from S.ws.redaction.terms. */
function redactionTerms() {
  const t = (S.ws && S.ws.redaction && S.ws.redaction.terms) || [];
  return t.map((x) => String(x).trim()).filter((x) => x.length >= 2);
}

/* Returns { text, hits: { ruleId: count } }. */
function redactText(text, terms) {
  let out = String(text == null ? '' : text);
  const hits = {};
  const list = terms || redactionTerms();
  list.forEach((term) => {
    const re = new RegExp(escapeRe(term), 'gi');
    out = out.replace(re, () => { hits.term = (hits.term || 0) + 1; return '[REDACTED]'; });
  });
  for (const r of REDACTION_RULES) {
    out = out.replace(r.re, () => { hits[r.id] = (hits[r.id] || 0) + 1; return r.token; });
  }
  return { text: out, hits };
}

/* Deep-redact strings in an object. Returns { value, manifest: [{ path, rule, count }] }.
 * The manifest records where and what kind of data was removed, never the removed values. */
function redactObject(obj, terms, basePath) {
  const manifest = [];
  const walk = (v, p) => {
    if (typeof v === 'string') {
      const r = redactText(v, terms);
      for (const [rule, count] of Object.entries(r.hits)) manifest.push({ path: p, rule, count });
      return r.text;
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, p + '[' + i + ']'));
    if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = walk(v[k], p ? p + '.' + k : k); return o; }
    return v;
  };
  return { value: walk(obj, basePath || ''), manifest };
}

/* RFC 5737 documentation ranges are allowed in packs. */
function isDocIp(ip) { return /^192\.0\.2\.|^198\.51\.100\.|^203\.0\.113\./.test(ip); }

/* Scan pack content for obvious customer data. Returns [{ path, kind, sample }] with masked samples. */
function scanCustomerData(obj) {
  const findings = [];
  const mask = (s) => s.length <= 4 ? '****' : s.slice(0, 2) + '…' + s.slice(-2);
  const walk = (v, p) => {
    if (typeof v === 'string') {
      (v.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).filter((e) => !/@example\.(com|org|net)$/i.test(e)).forEach((m) => findings.push({ path: p, kind: 'email', sample: mask(m) }));
      (v.match(/\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/g) || []).filter((ip) => !isDocIp(ip)).forEach((m) => findings.push({ path: p, kind: 'ip-outside-rfc5737', sample: mask(m) }));
      (v.match(/\b\d{12}\b/g) || []).forEach((m) => findings.push({ path: p, kind: 'account-id', sample: mask(m) }));
      (v.match(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g) || []).forEach((m) => findings.push({ path: p, kind: 'access-key', sample: mask(m) }));
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, p + '[' + i + ']'));
    else if (v && typeof v === 'object') Object.keys(v).forEach((k) => walk(v[k], p ? p + '.' + k : k));
  };
  walk(obj, '');
  return findings;
}
