# Asterism — Claude Code Build Spec (Step 3.2: Polish, Find Your Way Back)

Builder: Claude Code. Reviewer after: Codex, read-only. Astro checks live.
Base: commit 2f50f88 (Step 3 + 3.1 live, phone-checked). Polish only.
No new features, no rule changes, no backend, no AI in product,
localStorage only, sample stays 0 holds / 11 thin / 2 open.

## Fix list, in priority order

1. **Visible way back to templates.** A non-nerd who picks a template
   cannot find their way back to the choices (real-phone finding,
   2026-12-11). Add a quiet, always-visible control on the Sky, e.g.
   a "New sky" pill, that opens Start my sky / template choices in
   one tap. Menu items stay. Replacing an edited sky still goes
   through backup / replace / cancel. Must not overlap count, legend,
   tour pill, or + at 360/375/390/412px or desktop.

2. **Solid dialogs.** Welcome panel, template picker, Add menu, point
   card, and tour card are semi-transparent; sky labels bleed through
   and hurt legibility (worst in template picker). Make dialog
   surfaces effectively opaque while keeping the glass/futuristic
   look: stronger backdrop blur and/or higher surface opacity, sky
   still faintly present behind, text fully readable. Welcome footer
   "Everything stays on this device…" must sit inside the panel
   border, not straddle it.

3. **Edge handle must not cover the point's name.** On a selected
   star on phone, the 32px handle sits over the name ("f+ricated").
   Offset handle or name so both are fully readable. Handle stays
   32px touch target, selected/hovered only.

4. **Card opens with the next step.** Point card currently leads with
   state ("Needs proof") before what to do. Lead with the next action
   ("Next step: read X" + its button), state tag stays visible but
   secondary. Honest gold wording unchanged.

5. **Tour polish.** Step 2 gold line wraps out of reading order; fix
   layout. Step 4: only the intended Read button glows. Step 5:
   "That point holds now." toast must not overlap Back/Skip or the
   drag hint.

6. **First-panel focus.** Panel tries to focus a template card not
   shown on first view, so nothing gets focus. Focus the first
   visible choice instead; keyboard users can tab through choices.

7. **Big + vs labels.** + overlaps sky label text when card/tour is
   open and sits tight between bottom labels at rest. Reduce overlap
   where practical without moving + from bottom-centre; labels may
   fade/dim near + rather than be covered mid-word.

Optional if trivial, otherwise list as not done: long-press a star
to start a connect (spec 3.1 allowed handle or long-press; handle
works, so this is minor).

## Keep

- Fixed Holds/Thin/Open rules, honest gold wording, concrete example,
  three first-panel choices + template previews, backup/replace/cancel,
  Undo both directions, export labelling, evidence rules in README.
- All existing tests. Update assertions only for real behaviour
  changes above, never weaken to pass.

## Acceptance test

1. From any template sky, one visible tap reaches template choices;
   edited sky still prompts backup/replace/cancel; Cancel keeps work.
2. Screenshot check desktop + 390px: dialog text fully readable, no
   label bleed-through in welcome/templates/card/tour; footer inside.
3. Selected star on 390px: name and 32px handle both fully visible.
4. Blue point card leads with next step + button; state still shown.
5. Tour steps 2/4/5 layout clean, no toast overlap, Undo restores
   0/11/2.
6. First panel keyboard focus lands on a visible choice.
7. New tests for items 1, 3, 4, 6 at minimum; phone overlap test
   includes the new control at 360/375/390/412px.
8. Typecheck, unit, build, full e2e locally. Report evidence per
   README: pass/fail per item, test counts, files changed, phone
   simulated vs real, anything not done.
9. Do NOT deploy, commit, or push until John explicitly says so.
   Codex reviews read-only after; Astro checks live after deploy.

## Prompt for Claude Code (WSL, asterism folder)

Read asterism-step-3-2-polish-spec.md and build only Step 3.2.
You are the builder; Codex is paused and will review read-only after.
Polish only: visible way back to templates, solid dialogs, handle
off the point name, card leads with next step, tour layout, first
panel focus, + vs labels. Keep fixed rules, sample 0/11/2,
localStorage only, no backend/AI. Add the new tests in the spec,
run typecheck/unit/build/npm run test:e2e locally, and report with
evidence: pass/fail per acceptance item, test counts, every file
changed, phone simulated vs real, anything not done.
Do not deploy, commit, or push until I explicitly say so.
