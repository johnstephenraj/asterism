# Asterism — Build Spec (Step 4.2: Pure Core Engine + Storage Adapter)

Builder: Claude, via team-loop. Reviewer: Codex, read-only.
Base: Step 4.1 live and committed (0a2582b), team-loop proven.
Foundation only. No new user features, no UI redesign, no backend,
no accounts/sharing, no AI in product, localStorage only.
Fixed Holds/Thin/Open rules and sample 0 holds / 11 thin / 2 open unchanged.
This is a refactor: behaviour must not change, except the two
parked fixes named below.

## Why

Step 4.1 made the data format safe. Step 4.2 makes the code safe to
grow: the rules engine should not depend on the UI or the browser,
and the UI should never touch localStorage directly. Same engine
later runs in browser, server, and an agent API with identical
answers. One spec = one reviewable diff.

## The work

1. Inspect first, then refactor. Read the actual current module
   layout (model, rules, store, sample, templates, export, views)
   and state in the report where rules/counts/what-if logic and
   storage access live today, before moving anything.
2. Pure core engine. Holds/Thin/Open computation, counts,
   weakest-first ordering, and what-if preview live in one module
   (or a small core/ folder) with NO imports from React, the DOM,
   or localStorage. Same inputs -> same outputs, unit-testable in
   plain Node. Do not change any rule, threshold, or wording.
3. Storage adapter. One interface: load / save / export / import,
   implemented today over localStorage. UI and views call the
   adapter only; no direct localStorage access outside it.
   Keep the existing storage key and schemaVersion: 1 format
   exactly as Step 4.1 shipped it.
4. Parked fix A (from 4.1 review): a newer-version sky already in
   browser storage must show one plain honest message (e.g. "This
   sky was made by a newer version of Asterism, so it can't open
   here yet. Your current sky is unchanged.") instead of the
   misleading storage-refused message. Newer data must still never
   be overwritten.
5. Parked fix B (from 4.1 review): malformed schemaVersion values
   (1.5, "2", null) are refused with the plain message and the
   current sky untouched — prove it with tests.
6. Tests. Existing tests keep passing unweakened; update imports
   only where modules moved. Add unit tests that run the core
   engine without DOM/storage (sample still 0/11/2, weakness
   travels upward, what-if preview matches real marking), and a
   browser test for parked fix A through the real UI path.
7. README. Short architecture note: core engine, storage adapter,
   what is deliberately not built. Nothing else in README changes.

## Keep / do not touch

- Fixed rules, honest gold wording, templates, tour, backup/replace/
  cancel, Undo both directions, export labelling, evidence rules.
- Schema format from 4.1; legacy/future/corrupt handling unchanged
  apart from parked fixes A and B.
- Parked Step 3.3 polish items stay parked; do not fold them in.
- No generic-graph rewrite, no multiple skies, no IndexedDB yet —
  those are 4.3. No CI/Vercel-GitHub yet — that is 4.4.
- All existing tests. Update assertions only for real behaviour
  changes above, never weaken to pass.

## Acceptance test

1. Report states where rules/storage logic lived before the move.
2. Core engine module imports nothing from React/DOM/localStorage
   (reviewer can grep and confirm).
3. No localStorage access outside the storage adapter (grep).
4. Sample still 0 holds / 11 thin / 2 open; tour and Undo behave
   exactly as before (existing e2e proves it).
5. Newer-version sky in storage: plain message, data not
   overwritten (browser test, simulated phone stated as simulated).
6. Malformed schemaVersion refused, current sky untouched (tests).
7. Typecheck, unit, build, full e2e run by the team-loop script
   itself; new/total test counts reported.
8. Evidence per README: pass/fail per item, every file changed,
   simulated vs real phone, anything skipped or uncertain.
9. Do NOT deploy, commit, or push. John approves those after the
   review verdict, as always.
