# Asterism

Asterism shows which claims in a thesis rest on something you have actually read.

Every claim is a star on a dark sky, with the thesis at the centre:

| Star | State | Means |
|---|---|---|
| Gold | **HOLDS** | You can stand behind this. It rests on a source you have read. |
| Blue | **THIN** | Needs reading. It is backed, but nothing behind it has been read yet. |
| Coral, hollow | **OPEN** | Nothing behind this yet. |

**Live:** https://asterism-beryl.vercel.app

## How states are decided

States come from fixed rules, never from AI. The rules are in `src/rules.ts`:

- **OPEN:** a claim with no source. A claim of your own (MINE) is OPEN only if it has no source and no claims under it.
- **THIN:** a claim that has backing, but none of its sources counts as read, or one of the claims it rests on is THIN or OPEN.
- **HOLDS:** every other claim.
- **Reading levels:** *Part read* and *Read* count as read. *Abstract* does not.
- **Weakness travels upward:** a strong claim resting on a weak one is weak too.
- **The thesis:** it is OPEN if it has no claims, or if any claim directly under it is OPEN.

## What's in it

- **Sky:** an interactive map in the style of Apple Maps.
  - Pan, pinch or scroll to zoom, double-tap to zoom in, and drag stars to rearrange them. Star positions are saved.
  - Tap a star to open its card, which leads with the plain-words meaning, then its tag, type, sources and next step.
  - Set reading levels right on the card. **"What if I read this?"** previews the change before you keep it.
  - Search claims and sources from the top.
  - A three-step tour, started from the **Take the tour** pill. It runs on the sample thesis and gives your own work back when it ends.
- **Ledger:** every claim, its state, and why it has that state.
- **Sources:** every source and how much of it you have read.
- **Draft check:** paste a draft to find wording copied six or more words in a row, quotes, claims not in your record, unread sources, and figures with no source.
- **Save and open:** save a copy of everything as a `.json` file (star positions included) and open it again later.
- **Multiple skies:** open **Menu → Skies** to switch, create, or delete a sky. You can undo the most recent sky deletion there, even after a reload. Your previous local sky becomes the first entry automatically. JSON files open as separate skies by default. To replace the current sky, use **Menu → Replace from a file** and download its backup first.

The sample thesis loads on first visit, at **0 holds · 11 thin · 2 open**.

## Privacy

There is no backend, no account, and no AI in the product. Everything stays in your browser's `localStorage`. Clearing site data erases it, so use **Menu → Save a copy (.json)** to keep a backup.

Saved skies and JSON backups use `schemaVersion: 1`. A sky without `schemaVersion`, or with `schemaVersion: 0`, opens as a legacy sky and updates to version 1. Asterism refuses to open a backup from a newer schema and keeps your current sky.

## Run it

