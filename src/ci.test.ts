/*
 * Step 4.5: guards the GitHub Actions workflow. CI must run the same gate as
 * team-loop (typecheck, unit, build, e2e), on push to main and on pull requests,
 * with no secrets, no deploy step, and read-only repository permissions.
 * Plain text checks: the project has no YAML parser and does not need one.
 */
import { describe, expect, it } from 'vitest';
import workflow from '../.github/workflows/ci.yml?raw';

const lines = workflow.split(/\r?\n/);
/** The workflow without comment lines, so explanatory comments can mention deploy. */
const code = lines.filter((line) => !/^\s*#/.test(line)).join('\n');
const runCommands = lines
  .map((line) => line.match(/^\s+run:\s+(.+)$/)?.[1].trim())
  .filter((cmd): cmd is string => Boolean(cmd));

describe('CI workflow', () => {
  it('runs on push to main and on pull requests', () => {
    expect(workflow).toMatch(/^on:\n {2}push:\n {4}branches: \[main\]\n {2}pull_request:/m);
  });

  it('runs the team-loop gate in order: install, typecheck, unit, build, browser install, e2e', () => {
    expect(runCommands).toEqual([
      'npm ci',
      'npm run typecheck',
      'npm test',
      'npm run build',
      'npx playwright install --with-deps chromium',
      'npm run test:e2e',
    ]);
  });

  it('pins the Node version the project is developed on', () => {
    expect(workflow).toMatch(/^\s+node-version: 26$/m);
  });

  it('uses no secrets, no deploy, and only read permission on the repository', () => {
    expect(code).not.toMatch(/secrets\./);
    expect(code).not.toMatch(/vercel|deploy|--prod/i);
    expect(code).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(code).not.toMatch(/:\s*write\b/);
  });

  it('never cancels a run for a push to main; only superseded pull request runs are cancelled', () => {
    expect(code).not.toMatch(/cancel-in-progress:\s*true\b/);
    const cancel = code.match(/^\s+cancel-in-progress:\s*(.+)$/m)?.[1].trim();
    if (cancel !== undefined) {
      expect(cancel).toBe("${{ github.event_name == 'pull_request' }}");
    }
  });

  it('never replaces a pending run for a push to main: each push run has its own concurrency group', () => {
    // GitHub keeps at most one pending run per concurrency group and replaces it
    // when another run joins, even with cancel-in-progress false. So a push run
    // must not share a group with any other run: its group must be keyed by the
    // unique run id, and only pull request runs may share a group (by ref).
    const group = code.match(/^\s+group:\s*(.+)$/m)?.[1].trim();
    if (group === undefined) return; // no concurrency group: nothing can be replaced
    expect(group).toBe(
      "${{ github.event_name == 'pull_request' && format('ci-pr-{0}', github.ref) || format('ci-push-{0}', github.run_id) }}",
    );
    expect(code).not.toMatch(/^concurrency:[ \t]*[^\s#]/m); // no shorthand group shared by every run
  });

  it('does not point e2e at a deployed site; Playwright starts its own server', () => {
    expect(code).not.toMatch(/BASE_URL/);
  });
});
