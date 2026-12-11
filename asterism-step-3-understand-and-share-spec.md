# Asterism — Claude Code Build Spec (Step 3 UPDATED: Killer UI for Non-Nerds + Broader Than Thesis)

Build Step 3 only. Keep Step 1, Step 2 and Step 2.1 working.
Live site: https://asterism-beryl.vercel.app
Repo: private GitHub johnstephenraj/asterism, main at Step 2.1 commit ba1cdda.
This UPDATED version replaces the earlier Step 3 spec John saved on
2026-12-11. Do not build from the old Step 3 prompt.

## Why this step changed

John, 2026-12-11: it does not look like an interactive tool, make it friendly
to non-nerds, UI should be killer. Not just thesis students: employees,
people with hobbies, really big. First feedback: some liked it, some did
not understand, tour needs to be better, knowledge graph / Obsidian,
connect notes and claims, UI very cool with personality, taste is everything.

Market gap this step aims at:
- Obsidian graph: pretty, but positions move, crowded spaghetti, links have
  no type, no idea which note is weak, plugin setup, blank-page start.
- Notion: documents and databases, no reasoning graph, no honesty state.
- Miro / whiteboards: freeform, no rules, no next step, messy fast.
- Heptabase: manual canvas, crowded beyond dozens of cards.
Asterism difference: ONE small sky per goal, every point has a plain
honesty state, it always shows what is missing next, and a non-nerd can
build their first sky in under a minute by tapping, not filling forms.

## Keep, unchanged

- Vite + React + TypeScript, static, localStorage only, no backend.
- Fixed Holds / Thin / Open rules. Moving a star never changes state.
- Sample thesis seeded at 0 holds · 11 thin · 2 open, still reachable.
- Dark starfield, glass pills, artifact typefaces, gold / blue / coral.
- Export / import .json including positions. Old Step 1/2 files open.
- No accounts, payments, analytics, sharing server, or AI in the product.
  No full Draft Check expansion, no DOI lookup. On hold.

## Plain words first (non-nerd language)

First layer of UI uses plain words. Jargon only as a small tag underneath.
- Thesis -> "Your big idea" (template may say Thesis / Decision / Goal)
- Claim -> "Point"  |  Source -> "Proof"  |  Ledger -> "What's missing"
- Draft check -> "Check my writing"  |  Holds -> "You can stand behind this"
- Thin -> "Needs proof"  |  Open -> "Nothing behind this yet"
Tabs become: Sky / What's missing / Proof / Writing
Keep HOLDS / THIN / OPEN as small tags so existing users are not lost.

## Build

### 1. Start in 10 seconds: pick your sky

First visit, glass panel over the living Sky:
- Headline: "What can you actually stand behind?"
- Line: "Put your big idea in the middle. Add your points around it.
  Gold is solid. Blue needs proof. Hollow is just a guess so far."
- Template cards, big tap targets, one tap starts that sky:
  Thesis / Work decision / Business idea / Learn a hobby / Book or topic /
  Start blank. Plus small links: Take the tour / See the sample.
- Each template seeds a centre idea and 4-6 example points in mixed
  states, in that world. Examples:
  Work: "We should launch in March" with points on customers, cost, team.
  Hobby: "I can learn guitar in 90 days" with practice, chords, songs.
  Business: "People will pay for this" with problem, price, first users.
- Dismissal remembered; Menu > "Start a new sky" and "What is this?"
  reopen it. Starting a template asks before replacing unsaved work,
  and the sample thesis stays one tap away in Menu.

### 2. It must FEEL interactive (killer UI)

- Big "+" button, bottom centre, always visible on Sky: tap opens
  Add a point / Add proof / Add a note. No hunting in menus or forms.
- Tap empty sky: gentle ripple, "Add a point here?" — point is born
  where they tapped, with a pop-in animation.
- Connect by dragging: press a star, drag a glowing line to another
  star, release to connect them (point rests on point). Line draws
  itself, target star pulses when in range. Works mouse + touch.
  Existing connect controls in cards still work.
- Stars feel alive: soft breathing glow, constellation lines gently
  shimmer, selected star scales up and others dim (focus mode),
  path from selected point to centre idea lights up.
