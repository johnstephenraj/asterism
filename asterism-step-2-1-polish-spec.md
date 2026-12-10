# Asterism — Claude Code Build Spec (Step 2.1: Apple Maps polish)

## What Step 2.1 is
Step 2 is built, live, and committed as b9c192a ("Step 2: Interactive Sky, Apple Maps style") on main, pushed to https://github.com/johnstephenraj/asterism.

John tested the live site on 2026-12-10. The tour works, but it was hard to find, and the screen does not yet feel like Apple Maps. Step 2.1 is a polish pass only — no new features, no new product area. Make what Step 2 already does obvious, quiet, and easy to use with one thumb.

This replaces the earlier Draft Check Step 2 plan, which is on hold. Do not build that in Step 2.1.

## What John found on the live site
- The tour works, but "Take the tour" is buried at the bottom of the Menu (top-right hamburger). John could not find it at first.
- Tour step 2 has no Next button. The only way forward is to tap the glowing blue star. John got stuck there.
- The top of the screen is crowded: Sky / Ledger / Sources / Draft check tabs, Menu, and counts all compete with the Sky.
- The card leads with jargon (THIN / HOLDS / OPEN) instead of plain English.
- The bottom-sheet peek can hide Keep / Cancel.

## UI style — Apple Maps, but keep the Sky
- The Sky is the map. It fills the screen. Everything else floats on top of it, minimal and quiet.
- Keep the Sky idea exactly: dark starfield, thesis star bright in the centre, claims as stars, gold = HOLDS, blue = THIN, coral hollow = OPEN, thin lines showing what rests on what. Do not turn it into a street map, do not add a map background, do not change the colours or the meaning of the stars.
- One thumb can do everything, large touch targets, smooth animations, no jargon on the main screen.

## Visual reference — original artifact website style, futuristic
- Match the clean website style of the original Asterism artifact at https://claude.ai/artifact/BGdGpdNeM5HWAoz4biKKN2 — that is the visual reference for this polish.
- Futuristic, but clean, not sci-fi clutter: spacious layout, lots of empty space around the Sky, clean typography with clear hierarchy, soft glow on stars (not harsh neon), smooth slow animations, glass-like floating panels / pills with a subtle blur, rounded corners, quiet borders.
- One idea per screen. No extra panels, no extra buttons, no extra text. If a control is not needed on the home Sky, hide it in the Menu.
- Keep the dark starfield — the futuristic feel comes from the glowing Sky and the floating glass panels, not from adding new colours or effects.

## Step 2.1 — Build only this

### 1. Make the tour findable, and step 2 unmissable
- Add a visible floating "Take the tour" pill on the Sky itself, on first load and on the home Sky. Keep Menu > "Take the tour" as well, but do not rely on it alone.
- The tour still auto-starts on first load, is 3 steps only, is skippable at any step, and never shows again unless the user clicks "Take the tour".
- Tour step 2 must say, in plain words, what to do: "Tap the glowing blue star" — with a clear arrow / pulse pointing at that star.
- Do not change the tour's 3 steps, its sample, or its Undo behaviour. After the tour, "Undo tour changes" still puts the sample back to 0 holds · 11 thin · 2 open.

### 2. Quiet the top of the screen
- Move the count into one small floating pill over the Sky, e.g. "0 holds · 11 thin · 2 open". Do not remove the count, and do not change what it counts.
- Keep the floating search box at the top, floating over the Sky.
- Keep zoom controls (+ / −) and "Centre on thesis" floating at the bottom-right.
- Ledger / Sources / Draft Check stay available as tabs, but make them visually quieter so the Sky is clearly the home screen. Do not remove them, do not change what they do.
- Nothing else should sit on top of the Sky on the home screen.

### 3. Plain words in the card, keep the tag
- In the bottom-sheet claim card, lead with plain English first, and keep the state tag underneath it:
  - HOLDS → lead with "You can stand behind this"
  - THIN → lead with "Needs reading"
  - OPEN → lead with "Nothing behind this yet"
- Keep the THIN / HOLDS / OPEN tag visible in the card, keep claim type (DIRECT / MEASURED / STATED / DEBATED / MINE), keep what it rests on, sources, and the one next step.
- Do not change claim states, reading rules, or counts. Abstract still counts as not read. Weakness still travels upward.

