/*
 * Step 4.5: guards the GitHub Actions workflow. CI must run the same gate as
 * team-loop (typecheck, unit, build, e2e), on push to main and on pull requests,
 * with no secrets, no deploy step, and read-only repository permissions.
 * The project has no YAML dependency. Concurrency is checked on the parsed
 * workflow: a strict reader for the YAML subset GitHub workflows need (block
 * mappings and sequences, plain/quoted scalars, [a, b] lists). Any other syntax
 * (? complex keys, {flow} mappings, anchors, aliases, << merges, tags, block
 * scalars, escapes) throws, so a key can never hide from the structural checks.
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
    expect(code).not.toMatch(/cancel-in-progress['"]?\s*:\s*['"]?true\b/);
    const { cancel } = concurrencySettings();
    if (cancel !== undefined) {
      expect(cancel).toBe("${{ github.event_name == 'pull_request' }}");
    }
  });

  it('never replaces a pending run for a push to main: each push run has its own concurrency group', () => {
    // GitHub keeps at most one pending run per concurrency group and replaces it
    // when another run joins, even with cancel-in-progress false. So a push run
    // must not share a group with any other run: its group must be keyed by the
    // unique run id, and only pull request runs may share a group (by ref).
    const concurrency = concurrencySettings();
    if (!concurrency.declared) return; // no concurrency at all: nothing can be replaced
    // Declared concurrency must yield a recognized group; never treat it as absent.
    expect(concurrency.group).toBe(
      "${{ github.event_name == 'pull_request' && format('ci-pr-{0}', github.ref) || format('ci-push-{0}', github.run_id) }}",
    );
    expect(concurrency.shorthand).toBe(false); // no shorthand group shared by every run
  });

  it('declares concurrency only once, at workflow level, so no job can add a shared group', () => {
    expect(code.match(CONCURRENCY_KEY_ANY_INDENT) ?? []).toHaveLength(1);
    expect(code).toMatch(/^(['"]?)concurrency\1[ \t]*:\s*$/m);
    // Structural check on the parsed workflow and every parsed job mapping.
    const parsed = parseWorkflow(workflow);
    expect(Object.keys(parsed).sort()).toEqual(['concurrency', 'jobs', 'name', 'on', 'permissions']);
    const jobs = asMapping(parsed.jobs, 'jobs');
    expect(Object.keys(jobs)).toEqual(['test']);
    for (const [name, job] of Object.entries(jobs)) {
      expect(Object.keys(asMapping(job, `jobs.${name}`))).not.toContain('concurrency');
    }
  });

  it('catches job-level concurrency however it is written (guards the guard)', () => {
    // Each mutation adds a shared `ci-push` group to the test job. Every one must
    // be reported as job-level concurrency or rejected as unsupported YAML.
    const job = (lines: string) => workflow.replace(/^( {4})runs-on:/m, `${lines}\n$1runs-on:`);
    const caughtAsJobLevel = [
      job('    concurrency: ci-push'),
      job("    'concurrency': ci-push"),
      job('    "concurrency": ci-push'),
      job('    concurrency:\n      group: ci-push'),
      job('    concurrency:   ci-push   # trailing comment'),
    ];
    for (const text of caughtAsJobLevel) {
      expect(text).not.toBe(workflow);
      expect(() => concurrencySettings(text)).toThrow(/jobs\.test.*not at workflow level/);
    }
    const unsupported = [
      job('    ? concurrency\n    : ci-push'), // the reviewer's complex-key bypass
      job('    ? concurrency\n    : group: ci-push'),
      job('    "concurrenc\\u0079": ci-push'), // escape spells the key
      job('    <<: *shared'), // merge key from an anchor
      job('    concurrency: &shared ci-push'),
      job('    concurrency: !!str ci-push'),
      job('    concurrency: |\n      ci-push'),
      workflow.replace(/^ {2}test:\n/m, '  test: {concurrency: ci-push}\n  test2:\n'),
      workflow.replace(/^jobs:\n/m, '---\njobs:\n'),
    ];
    for (const text of unsupported) {
      expect(text).not.toBe(workflow);
      expect(() => concurrencySettings(text)).toThrow(/unsupported YAML|duplicate key/);
    }
    // Duplicate keys are rejected too (a second, later value must not hide).
    expect(() => concurrencySettings(job('    runs-on: ubuntu-latest'))).toThrow(/duplicate key/);
  });

  describe('evaluated for real events (not only the written text)', () => {
    const push = (runId: string, sha = 'a1b2c3'): Context => ({
      event_name: 'push', ref: 'refs/heads/main', sha, run_id: runId, run_number: runId,
    });
    const pr = (number: number, runId: string): Context => ({
      event_name: 'pull_request', ref: `refs/pull/${number}/merge`, sha: 'f00d', run_id: runId, run_number: runId,
    });

    it('gives every push to main its own group: no later push can replace or cancel it', () => {
      const concurrency = concurrencySettings();
      if (!concurrency.declared) return; // no concurrency at all: nothing can be replaced
      expect(concurrency.group).toBeDefined(); // declared concurrency must yield a recognized group
      const pushes = [push('101', 'aaa'), push('102', 'bbb'), push('103', 'ccc'), push('104', 'aaa')];
      const groups = pushes.map((ctx) => evaluate(concurrency.group!, ctx));
      for (const group of groups) expect(group).not.toBe('');
      expect(new Set(groups).size).toBe(pushes.length); // three or more pushes: all distinct
      const prGroups = [pr(7, '201'), pr(7, '202'), pr(8, '203')].map((ctx) => evaluate(concurrency.group!, ctx));
      for (const group of groups) expect(prGroups).not.toContain(group); // never shared with a PR run
    });

    it('never sets cancel-in-progress for a push; a newer PR commit cancels its older run', () => {
      const concurrency = concurrencySettings();
      if (concurrency.cancel !== undefined) {
        expect(truthy(evaluate(concurrency.cancel, push('101')))).toBe(false);
        expect(truthy(evaluate(concurrency.cancel, pr(7, '201')))).toBe(true);
      }
      if (concurrency.group !== undefined) {
        // Runs on the same PR share one group; different PRs do not.
        expect(evaluate(concurrency.group, pr(7, '201'))).toBe(evaluate(concurrency.group, pr(7, '202')));
        expect(evaluate(concurrency.group, pr(7, '201'))).not.toBe(evaluate(concurrency.group, pr(8, '203')));
      }
    });

    it('the evaluator itself catches a shared push group', () => {
      // Guards the guard: the Step 4.5 blocker (one group for every push) must fail.
      const shared = "${{ github.event_name == 'pull_request' && format('ci-pr-{0}', github.ref) || 'ci-push' }}";
      expect(evaluate(shared, push('101', 'aaa'))).toBe(evaluate(shared, push('102', 'bbb')));
      const byRef = "${{ format('ci-{0}', github.ref) }}";
      expect(evaluate(byRef, push('101', 'aaa'))).toBe(evaluate(byRef, push('102', 'bbb')));
    });

    it('the parser recognizes quoted keys, so a quoted shared push group cannot hide', () => {
      // Guards the guard: valid YAML that quotes the key ('group': / "group":)
      // must still be read as the group, and the shared push group must surface.
      const shared = "${{ github.event_name == 'pull_request' && format('ci-pr-{0}', github.ref) || 'ci-push' }}";
      for (const key of ["'group'", '"group"']) {
        const mutated = workflow.replace(/^(\s+)group:\s*.+$/m, `$1${key}: ${shared}`);
        expect(mutated).not.toBe(workflow);
        const settings = concurrencySettings(mutated);
        expect(settings.declared).toBe(true);
        expect(settings.group).toBe(shared);
        expect(evaluate(settings.group!, push('101', 'aaa'))).toBe(evaluate(settings.group!, push('102', 'bbb')));
      }
      const quotedCancel = workflow.replace(/^(\s+)cancel-in-progress:/m, "$1'cancel-in-progress':");
      expect(concurrencySettings(quotedCancel).cancel).toBe("${{ github.event_name == 'pull_request' }}");
      const quotedTop = workflow.replace(/^concurrency:/m, '"concurrency":');
      expect(concurrencySettings(quotedTop).group).toBe(concurrencySettings().group);
    });

    it('the parser fails closed: declared concurrency it cannot read is never treated as absent', () => {
      // An unrecognized key or line inside the block throws instead of being skipped.
      const unknownKey = workflow.replace(/^(\s+)group:/m, '$1grup:');
      expect(() => concurrencySettings(unknownKey)).toThrow(/unrecognized concurrency key/);
      const unparsable = workflow.replace(/^(\s+)group:\s*.+$/m, '$1? group\n$1: ci-push');
      expect(() => concurrencySettings(unparsable)).toThrow(/unsupported YAML/);
      // Concurrency declared only inside a job (not at the top level) is still declared.
      const jobLevel = workflow
        .replace(/^concurrency:\n(?:[ \t]+.*\n)*/m, '')
        .replace(/^( {4})runs-on:/m, '$1concurrency: ci-push\n$1runs-on:');
      expect(() => concurrencySettings(jobLevel)).toThrow(/not at workflow level/);
    });
  });

  it('does not point e2e at a deployed site; Playwright starts its own server', () => {
    expect(code).not.toMatch(/BASE_URL/);
  });
});

