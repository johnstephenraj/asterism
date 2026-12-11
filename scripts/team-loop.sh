#!/usr/bin/env bash
# team-loop.sh — Claude Code + Codex build/review loop for Asterism (WSL)
#
# Usage:
#   ./scripts/team-loop.sh <spec.md> [builder] [--dry-run]
#   builder: claude (default) or codex. The other one reviews, read-only.
#
# Hard gates (by design, do not remove):
#   - Never deploys, commits, or pushes. John does those, explicitly.
#   - Max 3 builder runs total, then it stops and asks John.
#   - Reviewer is read-only. One editor at a time, always sequential.
#   - Starts only from a clean tree (the spec file itself may be untracked).
#   - Stops if HEAD moves (someone committed) during the loop.
#   - The script, not the builder, runs the tests and decides pass/fail.

set -u

# Node lives in nvm; non-interactive shells (cron, hooks) don't load it,
# which caused "node: not found" on 2026-12-11. Load it explicitly.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

SPEC="${1:-}"
BUILDER="${2:-claude}"
DRY_RUN=0
[ "${3:-}" = "--dry-run" ] && DRY_RUN=1
[ "$BUILDER" = "--dry-run" ] && { BUILDER="claude"; DRY_RUN=1; }

MAX_BUILDER_RUNS=3
LOG_ROOT=".team-loop"

die() { echo "STOP: $*" >&2; exit 1; }

[ -n "$SPEC" ] || die "usage: $0 <spec.md> [claude|codex] [--dry-run]"
[ -f "$SPEC" ] || die "spec file not found: $SPEC"
case "$BUILDER" in
  claude) REVIEWER="codex" ;;
  codex)  REVIEWER="claude" ;;
  *) die "builder must be 'claude' or 'codex'" ;;
esac

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "not inside a git repo"
HEAD_START="$(git rev-parse HEAD)"

# Clean tree required, ignoring this loop's logs and the spec file itself.
DIRTY="$(git status --porcelain -- . ":(exclude)$LOG_ROOT" ":(exclude)$SPEC")"
[ -z "$DIRTY" ] || die "working tree is not clean. Commit or stash first:
$DIRTY"

if [ "$DRY_RUN" -eq 0 ]; then
  command -v claude >/dev/null || die "claude not found in PATH (WSL install?)"
  command -v codex  >/dev/null || die "codex not found in PATH"
  command -v npm    >/dev/null || die "npm not found in PATH (load nvm first?)"
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
LOG_DIR="$LOG_ROOT/$STAMP"
mkdir -p "$LOG_DIR"

BUILD_RULES="You are the BUILDER. Read $SPEC and build only what it says.
Rules: local only. Do NOT deploy, commit, or push. Do not edit files
outside this repo. Keep the fixed Holds/Thin/Open rules and the sample
0 holds / 11 thin / 2 open unchanged unless the spec says otherwise.
Add the tests the spec requires. End your report with evidence:
pass/fail per acceptance item, unit + browser test counts, every file
changed, phone simulated vs real, anything not done."

REVIEW_RULES="You are the REVIEWER, read-only. Do NOT edit any file.
Read $SPEC, then review the current uncommitted diff against it.
Check: acceptance items actually met, tests not weakened to pass,
fixed rules and sample 0/11/2 unchanged, no deploy/commit/push done.
Run the tests yourself if your sandbox allows; say so if it does not.
Your FIRST line must be exactly one of:
VERDICT: CLEAN
VERDICT: BLOCKERS
Then evidence: what you verified, blockers with file/line, small
non-blocking notes separately. No evidence = not clean."

run_builder() { # $1 = prompt, $2 = report file
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "[dry-run] builder=$BUILDER -> $2"; echo "$1" > "$2"; return 0
  fi
  if [ "$BUILDER" = "claude" ]; then
    claude -p "$1" --permission-mode acceptEdits \
      --allowedTools "Read,Edit,Write,Glob,Grep,Bash(npm *),Bash(git status *),Bash(git diff *)" \
      --disallowedTools "Bash(git commit *),Bash(git push *),Bash(vercel *)" \
      > "$2" 2> "$2.err"
  else
    codex exec --sandbox workspace-write "$1" > "$2" 2> "$2.err"
  fi
}

