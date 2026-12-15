# Step 5.2: Docker Frontend Image

Builder: Codex, via team-loop. Reviewer: Claude, read-only.
Base: public repo, MIT, b94efc8. No product behaviour change.
Rules/sample 0/11/2 unchanged.

1. Preflight docker --version + daemon reachable. Docker 29.1.3
   confirmed by John. Do not install anything.
2. Multi-stage Dockerfile: Node build stage npm ci + build,
   minimal static-server runtime serving dist/ as non-root
   on unprivileged port.
3. .dockerignore: node_modules, dist, .git, .team-loop.
   /healthz endpoint returns 200.
4. Build and run: report image size, container serves app,
   sample counts, /healthz 200, non-root verified.
5. CI: Docker build step in GitHub Actions, build only,
   no push, no secrets, no deploy.
6. README Run with Docker section, plain language, exact
   commands, image size noted.

Acceptance: docker build succeeds size reported; container
non-root serves Asterism healthz 200; typecheck/unit/build/e2e
green counts; no test weakened; phone simulated stated;
CI docker build present; rules/sample unchanged.
Do NOT deploy, do NOT publish image to GHCR yet.
Commit/push via --auto-commit only.
Blocker = image does not run, root user, healthz fails,
CI push/secrets, or README commands wrong.
