# Asterism — Codex Build Spec (Step 3.1: Review Fixes, Clarity + Safety)

Builder for this step: Codex, workspace-write, ONLY after Claude Code has
finished Step 3, Step 3 is checked live, and Step 3 is committed to Git.
Reviewer after: Claude Code read-only, then Astro checks live.
Do not run this while Claude is editing the same files.

## Why

Codex reviewed Step 3 on 2026-12-11. Its best points were not yet applied
when Claude was building. This step applies them, nothing else.

## Fixes, in priority order

1. Honest gold. Wherever UI says gold is "solid", add the plain limit:
   "Gold means backed by proof you marked read. Asterism does not check
   if that proof is true or credible — you do." First panel, legend,
   card, tour step 2. Keep wording short and casual.
2. One concrete example. First panel / tour shows a familiar example:
   Big idea "We should launch in March" -> point "Customers want this"
   -> proof "12 customer interviews, read". A connection means
   "this point rests on that".
3. Proof is yours. "Read this proof" becomes "Mark proof you read" /
   "Add your proof". Early line: "You bring the proof. Asterism
   checks what it is holding up."
4. First screen, less at once. Show sky first with headline and three
   big choices: Take the tour / Start my sky / See sample. Templates
   appear after Start my sky, each with a one-line preview of its
   centre idea and points, not just a name.
5. Core loop front and centre. Tap point -> card leads with what it
   needs next -> one big action button -> sky responds. Burst/glow
   stay polish, never block the action.
6. Drag to connect vs drag to move. Moving a star: drag its body.
   Connecting: long-press or drag from its edge handle, glowing line,
   target pulses, release connects, Esc / release on empty sky cancels.
   Card shows connections with Remove, and Undo appears after connect.
   Hint appears first time: "Drag from the edge to connect."
7. Tap empty sky: contextual prompt in place, "Add a point here" with
   example placeholder, visible star appears immediately on save.
   Add proof / note only inside a point card, where context is clear.
8. First-run state rule, one rule: cleared storage -> first panel,
   tour does NOT auto-start. Tour only from panel/Menu. Tour uses a
   fresh sample copy and always restores prior sky on Undo/Skip/close.
9. Data safety. Any template/sample/import/new sky that would replace
   a sky with user edits first offers: Download .json backup, Replace,
   Cancel. Auto-saved edits count as work to protect. No silent loss.
10. Export labelling. "Copy summary for an AI agent" becomes
    "Copy local summary (for notes or an AI agent)" with line
    "Made on your device. Asterism sends nothing anywhere."

## Keep

Step 1/2/2.1/3 working, fixed Holds/Thin/Open rules, localStorage only,
sample 0·11·2, no accounts/payments/backend/AI in product, no full
Draft Check, no DOI. Deploy only after John explicitly says deploy.
Do not commit or push until John says so.

## Acceptance test

1. Gold wording with limit visible in panel, legend, card, tour.
2. Concrete launch example visible before starting a sky.
3. No UI text implies Asterism supplies proof.
4. First panel 3 choices; templates have previews; cleared storage
   shows panel, tour does not auto-start, tour restores prior sky.
5. Drag body moves without connecting; edge drag connects; cancel
   works; Remove connection and Undo work; moving never changes state.
6. Tap empty sky adds point there; proof/note only in card context.
7. Replacing edited sky offers backup/replace/cancel, cancel keeps work.
8. Export label and local-only line correct; Markdown/copy still work.
9. All unit/browser tests pass plus new tests for 1-8, desktop and
   390px phone, no overlaps. Report simulated vs real phone checks.

## Prompt to paste into Codex (WSL, asterism folder, AFTER Step 3 commit)

Read asterism-step-3-1-codex-review-fixes-spec.md and build Step 3.1 only.
You are the builder for this step; Claude Code is paused and will review
read-only after. Apply the 10 clarity and safety fixes, keep Step 1, 2,
2.1 and 3 working, fixed Holds / Thin / Open rules, localStorage only,
no accounts, payments, backend or AI in the product. Run the acceptance
test in the spec locally. Do not deploy, commit or push until I say so.
Report what passes, what fails, and every file you changed.
