# CLOUD BOARDROOM — schema 3: the boardroom block

Status: implemented in 1.2.0 (2026-12-13). Additive: schema-2 packs still import unchanged.

Schema 2 made a case *situated* (brownfield constraints, stakeholders, leverage). Schema 3 makes it
*rehearsable*: it adds what a panel uses to test whether a call survives a real room, and links every
piece to the case, so a shock is foreseeable and a dissent argues for a real option.

This version merges two earlier drafts: the single optional `boardroom` container from the first
implementation, and the linked fields (assumptions, injects that break them, dissent tied to an option,
numbers with a basis, sourced provider mechanics) from the scenario programme.

## 1. Shape

A decision case gains one optional `boardroom` object. Everything below is enforced by
`validateBoardroom` in `src/core/schema.js`.

```json
"boardroom": {
  "modelAnswer": "b",
  "assumptions": [{ "id": "asm-runbook-capacity", "statement": "The platform team can write and test an exit runbook on the regulator's timetable." }],
  "injects": [{
    "id": "inj-cost-number", "stage": "commit",
    "fact": "Finance's first cut shows that holding second-provider engineers costs more than migrating analytics.",
    "breaksAssumptions": ["asm-scoped-cheap"], "hurtsOptions": ["b", "c"],
    "probe": "Does the call change, or does the board paper call the second provider a priced capability?"
  }, {
    "id": "inj-wave-rate", "stage": "after-commit", "atMonth": 4,
    "fact": "The first two waves average 15 applications a month, not 20.",
    "breaksAssumptions": ["asm-rate"], "hurtsOptions": ["a"],
    "escapeHatches": ["negotiate a month-to-month holdover before signing"],
    "resolvesPrediction": "That a plan sized on an unmeasured rate needs a dated fallback."
  }],
  "redFlags": [{ "id": "rf-portability-free", "signal": "Assumes Kubernetes makes portability free",
                 "whyItMatters": "The tax is in identity, data services and skills.",
                 "whatGoodLooksLike": "Prices the tax per workload." }],
  "dissent": [{ "id": "ds-cro", "option": "a", "role": "Group CRO",
                "position": "A document does not retire concentration risk.",
                "winsWhen": ["the supervisor names demonstrated portability with a date"],
                "flipFact": "A supervisory letter that requires demonstrated portability." }],
  "hiddenEvidence": [{ "id": "he-commitment", "ask": "Ask the acquired unit's finance lead for its cloud commitment.",
                       "fact": "A three-year commitment was signed before the acquisition." }],
  "quant": {
    "question": "What does the multi-cloud policy cost per year, in one number?",
    "formula": "engineers x loaded cost + duplicated tooling + delivery drag",
    "givens": [
      { "name": "Platform team", "value": 40, "unit": "people", "basis": "scenario", "source": null },
      { "name": "Loaded cost per engineer", "value": null, "unit": "currency per year", "basis": "unknown", "source": null },
      { "name": "BigQuery Enterprise slot", "value": 0.06, "unit": "USD/slot-hour", "basis": "sourced", "source": "https://cloud.google.com/bigquery/pricing" }
    ],
    "methods": ["tco3y", "sensitivity"],
    "breakEven": "Pays only if the probability of a forced exit times its cost exceeds the annual cost.",
    "sensitivity": "Dominated by people, not tooling."
  },
  "dialects": {
    "gcp": { "answerMoves": false, "why": "The analytics estate runs under its own Google Cloud organisation.",
             "trap": "Treating the acquired organisation as covered by group controls because identity is federated.",
             "services": ["BigQuery", "VPC Service Controls"],
             "mechanics": [{ "statement": "VPC Service Controls perimeters are configured per organisation.",
                             "source": "https://cloud.google.com/vpc-service-controls/docs/overview", "verifiedAt": null }] }
  }
}
```

The pack must declare `minAppSchema: 3`. A pack that carries `boardroom` while declaring 2 is rejected.

## 2. Validation rules

Unknown keys are errors at every level, so a typo cannot silently do nothing. Ids are `<prefix>-<slug>`
and unique within their list.

