/* Demonstration loop: one labelled sample decision, recorded "six months ago", whose revisit date is
 * today. Loading it puts a call in the Re-decision Queue at once, with an outcome draft ready, so a new
 * user sees the loop close before investing their own judgment. Removable in one tap. Fictional content. */
const SAMPLE_ID = 'dec-sample-commitment';

function sampleDecision() {
  const today = todayISO();
  const decided = addDays(today, -183);
  return normalizeDecision({
    id: SAMPLE_ID, sample: true, persona: 'strategy',
    title: 'Sample: a three-year compute commitment for the shared platform',
    context: 'A fictional mid-size insurer runs its shared application platform on one hyperscaler. Finance wants a three-year compute commitment to lower the run rate. Platform engineering knows two business units are evaluating partner-run services but neither has said it will leave. The commitment is cheaper per hour than on-demand and cannot be reduced once signed. Decide how much steady-state compute to commit, and for how long.',
    options: [
      { id: 'sopt-3y', name: 'Commit three years at today\'s steady state', notes: 'Largest saving; no way down for three years.', violates: [] },
      { id: 'sopt-1y', name: 'Commit one year at 60% of steady state', notes: 'Smaller saving; re-sized every year.', violates: [] },
      { id: 'sopt-defer', name: 'Defer: stay on demand for two quarters', notes: 'No saving; wait for the business units to decide.', violates: [] },
    ],
    criteria: [{ id: 'scr-save', name: 'Run-rate saving', weight: 40 }, { id: 'scr-strand', name: 'Low stranding risk', weight: 35 }, { id: 'scr-flex', name: 'Flexibility', weight: 25 }],
    scores: { 'sopt-3y': { 'scr-save': 5, 'scr-strand': 2, 'scr-flex': 1 }, 'sopt-1y': { 'scr-save': 3, 'scr-strand': 4, 'scr-flex': 4 }, 'sopt-defer': { 'scr-save': 0, 'scr-strand': 5, 'scr-flex': 5 } },
    chosen: 'sopt-3y',
    rationale: 'Steady-state compute has been flat for six quarters and finance needs the saving this year. The business-unit moves are evaluations, not plans. What would change my mind: a dated commitment from either business unit to leave the shared platform.',
    consequences: 'Run rate falls this year. If usage drops, the unused commitment shows up as waste in the monthly cost review and cannot be returned.',
    reversibility: 'One-way for three years once signed. Exit cost is whatever share of the commitment goes unused.',
    decisionAsk: 'CFO to approve the three-year commitment at the next finance committee; owner: head of cloud platform.',
    assumptions: [
      { id: 'sas-usage', text: 'Steady-state compute stays at or above 80% of today\'s level for the whole term', status: 'holding' },
      { id: 'sas-bu', text: 'No business unit moves its workloads off the shared platform within 24 months', status: 'holding' },
      { id: 'sas-fin', text: 'Finance treats the commitment as a fixed cost line, not a saving to be re-earned each quarter', status: 'holding' },
    ],
    lenses: {
      security: 'No change to the control surface; the commitment is commercial and does not move workloads or change who can reach them.',
      finance: 'Lowers this year\'s run rate, but any drop in usage becomes unrecoverable waste for the rest of the three-year term.',
      architecture: 'Locks the platform to one provider\'s instance families for three years and makes any re-platforming more expensive to justify.',
    },
    revisitTrigger: { type: 'date', date: today },
    status: 'decided', decidedAt: decided + 'T09:00:00.000Z', createdAt: decided + 'T08:30:00.000Z',
    history: [{ at: decided + 'T09:00:00.000Z', type: 'decided', note: 'Call recorded: Commit three years at today\'s steady state. Revisit on ' + today + '.' }],
    tags: ['sample'],
  });
}

const SAMPLE_OUTCOME = {
  what: 'Two quarters in, one business unit moved its claims workloads to a partner-run service. Steady-state compute fell to about two thirds of the committed level, and the unused commitment now shows as waste in every monthly cost review.',
  wrong: 'sas-bu',
  diff: 'Commit for one year at a lower level, or tie a larger commitment to a dated confirmation from each business unit that it is staying.',
};

function sampleLoaded() { return decisions().some((d) => d.sample); }
function seedSampleDraft() {
  const d = decisions().find((x) => x.id === SAMPLE_ID);
  if (!d || d.outcomes.length) return;
  S.ui.outcome = S.ui.outcome || {};
  if (!S.ui.outcome[SAMPLE_ID]) S.ui.outcome[SAMPLE_ID] = Object.assign({}, SAMPLE_OUTCOME);
}

/* The walkthrough card shown on the Command center while the sample is loaded. */
function sampleGuide() {
  const d = decisions().find((x) => x.id === SAMPLE_ID);
  if (!d) return '';
  const inQueue = openReasons(d).length > 0;
  const step = d.outcomes.length ? (inQueue ? 3 : 4) : 2;
  const li = (n, text) => '<li' + (n < step ? ' class="muted"' : n === step ? ' aria-current="step"' : '') + '>' + (n < step ? '✓ ' : '') + text + '</li>';
  return '<section class="card" data-testid="sample-guide"><h2>' + pill('Sample', 'warn') + ' See the loop close</h2><ol>' +
    li(1, 'Six months ago you recorded a call: three assumptions, and a date to look again.') +
    li(2, 'That date is today, so the call is back in your Re-decision Queue. <a href="' + hrefFor('decision', { id: SAMPLE_ID }) + '#outcome-' + SAMPLE_ID + '" data-action="gotoOutcome" data-id="' + SAMPLE_ID + '">Open it and log the outcome</a>. The draft is filled in for you: notice which assumption it says broke.') +
    li(3, 'Now decide what the call deserves: <strong>Still holds</strong>, <strong>Re-decide</strong> (it snapshots the old call first) or <strong>Supersede</strong>.') +
    li(4, 'That is the whole loop. Your own calls work the same way: each comes back when its trigger fires and asks what you got wrong.') +
    '</ol><div class="row"><button type="button" data-action="newDecision" class="primary">Record your own call</button><button type="button" data-action="removeSample">Remove the sample</button></div></section>';
}

registerFeature({
  id: 'sample',
  onBoot() { if (S.ws && S.ws.decisions) seedSampleDraft(); },
  actions: {
    loadSample() {
      if (!sampleLoaded()) decisions().push(sampleDecision());
      seedSampleDraft(); save();
      flash('Sample loaded. It is in your Re-decision Queue because its revisit date is today.');
      go('command');
    },
    removeSample() {
      S.ws.decisions.items = decisions().filter((d) => !d.sample);
      if (S.ui.outcome) delete S.ui.outcome[SAMPLE_ID];
      save(); flash('Sample removed.'); go('command');
    },
  },
});
