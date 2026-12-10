Asterism — Claude Code Build Spec (Step 2: Interactive Sky)
What Step 2 is
Step 1 proved the Sky works as a picture: sample thesis, 0 holds · 11 thin · 2 open, live at https://asterism-beryl.vercel.app.
Step 2 makes the Sky touchable. Right now you look at it. After Step 2 you play with it — click a star, change a reading level right there, and watch the Sky light up. A non-thesis person should get it in 10 seconds: "oh, my argument is mostly blue, I need to read more."
This replaces the earlier Draft Check Step 2 plan, which is on hold. Do not build that in Step 2.
UI style — Apple Maps, but keep the Sky
The Sky is the map. It fills the screen. Everything else floats on top of it, minimal and quiet — no heavy panels, no cluttered toolbar.
Like Apple Maps: pinch / scroll to zoom with smooth momentum, drag empty sky to pan, double-tap to zoom in, tap a pin to see its card.
Tapping a star opens a bottom-sheet card (on all screen sizes, not just phones) — like tapping a place in Apple Maps. Drag the sheet up for full details, drag it down to dismiss it. The Sky stays visible behind it.
Zoom controls (+ / −) and a "Centre on thesis" button float at the bottom-right, like Apple Maps. A small search box at the top floats over the Sky: search a claim or a source by name, tap a result, and the Sky flies to that star and opens it.
Keep the Sky idea exactly: dark starfield, thesis star bright in the centre, claims as stars around it, gold = HOLDS, blue = THIN, coral hollow = OPEN, with the thin lines showing what rests on what. Do not turn it into a street map, do not add a map background, do not change the colours or the meaning of the stars.
Keep it simple and nice: one thumb can do everything, large touch targets, smooth animations, no jargon on the main screen. Ledger / Sources / Draft Check stay as tabs, but the Sky is the home screen.
Non-negotiables (same as Step 1)
No AI inside the product. No generated sentences, summaries, or references.
Claim states come from fixed rules only, and the same record always gives the same result.
All work stays in the browser (localStorage). No account, no server, no analytics.
Only exception: a DOI lookup button that sends only the DOI to Crossref — not in Step 2, do not add it now.
If a user clears browser data, their work is gone unless they exported a file — warn them about this.
Step 2 — Build only this
1. Click a star
Clicking (or tapping) any claim star in the Sky opens a bottom-sheet card for that claim, Apple Maps style — peek at first, drag up for full details, drag down to dismiss.
The card shows: claim text, type (DIRECT / MEASURED / STATED / DEBATED / MINE), state (HOLDS / THIN / OPEN), what it rests on, which sources back it, and the one next step that would move it most.
Clicking the thesis star in the centre opens the thesis card, with the same count and the same next-step logic.
Clicking empty sky, or dragging the card down, closes it. Clicking another star switches the card to that claim.
Hovering a star shows a short tooltip: claim text (first line) + state.
A floating search box at the top searches claims and sources by name. Tapping a result flies the Sky to that star and opens its card.
2. Change reading level from the Sky
In the claim panel, each source backing that claim has reading-level buttons: Not read / Abstract / Part read / Read.
Changing a level there must update claim states immediately, in the panel, in the Sky, in the Ledger, and in the count at the top — with a short colour animation (star fades from blue to gold, etc.), not an instant jump with no feedback.
Abstract still counts as not read for state purposes. Weakness still travels upward, exactly as in Step 1.
3. "What if I read this?" preview
In the claim panel, next to each NOT READ / ABSTRACT source, a "What if I read this?" button.
Clicking it previews the Sky with that source treated as READ: stars that would change colour, and the count that would change (for example 0 holds · 11 thin · 2 open → 2 holds · 9 thin · 2 open).
The preview is clearly marked "Preview — not saved yet". It does not change the real record.
The panel then shows two buttons: "Keep it — mark as Read" (saves the change) and "Cancel preview" (goes back to the real Sky).
Previewing one source at a time only. No previewing multiple sources at once in Step 2.
4. Zoom, pan, and drag
The Sky can be zoomed (buttons + / −, and mouse wheel / pinch) and panned by dragging empty sky.
A "Reset view" button returns to the default view.
Stars can be dragged to a new position. Dragging a star only changes its position on screen, never its state, its claims underneath it, or its sources. The new position is saved in localStorage with the thesis.
The Sky must work with touch: tap a star to open it, drag empty sky to pan, pinch to zoom. No hover-only feature may be the only way to do something important.
5. Guided first try (60 seconds)
The first time a user opens the app (or clicks "Take the tour" / "Try it"), show a short guided tour on the sample thesis, in 3 steps only:
"This is your thesis. It's OPEN because claims under it are open."
"Click this blue star — that's a THIN claim."
"Try marking its source as Read — watch it turn gold."
The tour must let the user actually do step 3, not just read about it. After the tour, offer "Undo tour changes" to put the sample thesis back to 0 holds · 11 thin · 2 open.
The tour can be skipped at any step, and never shows again unless the user clicks "Take the tour".
6. Keep Step 1 working
Sky, Ledger, Sources, and basic Draft Check must keep working exactly as in Step 1.
The sample thesis must still load at 0 holds · 11 thin · 2 open.
Export / import .json must still work, and must now also include star positions.
Do NOT build in Step 2
Sharing / share links, multiple theses, full Draft Check (numbered citations, close paraphrase), DOI lookup, passages with page numbers, accounts, payments, AI features, or a backend.
Tech stack
Same as Step 1: Vite + React + TypeScript. Static site, no backend. localStorage for persistence. Keep the code simple and readable.
Data model — changes only
Claim: no change to state rules. State is still computed, never stored as a guess.
Thesis / Sky layout: add starPositions { claimId: { x, y } } — position only, saved in localStorage and in the .json export.
Preview state is temporary only. It is never saved, never exported, and never changes the real reading record until the user clicks "Keep it".
Acceptance test for Step 2
Open the live sample — 0 holds · 11 thin · 2 open. Click a blue star — its panel opens with claim, type, state, sources, and next step.
In that panel, mark its source as Read — the star turns gold with an animation, the count changes, and the Ledger updates too.
Click "What if I read this?" on a NOT READ source — the preview shows the new count and colours, marked as Preview, and Cancel returns to the real Sky. Keep it saves the change.
Drag a star to a new place, reload the page — the star stays where you put it. Dragging does not change its state.
Zoom in, pan, click Reset view — the Sky returns to the default view.
Take the 60-second tour — it guides you to click a star and mark a source Read, then offers to undo the tour changes back to 0 holds · 11 thin · 2 open.
On a phone-sized screen, tap a star — the panel opens as a bottom panel, and the reading buttons still work.
If any of those fail, Step 2 is not done.

Exact prompt to paste into Claude Code (in WSL, in the asterism folder)
Build Step 2 of Asterism from the spec in this repo (asterism-step-2-interactive-sky-spec.md). Build only Step 2 — Interactive Sky, Apple Maps style: full-screen Sky as the map, tap a star to open a bottom-sheet card, change reading level from that card, "What if I read this?" preview with Keep / Cancel, zoom / pan / drag stars (position only, saved in localStorage), floating search, and a 60-second guided tour on the sample thesis. Keep the Sky idea: dark starfield, thesis star in the centre, gold = HOLDS, blue = THIN, coral hollow = OPEN. Keep Step 1 working: Sky, Ledger, Sources, basic Draft Check, sample thesis at 0 holds · 11 thin · 2 open, and export/import .json including star positions. Use Vite + React + TypeScript, localStorage only, no backend, no account, no AI features in the product. Claim states must still be computed from fixed rules only: HOLDS / THIN / OPEN, weakness travels upward, abstract counts as not read. After building, run the app and check it against the Acceptance test in the spec, and tell me what passes and what fails. Then deploy to Vercel with vercel deploy --prod from WSL. Do not build sharing, multiple theses, full Draft Check, DOI lookup, passages, accounts, payments, or anything beyond Step 2.