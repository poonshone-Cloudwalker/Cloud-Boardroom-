<p align="center"><img src="dist/icon-512.png" width="160" alt="BluePrint CloudBoardroom app icon"></p>

# CLOUD BOARDROOM

**Decide better. Defend it. Learn from your own outcomes.**

You already make these decisions. CLOUD BOARDROOM is the tool that remembers them, scores them, and asks you to account for them later. It is a decision record that happens to have practice cases, not a training course: the practice cases are synthetic and fictional, and the real content is your own calls.

CLOUD BOARDROOM is a personal decision-and-artifact workspace for principal and distinguished cloud architects, heads of cloud and platform engineering, and CISOs. It is the operator in the CloudWalker family: CloudWalker walks you up the certification path; CLOUD BOARDROOM walks you through the decisions.

**Trust model.** No network calls unless you turn on the optional AI with your own key, no account, no telemetry; one auditable file. Your record never leaves the device unless you export it, and the encrypted backup is the safe way to keep a copy elsewhere. Calendar exports carry decision titles only.

It ships as **one offline HTML file** (`dist/cloud-boardroom.html`, about 1.1 MB with the bundled scenario pack). No server, no account, no telemetry. Everything stays on your device in IndexedDB.

- Open `dist/cloud-boardroom.html` in a browser, or use the GitHub Pages site once it is enabled (see [Hosting](#hosting-on-github-pages)).
- Works with zero network and no API key. AI is optional, bring-your-own-key.

## What it does (v1)

| Area | Section | What you get |
|---|---|---|
| Command | Command center, Outcome Log | A removable sample call whose trigger fires on first use, so the loop is visible before you record your own; Re-decision Queue, a backup reminder when you have recorded calls and no recent encrypted backup, a calendar export of every revisit date, open calls, upcoming triggers, active risk acceptances, recent outcomes; the browsable, filterable, exportable decision-and-outcome record |
| Decide | Decision Studio, Case library | Context, options, weighted criteria, trade-off simulator with "what would change the answer?", brownfield constraints, cross-role lenses, risk acceptance, assumptions, revisit trigger with calendar (.ics) export, score-first calibration (rate your own write-up before the estimates and verdicts are shown, then see the gaps), rigor checklist (four visible checks per dimension, about structure, not whether the call was right) and Panel Verdict, outcome logging, history; 51 cases: the 18-case core (6 per persona, 3 with a boardroom block) plus the bundled 33-case `scenarios-02` pack, all drafts. A boardroom block adds provider dialects with sourced, unverified mechanics, the number the room will ask for, evidence you have to ask for, and, once you choose a call, injects that break named assumptions, red flags, recorded dissent and the model answer; a 10-minute time-pressure mode |
| Govern | ARB Simulator, Guardrails & control map | Four-persona panel (CISO, CFO, platform lead, app owner) with 32 static objection cards (8 per persona), each carrying the stakeholder's budget authority, fiscal timing, risk appetite, incentives and leverage; NIST CSF 2.0 + CIS Controls v8.1 control map with unknowns left empty; Guardrail Designer with 13 policy-as-code examples |
| Build | Reference architectures | 5 enterprise-scale brownfield scenarios, seven-section answers, pack rubrics with a brownfield-fit item, model answers, pitfalls |
| Prove | Executive comms arena, Platform value, Portfolio | 12 prompts with exemplars and stakeholder context, scored on clarity, decision ask, risk framing, what was left out and adaptation to the stakeholder's leverage and timing; redacted portfolio export with a manifest |
| Data | Settings & data | Encrypted backup (AES-256-GCM, passphrase never stored) and restore, workspace export/import with migration, seven daily backups in the browser, content-pack import with dry run, theme, optional AI, redaction terms |

## The revisit-and-outcome loop

This is the core of the app. Every recorded call has:

- `assumptions[]`, each `holding`, `unknown` or `false`
- a `revisitTrigger`: a **date**, a **metric threshold** (name, operator, threshold, current value) or an **event**
- `status`: `open` → `decided` → `revisited` / `superseded`
- `outcomes[]`: what happened, which assumption was wrong, what you would decide differently
- **brownfield constraints**: legacy dependencies, contractual lock-ins, M&A realities and skill gaps, each marked negotiable or fixed, with the options that would break it and how your call works within it
- three **cross-role lenses** (security, finance, architecture and operability), each at least 12 words
- an optional **risk acceptance** with expiry (max 365 days), owner and compensating controls

A call cannot be recorded without a pick, at least one assumption, a trigger, at least one brownfield constraint with a response, and all three lenses.

A decision enters the **Re-decision Queue** when its trigger fires, an assumption is marked false, a newer pack updates or contradicts its source case, a scheduled re-check is due, or its risk acceptance is within 30 days of expiry. "Still holds" schedules the next re-check on CloudWalker's interval ladder (same day, 1, 3, 7, 14, 30 days). Risk acceptances **cannot** be snoozed: they leave the queue only when renewed with a fresh justification (logged in history) or closed. "Re-decide" snapshots the call before you change it.

## How the pain points are addressed

| Should do | Where |
|---|---|
| Decision review as the core loop; assumptions and triggers resurface automatically | Re-decision Queue, revisit triggers, outcome logging, pack-change detection |
| Cross-role trade-offs explicit: security, finance, architecture all addressed | Required lenses in Decision Studio; ARB panel of CISO, CFO, platform lead, app owner; three Panel Verdicts |
| Risk acceptance with expiry and forced review | Risk acceptance section; un-snoozable queue entries; renewal needs new justification |
| Framework mappings left empty when unknown | Control map rows ship `verified: false`, coverage and evidence `null`; rows with no defensible candidate stay empty |
| Work within legacy, contractual, M&A and skills realities | Brownfield constraints on every case and architecture; the Brownfield fit dimension caps the score when a call breaks a fixed constraint without a plan to challenge it |
| Adapt to the stakeholder's leverage and timing | `stakeholderContext` on every objection card and comms prompt; a scored dimension in both |
| Quantify platform friction and governance default value | **Platform value**: per-period friction and governance metrics (measured, sampled or estimate, with source; blank is unknown), change only between real baselines, counts from your own record, and a structured narrative that must say what got harder and what it does not claim |

| Should not do | How it is avoided |
|---|---|
| A knowledge base where decisions are buried | Every call has a trigger and comes back |
| "Just write an ADR" | Structured fields, required lenses, weighted scoring, outcomes |
| Exceptions granted once and forgotten | Expiry, owner, compensating controls, forced renewal |
| Filling checkboxes to make coverage look good | Coverage summary counts only rows you set; "needs verification" until you verify |

## Platform value

**Prove → Platform value** turns platform work into a report an executive can trust, instead of uptime and deploy counts.

- **Friction:** new service to first production deploy, hand-offs per routine change, wait for environment or access, golden-path adoption, guardrail exception requests, developer-reported friction.
- **Value of governance defaults:** violations stopped by preventive defaults, misconfigurations fixed automatically, resources compliant at creation, time to remediate high-severity findings, audit evidence hours saved.
- Each metric records whether it is **measured, sampled or an estimate**, and its source. Blank is **unknown**, never zero. Change against the previous period is shown only when both values are measured or sampled.
- Counts from your own record in the period: calls recorded, outcomes logged, re-decisions, risk acceptances active, expired and renewed, guardrails designed.
- A **structured narrative**: headline, what got easier, what got harder, what the defaults prevented, what it cost, what changes next, and what you are not claiming. The narrative check flags a missing "harder" section, metrics that got worse without explanation, missing basis or source, and stories that read as uptime reports.
- **Export** a redacted one-pager with an automatic data-quality footnote, or add the period to your Portfolio.

## Stakeholder war-game

**Govern → Stakeholder war-game** prepares you for a real review board, CFO budget meeting, security review or steering group.

1. Describe what you will propose, or start from one of your decisions or architecture attempts. Pick the meeting and, optionally, the seniority and organisation type of the people in the room.
2. The app draws the objections each stakeholder is most likely to raise from the review-board cards. Cards whose tags match your proposal's words come first. The meeting sets the mix: a CFO budget meeting draws four CFO objections and one from each other stakeholder.
3. It lists the gaps the panel will open on first when the proposal leaves them out: a cost figure, a timeline, a rollback or exit path, a named owner, and data handling.
4. Write a pre-answer to each objection. Each answer gets the ARB Simulator's heuristic verdict and specific advice, such as "add a number" or "name an owner and a date". The optional AI can draft a pre-answer, labelled as AI.
5. **Download one-page brief** exports Markdown: the readiness verdict, the gaps, and for each stakeholder their budget authority, timing and leverage, each objection with your pre-answer, a fallback compromise and the follow-up to expect. It is redacted with your Portfolio terms and the built-in rules first. A brief can also go into your Portfolio.

## Impact ledger

**Prove → Impact ledger** is for promotion and annual-review season. Choose a period and export a counted record of the calls you made in it.

- **What it counts:** calls recorded, trade-offs written down, calls weighed through all three lenses, risk acceptances taken, acceptances closed on or before expiry, renewals with fresh justification, assumptions caught as no longer true, calls revisited when the evidence changed, and outcomes logged with a lesson.
- **Where the numbers come from:** each one is a count of entries in your own decision log. Nothing is estimated, and sample decisions are never counted. Acceptances past expiry and still open are listed too, not hidden.
- **NDA-safe by default:** decision titles become generic labels, such as "Security call 2 (2026-05)". All text is redacted with the Portfolio rules and your terms, and a manifest records what kind of data was removed. Platform-value headlines from the same period are included.

## Peer benchmarks

**Prove → Peer benchmarks** shows how other senior architects made the same library calls and where their assumptions broke. The app ships no peer data and has no server, so nothing is sent anywhere automatically.

1. **Opt in (off by default).** A person turns on sharing and previews exactly what the file holds, then exports a contribution file. For each library case they decided, it holds only: the option chosen, the ten reasoning scores (0–4), how many assumptions they stated and how many broke, and an optional role. It has no text, names, company details or own decisions, and no date finer than the quarter. A random id kept on the device lets a later file replace an earlier one; **Start a new anonymous id** breaks that link.
2. **Run a round.** Whoever runs a benchmark round collects the files and builds a pack:
   ```bash
   node tools/make-benchmark.js contributions/ --id principal-architects-2027q1 --title "Principal architects, 2027 Q1"
   ```
   The tool checks each entry against the current case version and drops the rest. It keeps only the latest entry per person and case. A case is published only with at least 10 contributors (`--k` can raise this, never lower it), and any choice made by fewer than 3 people is folded into "other". Contributor ids are not written to the pack, which is checksummed.
3. **Import the pack.** Each person imports it in Peer benchmarks. The app verifies the checksum and enforces the same privacy floor again.
4. **Compare.** On a case page, peer results open only after you have recorded your own call. They show:
   - the share choosing each option, with your call and the model answer marked
   - how many peers had their call hit by one of the room's injects
   - which of the case's assumptions broke for them, marked where yours did too
   - your reasoning scores against the peer median and middle half

## Content review and sign-off

All core content ships as `draft`. Items become **reviewed** only when a named person signs off on the exact current content.

1. **Check provider facts first.** In **Data → Content review**, enter your reviewer name and set Type to **Provider facts**. Each fact shows its case, provider, statement and a link to its source page. Open the source, confirm it says what the fact claims, and choose **I checked the source: it says this**. **Undo my check** takes it back. A case with unchecked facts shows "N provider facts to check first" in place of the sign-off button, with a link to just its facts.
   A check is tied to the exact statement and source. If either is reworded later, that fact needs checking again. Dating a fact never makes a case sign-off stale: `verifiedAt` is left out of the case fingerprint.
2. Open each item (case, architecture, objection card, comms prompt, guardrail, control-map row), read it in full, and choose **Sign off as reviewed**. You must confirm you read it; a note is optional.
3. Sign-offs and fact checks are stored on your device and show as "… · not yet published".
4. **Export sign-offs as a review pack.** Checked facts go in it as `verifiedAt` dates. Import that pack on another device, or publish it for everyone:
   ```bash
   node tools/apply-reviews.js cloud-boardroom-reviews-YYYY-MM-DD.json   # add --dry-run to preview
   node build.js && node tests/run.js
   git add src/content src/packs dist cloud-boardroom.html && git commit -m "Content review sign-offs" && git push
   ```
   `apply-reviews.js` updates core content and the bundled packs. A bundled pack is edited in place, keeping its layout; it gets a new checksum and a patch-version bump. A fact reworded since it was checked is skipped, and so is a case sign-off while any of its facts is undated.
5. Each sign-off stores a fingerprint (`reviewedHash`) of the item's content, excluding the review fields. If the content changes later, the sign-off goes **stale**, the item shows as draft with a "stale" badge, and it drops out of "Reviewed only" until someone reviews it again. `apply-reviews.js` refuses stale sign-offs and checks the pack's checksum. Import rejects items marked reviewed without `reviewedBy`, `reviewedAt` and `reviewedHash`.

## Build and test

Requirements: Node 18+.

```bash
npm install                       # installs Playwright (dev only)
npx playwright install chromium   # once
node build.js                     # writes dist/cloud-boardroom.html, dist/index.html, dist/packs/core-pack.json
node tests/run.js                 # builds, then runs all Playwright tests (83)
node tests/run.js pack            # run tests whose name contains "pack"
npm run check:fresh               # fails if the committed build differs from a fresh one (CI runs this)
```

`node build.js` refuses to build when a file listed in `src/manifest.json` is missing, a file in `src/` is not listed (orphaned), an entry is duplicated, any JS or content JSON fails to parse, the concatenated script does not compile, or the output exceeds 4 MB. The Content-Security-Policy is generated with a SHA-256 hash of the script, so no inline handlers or `eval` are possible.

## Architecture

- Plain JavaScript, no framework, no runtime dependencies.
- `src/manifest.json` lists every file in order; `build.js` concatenates them into one script inside `src/shell.html`.
- One state object `S`. User work lives in `S.ws` (exported and backed up). Each feature owns one key of `S.ws`. Content from packs lives in `S.lib` (rebuilt on boot). Device-only settings, including the AI key, live in `S.device` and are never exported.
- Features register with `registerFeature({ id, wsKey, defaults, views, nav, actions, inputs, onBoot, mergeImport })`. Views return HTML strings; `render()` paints them. All output goes through `esc()`.
- Events are delegated: `data-action` for clicks, `data-input` for inputs.
- **Escape by default.** Build markup with the `html` tagged template: every `${value}` is escaped unless it is itself `html` or wrapped in `raw()`. Use `raw()` only for markup this code built. Links go through `safeUrl()`, which renders only `https://` URLs. A test fills every free-text field (library and user data) with hostile markup, visits every screen and fails if any of it becomes live HTML.
- **One integrity module.** `canonical()` and `sha256` live only in `src/core/canonical.js`. The app bundles it; `build.js` and the tests `require()` it. A parity test checks it against Node's crypto.
- **One build, every output.** `node build.js` writes `dist/cloud-boardroom.html`, `dist/index.html` and the root download copy `cloud-boardroom.html`. CI fails if the committed copies are stale.
- **Provenance badges.** `provenance(item)` is the only way library items show origin, review status and verification. A green "verified" badge appears only for a verified row or a verified mapping, never for a category-id check.
- Storage: IndexedDB with one backup per day, seven kept.
- **Saved work is never replaced silently.** Each save checks, in one transaction, whether another tab saved first, and merges its changes (`src/core/merge.js`). Edits made in the last moment before a tab closes are set aside and merged at the next start. A failed save shows a banner until it succeeds. Stored work the app cannot read is left untouched until the user chooses what to do. A restore or import first takes a safety copy (five kept). "Delete everything" also removes the AI key and the safety copies.
- Accessibility: skip link, live region, `aria-current`, 44 px targets, full keyboard support, light and dark themes, bottom navigation on phones.
- Fonts: the system font stack only. No web fonts are bundled, so typography varies slightly by device.

```
build.js              tests/run.js  tests/specs.js
src/manifest.json     src/shell.html
src/css/              tokens.css (Carolina blue palette), app.css
src/core/             util, state, store, registry, redact, packs, retention, scoring, ai
src/features/         command, decisions, cases, arb, controls, architectures, comms, portfolio, settings
src/content/          core pack content (JSON)
dist/                 built single-file app + core pack
```

## Scoring

- **Decisions:** 10 dimensions summing to 100: framing 10, assumptions 10, options 10, trade-offs 12, **brownfield fit 12**, risk 10, cost 10, reversibility 9, communication 8, ask 9. Panel Verdicts: ARB, CISO risk acceptance, CFO funding. No pass mark.
- **Brownfield fit:** share of constraints with a written response (12+ words), plus a point when the call breaks none. A call that breaks a non-negotiable constraint is capped at 1 unless the response plans to challenge it (renegotiate, escalate, exception, waiver, early termination).
- **ARB responses:** addresses the concern, evidence, owns the trade-off, commitment, **adapts to stakeholder leverage and timing**.
- **Exec comms:** clarity 25, ask 20, risk framing 20, what was left out 15, **stakeholder adaptation 20**.
- Offline estimates are heuristics and are labelled; your own rating overrides any of them.

## Bundled content packs

The build can bundle additional content packs so they ship inside the app and appear automatically, with no manual import. List pack envelope files in `manifest.json` under `bundledPacks` (paths relative to `src/`). At build time `build.js` verifies each pack's checksum and inlines it into `dist/cloud-boardroom.html`; at boot `loadBundledPacks()` validates each pack with the same validator as imports and merges it into the library **before** any user-imported pack, so newer-wins still applies and there are no duplicate items. Bundled packs are shown read-only in Settings & data → Content updates.

## Content pack schema (versions 2 and 3)

Packs are JSON files imported in **Settings & data → Content updates**. Every import shows a dry run (added / changed / unchanged / skipped) before anything merges. Items merge by permanent `id`; newer wins (same `packId`: higher `packVersion`; different packs: later `publishedAt`).

```json
{
  "format": "cloud-boardroom-pack",
  "packId": "my-pack",
  "packVersion": "1.0.0",
  "title": "My pack",
  "publishedAt": "2027-01-15",
  "minAppSchema": 2,
  "checksum": { "alg": "SHA-256", "value": "<hex sha256 of canonical(content)>" },
  "content": {
    "decisions": [], "architectures": [], "guardrails": [],
    "objections": [], "artifacts": [], "controlMappings": []
  }
}
```

`canonical()` is JSON with object keys sorted and no whitespace (see `build.js`). The checksum covers `content` only. Packs must declare `minAppSchema: 2`; schema-1 packs are rejected, and a decision carrying the schema-3 `boardroom` block must declare `minAppSchema: 3` (see `docs/spec-schema-3.md` for every rule). `tools/make-pack.js` declares 3 only when the pack needs it. Add-on packs listed in `src/manifest.json` under `bundledPacks` are checksum-verified at build time and inlined, so they load with no import step. The core pack must contain exactly 18 decisions (6 per persona), 5 architectures, 32 objections (8 per persona) and 12 artifacts; add-on packs are unrestricted. A complete one-of-each example is in `docs/sample-pack.json`.

Every item needs `id` (lower-case slug), `origin` (`generated-practice` | `synthetic-case` | `sanitized-real`) and `reviewStatus` (`draft` | `reviewed` | `published`). `sanitized-real` items also need `sanitizationNote`. Items with `reviewStatus` `reviewed` or `published` also need `reviewedBy`, `reviewedAt` (YYYY-MM-DD) and `reviewedHash` (the fingerprint of the reviewed content, see Content review); `reviewNote` is optional.

| Collection | Required fields |
|---|---|
| `decisions` | `title`, `persona` (`strategy` \| `platform` \| `security`), `context`, `options[]` (≥2, `{id, name, summary, violates[]}`), `criteria[]` (≥2, weights sum to 100), `brownfieldConstraints[]` (≥1), `rubricNotes.brownfieldFit`, `modelJustification`, `preMortem`, `revisitTrigger {type, suggestion}`. Optional: `optionCount`/`criteriaCount` (must match), `tags[]`, `contradicts[] {caseId, note}` |
| `architectures` | `title`, `scenario`, `constraints[]`, `brownfieldConstraints[]` (≥1), `rubric[] {id, label, weight, sections[], kind}` (weights sum to 100, one item with `kind: "brownfield-fit"`), `modelAnswer[7]`, `pitfalls[]` |
| `objections` | `persona` (`ciso` \| `cfo` \| `platform-lead` \| `app-owner`), `objectionType`, `prompt`, `followUps[]`, `tags[]`, `targets[]`, `stakeholderContext`, `whatGoodLooksLike` |
| `artifacts` | `type` (`memo` \| `board-slide` \| `no-to-vp` \| `post-incident` \| `cost-pitch`), `title`, `audience`, `wordLimit`, `prompt`, `exemplar`, `stakeholderContext`; a custom `rubric[]` must include a `stakeholder` item |
| `guardrails` | `title`, `type`, `intent`, `frameworkRefs {csf[], cis[]}`, `mappingVerified`, `verification {csfCategoriesCheckedAt, csfSource, cisMappingCheckedAt, cisSource}`, `examples[]` |
| `controlMappings` | `csfFunction`, `csfCategory`, `csfName`, `cisControls[]`, `verified`, `lastVerified`, `coverage`/`evidence` (must be `null` until verified), `verification {categoryIdVerifiedAt, categoryIdSource, cisMappingVerifiedAt, cisMappingSource}`, `sources[]` |

**`brownfieldConstraints[]`:** `{ id: "bf-…", type: "legacy-dependency" | "contractual-lock-in" | "m-and-a" | "skill-gap", statement (8+ words), negotiable (boolean), horizonMonths (integer or null when unknown), owner }`. Each option's `violates[]` lists the constraint ids it would break.

**Authoring Addendum (optional, additive; an item that uses any of these must use all of its collection's fields):**

- Cases: `hyperscalerContext { primaryCloud: aws | gcp | azure | multi | hybrid, secondaryCloud?, cloudSpecificHook }`, `whoLoses[]` (1–2), `mitigationForLoser`, `accountableRole`, `consultedRoles[]`, `evidenceAvailable[]` (1–3), `evidenceMissing[]` (1–2), `timePressurePrompt`, `rubricNotes.aiWorkload` (boolean). Each option: `reversibilityClass` (`one-way` | `two-way` | `staged`) and a qualitative `exitCost`; a defer or do-nothing option (`defer: true`, or named that way) also needs `deferWindowMonths` and `deferTrigger`.
- Objection cards and comms prompts: `seniority` (`director` | `vp` | `c-suite` | `board`) and `orgType` (`regulated-bank` | `scale-up` | `public-sector` | `manufacturer` | `healthcare` | `retail`).
- Architectures: optional `hyperscalerContext`.
- Items without Addendum fields import with a note. **Needs human review** flags (never rejections): a case model justification with more than 12 scorer keywords per 100 words (honest answers run 0–8), and a comms exemplar using 5+ framing cues with no dated ask.
- In the app: the case page shows cloud, accountability, evidence, who loses and each option's reversibility and exit cost; the 10-minute mode shows the case's forcing function and records "one thing you would check with 24 more hours" as an open assumption; choosing a defer option offers its defer window as the revisit date; the ARB Simulator lets you choose the panel's seniority and organisation type.

**Drafting scenarios with another AI:** give it the authoring brief, ask for the `content` JSON only, then assemble and validate:

```bash
node tools/make-pack.js genspark-reply.txt --id scenarios-2027-q1 --title "Scenario pack: 2027 Q1"
```

The tool extracts the JSON (code fences and surrounding prose are fine), refuses anything not marked `draft`, runs the app's own validator, adds the checksum and lists the "Needs human review" items. Nothing is written if validation fails. Add `--normalise` to repair common AI shape slips mechanically (option `title` → `name`, criterion `label` → `name`, `hardConstraints` → `constraints`, model-answer objects → seven strings, free-text `secondaryCloud` and `aiWorkload` → values with the text kept in `secondaryCloudNote` / `aiWorkloadNote`). It never changes wording and logs every fix.

**`stakeholderContext`:** `{ stakeholder, budgetAuthority, fiscalTiming, riskAppetite: "low" | "moderate" | "high", incentives[], leverage[], framingCues[] (≥3, lower case, used for offline scoring), compromiseExamples[] }`.

**Verification dates** are `YYYY-MM-DD` or `null`; a date needs an https source.

**Rejected on import:** wrong format, unknown collections, bad ids, disallowed origin or review status, option/criteria count mismatches, weights not summing to 100, architectures without exactly seven sections, checksum mismatch, and anything that looks like customer data (email addresses outside `example.*`, IPv4 addresses outside RFC 5737, 12-digit account ids, access-key ids) unless the item is `sanitized-real` with a `sanitizationNote`.

## Working rules

1. **No single correct answer.** Decisions are scored by rubric dimensions and Panel Verdicts, never an answer key. The rubric is computed from the structure of your reasoning, not from which option you chose (there is a test for this).
2. **Assumptions are first-class.** No call is recorded without at least one assumption and a revisit trigger.
3. **Consequences over time.** Every decision can log outcomes; the Outcome Log is the flagship artifact.
4. **Confidentiality by default.** Local-only storage. Redaction runs before any AI call and every export. Cases are labelled synthetic or generated practice and marked draft. Packs with customer-data patterns are rejected.
5. **Offline-first, AI optional.** AI feedback is labelled AI, can be marked wrong, and is shown as stale once the artifact changes. The key stays on the device and is never exported.
   The API key is stored **unencrypted** in the browser's storage on this device and is never exported. Redaction is pattern-based (emails, IPs, account ids, ARNs, keys, GUIDs, host names, phone numbers, company names with legal suffixes, your terms) and cannot catch every name, so by default the app shows the exact redacted text and waits for your approval before each request.
6. **Unknown, not estimated.** Control coverage, evidence and mapping verification start empty.
7. **Do not invent facts.** NIST CSF 2.0 category ids and names and the CIS Controls v8.1 control list were checked against NIST and CIS publications on 2026-12-02. The CSF-to-CIS links are **candidates** and must be confirmed against CIS's official mapping before you rely on them. No cloud limits or prices are stated as fact.
8. No push, merge or publish without the owner's approval. Run `node tests/run.js` and require all tests to pass before any pull request.

## Hosting on GitHub Pages

The workflow in `.github/workflows/ci-pages.yml` builds and tests on every push and pull request, and deploys `dist/` to GitHub Pages from `main`.

This repository is `poonshone-Cloudwalker/Cloud-Boardroom-`.

1. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Re-run the latest "Build, test and deploy" workflow (Actions tab), or push any commit to `main`.
3. The app is published at `https://poonshone-cloudwalker.github.io/Cloud-Boardroom-/`.

The single file `cloud-boardroom.html` at the repository root is the same build as `dist/cloud-boardroom.html`, for anyone who wants to download it and open it offline.

Because the app is local-only, every visitor gets their own private workspace in their own browser. Nothing they enter reaches GitHub.

## Roadmap (not in v1)

- Strategy console with diff view, Placement lab, Risk & compliance register beyond one framework pair, CISO dashboard, Standards library.
- Reliability & scale lab, Cost governance lab, Platform-as-product studio, Org & operating model designer, Influence & negotiation drills.

No licence file is included yet; choose one before inviting contributions.