- Turning gold is a moment: burst of small gold particles, count
  animates, one line appears: "That point holds now." Respect
  prefers-reduced-motion: no particles, no breathing.
- Progress ring in count pill: % of points that hold, plain line
  under it, e.g. "2 of 8 points are solid".
- Every animation under 400ms, 60fps feel, no layout jumps, no
  overlap on desktop or 390px phone. Taste over effects: if an
  effect fights the clean artifact look, cut the effect.

### 3. Better tour, by doing

5 steps, fresh copy of sample, user's sky never touched, returns on
Undo / Skip / close even mid-tour. Back + Skip on every step.
1. Big idea in the middle, points around it.
2. Colour is honesty: gold solid, blue needs proof, hollow guess.
3. Tap the glowing blue star (gold arrow, no dead Next button).
4. Mark its proof Read. Gold burst, count 0·11·2 to 1·10·2.
5. What's missing: weakest point first, so you know what to do next.
   Buttons: Undo tour changes / Start my own sky / Keep exploring.

### 4. Legend, centre idea, what's missing

- Toggleable legend pill: gold Solid, blue Needs proof, hollow Guess.
- Centre idea sentence visible, truncated on phones.
- "What's missing" replaces Ledger label: weakest first, each row one
  plain next action ("Read this proof", "Add proof", "Add a point").

### 5. Notes on points

- Card: Add a note (title + text), list, edit, delete. Saved in
  localStorage and .json export/import. Old files open.
- Note never changes state. Card line: "Notes don't make a point
  solid. Proof does."

### 6. Take it with you

Menu actions:
- Download as Markdown (.md), Obsidian-ready [[wikilinks]], states,
  proof with reading level, notes.
- Copy summary for an AI agent: structured plain text, weakest first,
  generated locally, "Copied" confirmation, nothing sent anywhere.
- Download Sky picture (.png): current sky, centre idea, count and
  Asterism name, clean enough to share. If PNG export proves fragile,
  report it and ship the other two; do not block the step on it.

## Acceptance test

1. Cleared storage: template panel, each template starts a sky in one
   tap, sample and tour reachable, reload does not force panel again.
2. Non-nerd test in browser: from template, add a point by tapping
   empty sky, connect it by dragging to another star, add proof,
   mark Read, point turns gold with burst and count updates.
3. Focus mode: tap star dims others, path to centre lights, tap
   empty sky or close restores. Dragging a star still never changes
   state. Zoom / pan / search / centre still work.
4. Tour 5 steps as above, Undo restores 0·11·2 and user's sky.
5. Legend toggles, centre sentence visible, progress ring correct,
   no overlaps desktop or 390px phone, "+" never covers card actions.
6. Note add/edit/delete, reload persists, state unchanged, .json
   export/import restores notes, positions and template choice.
7. Markdown download readable with wikilinks; copy summary contains
   weakest first; PNG if shipped opens and shows sky + count.
8. All existing tests pass plus new tests for 1-7. Sample 0·11·2.
   Deploy vercel deploy --prod, run browser tests on live site.
9. Do not commit or push until John says so. Report test counts,
   simulated vs real phone checks, and anything cut for taste.

## Prompt to paste into Claude Code (WSL, in the asterism folder)

Read asterism-step-3-understand-and-share-spec.md in this folder — this is
the UPDATED Step 3, do not use any earlier Step 3 prompt — and build Step 3
only: template starter skies for thesis, work, business, hobby and topic,
plain non-nerd language, a big + button, tap empty sky to add a point,
drag star-to-star to connect, focus mode, gold burst when a point holds,
progress ring, 5-step doing tour, notes on points, and Markdown download
plus Copy summary for an AI agent and Sky picture if it is solid. Keep
Step 1, 2 and 2.1 working, fixed Holds / Thin / Open rules, localStorage
only, no accounts, payments, backend or AI in the product, no full Draft
Check or DOI lookup. Run the acceptance test in the spec including on the
live site after vercel deploy --prod, and report what passes and fails.
Do not commit or push until I say so.