| Part | Count | Rules |
|---|---|---|
| `modelAnswer` | one | An option id of the case. |
| `assumptions` | 1–4 | `asm-` ids; `statement` 6+ words. |
| `injects` | 1–4 | `inj-` ids; `stage` in `framing`, `options`, `commit`, `after-commit`; `fact` 6+ words; `breaksAssumptions` names 1+ declared assumptions; `hurtsOptions` names 1+ options. `after-commit` needs `atMonth` (1–36) and 1–4 `escapeHatches`; other stages may not carry `atMonth`. `probe` 5+ and `resolvesPrediction` 5+ words when present. **At least one inject at `commit` or `after-commit`, and at least one that hurts the model answer**; otherwise the case never forces a re-decision. |
| `redFlags` | 2–5 | `rf-` ids; `signal` 4+, `whyItMatters` 6+, optional `whatGoodLooksLike` 6+ words. |
| `dissent` | 1–3 | `ds-` ids; `option` is a real option and **not** the model answer; `winsWhen` 1–4 conditions (4+ words each); `flipFact` 5+ words; optional `role`, `position`, `strongestArgument`, `whatWouldMoveThem`. |
| `hiddenEvidence` | 1–3 | `he-` ids; `ask` 4+ words (the question, or who holds it); `fact` 5+ words; optional `clue`. A fact that largely repeats the context, the evidence lists, an inject or a red flag raises a review flag. |
| `quant` | one | `question` 6+ words; optional `formula` 5+; 2–14 `givens`; optional `methods` from `tco3y`, `breakEven`, `rtoRpo`, `sensitivity`; optional `breakEven` and `sensitivity` 6+ words. |
| `quant.givens[]` | — | `name`, `unit`, and `basis`: **`scenario`** = a number stated by the case, no source; **`sourced`** = a real-world number with an `https` source; **`unknown`** = `value: null`, no source, never estimated. |
| `dialects` | 1–4 providers | Keys `aws`, `gcp`, `azure`, `alibaba`. Each: `answerMoves` (boolean), `why` 6+ words; `modelAnswer` 8+ words, required when `answerMoves` is true; optional `trap` 6+; optional 1–5 distinct `services`; optional up to 6 `mechanics`, each with a `statement` 6+ words, an `https` `source`, and `verifiedAt` that is `null` until a human checks it, or `YYYY-MM-DD`. |

**Review flags, not errors.** A pack still imports, but the preview shows "Needs human review" when a case
has no dialect for its `hyperscalerContext.primaryCloud`, when a dialect states provider facts with no
sourced mechanics, or when hidden evidence may already be given away.

`hyperscalerContext.primaryCloud` and `secondaryCloud` now accept `alibaba`.

## 3. In the app

- **Case page.** A collapsed *Boardroom pack* panel shows only what a candidate may use to decide: the
  provider dialects (without their model answers), the number the room will ask for with its givens and
  their basis, and hidden evidence as questions that open one at a time. Mechanics show as *unverified*
  until a reviewer dates them.
- **Decision Studio.** A case copied into the studio carries `caseContext.boardroom`, and each copied option
  keeps its `caseOptionId`. Injects, red flags, recorded dissent, the break-even and the model answer stay
  locked until a call is chosen; then an inject that hurts the chosen option is marked *hits your call*.
  Decisions copied before `caseOptionId` existed are matched to the case by option name.
- **Untrusted content.** Every boardroom string is escaped. Malformed blocks (for example from a
  hand-edited workspace) render less; they never break the view.
- **Packs.** `tools/make-pack.js` declares `minAppSchema: 3` only when a decision carries `boardroom`, so
  packs without schema-3 content still import on 1.1.x apps.

## 4. Content in 1.2.0

| Pack | Cases | Status |
|---|---|---|
| `core` 3.0.0 | 18 (3 with a boardroom block: `str-multicloud-default`, `str-dc-exit-pace`, `str-genai-platform`) | draft |
| `scenarios-02` 1.0.0, bundled | 33: sovereignty and regulated placement (10), money and commitments (10), failure modes and exit plans (10), three strategy cases from Batch A | draft |

Every provider mechanic ships with `verifiedAt: null`. A named reviewer dates it in Content review →
Provider facts after checking its source; `tools/apply-reviews.js` publishes the date. `verifiedAt` is not
part of a case's `reviewedHash`. A case can be signed off as `reviewed` only once all its mechanics are dated.

## 5. Coverage target

Coverage is a matrix, not a count: persona (strategy, platform, security) × decision archetype
(irreversible commitment, reversible bet, exit, standardise vs federate, buy vs build, risk acceptance,
funding ask, incident response) × provider dialect, each case with at least one inject that hurts the
model answer. The next additions are the two specified batches (organisation and operating model;
agentic AI) and boardroom blocks for the remaining 15 core cases.
