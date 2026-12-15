# Step 5.1: Public-Repo Audit + Flagship README + Diagram

Builder: Claude, via team-loop. Reviewer: Codex, read-only.
Why Claude: README/diagram taste. Base: 4.5.2 shipped b2d6270.
No product behaviour change. Rules/sample unchanged.
Repo stays PRIVATE in this step; flipping public is John's
separate explicit approval after audit report.

## The work

1. Secrets audit: scan full git history and working tree for
   keys/tokens/passwords/.env/credentials. Report method, findings
   (redacted, never print secret values), and verdict safe/not safe
   to go public. Check .gitignore covers .env*, .team-loop/, dist/.
2. Flagship README rewrite: what Asterism is, live URL, screenshot
   reference, how it works (Holds/Thin/Open honest rules), stack,
   architecture, local run/test/deploy, pipeline (team-loop,
   GitHub Actions CI, manual deploy gate), evidence rules,
   roadmap note (backend/platform phases), licence placeholder
   decision flagged for John, author line matching LinkedIn name.
3. Architecture diagram: Mermaid in README (renders on GitHub)
   showing browser app, pure core, storage adapter, localStorage,
   team-loop, GitHub Actions, Vercel. Accurate to code today;
   future backend/platform shown dashed/labelled planned, not built.
4. Repo hygiene: remove/ignore stray files if any, spec files kept,
   .github workflow present, badges for CI if accurate.
5. Report: audit verdict, files changed, anything blocking public.

## Acceptance

1. Audit method + verdict stated; no secret values printed.
2. README accurate, diagram renders (Mermaid syntax valid).
3. Typecheck, unit, build, e2e green via team-loop; counts.
4. Rules/sample unchanged; no test weakened; phone simulated stated.
5. Do NOT deploy, do NOT flip repo public, do NOT connect
   Vercel-GitHub. Commit/push via --auto-commit only.
