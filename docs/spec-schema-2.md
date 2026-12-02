# Cloud Boardroom — v1 specification update (schema 2)

Status: approved and implemented in 1.1.0 (2026-12-02).

## Name

**Cloud Boardroom** is the locked name everywhere: app title and header, navigation, README, pack `format` (`cloud-boardroom-pack`), workspace format (`cloud-boardroom-workspace`), IndexedDB name (`cloud-boardroom`), file names (`cloud-boardroom.html`), and the GitHub repository (`cloud-boardroom`). "BluePrint Walker" and other alternates are retired. The current build already uses Cloud Boardroom throughout; this update keeps it that way.

## 1. Leaner v1 scope

| Content | v1 (built) | v1 (updated) |
|---|---|---|
| Decision cases | 50 | **18** — 6 strategy, 6 platform/ops, 6 security |
| Reference architectures | 10 | **5** |
| ARB objection cards | 60 | **32** — 8 each: CISO, CFO, platform lead, app owner |
| Exec comms prompts + exemplars | 20 | **12** |
| Guardrails, control map (NIST CSF 2.0 + CIS v8.1) | 12 + 22 rows | unchanged |

The engine, the Re-decision Queue, cross-role lenses, risk acceptances, the control map and the redacting portfolio export stay as they are. Additional scenarios ship later as separate packs. The core pack is validated against these exact counts at boot (`validatePack(env, { core: true })`).

## 2. Brownfield and organizational constraints

**Schema (decisions and architectures):** `brownfieldConstraints[]` is required, with at least one entry.

```json
{ "id": "bf-db", "type": "legacy-dependency | contractual-lock-in | m-and-a | skill-gap",
  "statement": "Core billing database cannot be rewritten for 24 months.",
  "negotiable": false, "horizonMonths": 24, "owner": "Finance systems" }
```

- Each decision option has a required `violates[]` listing the ids of the constraints it would break. Use `[]` when it breaks none.
- Decisions need `rubricNotes.brownfieldFit`, which describes what working within the constraints looks like.
- Architecture rubrics need one item with `"kind": "brownfield-fit"`, and their weights must sum to 100.
- `horizonMonths` is `null` when unknown. It is never estimated.

**In the app:** Decision Studio gets a "Brownfield constraints" section. Constraints are copied from the case, or the user adds them. Each constraint takes a written response saying how the call works within it.

**Rubric:** a new dimension, **Brownfield fit** (weight 12). The decision rubric is now 10 dimensions summing to 100: framing 10, assumptions 10, options 10, trade-offs 12, brownfield 12, risk 10, cost 10, reversibility 9, communication 8, ask 9.
- The score reflects how many constraints have a written response of at least 12 words.
- Respecting every constraint adds a point.
- Choosing an option that breaks a **non-negotiable** constraint caps the score at 1. The exception is a response that plans to challenge it (renegotiate, escalate, seek an exception, waiver or early termination). A defensible challenge can still score well; an idealized greenfield rewrite cannot.
- Brownfield fit also feeds the "Would this pass an ARB?" verdict.

## 3. Political leverage and timing

**Schema (objections and artifacts):** `stakeholderContext` is required.

```json
{ "stakeholder": "CFO",
  "budgetAuthority": "Approves any new spend over run-rate",
  "fiscalTiming": "Q4 budget freeze; new fiscal year in eight weeks",
  "riskAppetite": "low | moderate | high",
  "incentives": ["Hit the full-year OpEx target"],
  "leverage": ["Can defer to next fiscal year at no cost"],
  "framingCues": ["opex", "this quarter", "offset"],
  "compromiseExamples": ["Design-only phase now, spend from day one of the new year"] }
```

**Scoring:** a new dimension, **Adapts to stakeholder leverage and timing**, in the ARB response rubric (now 5 dimensions) and the comms rubric (clarity 25, ask 20, risk 20, left out 15, stakeholder 20).
- The offline estimate counts framing cues used, whether a compromise is offered, and whether fiscal timing is acknowledged.
- The user's own rating overrides the estimate.
- Each persona's ARB verdict uses this dimension.
- A pack artifact with a custom rubric must include a `stakeholder` item.

## Verification metadata

- **Guardrails:** `mappingVerified` plus a `verification` object with `csfCategoriesCheckedAt/csfSource` and `cisMappingCheckedAt/cisSource`.
- **Control mappings:** `verification` with `categoryIdVerifiedAt/categoryIdSource` and `cisMappingVerifiedAt/cisMappingSource`.
- Dates are `YYYY-MM-DD` or `null`. A date needs an https source.
- `coverage` and `evidence` must stay `null` until a row is verified. Import rejects guessed values.

## Version

App and pack schema move from 1 to **2**. `minAppSchema: 2` packs are rejected by schema-1 apps. Workspace migration 1→2 adds an empty `brownfield[]` to existing decisions; user data is not dropped.
