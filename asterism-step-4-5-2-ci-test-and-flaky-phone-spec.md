# Step 4.5.2: CI Test Completeness + Flaky Phone Drag Test

Builder: Codex, via team-loop. Reviewer: Claude, read-only.
Why Codex builds: fresh eyes on the flaky test; Claude reviews.
Base: Step 4.5.1 work checkpoint-committed first (workflow already
correct: main pushes use distinct run-ID concurrency groups, PR runs
group by ref; 86 unit + 63 browser green in 4.5.1 run 2).

Two problems, nothing else:

## 1. CI regression test must inspect parsed job mappings

Codex review proved src/ci.test.ts can miss a shared job-level
concurrency group: adding concurrency: ci-push under the test job
still passed all 13 CI tests, yet a later push could replace a
pending test job.

- Parse the workflow YAML and inspect BOTH the top-level mapping
  and every job mapping for concurrency.
- Fail if any concurrency group applying to push runs is shared /
  replaceable (not keyed by run_id/sha or equivalent unique value),
  at workflow level OR job level, however the key is written
  (quoted, explicit ? concurrency, flow style).
- Add a regression case proving the job-level shared group is
  rejected. Keep existing CI assertions; do not weaken any.

## 2. Make the phone touch-drag connect test deterministic

e2e/step3-phone.spec.ts:57 failed twice: after 12 touchMove steps,
getByTestId('connect-target') was not attached within 5s. Timing
flake under load; it will flake GitHub CI too.

- Find why the target sometimes never attaches.
- Fix synchronisation properly: wait for drag recognised before
  moving, move in steps app can process, wait on a real signal —
  no fixed sleeps as only fix, no retries hiding broken drag,
  no weakened assertions.
- Test must still prove: welcome fits, template in one tap, tap
  to add, touch-drag connects, Read turns it gold.
- If root cause is app bug, fix app minimally and say so.
- Run this single phone test at least 5 times, report each;
  then full suite via team-loop.

## Also

- README: soften "side by side" CI wording — unique groups allow
  parallel runs when runner capacity is available, not guaranteed.

## Acceptance

1. Job-level shared concurrency group rejected by ci.test.ts;
   current workflow still passes; triggers/permissions/no-secrets/
   no-deploy unchanged.
2. Phone drag test passes 5/5 repeated runs; full typecheck, unit,
   build, e2e green via team-loop, with counts.
3. Rules/sample 0/11/2 unchanged; no assertion weakened; phone =
   Pixel 7 emulation only, stated in report.
4. Reviewer blocker = current workflow can lose a push's CI, a
   test weakened/flaky, or acceptance fails. Hypothetical future
   edits the new test would also catch are notes, not blockers.
   Zero blockers = CLEAN, loop stops.
5. Do NOT deploy. Commit/push via script --auto-commit only.
   GitHub CI not claimed green until its result is seen.