You need Node.js 22.12 or newer (Vite 8's minimum). The project is developed on Node 26, installed with nvm, and CI uses Node 26 too.

```bash
npm ci
npm run dev        # http://localhost:5173
npm run build      # type check + production build into dist/
npm run preview    # serve the production build
```

## Tests

```bash
npm run typecheck  # TypeScript, no output files
npm test           # unit tests: rules, core, storage, schema, Draft check, CI workflow (Vitest)
npx playwright install chromium-headless-shell   # first time only
npm run test:e2e   # the acceptance tests in a browser, desktop and phone (Playwright)
```

The browser tests start their own Vite server on `127.0.0.1` and never reuse one that is already running. They ask for port 5179; if that port is busy, Vite picks the next free port, and Playwright uses the URL Vite prints, so nothing needs to be stopped first. Phone tests run in an emulated Pixel 7 (Chromium), not on a real phone. To run them against a deployed site instead:

```bash
BASE_URL=https://asterism-beryl.vercel.app npm run test:e2e
```

## Pipeline: local gate, CI, deploy

- **Local (team-loop):** `scripts/team-loop.sh` runs the test gate on the developer's machine: `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`. It commits and pushes only with `--auto-commit`, after green tests and a `VERDICT: CLEAN` review.
- **CI (GitHub Actions):** `.github/workflows/ci.yml` starts a run of the same gate for every push to `main` and every pull request. Each push run has its own concurrency group, keyed by its unique run id, so a later push can never cancel it or replace it while it waits. Two pushes close together get two separate runs, which run in parallel when GitHub has runner capacity (otherwise they queue, but neither is dropped). Runs for the same pull request share one group, and a newer commit there cancels the older, superseded run. The workflow runs on Ubuntu with Node 26: `npm ci`, typecheck, unit tests, build, `npx playwright install --with-deps chromium`, then the browser tests. It has no secrets, no deploy step, and read-only access to the repository. If it fails, the Playwright results are uploaded as an artifact.
- **Deploy (CD):** manual, with human approval. Vercel is not connected to GitHub, so a push does not deploy.

## Deploy

This is a static site, hosted on Vercel's free Hobby tier; settings are in `vercel.json` (`npm ci`, `npm run build`, output in `dist/`).

```bash
vercel deploy --prod
```

## Project layout

```
src/
  model.ts        types, reading levels, state wording
  rules.ts        the fixed HOLDS / THIN / OPEN rules, counts, next steps
  sample.ts       the sample thesis
  draftCheck.ts   Draft check
  storage.ts      local sky collection and preferences
  store.ts        React persistence and .json save / open
  App.tsx         the app shell, menu, tour flow
  views/          SkyMap, Sheet (cards), Search, Tour, Ledger, Sources, DraftCheck, forms
e2e/              Playwright acceptance tests, one file per step
fixtures/schema/  legacy, current, newer and corrupt sky files for the schema tests
scripts/          team-loop.sh, the local build / review / test gate
.github/workflows/ci.yml   CI: the same gate on GitHub Actions
public/fonts/     Syncopate, Newsreader, IBM Plex Mono (SIL Open Font License)
asterism-*.md     the build specs, one per step
```

## Architecture

A static React + TypeScript app built with Vite. It runs entirely in the browser.

- **Pure core engine:** `src/rules.ts`, on top of the data model in `src/model.ts`. It decides HOLDS / THIN / OPEN, counts, weakest-first order, next steps, and the "What if I read this?" preview (`whatIfRead`). It imports nothing from React, the DOM or storage, so the same record always gives the same answer, in the browser or in plain Node (`src/core.test.ts`).
- **Storage adapter:** `src/storage.ts` is the only code that touches `localStorage` (the `StorageAdapter` interface). It manages the collection of skies, the active selection, single-step Undo of a sky deletion, the tour snapshot, and small preferences. `src/store.ts` and the UI go through it.
- **Data format:**
  - A sky is a `Project` (`src/model.ts`): `schemaVersion: 1`, `version: 1`, `thesis`, `claims`, `sources`, `starPositions`, `notes`, `template`. A `.json` backup is exactly one `Project`. `version` is an older field that is always written as `1`; `schemaVersion` is the one that decides migration.
  - **schemaVersion:** a sky without it, or with `schemaVersion: 0`, is a legacy sky (version 0) and is migrated to version 1 by `normalizeProject`. A sky or backup with a higher version is refused and never overwritten; any other version is rejected as invalid. Sample files for each case are in `fixtures/schema/`.
  - **Multiple skies:** stored under `asterism.skies.v1` as `{ version: 1, currentId, skies: [{ id, updatedAt, project }], deleted }`. `deleted` holds the most recently deleted sky for Undo. The active sky is also copied to the older single-sky key `asterism.project.v1`, and a sky found only there becomes the first entry on the first load.
- **Deliberately not built:** a backend or server, accounts, sharing, sync, IndexedDB, a generic graph model, and AI deciding states. States come only from the fixed rules. Vercel is not connected to GitHub for automatic deploys.

## Build steps

| Step | What it added | Spec |
|---|---|---|
| 1 | Sky, Ledger, Sources, basic Draft check, sample thesis | `asterism-claude-code-spec.md` |
| 2 | Interactive Sky in the style of Apple Maps, cards, preview, tour | `asterism-step-2-interactive-sky-spec.md` |
| 2.1 | Polish: tour pill, quiet top, plain-words cards, the artifact's visual style | `asterism-step-2-1-polish-spec.md` |

## Fonts

The fonts in `public/fonts/` are under the SIL Open Font License; the licence texts are next to them.

## Working rules — evidence, not words

Never accept "done" without evidence. Every builder report must include:

- Pass / fail per acceptance item in the spec
- Test counts: unit tests, browser tests, new tests added
- Typecheck and production build: pass or fail
- Every file changed, listed by name
- Phone: simulated (emulated) or real device — say which
- Sample still 0 holds / 11 thin / 2 open, fixed rules unchanged
- What was NOT done: deploy / commit / push, unless John said so
- Anything skipped, cut, or uncertain — said out loud

Every review must include blockers, small fixes, and what was verified and how. No code changes during a read-only review.

Builder never grades its own homework: Claude builds, Codex reviews; Codex builds, Claude reviews; Astro plans and checks live. One spec file per step is the source of truth. A fix with no test is not finished.

Run `bash scripts/team-loop.sh <spec.md> [claude|codex] --auto-commit` to let the script commit and push to `origin` on the current branch after its tests pass and the reviewer returns `VERDICT: CLEAN`. The branch needs an upstream. Omit the flag to keep the manual workflow, or add `--dry-run` to preview the commit. Create `.team-loop/STOP` to block auto-commit. Deploy stays John's manual call.