### 4. Bigger peek on the bottom sheet
- The bottom-sheet peek must be tall enough that the "What if I read this?" preview's Keep / Cancel buttons are always visible without dragging the sheet up first.
- Keep the sheet behaviour from Step 2: peek at first, drag up for full details, drag down to dismiss, Sky visible behind it.
- Do not change the preview rules: preview is marked "Preview — not saved yet", previewing one source at a time only, Cancel returns to the real Sky, Keep saves the change.

## Keep Step 1 and Step 2 working
- Sky, Ledger, Sources, and basic Draft Check must keep working exactly as before.
- Interactive Sky from Step 2 must keep working: click/tap a star for a bottom-sheet card, change reading level from the card, "What if I read this?" preview with Keep / Cancel, zoom / pan / drag stars (position only, saved in localStorage), floating search, and the 60-second tour.
- The sample thesis must still load at 0 holds · 11 thin · 2 open.
- Export / import .json must still work, including star positions.
- 27 unit tests from Step 2 must still pass. Add a small test for the tour pill and for the plain-words lead in the card if that is easy; do not rewrite the test suite.

## Do NOT build in Step 2.1
Sharing / share links, multiple theses, full Draft Check (numbered citations, close paraphrase), DOI lookup, passages with page numbers, accounts, payments, AI features, or a backend. No new features at all — polish only.

## Tech stack
Same as Step 1 and Step 2: Vite + React + TypeScript. Static site, no backend. localStorage for persistence. Keep the code simple and readable.

## Acceptance test for Step 2.1
1. Open the live sample — 0 holds · 11 thin · 2 open. A "Take the tour" pill is visible on the Sky without opening the Menu.
2. Start the tour from that pill — step 1, then step 2 clearly says "Tap the glowing blue star", then step 3, then "Undo tour changes" back to 0 holds · 11 thin · 2 open.
3. The count is in one small floating pill, search is at the top, zoom / Centre are bottom-right, and the Sky is the main thing on screen.
4. Tap a blue star — its card leads with "Needs reading" and still shows the THIN tag, type, sources, and next step.
5. Click "What if I read this?" on a NOT READ source — Keep / Cancel are visible in the peek, without dragging the sheet up. Cancel returns to the real Sky. Keep saves the change.
6. Drag a star, reload — the star stays where you put it, and its state does not change. Zoom, pan, Reset view still work.
7. Visual check: the home Sky looks clean and futuristic like the original artifact — spacious, soft glow, glass-like floating panels, no clutter on top of the Sky.

If any of those fail, Step 2.1 is not done.

---

## Exact prompt to paste into Claude Code (in WSL, in the asterism folder)

> Build Step 2.1 of Asterism from the spec in this repo (asterism-step-2-1-polish-spec.md). Build only Step 2.1 — Apple Maps polish, no new features, with the clean futuristic website style of the original Asterism artifact at https://claude.ai/artifact/BGdGpdNeM5HWAoz4biKKN2 as the visual reference: spacious, clean typography, soft glow on stars, glass-like floating panels, no clutter. Make the tour findable with a floating "Take the tour" pill on the Sky, make tour step 2 say "Tap the glowing blue star", quiet the top by putting the count in one small floating pill, keep search at the top and zoom / Centre bottom-right, lead the claim card with plain English ("You can stand behind this" / "Needs reading" / "Nothing behind this yet") while keeping the HOLDS / THIN / OPEN tag, and make the bottom-sheet peek tall enough that Keep / Cancel are visible without dragging up. Keep the Sky idea: dark starfield, thesis star in the centre, gold = HOLDS, blue = THIN, coral hollow = OPEN. Keep Step 1 and Step 2 working: Sky, Ledger, Sources, basic Draft Check, sample thesis at 0 holds · 11 thin · 2 open, export/import .json including star positions, and the 27 unit tests passing. Use Vite + React + TypeScript, localStorage only, no backend, no account, no AI features in the product. Claim states must still be computed from fixed rules only: HOLDS / THIN / OPEN, weakness travels upward, abstract counts as not read. After building, run the app and check it against the Acceptance test in the spec, and tell me what passes and what fails. Then deploy to Vercel with vercel deploy --prod from WSL. Do not build sharing, multiple theses, full Draft Check, DOI lookup, passages, accounts, payments, or anything beyond Step 2.1.