/** The `github` context fields the concurrency expressions may read. */
type Context = Record<string, string>;
type Value = string | boolean;

/** A `concurrency` key at any indent, bare or quoted ('concurrency' / "concurrency"). */
const CONCURRENCY_KEY_ANY_INDENT = /^[ \t]*(['"]?)concurrency\1[ \t]*:/gm;

/**
 * The concurrency settings, read from the parsed workflow (shorthand or block
 * form). Fails closed: unsupported YAML throws in the parser; concurrency in any
 * job mapping throws (only one workflow-level group may exist); an unknown key
 * in the concurrency mapping throws; so declared concurrency is never read as absent.
 */
function concurrencySettings(text: string = workflow): {
  declared: boolean;
  shorthand: boolean;
  group?: string;
  cancel?: string;
} {
  const parsed = parseWorkflow(text);
  const jobs = asMapping(parsed.jobs, 'jobs');
  for (const [name, job] of Object.entries(jobs)) {
    if (Object.hasOwn(asMapping(job, `jobs.${name}`), 'concurrency')) {
      throw new Error(`concurrency is declared in jobs.${name}, not at workflow level`);
    }
  }
  if (!Object.hasOwn(parsed, 'concurrency')) return { declared: false, shorthand: false };
  const top = parsed.concurrency;
  if (typeof top === 'string') {
    if (top === '') throw new Error('concurrency is declared, but no group was recognized');
    return { declared: true, shorthand: true, group: top };
  }
  const settings: { declared: boolean; shorthand: boolean; group?: string; cancel?: string } = {
    declared: true,
    shorthand: false,
  };
  for (const [key, value] of Object.entries(asMapping(top, 'concurrency'))) {
    if (typeof value !== 'string') throw new Error(`concurrency.${key} is not a scalar`);
    if (key === 'group') settings.group = value;
    else if (key === 'cancel-in-progress') settings.cancel = value;
    else throw new Error(`unrecognized concurrency key: ${key}`);
  }
  if (settings.group === undefined || settings.group === '') {
    throw new Error('concurrency is declared, but no group was recognized');
  }
  return settings;
}

type Yaml = string | null | Yaml[] | { [key: string]: Yaml };
type Mapping = { [key: string]: Yaml };

function asMapping(value: Yaml | undefined, path: string): Mapping {
  if (value === null || value === undefined || typeof value === 'string' || Array.isArray(value)) {
    throw new Error(`${path} is not a mapping`);
  }
  return value;
}

/**
 * Parses the YAML subset a GitHub workflow needs, strictly: block mappings and
 * block sequences (indented by spaces), plain / single-quoted / escape-free
 * double-quoted scalars, flow lists of plain scalars ([main]), and # comments.
 * Everything else is rejected with "unsupported YAML", including ? complex keys,
 * {flow} mappings, &anchors, *aliases, << merge keys, !tags, | > block scalars,
 * backslash escapes, document markers, tabs in indentation, and duplicate keys.
 */
function parseWorkflow(text: string): Mapping {
  type Line = { indent: number; text: string; no: number };
  const lines: Line[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const no = i + 1;
    if (raw.trim() === '' || /^\s*#/.test(raw)) return;
    const lead = raw.match(/^[ \t]*/)![0];
    if (lead.includes('\t')) fail(no, 'tab in indentation');
    const body = raw.slice(lead.length).replace(/[ \t]+$/, '');
    if (/^(---|\.\.\.)(\s|$)|^%/.test(body)) fail(no, 'document marker or directive');
    lines.push({ indent: lead.length, text: body, no });
  });
  let pos = 0;

  function fail(no: number, why: string): never {
    throw new Error(`unsupported YAML at line ${no}: ${why}`);
  }
  const isItem = (line: Line) => line.text === '-' || line.text.startsWith('- ');

  /** Splits `key: rest` (rest may be ''), or returns undefined if the line is not a key line. */
  function keyLine(body: string, no: number): { key: string; rest: string } | undefined {
    const m = body.match(
      /^(?:'((?:[^']|'')*)'|"([^"]*)"|([A-Za-z0-9_$][^:#'"]*?|[A-Za-z0-9_$]))[ \t]*:(?:[ \t]+(.*)|)$/,
    );
    if (!m) return undefined;
    if (m[2] !== undefined && m[2].includes('\\')) fail(no, 'escape in double-quoted key');
    const key = m[1] !== undefined ? m[1].replace(/''/g, "'") : (m[2] ?? m[3]);
    if (key === '<<') fail(no, 'merge key');
    return { key, rest: m[4] ?? '' };
  }

  function scalar(rest: string, no: number): Yaml {
    let m: RegExpMatchArray | null;
    if (rest.startsWith("'")) {
      if (!(m = rest.match(/^'((?:[^']|'')*)'(?:[ \t]+#.*)?$/))) fail(no, 'bad single-quoted scalar');
      return m[1].replace(/''/g, "'");
    }
    if (rest.startsWith('"')) {
      if (!(m = rest.match(/^"([^"\\]*)"(?:[ \t]+#.*)?$/))) fail(no, 'bad or escaped double-quoted scalar');
      return m[1];
    }
    if (rest.startsWith('[')) {
      if (!(m = rest.match(/^\[([^[\]{}'"#&*!|>]*)\](?:[ \t]+#.*)?$/))) fail(no, 'unsupported flow sequence');
      const items = m[1].split(',').map((s) => s.trim());
      if (items.some((s) => s === '' || /[:\s]/.test(s))) fail(no, 'unsupported flow sequence item');
      return items;
    }
    if (/^[{&*!|>?%@`,\]}-]/.test(rest)) fail(no, `unsupported value syntax: ${rest}`);
    const value = rest.replace(/[ \t]+#.*$/, '').trim();
    if (/:([ \t]|$)/.test(value) || /[ \t]#/.test(value)) fail(no, `ambiguous plain scalar: ${rest}`);
    return value;
  }

  /** The value after `key:` with nothing on the line: a nested block, or null. */
  function nested(parentIndent: number): Yaml {
    const next = lines[pos];
    if (next && next.indent > parentIndent) return block(next.indent);
    if (next && next.indent === parentIndent && isItem(next)) return sequence(parentIndent);
    return null;
  }

  function block(indent: number): Yaml {
    return isItem(lines[pos]) ? sequence(indent) : mapping(indent);
  }

  function mapping(indent: number): Mapping {
    const out: Mapping = Object.create(null);
    while (pos < lines.length && lines[pos].indent >= indent) {
      const line = lines[pos];
      if (line.indent > indent) fail(line.no, 'unexpected indentation');
      if (isItem(line)) fail(line.no, 'sequence item inside a mapping');
      const entry = keyLine(line.text, line.no);
      if (!entry) fail(line.no, `not a key: value line: ${line.text}`);
      if (Object.hasOwn(out, entry.key)) throw new Error(`duplicate key at line ${line.no}: ${entry.key}`);
      pos++;
      out[entry.key] = entry.rest === '' ? nested(indent) : scalar(entry.rest, line.no);
      if (entry.rest !== '' && lines[pos] && lines[pos].indent > indent) {
        fail(lines[pos].no, 'continuation of a scalar value');
      }
    }
    return out;
  }

  function sequence(indent: number): Yaml[] {
    const out: Yaml[] = [];
    while (pos < lines.length && lines[pos].indent === indent && isItem(lines[pos])) {
      const line = lines[pos];
      const content = line.text.slice(1).trimStart();
      if (content === '') {
        pos++;
        out.push(nested(indent));
        continue;
      }
      const column = indent + (line.text.length - content.length);
      if (keyLine(content, line.no)) {
        lines[pos] = { indent: column, text: content, no: line.no }; // `- key: v` opens a mapping
        out.push(mapping(column));
      } else {
        pos++;
        out.push(scalar(content, line.no));
        if (lines[pos] && lines[pos].indent > indent) fail(lines[pos].no, 'continuation of a sequence item');
      }
    }
    if (pos < lines.length && lines[pos].indent > indent) fail(lines[pos].no, 'unexpected indentation');
    return out;
  }

  if (lines.length === 0) fail(0, 'empty workflow');
  if (lines[0].indent !== 0) fail(lines[0].no, 'top level must not be indented');
  const root = mapping(0);
  if (pos !== lines.length) fail(lines[pos].no, 'trailing content');
  return root;
}

function truthy(value: Value): boolean {
  return value !== false && value !== '' && value !== 'false';
}

/**
 * Evaluates a value the way GitHub Actions does, for the expression subset this
 * workflow may use: plain text, or `${{ }}` with string literals, true/false,
 * github.* context, ==, !=, &&, ||, !, parentheses and format(). Anything else
 * throws, so an unsupported expression fails the test instead of passing silently.
 */
function evaluate(value: string, github: Context): Value {
  const whole = value.match(/^\$\{\{([\s\S]*)\}\}$/);
  if (!whole) {
    if (value.includes('${{')) throw new Error(`unsupported mixed expression: ${value}`);
    return value.replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1');
  }
  const tokens = whole[1].match(/'(?:[^']|'')*'|==|!=|&&|\|\||[!(),]|[A-Za-z_][\w.-]*|\S/g) ?? [];
  let pos = 0;
  const peek = () => tokens[pos];
  const take = (expected?: string) => {
    const token = tokens[pos++];
    if (token === undefined || (expected !== undefined && token !== expected)) {
      throw new Error(`unexpected ${token ?? 'end'} in ${value}`);
    }
    return token;
  };
  const asText = (v: Value) => (typeof v === 'boolean' ? String(v) : v);
  const equal = (a: Value, b: Value) => asText(a).toLowerCase() === asText(b).toLowerCase();

  const primary = (): Value => {
    const token = take();
    if (token === '(') {
      const v = or();
      take(')');
      return v;
    }
    if (token === '!') return !truthy(primary());
    if (token.startsWith("'")) return token.slice(1, -1).replace(/''/g, "'");
    if (token === 'true') return true;
    if (token === 'false') return false;
    if (token === 'format') {
      take('(');
      const args: Value[] = [or()];
      while (peek() === ',') {
        take(',');
        args.push(or());
      }
      take(')');
      return asText(args[0]).replace(/\{(\d+)\}/g, (_, i: string) => asText(args[Number(i) + 1] ?? ''));
    }
    const path = token.match(/^github\.(\w+)$/);
    if (path) {
      if (!(path[1] in github)) throw new Error(`unknown context github.${path[1]}`);
      return github[path[1]];
    }
    throw new Error(`unsupported token ${token} in ${value}`);
  };
  const comparison = (): Value => {
    const left = primary();
    if (peek() === '==') { take(); return equal(left, primary()); }
    if (peek() === '!=') { take(); return !equal(left, primary()); }
    return left;
  };
  const and = (): Value => {
    let left = comparison();
    while (peek() === '&&') {
      take();
      const right = comparison();
      left = truthy(left) ? right : left;
    }
    return left;
  };
  function or(): Value {
    let left = and();
    while (peek() === '||') {
      take();
      const right = and();
      left = truthy(left) ? left : right;
    }
    return left;
  }
  const result = or();
  if (pos !== tokens.length) throw new Error(`trailing tokens in ${value}`);
  return result;
}