run_reviewer() { # $1 = report file
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "[dry-run] reviewer=$REVIEWER (read-only) -> $1"
    printf 'VERDICT: CLEAN\n[dry-run placeholder]\n' > "$1"; return 0
  fi
  if [ "$REVIEWER" = "codex" ]; then
    codex exec --sandbox read-only "$REVIEW_RULES" > "$1" 2> "$1.err"
  else
    claude -p "$REVIEW_RULES" \
      --allowedTools "Read,Glob,Grep,Bash(git status *),Bash(git diff *),Bash(npm *)" \
      --disallowedTools "Edit,Write,Bash(git commit *),Bash(git push *),Bash(vercel *)" \
      > "$1" 2> "$1.err"
  fi
}

run_tests() { # $1 = log file; returns 0 only if every command passes
  if [ "$DRY_RUN" -eq 1 ]; then echo "[dry-run] tests skipped" > "$1"; return 0; fi
  : > "$1"
  local cmd
  for cmd in "npm run typecheck" "npm test" "npm run build" "npm run test:e2e"; do
    echo "=== $cmd ===" >> "$1"
    if ! eval "$cmd" >> "$1" 2>&1; then
      echo "FAILED: $cmd" >> "$1"; return 1
    fi
  done
  return 0
}

check_head() {
  [ "$(git rev-parse HEAD)" = "$HEAD_START" ] || \
    die "HEAD moved during the loop — someone committed. Stopping for John."
}

PROMPT="$BUILD_RULES"
RUN=1
while [ "$RUN" -le "$MAX_BUILDER_RUNS" ]; do
  echo "== Builder run $RUN/$MAX_BUILDER_RUNS ($BUILDER) =="
  run_builder "$PROMPT" "$LOG_DIR/builder-$RUN.md" \
    || die "builder exited non-zero; see $LOG_DIR/builder-$RUN.md.err"
  check_head

  echo "== Tests (run by script, not the builder) =="
  if ! run_tests "$LOG_DIR/tests-$RUN.log"; then
    echo "Tests failed. Log: $LOG_DIR/tests-$RUN.log"
    [ "$RUN" -eq "$MAX_BUILDER_RUNS" ] && \
      die "tests still red after $MAX_BUILDER_RUNS builder runs. John's call now."
    PROMPT="$BUILD_RULES

Your previous run left the test suite red. Fix only that, plus anything
the spec still requires. Failing output (tail):
$(tail -n 120 "$LOG_DIR/tests-$RUN.log")"
    RUN=$((RUN + 1)); continue
  fi
  echo "Tests green."

  echo "== Review ($REVIEWER, read-only) =="
  run_reviewer "$LOG_DIR/review-$RUN.md" \
    || die "reviewer exited non-zero; see $LOG_DIR/review-$RUN.md.err"
  check_head

  VERDICT="$(grep -m1 '^VERDICT:' "$LOG_DIR/review-$RUN.md" || true)"
  case "$VERDICT" in
    "VERDICT: CLEAN")
      echo
      echo "CLEAN after $RUN builder run(s). Reports in $LOG_DIR/"
      echo "Nothing deployed, committed, or pushed."
      echo "John: read $LOG_DIR/review-$RUN.md, then deploy / live check / commit as usual."
      git status --short
      exit 0 ;;
    "VERDICT: BLOCKERS")
      echo "Reviewer found blockers. Report: $LOG_DIR/review-$RUN.md"
      [ "$RUN" -eq "$MAX_BUILDER_RUNS" ] && \
        die "blockers remain after $MAX_BUILDER_RUNS builder runs. John's call now."
      PROMPT="$BUILD_RULES

The read-only reviewer found blockers in your previous run. Fix the
blockers only; do not weaken tests to pass. Reviewer report:
$(cat "$LOG_DIR/review-$RUN.md")"
      RUN=$((RUN + 1)) ;;
    *)
      die "reviewer gave no VERDICT line; treating as not clean. See $LOG_DIR/review-$RUN.md" ;;
  esac
done
