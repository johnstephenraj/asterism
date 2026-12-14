# Step 4.5: CI + README Architecture

Builder: Claude, via team-loop. Reviewer: Codex, read-only.
Base: Step 4.4 committed (0764876), auto-commit proven on scratch.
No product behaviour change. No backend, accounts, sharing, or AI
in product. Fixed Holds/Thin/Open rules and sample
0 holds / 11 thin / 2 open unchanged. Baseline: 72 unit, 63 e2e.

## Why

Team-loop runs the test gate on John's laptop. CI runs the same
gate on GitHub for every push, so a broken push is caught even
outside the loop. Team-loop = local pipeline, GitHub Actions = CI,
Vercel deploy stays CD with human approval.

## The work

1. GitHub Actions workflow (.github/workflows/ci.yml): on push to
   main and on pull requests. Steps: checkout, Node version matching
   the project (state which and why), npm ci, typecheck, unit tests,
   build, Playwright e2e with browser install step it needs. Cache
   dependencies if simple. No secrets, no deploy step, no write
   permissions beyond defaults.
2. Make e2e CI-safe: Playwright starts its own server (as fixed in
   4.1), no reliance on a dev server already running, no reliance
   on John's machine paths. Report anything that only passes
   locally and why.
3. README architecture section: how to run, test, and deploy;
   data format (schemaVersion, multiple skies, storage adapter,
   pure core); what is deliberately not built (backend, accounts,
   AI deciding states); evidence rules already there stay.
4. Prove it: workflow file is valid YAML; exact commands CI will
   run pass locally via team-loop test gate. Actual first CI run
   happens after push — do not claim CI green before GitHub runs it.

## Explicitly NOT in this step

- Connecting Vercel to GitHub (auto-deploy on push). John's separate
  decision after CI proven. Do not connect anything or change
  Vercel settings.
- Generic-graph rewrite, Step 3.3 polish: parked.

## Acceptance test

1. Workflow present, triggers/steps as above, no secrets/deploy.
2. Typecheck, unit, build, full e2e pass via team-loop; counts.
3. README architecture accurate against code as built.
4. Rules/sample unchanged; no existing test weakened.
5. Report states CI not yet run on GitHub, simulated vs real
   phone, every file changed.
6. Do NOT deploy. Commit/push via script --auto-commit only.
