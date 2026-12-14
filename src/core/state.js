/* The one state object. User work lives in S.ws (exported, backed up).
 * Content library (core pack + imported packs) lives in S.lib (rebuilt on boot).
 * Device-only settings (theme, AI key) live in S.device and are never exported. */
function defaultAi() { return { provider: 'anthropic', baseUrl: '', model: '', key: '', previewBeforeSend: true }; }
const S = {
  route: 'command',
  params: {},
  ws: null,
  lib: { decisions: [], architectures: [], guardrails: [], objections: [], artifacts: [], controlMappings: [] },
  packs: [],            // imported pack envelopes (raw), persisted separately
  packStatus: { core: null },
  device: { theme: 'light', ai: defaultAi() },
  ui: {},
  flash: null,
  storage: 'pending',
  locked: null,         // { reason, stored } when saved work could not be read; nothing is written while set
  saveError: null,      // why the last save failed, until one succeeds
};

const WS_KEYS = {};   // feature wsKey -> defaults factory

function defaultWs() {
  const ws = { schema: APP.schema, createdAt: new Date().toISOString(), updatedAt: null };
  for (const k of Object.keys(WS_KEYS)) ws[k] = WS_KEYS[k]();
  return ws;
}

/* Version migration for workspace files and stored state.
 * schema 0 (pre-release): decisions stored as a bare array at ws.decisions, no review/acks. */
function migrateWs(ws) {
  if (!ws || typeof ws !== 'object') throw new Error('Not a workspace object');
  ws = clone(ws);
  const from = ws.schema || 0;
  if (from > APP.schema) throw new Error('Workspace schema ' + from + ' is newer than this app (' + APP.schema + ')');
  if (from < 1) {
    if (Array.isArray(ws.decisions)) ws.decisions = { items: ws.decisions };
    ws.schema = 1;
  }
  if (ws.schema < 2) {
    // Schema 2: brownfield constraints on decisions (normalizeDecision adds an empty list); nothing is dropped.
    ws.schema = 2;
  }
  if (ws.schema < 3) {
    // Schema 3: the boardroom block travels with a decision copied from a case (caseContext.boardroom).
    // Older workspaces keep their decisions unchanged; nothing is dropped.
    ws.schema = 3;
  }
  // Fill any missing feature keys with defaults, and normalise decisions.
  for (const k of Object.keys(WS_KEYS)) if (ws[k] == null) ws[k] = WS_KEYS[k]();
  if (ws.decisions && Array.isArray(ws.decisions.items)) ws.decisions.items = ws.decisions.items.map(normalizeDecision);
  return ws;
}

/* Ensure every decision has the fields the loop depends on. */
function normalizeDecision(d) {
  d = Object.assign({
    id: uid('dec'), title: 'Untitled decision', persona: 'strategy', context: '', options: [], criteria: [], scores: {},
    chosen: '', rationale: '', consequences: '', reversibility: '', decisionAsk: '', assumptions: [],
    revisitTrigger: { type: 'date', date: '', metric: { name: '', op: '>=', threshold: '', current: '' }, event: { desc: '', occurred: false } },
    status: 'open', outcomes: [], acks: {}, review: null, history: [], rubric: {}, ai: null,
    lenses: { security: '', finance: '', architecture: '' },
    brownfield: [],
    riskAcceptance: { enabled: false, expiry: '', owner: '', compensating: '', status: 'active', renewals: [] },
    sourceCaseId: '', sourcePublishedAt: '', tags: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), decidedAt: '',
  }, d || {});
  d.revisitTrigger = Object.assign({ type: 'date', date: '' }, d.revisitTrigger || {});
  d.revisitTrigger.metric = Object.assign({ name: '', op: '>=', threshold: '', current: '' }, d.revisitTrigger.metric || {});
  d.revisitTrigger.event = Object.assign({ desc: '', occurred: false }, d.revisitTrigger.event || {});
  d.assumptions = (d.assumptions || []).map((a) => typeof a === 'string' ? { id: uid('as'), text: a, status: 'holding' } : Object.assign({ id: uid('as'), text: '', status: 'holding' }, a));
  d.brownfield = (d.brownfield || []).map((c) => Object.assign({ id: uid('bf'), type: 'legacy-dependency', statement: '', negotiable: false, horizonMonths: null, owner: '', response: '' }, c));
  d.options = (d.options || []).map((o) => Object.assign({ violates: [] }, o));
  d.lenses = Object.assign({ security: '', finance: '', architecture: '' }, d.lenses || {});
  d.riskAcceptance = Object.assign({ enabled: false, expiry: '', owner: '', compensating: '', status: 'active', renewals: [] }, d.riskAcceptance || {});
  d.acks = d.acks || {};
  d.outcomes = d.outcomes || [];
  d.history = d.history || [];
  d.rubric = d.rubric || {};
  return d;
}

function flash(msg, kind) { S.flash = { msg, kind: kind || 'info' }; announce(msg); }
