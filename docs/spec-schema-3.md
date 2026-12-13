# CLOUD BOARDROOM — schema 3: the boardroom rehearsal block

Status: implemented in 1.2.0 (2026-12-13). Additive: schema-2 packs still import unchanged.

Schema 2 made a case *situated* (brownfield constraints, stakeholders, leverage). Schema 3 makes it
*rehearsable*: it adds the material a panel would use to test whether the call survives contact with a
real room — provider dialects, the number someone will ask for, interrupts, failure signals, recorded
dissent, and evidence you have to go and get.

## 1. Where it lives

A decision case gains one optional `boardroom` object:

```json
"boardroom": {
  "dialectPacks": {
    "gcp": { "services": ["BigQuery", "VPC Service Controls"],
             "constraint": "The acquired analytics estate is native to BigQuery.",
             "defensibleAnswer": "Scope the second provider to analytics with its own guardrails.",
             "trap": "Assuming VPC Service Controls span both providers." },
    "alibaba": { "...": "same four fields" }
  },
  "quantitativeModel": {
    "question": "What does the policy cost per year?",
    "formula": "engineers x loaded cost + duplicated tooling + delivery drag",
    "inputs": [{ "name": "Engineers with depth", "unit": "people" }, { "name": "Loaded cost", "unit": "currency per year" }],
    "breakEven": "Earns its cost only if an exit is likelier than one in ten.",
    "sensitivity": "Dominated by people, not tooling."
  },
  "injects": [{ "id": "inj-cost", "stage": "commit",
                "prompt": "The CFO asks for one number before the board paper.",
                "implication": "An unpriced hedge loses to a priced one.",
                "probe": "What number do you give, and what is it a function of?" }],
  "redFlags": [{ "id": "rf-free-portability", "signal": "Assumes Kubernetes makes portability free",
                 "whyItMatters": "The tax is in identity, data services and skills.",
                 "whatGoodLooksLike": "Prices the tax per workload." }],
  "dissent": [{ "id": "ds-cfo", "role": "Group CFO", "position": "This is insurance we cannot price.",
                "strongestArgument": "We pay twice for the same capacity for thirty months.",
                "whatWouldMoveThem": "A regulator naming portability with a date." }],
  "hiddenEvidence": [{ "id": "he-letter", "clue": "Nobody has quoted the clause the regulator relies on.",
                       "reveals": "Whether the expectation is a document, a test, or portability.",
                       "howToFind": "Regulatory affairs holds the expectation letter." }]
}
```

All six blocks are required once `boardroom` is used, and the pack must declare `minAppSchema: 3`.

## 2. Validation rules

| Block | Count | Rules |
|---|---|---|
| `dialectPacks` | 1–5 providers | Keys from `aws`, `gcp`, `azure`, `alibaba`. Each: 1–5 `services`, `constraint` (6+ words), `defensibleAnswer` (8+), `trap` (6+). Must include the case's `hyperscalerContext.primaryCloud` when that is a real provider. |
| `quantitativeModel` | exactly one | `question` (6+ words), `formula` (a plain-language relationship), 2–6 `inputs` each with `name` and `unit`, optional `breakEven` and `sensitivity`. |
| `injects` | 1–4 | ids `inj-<slug>`, `stage` in `framing`/`options`/`commit`/`after-commit`, `prompt` (6+), `implication` (6+), `probe` (5+). **At least one must be at `commit`** — an inject that cannot land on the moment of choice is decoration. |
| `redFlags` | 2–5 | ids `rf-<slug>`, `signal` (4+), `whyItMatters` (6+), `whatGoodLooksLike` (6+). |
| `hiddenEvidence` | 1–3 | ids `he-<slug>`, `clue` (5+), `reveals` (5+), `howToFind` (4+). |
| `dissent` | 1–3 | ids `ds-<slug>`, `role`, `position` (4+), `strongestArgument` (6+, the best case rather than a straw man), `whatWouldMoveThem` (5+). |

Unknown keys inside `boardroom` are errors, so a typo cannot silently do nothing. A pack that carries a
`boardroom` block while declaring `minAppSchema: 2` is rejected: the app would otherwise render an
incomplete rehearsal.

## 3. Why these six blocks

They are the six things that separate a case that teaches a *judgement* from a case that teaches a
*service*. Each maps to a failure a principal actually makes:

- **Dialect packs** — the same decision is a different decision on Alibaba Cloud than on AWS. Without a
  dialect, the case rewards generic reasoning and punishes the operator who knows the platform.
- **Quantitative model** — every executive decision ends in one number. A candidate who cannot produce a
  defensible order-of-magnitude number has not finished the analysis.
- **Injects** — decisions are made under a moving brief. Static cases reward the candidate who read the
  whole prompt first; injects reward the one who re-decides when the facts change.
- **Red flags** — naming the observable habit that fails, and the contrasting behaviour, is what makes
  feedback teachable rather than a matter of taste.
- **Dissent** — a real room has a strongest counter-argument. Recording it, and what would move the
  dissenter, forces the candidate to argue against the best version of the objection.
- **Hidden evidence** — the mark of a principal is knowing which fact is missing and who holds it, not
  reasoning harder on the facts given.

## 4. How many scenarios is "exceptional"?

Coverage is a matrix, not a count. A curriculum is exceptional when every cell of the matrix below has
at least one case, and each case carries all six boardroom blocks.

| Axis | Levels | Why |
|---|---|---|
| Persona | strategy, platform, security | The same fact set produces different defensible answers per role. |
| Decision archetype | irreversible commitment, reversible bet, exit/retirement, standardise vs federate, buy vs build, risk acceptance, funding ask, incident response | These are the eight shapes of call a principal actually makes. |
| Provider dialect | ≥2 per case, one matching the primary cloud | Prevents generic answers from scoring well. |
| Pressure | one `commit`-stage inject per case | Tests re-decision, not recall. |

That gives **24 core cases** (3 × 8) as the floor for a complete curriculum, **plus**:

- **12 counter-cases** where the instinctive answer is wrong (the DC exit where lift-and-shift is right),
  because calibration only improves when the obvious answer sometimes loses;
- **8 failure-mode cases** written from post-incident reconstructions, so the red flags are earned;
- **6 programme cases** that share one organisation and chain together (a decision programme), so
  assumptions made in case 1 are tested in case 4.

**50 cases** is the threshold where the app stops being a demo and starts being a curriculum. The
current core pack is 18; the plan is to grow to 50 in three batches (upgrade the existing 18 to schema 3,
add 18 new archetype/domain cases, add 7 provider-native cases and 7 programme cases).

## 5. In the app

- **Case page** — a collapsed *Boardroom pack* panel: provider dialect cards, the number the room will
  ask for, injects with their probe, red flags, recorded dissent, and hidden evidence behind a second
  reveal so it does not spoil the case.
- **Decision Studio** — a case copied into the studio carries `caseContext.boardroom`, so the rehearsal
  material stays with the decision it belongs to.
- **Packs** — `minAppSchema: 3`; the core pack ships at 3.0.0.
