# Asterism — Build Spec (Step 4.1: Schema Version + Safe Migrations)

Builder: Codex, via team-loop. Reviewer: Claude, read-only.
Base: Step 3.2 live and committed (a6fdd07), team-loop committed (d9815bd).
Foundation only. No new user features, no UI redesign, no backend,
no accounts/sharing, no AI in product, localStorage only.
Fixed Holds/Thin/Open rules and sample 0 holds / 11 thin / 2 open unchanged.

## Why this is Step 4.1, not all of Step 4

The architecture plan's Step 4 (schema, generic graph, pure core,
storage adapter, multiple skies, undo, CI) is too big for the first
real team-loop run. One spec = one reviewable diff. So Step 4 splits:

- 4.1 (this spec): schemaVersion + migrations + fixtures
- 4.2: pure core engine + storage adapter (no behaviour change)
- 4.3: multiple-skies-ready data + undo/recovery audit
- 4.4: CI on push + Vercel-GitHub connection (needs John's clicks)

## The work

1. Inspect first, then version. Read the actual current save and
   export shapes before writing code, and state them in the report.
   Add schemaVersion to every saved sky and every exported file.
   Current format becomes version 1. Do not rename existing fields
   or restructure the graph in this step.
2. Legacy files always open. A saved/exported sky with no
   schemaVersion (anything from Steps 1-3.2) is treated as version 0
   and migrated to version 1 on load/import, with identical points,
   connections, reading levels, and counts.
3. Future files fail safe. A file with a schemaVersion newer than
   this app understands must NOT be imported, downgraded, or silently
   mangled. The current sky stays untouched, and the user sees one
   plain sentence, e.g. "This sky was made by a newer version of
   Asterism, so it can't open here yet. Your current sky is unchanged."
4. Corrupt files fail safe. Invalid JSON or a structurally broken
   sky leaves the current sky untouched with a plain message.
   (If this already works, prove it with a test instead of rewriting.)
5. Fixtures + tests. Add fixture files built from the real shapes:
   legacy no-version sky, current version-1 sky, future-version sky,
   corrupt file. Unit tests: legacy migrates with counts/states
   identical, version-1 round-trips export to import unchanged
   (sample stays 0/11/2), future version refused, corrupt refused.
   Browser test: importing legacy and future files through the real
   UI path, current sky preserved on refusal.
6. README. Short data-format note: current schemaVersion, legacy
   handling, future-version refusal. Nothing else in README changes.

## Keep / do not touch

- Fixed rules, honest gold wording, templates, tour, backup/replace/
  cancel, Undo both directions, export labelling, evidence rules.
- Parked Step 3.3 polish items stay parked; do not fold them in.
- All existing tests. Update assertions only for real behaviour
  changes above, never weaken to pass.

## Acceptance test

1. Report states the actual pre-change save/export shape found.
2. New saves and exports carry schemaVersion: 1.
3. Legacy no-version fixture opens with identical counts/states.
4. Future-version fixture is refused; current sky unchanged; plain
   message shown (browser test, simulated phone stated as simulated).
5. Corrupt fixture refused; current sky unchanged.
6. Export to import round-trip identical, sample still 0/11/2.
7. Typecheck, unit, build, full e2e run by the team-loop script
   itself; new/total test counts reported.
8. Evidence per README: pass/fail per item, every file changed,
   simulated vs real phone, anything skipped or uncertain.
9. Do NOT deploy, commit, or push. John approves those after the
   review verdict, as always.
