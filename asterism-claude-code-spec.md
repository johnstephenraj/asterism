# Asterism — Claude Code Build Spec (Step 1 only)

## What Asterism is
A non-AI tool for thesis / dissertation writers. It shows which claims a writer can stand behind, based only on what they have actually read.

It writes nothing for the user. It does not grade with a model. It is not a plagiarism detector.

## Non-negotiables
- No AI inside the product. No generated sentences, summaries, or references.
- Claim states come from fixed rules only, and the same record always gives the same result.
- All work stays in the browser (localStorage). No account, no server, no analytics.
- Only exception: a DOI lookup button that sends only the DOI to Crossref.
- If a user clears browser data, their work is gone unless they exported a file — warn them about this.

## Claim states
- **HOLDS** — backed by a source read in full, or the part cited, and nothing underneath it is weak.
- **THIN** — backed, but by something not read, only an abstract, or by a weaker claim underneath it.
- **OPEN** — nothing behind it yet. Your own claim needs claims under it; any other kind needs a source.

Weakness travels upward: a claim resting on a THIN claim is THIN. A claim resting on an OPEN claim is THIN, not OPEN. Only the thesis itself can be OPEN while resting on claims.

Reading levels: NOT READ, ABSTRACT, PART READ, READ.
Abstract counts as not read for state purposes.
Part read means: read the part you cite.

Claim types: DIRECT, MEASURED, STATED, DEBATED, MINE.

## Step 1 — Build only this
Build the MVP shell with these four views, using the sample thesis from the Claude artifact:

1. **Sky** — thesis star in the centre, claims as stars around it. Gold = HOLDS, blue = THIN, coral hollow = OPEN. Show the count: e.g. 0 holds · 11 thin · 2 open.
2. **Ledger** — list of all claims, gaps first (OPEN, then THIN, then HOLDS). Each row shows claim text, type, state, what it rests on, and the one next step that would move it most.
3. **Sources** — list of sources with reading level buttons (Not read / Abstract / Part read / Read). Changing a reading level must update claim states immediately.
4. **Draft Check (basic)** — paste text, check it only against saved passages and the reading record. Flag: copied wording from a saved passage, citations to works not in the record, citations to works not read, figures with no source. Do not search the web. Do not guess if a person or machine wrote it.

Also include:
- Add / edit / delete a claim and a source.
- Save a thesis as a .json file, and open a saved .json file.
- Seed the app with the sample thesis from the artifact: "Chatbots make fluent text cheap and unreliable, so theses now need a record of what was actually read and what each claim rests on." — 13 claims, 8 sources, all sources NOT READ at start, so 0 holds · 11 thin · 2 open.

Do NOT build in Step 1: accounts, payments, sharing, import from reference managers, AI features, or a backend.

## Tech stack
Vite + React + TypeScript. Static site, no backend. localStorage for persistence. Keep the code simple and readable — this is an MVP to test with real students, not a finished product.

## Data model
- Thesis: id, title (one sentence), createdAt
- Claim: id, thesisId, text, type (DIRECT / MEASURED / STATED / DEBATED / MINE), restsOnClaimIds[], sourceIds[], state (computed, never stored as a guess)
- Source: id, title, authors, year, doi, readingLevel (NOT_READ / ABSTRACT / PART_READ / READ), savedPassages[] (exact text + page)
- State is always computed from the reading record + claim graph using the rules above.

## Acceptance test for Step 1
1. Open the app — the sample thesis loads with 0 holds · 11 thin · 2 open.
2. Mark one source as READ — the claims waiting on it update immediately, and the count changes.
3. Add a new claim with no source — it shows as OPEN.
4. Add a source behind it, mark it READ — it becomes HOLDS (if nothing weak is under it).
5. Export the thesis as .json, clear it, import the .json — everything comes back.
6. Draft Check flags a citation to a work not in Sources.

If any of those fail, Step 1 is not done.

---

## Exact prompt to paste into Claude Code (in VS Code terminal)

> Build Step 1 of Asterism from the spec in this repo (asterism-claude-code-spec.md). Build only Step 1 — Sky, Ledger, Sources, and basic Draft Check, with the sample thesis seeded. Use Vite + React + TypeScript, localStorage only, no backend, no account, no AI features in the product. Claim states must be computed from fixed rules only: HOLDS / THIN / OPEN, weakness travels upward, abstract counts as not read. After building, run the app and check it against the Acceptance test in the spec, and tell me what passes and what fails. Do not build payments, sharing, accounts, or anything beyond Step 1.
