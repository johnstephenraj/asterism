# Asterism — Build Spec (Step 4.4: Team-Loop Auto Commit+Push)

Builder: Codex, via team-loop. Reviewer: Claude, read-only.
Base: Step 4.3 live and committed. John approved 2026-12-14:
auto commit+push after CLEAN, deploy stays John's manual gate.

## The change (scripts/team-loop.sh only, plus README note)

Add opt-in flag: --auto-commit
Usage: bash scripts/team-loop.sh <spec.md> [claude|codex] [--auto-commit]
Default without flag: behaviour exactly as today.

With --auto-commit, ONLY after VERDICT: CLEAN and script-run tests
green, the SCRIPT itself (never builder/reviewer):
1. Stages all changes except .team-loop/ logs.
2. Commits with message from spec first heading line, plus trailer:
   Team-loop: builder=<b> reviewer=<r> runs=<n> verdict=CLEAN
3. Pushes to origin current branch.
4. Verifies clean tree and HEAD == origin/<branch>, prints hash.
5. Prints: committed+pushed, deploy still John's call. Never deploys.

## Guardrails (hard, test each)

- No flag = no commit/push, byte-identical flow to today.
- BLOCKERS, red tests, cap hit, no verdict, builder/reviewer error:
  no commit, no push, stop as today.
- Kill switch: if file .team-loop/STOP exists at start or before
  commit, refuse auto-commit and stop with plain message.
- Refuse auto-commit on detached HEAD or if branch has no upstream.
- Refuse if diff touches .env*, *secret*, *.pem, *.key, credentials*
  files: stop, list them, John's call.
- Builder/reviewer tool bans on git commit/push/vercel stay exactly.
- Push failure: commit stays local, script reports plainly, no retry
  loop, no force push ever.
- Dry-run with --auto-commit prints what would commit, does nothing.

## Tests

- bash -n syntax, --dry-run both modes.
- Tiny throwaway spec run WITHOUT flag: CLEAN, nothing committed.
- Tiny throwaway spec run WITH flag on a scratch branch: commit+
  push happen, message/trailer correct, tree clean. Then John
  deletes scratch branch. (Builder prepares commands; John runs
  branch deletion himself.)
- STOP file present: auto-commit refused.
- Evidence per README; simulated vs real phone N/A stated.

## Keep / do not touch

- App code, rules, sample, tests, deploy flow. No Vercel-GitHub
  auto-deploy connection. No overnight queue yet.
- Do NOT deploy. Commit/push of THIS step: John approves after
  verdict as usual (bootstrap: old script cannot auto-commit itself
  until new one is committed).
