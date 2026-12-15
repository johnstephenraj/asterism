# Step 4.5.1: CI Concurrency Fix

Builder: Claude, via team-loop. Reviewer: Codex, read-only.
Base: Step 4.5 checkpoint committed. One blocker from Codex review:
all main pushes share one concurrency group; a third push replaces
a pending run even with cancel-in-progress: false, so a push can
lose its CI run. README claims every push runs CI.

## The fix

1. Remove shared concurrency group for push runs, or give each push
   run its own group (e.g. include github.sha / run_id). PR runs may
   keep a per-PR group with cancel-in-progress true if sensible;
   state the choice in report. Every push to main must get its own
   CI run that cannot be replaced or cancelled by a later push.
2. Strengthen src/ci.test.ts: assert push runs cannot share a
   replaceable group (not only cancel-in-progress value).
3. README: make CI wording match actual behaviour; fix port 5179
   note (Vite picks another port, Playwright uses printed URL).
4. Nothing else changes. Rules/sample/tests unweakened.

## Acceptance

1. Workflow YAML valid; triggers/permissions/no-secrets unchanged.
2. Typecheck, unit, build, full e2e pass via team-loop; counts.
3. Evidence per README; CI on GitHub not claimed green until seen.
4. Do NOT deploy. Commit/push via script --auto-commit only.
