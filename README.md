# Asterism

[![CI](https://github.com/johnstephenraj/asterism/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/johnstephenraj/asterism/actions/workflows/ci.yml)

**What can you actually stand behind?** Asterism shows which claims in a thesis rest on something you have actually read.

**Live:** https://asterism-beryl.vercel.app

![The Asterism sky: the sample thesis at the centre, its claims around it as blue (needs proof) and hollow coral (guess) stars, with the count "0 of 13 points are solid, 0 holds · 11 thin · 2 open" at the top left.](docs/asterism-sky.png)

## What it is

Asterism is a small, local-first web app for anyone writing an argument: a thesis, a report, a proposal. You put the big idea in the middle of a dark sky, add the points it rests on, and attach the proof behind each one. Then you mark how much of each source you have actually read.

Every claim becomes a star, and its colour says how well it holds up:

| Star | State (rules) | On screen | Means |
|---|---|---|---|
| Gold | **HOLDS** | Solid | At least one attached source counts as read, and every claim it rests on holds. A claim of your own (MINE) can also hold with no attached sources if it rests on one or more claims that all hold. |
| Blue | **THIN** | Needs proof | A claim with backing stays thin when it has attached sources and none counts as read, even if every claim it rests on holds. It also stays thin when it rests on a THIN or OPEN claim, even if an attached source counts as read. |
| Coral, hollow | **OPEN** | Guess | A claim has no attached sources. For a claim of your own (MINE), it also has no claims underneath it. |

Asterism checks what your argument is *resting on*. It does not check whether a source is true or credible; you do.

## How it works: fixed rules, no AI

States come from fixed rules, never from AI or a score. The same record always gives the same answer. The rules are in [`src/rules.ts`](src/rules.ts):

- **OPEN:** a claim with no source. A claim of your own (MINE) is OPEN only if it has no source and no claims under it.
- **THIN:** a backed claim with attached sources, none of which counts as read, or a backed claim that rests on a THIN or OPEN claim.
- **HOLDS:** every other claim: it is not OPEN, at least one of its sources counts as read if it has any, and every claim it rests on HOLDS. So a claim of your own (MINE) with no source attached directly HOLDS when all the claims it rests on hold.
- **Reading levels:** *Part read* and *Read* count as read. *Abstract* does not.
- **Weakness travels upward:** a strong claim resting on a weak one is weak too.
- **The thesis:** it is OPEN if it has no claims, or if any claim directly under it is OPEN. Otherwise it is THIN if any claim directly under it is THIN, and HOLDS when all of them hold.

The sample thesis loads on first visit, at **0 holds · 11 thin · 2 open**.

## What's in it

- **Sky:** an interactive map in the style of Apple Maps.
  - Pan, pinch or scroll to zoom, double-tap to zoom in, and drag stars to rearrange them. Star positions are saved.
  - Tap a star to open its card, which leads with the plain-words meaning, then its tag, type, sources and next step.
  - Set reading levels right on the card. **"What if I read this?"** previews the change before you keep it.
  - Search points and proof from the top.
  - A five-step tour, started from the **Take the tour** pill: the big idea and its points, what the colours mean, tap a blue star, mark its proof read and watch it turn gold, then **What's missing**. It runs on the sample thesis and gives your own work back when it ends.
- **What's missing:** every claim, its state, and why it has that state, weakest first.
- **Proof:** every source and how much of it you have read.
- **Writing:** paste a draft to find wording copied six or more words in a row, quotes, citations that have no matching source in your record, unread sources, and figures with no source.
- **Save and open:** save a copy of everything as a `.json` file (star positions included) and open it again later. Also download as Markdown, as a Sky picture (`.png`), or copy a local plain-text summary.
- **Multiple skies:** open **Menu → Skies** to switch, create, or delete a sky. You can undo the most recent sky deletion there, even after a reload. Your previous local sky becomes the first entry automatically. JSON files open as separate skies by default. To replace the current sky, use **Menu → Replace from a file** and download its backup first.

## Privacy

There is no backend, no account, and no AI in the product. Nothing is sent anywhere: everything stays in your browser's `localStorage`. Clearing site data erases it, so use **Menu → Save a copy (.json)** to keep a backup.

Saved skies and JSON backups use `schemaVersion: 1`. A sky without `schemaVersion`, or with `schemaVersion: 0`, opens as a legacy sky and updates to version 1. Asterism refuses to open a backup from a newer schema and keeps your current sky.

## Stack

- **App:** React 19 + TypeScript, built with Vite 8. A static site: HTML, CSS, JS and fonts, with no server code.
- **Storage:** the browser's `localStorage`, behind one storage adapter.
- **Tests:** Vitest (unit) and Playwright (browser, desktop Chrome and an emulated Pixel 7). The architecture diagram below is drawn by the real Mermaid renderer in a browser test (`e2e/step5-1-readme-diagram.spec.ts`; Mermaid is a dev dependency only, never shipped).
- **CI:** GitHub Actions. **Hosting:** Vercel (Hobby tier), deployed by hand.
- **Fonts:** Syncopate, Newsreader and IBM Plex Mono, self-hosted (SIL Open Font License).

## Architecture

Everything in the product runs in the browser. The pure core decides every state; the storage adapter is the only code that touches `localStorage`. Planned phases are drawn dashed. They are **not built**.

```mermaid
flowchart LR
  subgraph browser["Browser: the whole product today"]
    ui["React UI<br/>App.tsx + views/"]
    store["store.ts<br/>React persistence, .json save and open"]
    subgraph core["Pure core: no React, DOM or storage"]
      rules["rules.ts<br/>fixed HOLDS / THIN / OPEN rules"]
      model["model.ts<br/>data model, schemaVersion migration"]
    end
    adapter["storage.ts<br/>StorageAdapter"]
    ls[("localStorage")]
  end

  ui --> rules
  ui --> store
  store --> adapter
  adapter --> rules
  adapter --> model
  rules --> model
  adapter --> ls

  subgraph pipeline["Build and delivery"]
    loop["scripts/team-loop.sh<br/>local gate: Claude builds, Codex reviews"]
    gh["GitHub repository"]
    ci["GitHub Actions CI<br/>typecheck, unit, build, e2e"]
    human{{"Manual deploy, human approved"}}
    vercel["Vercel Hobby<br/>static dist/"]
  end

  loop -->|"auto-commit after tests green and VERDICT: CLEAN"| gh
  gh -->|"every push to main and every PR"| ci
  human -->|"vercel deploy --prod"| vercel
  vercel -->|"serves the static app"| ui

  subgraph future["Planned, not built"]
    api["Backend API: accounts, sync"]:::planned
    db[("Hosted database")]:::planned
    platform["Platform phase"]:::planned
  end

  adapter -.->|"planned"| api
  api -.->|"planned"| db
  platform -.->|"planned"| api

  classDef planned stroke-dasharray: 5 5
```

GitHub and Vercel are **not connected**: a push runs CI, never a deploy.

- **Pure core engine:** [`src/rules.ts`](src/rules.ts), on top of the data model in [`src/model.ts`](src/model.ts). It decides HOLDS / THIN / OPEN, counts, weakest-first order, next steps, and the "What if I read this?" preview (`whatIfRead`). It imports nothing from React, the DOM or storage, so the same record always gives the same answer, in the browser or in plain Node (`src/core.test.ts`).
- **Storage adapter:** [`src/storage.ts`](src/storage.ts) is the only code that touches `localStorage` (the `StorageAdapter` interface). It manages the collection of skies, the active selection, single-step Undo of a sky deletion, the tour snapshot, and small preferences. `src/store.ts` and the UI go through it. This seam is where a future backend would plug in.
- **Data format:**
  - A sky is a `Project` (`src/model.ts`): `schemaVersion: 1`, `version: 1`, `thesis`, `claims`, `sources`, `starPositions`, `notes`, `template`. A `.json` backup is exactly one `Project`. `version` is an older field that is always written as `1`; `schemaVersion` is the one that decides migration.
  - **schemaVersion:** a sky without it, or with `schemaVersion: 0`, is a legacy sky (version 0) and is migrated to version 1 by `normalizeProject`. A sky or backup with a higher version is refused and never overwritten; any other version is rejected as invalid. Sample files for each case are in `fixtures/schema/`.
  - **Multiple skies:** stored under `asterism.skies.v1` as `{ version: 1, currentId, skies: [{ id, updatedAt, project }], deleted }`. `deleted` holds the most recently deleted sky for Undo. The active sky is also copied to the older single-sky key `asterism.project.v1`, and a sky found only there becomes the first entry on the first load.
- **Deliberately not built:** a backend or server, accounts, sharing, sync, IndexedDB, a generic graph model, and AI deciding states. States come only from the fixed rules.

## Project layout

```
src/
  model.ts        types, reading levels, state wording, schema migration
  rules.ts        the fixed HOLDS / THIN / OPEN rules, counts, next steps
  sample.ts       the sample thesis
  draftCheck.ts   the Writing check
  storage.ts      local sky collection and preferences (the storage adapter)
  store.ts        React persistence and .json save / open
  App.tsx         the app shell, menu, tour flow
  views/          SkyMap, Sheet (cards), Search, Tour, Ledger, Sources, DraftCheck, Skies, Welcome, forms
e2e/              Playwright acceptance tests, one file per step
fixtures/schema/  legacy, current, newer and corrupt sky files for the schema tests
scripts/          team-loop.sh, the local build / review / test gate
docs/             the README screenshot
.github/workflows/ci.yml   CI: the same gate on GitHub Actions
public/fonts/     Syncopate, Newsreader, IBM Plex Mono (SIL Open Font License)
asterism-*.md     the build specs, one per step
```

## Run it

Use Node.js 26, the version exercised in CI. You can install it with nvm.

```bash
npm ci
npm run dev        # http://localhost:5173
npm run build      # type check + production build into dist/
npm run preview    # serve the production build
```

## Run with Docker

With Docker running, open a terminal in this repo and run:

```bash
docker build --tag asterism:local .
docker run --rm --init --publish 127.0.0.1:8080:8080 asterism:local
```

Open [Asterism](http://127.0.0.1:8080) in your browser. The server runs as a non-root user. Press `Ctrl+C` to stop it.

Measured local image: 3.85 MB disk usage (1.36 MB content size), verified 2026-12-15 with `docker images asterism:local`; /healthz returned 200 and server UID was 65534 (non-root).

While it runs, check the server from a second terminal. You should see HTTP 200 and `ok`.

```bash
curl -i http://127.0.0.1:8080/healthz
```

Docker reports the local image size in bytes:

```bash
docker image inspect --format '{{.Size}}' asterism:local
```

## Test it

```bash
npm run typecheck  # TypeScript, no output files
npm test           # unit tests: rules, core, storage, schema, Writing check, CI workflow, README (Vitest)
npx playwright install chromium-headless-shell   # first time only
npm run test:e2e   # the acceptance tests in a browser, desktop and phone (Playwright)
```

The browser tests start their own Vite server on `127.0.0.1` and never reuse one that is already running. They ask for port 5179; if that port is busy, Vite picks the next free port, and Playwright uses the URL Vite prints, so nothing needs to be stopped first. Phone tests run in an emulated Pixel 7 (Chromium), not on a real phone. To run them against a deployed site instead:

```bash
BASE_URL=https://asterism-beryl.vercel.app npm run test:e2e
```

After building the Docker image and setting up Playwright, run `bash scripts/test-docker.sh` to check the server's user, health endpoint, and sample sky in a browser.

## Deploy it

This is a static site, hosted on Vercel's free Hobby tier; settings are in `vercel.json` (`npm ci`, `npm run build`, output in `dist/`). Deploys are manual and human-approved:

```bash
vercel deploy --prod
```

## Pipeline: local gate, CI, deploy

- **Local (team-loop):** `scripts/team-loop.sh` runs the build and review loop on the developer's machine. One agent builds and the other reviews read-only (Claude builds, Codex reviews, or the other way round). The script, not the builder, runs the test gate: `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`. It allows at most three builder runs, starts only from a clean tree, and stops if anyone else commits. It commits and pushes only with `--auto-commit`, after green tests and a `VERDICT: CLEAN` review, and refuses if sensitive-looking paths (`.env*`, `*secret*`, `*.pem`, `*.key`, `credentials*`) changed. Create `.team-loop/STOP` to block auto-commit; add `--dry-run` to preview it. It never deploys.
- **CI (GitHub Actions):** `.github/workflows/ci.yml` starts a run of the same gate for every push to `main` and every pull request. Each push run has its own concurrency group, keyed by its unique run ID, so a later push cannot cancel it or replace it while it waits. Separate groups allow push runs to run in parallel when GitHub has runner capacity. Runs for the same pull request share one group, and a newer commit there cancels the older, superseded run. The workflow runs on Ubuntu with Node 26: `npm ci`, typecheck, unit tests, build, `npx playwright install --with-deps chromium`, then the browser tests and a Docker build. It has no secrets, no deploy step, and read-only access to the repository. If it fails, the Playwright results are uploaded as an artifact.
- **Deploy (CD):** manual, with human approval. Vercel is not connected to GitHub, so a push does not deploy.

```bash
bash scripts/team-loop.sh <spec.md> [claude|codex] [--auto-commit] [--dry-run]
```

The branch needs an upstream for `--auto-commit`. Omit the flag to keep the manual workflow.

## Working rules: evidence, not words

Never accept "done" without evidence. Every builder report must include:

- Pass / fail per acceptance item in the spec
- Test counts: unit tests, browser tests, new tests added
- Typecheck and production build: pass or fail
- Every file changed, listed by name
- Phone: simulated (emulated) or real device, and which
- Sample still 0 holds / 11 thin / 2 open, fixed rules unchanged
- What was NOT done: deploy / commit / push, unless John said so
- Anything skipped, cut, or uncertain, said out loud

Every review must include blockers, small fixes, and what was verified and how. No code changes during a read-only review.

The builder never grades its own homework: Claude builds, Codex reviews; Codex builds, Claude reviews; Astro plans and checks live. One spec file per step is the source of truth. A fix with no test is not finished.

## Build steps

| Step | What it added | Spec |
|---|---|---|
| 1 | Sky, Ledger, Sources, basic Draft check, sample thesis | `asterism-claude-code-spec.md` |
| 2 | Interactive Sky in the style of Apple Maps, cards, preview, tour | `asterism-step-2-interactive-sky-spec.md` |
| 2.1 | Polish: tour pill, quiet top, plain-words cards, the artifact's visual style | `asterism-step-2-1-polish-spec.md` |
| 3 | Plain-words UI for non-specialists, templates beyond a thesis, Markdown / picture / summary export | `asterism-step-3-understand-and-share-spec.md` |
| 3.1 | Clarity and safety fixes from the Codex review | `asterism-step-3-1-codex-review-fixes-spec.md` |
| 3.2 | Polish, a visible way back to templates | `asterism-step-3-2-polish-spec.md` |
| 4.1 | `schemaVersion`, safe migrations, schema fixtures | `asterism-step-4-1-schema-version-spec.md` |
| 4.2 | Pure core engine, storage adapter | `asterism-step-4-2-core-storage-spec.md` |
| 4.3 | Multiple skies, undo and recovery | `asterism-step-4-3-multiple-skies-spec.md` |
| 4.4 | team-loop auto commit and push after CLEAN | `asterism-step-4-4-team-loop-auto-commit-spec.md` |
| 4.5 | GitHub Actions CI | `asterism-step-4-5-ci-spec.md` |
| 4.5.1 | Per-push CI concurrency | `asterism-step-4-5-1-ci-concurrency-spec.md` |
| 4.5.2 | CI test completeness, flaky phone drag test | `asterism-step-4-5-2-ci-test-and-flaky-phone-spec.md` |
| 5.1 | Public-repo audit, this README, architecture diagram | `asterism-step-5-1-public-repo-audit-spec.md` |
| 5.1.1 | README accuracy fixes | `asterism-step-5-1-1-readme-accuracy-spec.md` |
| 5.2 | Docker frontend image | `asterism-step-5-2-docker-frontend-spec.md` |

## Roadmap

Asterism today is a finished local-first app: no backend, by design. Later phases are planned but **not built**, and each will get its own spec:

- **Backend phase:** optional accounts and sync behind the existing storage adapter, so the local-first app keeps working without it.
- **Platform phase:** building on that backend, beyond a single browser.

The fixed rules stay the only thing that decides HOLDS / THIN / OPEN in every phase.

## Licence

**MIT** — see LICENSE. The fonts in `public/fonts/` are under the SIL Open Font License; their licence texts are next to them.

## Author

Built by John Stephen.
