#!/usr/bin/env bash
# team-loop.sh — Claude Code + Codex build/review loop for Asterism (WSL)
#
# Usage:
#   bash scripts/team-loop.sh <spec.md> [claude|codex] [--auto-commit] [--dry-run]
#   builder: claude (default) or codex. The other one reviews, read-only.
#
# Hard gates (by design, do not remove):
#   - Only the script can commit or push, with opt-in after green tests and CLEAN.
#   - Never deploys. John does that explicitly.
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
AUTO_COMMIT=0
TREE_SCOPE=.

MAX_BUILDER_RUNS=3
LOG_ROOT=".team-loop"
LOG_PATHS="**/$LOG_ROOT/**"
LOG_EXCLUDE=":(exclude)$LOG_ROOT"

die() { echo "STOP: $*" >&2; exit 1; }
usage() { die "usage: $0 <spec.md> [claude|codex] [--auto-commit] [--dry-run]"; }

# Parse the new mode separately to preserve the existing argument handling.
for arg in "${@:2}"; do
  if [ "$arg" = "--auto-commit" ]; then
    AUTO_COMMIT=1
    break
  fi
done
if [ "$AUTO_COMMIT" -eq 1 ]; then
  BUILDER=claude
  DRY_RUN=0
  TREE_SCOPE=:/
  LOG_EXCLUDE=":(exclude,top,glob)$LOG_PATHS"
  options=("${@:2}")
  case "${2:-}" in
    claude|codex) BUILDER="$2"; options=("${options[@]:1}") ;;
  esac
  for arg in "${options[@]}"; do
    case "$arg" in
      --auto-commit) ;;
      --dry-run) DRY_RUN=1 ;;
      *) usage ;;
    esac
  done
fi

check_auto_stop() {
  [ ! -e "$LOG_ROOT/STOP" ] || die "$LOG_ROOT/STOP exists. Auto-commit refused."
}

check_auto_upstream() {
  git rev-parse --verify '@{upstream}' >/dev/null 2>&1 || \
    die "Auto-commit requires an upstream for $AUTO_BRANCH."
}

auto_status() {
  git status --porcelain=v1 "$@" -- "$TREE_SCOPE" "$LOG_EXCLUDE"
}

check_auto_paths() {
  local entry path sensitive
  sensitive="$(
    set -o pipefail
    auto_status --no-renames --untracked-files=all -z |
      while IFS= read -r -d '' entry; do
        path="${entry:3}"
        case "${path##*/}" in
          .env*|*secret*|*.pem|*.key|credentials*) printf '  %q\n' "$path" ;;
        esac
      done
  )" || die "Could not check auto-commit paths."
  [ -z "$sensitive" ] || die "Auto-commit refused. Sensitive paths changed:
$sensitive
John's call now."
}

[ -n "$SPEC" ] || die "usage: $0 <spec.md> [claude|codex] [--dry-run]"
[ -f "$SPEC" ] || die "spec file not found: $SPEC"
case "$BUILDER" in
  claude) REVIEWER="codex" ;;
  codex)  REVIEWER="claude" ;;
  *) die "builder must be 'claude' or 'codex'" ;;
esac

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "not inside a git repo"
HEAD_START="$(git rev-parse HEAD)"

if [ "$AUTO_COMMIT" -eq 1 ]; then
  check_auto_stop
  AUTO_REF="$(git symbolic-ref --quiet HEAD)" || die "Auto-commit refused on detached HEAD."
  AUTO_BRANCH="${AUTO_REF#refs/heads/}"
  check_auto_upstream
  COMMIT_TITLE="$(sed -nE '/^ {0,3}#{1,6}[[:blank:]]+[^[:space:]]/ {
    s/^ {0,3}#{1,6}[[:blank:]]+//
    s/\r$//
    s/[[:blank:]]+#+[[:blank:]]*$//
    s/[[:blank:]]+$//
    p
    q
  }' -- "$SPEC")" || die "Could not read the spec heading."
  [ -n "$COMMIT_TITLE" ] || die "Auto-commit requires a heading in $SPEC."
  # Read the index without refreshing it on disk during the preview.
  [ "$DRY_RUN" -eq 0 ] || export GIT_OPTIONAL_LOCKS=0
  check_auto_paths
fi

# Clean tree required, ignoring this loop's logs and the spec file itself.
DIRTY="$(git status --porcelain -- "$TREE_SCOPE" "$LOG_EXCLUDE" ":(exclude)$SPEC")" || \
  [ "$AUTO_COMMIT" -eq 0 ] || die "Could not check the working tree."
[ -z "$DIRTY" ] || die "working tree is not clean. Commit or stash first:
$DIRTY"

if [ "$AUTO_COMMIT" -eq 1 ] && [ "$DRY_RUN" -eq 1 ]; then
  echo "[dry-run] Would stage changes except $LOG_ROOT/ after green tests and VERDICT: CLEAN."
  echo "[dry-run] Current changes eligible for staging (future builder changes are unknown):"
  auto_status --untracked-files=all || die "Could not list auto-commit paths."
  printf '[dry-run] Would commit with message:\n%s\n\nTeam-loop: builder=%s reviewer=%s runs=<n> verdict=CLEAN\n' \
    "$COMMIT_TITLE" "$BUILDER" "$REVIEWER"
  echo "[dry-run] Would push to origin/$AUTO_BRANCH and verify HEAD and the working tree."
  exit 0
fi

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

commit_and_push() {
  local head remote_head dirty

  check_auto_stop
  check_auto_paths
  git diff --cached --quiet -- ":(top,glob)$LOG_PATHS" || \
    die "Auto-commit refused. The index contains changes under $LOG_ROOT/."
  # With only an exclusion, Git selects the whole tree and skips loop logs.
  git add -A -- "$LOG_EXCLUDE" || die "Auto-commit could not stage changes."

  check_auto_paths
  check_head
  [ "$(git symbolic-ref --quiet HEAD)" = "$AUTO_REF" ] || \
    die "The current branch changed during the loop. Auto-commit refused."
  check_auto_upstream
  check_auto_stop
  git commit -m "$COMMIT_TITLE" \
    -m "Team-loop: builder=$BUILDER reviewer=$REVIEWER runs=$RUN verdict=CLEAN" || \
    die "Auto-commit failed."
  head="$(git rev-parse --verify HEAD)" || die "Could not resolve the local commit."
  git push --no-follow-tags origin "$head:$AUTO_REF" || \
    die "Push to origin/$AUTO_BRANCH failed. Commit $head stays local."

  dirty="$(auto_status)" || die "Could not verify the working tree after pushing $head."
  [ -z "$dirty" ] || die "Pushed $head, but the working tree is not clean:
$dirty"
  remote_head="$(git rev-parse --verify "refs/remotes/origin/$AUTO_BRANCH")" || \
    die "Pushed $head, but could not verify origin/$AUTO_BRANCH."
  [ "$remote_head" = "$head" ] && [ "$(git rev-parse --verify HEAD)" = "$head" ] || \
    die "Pushed $head, but HEAD and origin/$AUTO_BRANCH do not match the pushed commit."
  echo "Commit $head verified on origin/$AUTO_BRANCH."
  echo "committed+pushed, deploy still John's call."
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
      if [ "$AUTO_COMMIT" -eq 1 ]; then
        commit_and_push
        exit 0
      fi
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
