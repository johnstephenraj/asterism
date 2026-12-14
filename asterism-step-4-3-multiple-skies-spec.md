# Asterism — Build Spec (Step 4.3: Multiple Skies + Undo/Recovery Audit)

Builder: Codex, via team-loop. Reviewer: Claude, read-only.
Base: Step 4.2 live and committed (0639901).
No backend, no accounts/sharing, no AI in product, localStorage only
through the storage adapter. Fixed Holds/Thin/Open rules and sample
0 holds / 11 thin / 2 open unchanged. SchemaVersion 1 per sky kept.

## Why

One sky per browser was fine for validation. Going big means a user
keeps several skies (thesis, work decision, hobby) without exporting
and re-importing. Data layer first, simple UI, no redesign.

## The work

1. Inspect first. State in the report how the single sky is stored
   today (key, shape) and where New sky / Open a file / backup-replace
   flows touch it.
2. Multiple skies in storage. Adapter gains: list skies (id, title/
   big idea, updatedAt, counts), load by id, save, create, delete,
   rename if trivial. Existing single sky migrates automatically to
   first entry, identical counts/states, no data loss. Newer-version
   stored data still never overwritten (4.2 behaviour preserved).
3. Simple UI. A plain skies list reachable from Menu/New sky area:
   switch sky, new sky (templates as today), delete with confirm +
   Undo or backup prompt. Current sky clearly marked. No redesign,
   reuse existing pills/panels. Phone 360-412px no overlaps.
4. Import/export unchanged per sky: export current sky as today;
   import creates a new sky entry instead of replacing, unless user
   chooses replace through existing backup/replace/cancel flow.
   Legacy/future/corrupt handling from 4.1 unchanged.
5. Undo/recovery audit. List every destructive action (delete point,
   remove connection, delete sky, replace on import, start new sky)
   and prove each has Undo or confirm+backup. Fix gaps found; report
   the audit table. Tour still restores pre-tour sky.
6. Tests. Unit: migration single->list identical, CRUD, delete
   current sky falls back safely, import-as-new. Browser: create
   second sky from template, switch back, counts preserved, delete
   with Undo, reload persistence. Existing tests unweakened.
7. README. Short multiple-skies note. Nothing else changes.

## Keep / do not touch

- Fixed rules, honest gold, templates, tour, export labelling,
  evidence rules, core purity (no React/DOM/storage in core).
- No IndexedDB, no sync/accounts/sharing, no generic-graph rewrite.
- Parked Step 3.3 polish stays parked.
- All existing tests; never weaken to pass.

## Acceptance test

1. Report states pre-change storage shape and audit table.
2. Existing sky migrates, identical counts, sample still 0/11/2.
3. Two skies coexist, switch, reload, counts preserved each.
4. Delete sky has Undo/confirm; no silent data loss anywhere.
5. Import creates new entry; replace flow still backup-first.
6. Typecheck, unit, build, full e2e by team-loop script; counts.
7. Evidence per README; simulated vs real phone stated.
8. Do NOT deploy, commit, or push. John approves after verdict.
