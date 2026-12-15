/*
 * Step 4.5: guards the GitHub Actions workflow. CI must run the same gate as
 * team-loop (typecheck, unit, build, e2e), on push to main and on pull requests,
 * with no secrets, no deploy step, and read-only repository permissions.
 * The project has no YAML dependency. Concurrency is checked on the parsed
 * workflow: a strict reader for the YAML subset GitHub workflows need (block
 * mappings and sequences, scalar keys, and flow collections). Unsupported
 * syntax throws, so a key can never hide from the structural checks.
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

  it('runs the team-loop gate in order, followed by the Docker build', () => {
    expect(runCommands).toEqual([
      'npm ci',
      'npm run typecheck',
      'npm test',
      'npm run build',
      'npx playwright install --with-deps chromium',
      'npm run test:e2e',
      'docker build --tag asterism:local .',
    ]);
  });

  it('builds the Docker image with no registry action or credentials', () => {
    const jobs = asMapping(parseWorkflow(workflow).jobs, 'jobs');
    const steps = asMapping(jobs.test, 'jobs.test').steps;
    expect(steps).toContainEqual({
      name: 'Build Docker frontend image',
      run: 'docker build --tag asterism:local .',
    });
    expect(code).not.toMatch(/docker\s+(?:login|push)\b|uses:\s*docker\/|--(?:push|secret)\b|\bsecrets\s*\[/i);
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
    // GitHub replaces a pending run when another run joins its group, even
    // with cancel-in-progress false. Check job groups as well as the run group.
    expect(() => checkPushConcurrency(workflow)).not.toThrow();
    const concurrency = concurrencySettings();
    if (!concurrency.declared) return; // no concurrency at all: nothing can be replaced
    // Declared concurrency must yield a recognized group; never treat it as absent.
    expect(concurrency.group).toBe(
      "${{ github.event_name == 'pull_request' && format('ci-pr-{0}', github.ref) || format('ci-push-{0}', github.run_id) }}",
    );
    expect(concurrency.shorthand).toBe(false); // no shorthand group shared by every run
  });

  it('declares concurrency only once, at workflow level, so no job can add a shared group', () => {
    const parsed = parseWorkflow(workflow);
    expect(Object.keys(parsed).sort()).toEqual(['concurrency', 'jobs', 'name', 'on', 'permissions']);
    const jobs = asMapping(parsed.jobs, 'jobs');
    expect(Object.keys(jobs)).toEqual(['test']);
    expect(concurrencyDeclarations(workflow).map(([path]) => path)).toEqual(['workflow']);
  });

  it('rejects a shared group read from the test job in each YAML form', () => {
    const job = (lines: string) => workflow.replace(/^( {4})runs-on:/m, `${lines}\n$1runs-on:`);
    const mutations = [
      job('    concurrency: ci-push'),
      job("    'concurrency': ci-push"),
      job('    "concurrency": ci-push'),
      job('    concurrency:\n      group: ci-push'),
      job('    concurrency:   ci-push   # trailing comment'),
      job('    ? concurrency\n    : ci-push'),
      job('    ? concurrency\n    : group: ci-push'),
      job('    "concurrenc\\u0079": ci-push'),
      job('    concurrency: { "group": ci-push }'),
      workflow.replace(/^ {2}test:\n[\s\S]*$/m, '  test: {runs-on: ubuntu-latest, ? concurrency : {group: ci-push}}\n'),
    ];
    for (const text of mutations) {
      expect(text).not.toBe(workflow);
      expect(() => checkPushConcurrency(text)).toThrow('jobs.test.concurrency shares a group across pushes');
    }
  });

  it('rejects a shared workflow group and checks every job, including later jobs', () => {
    const shared = workflow.replace(/^concurrency:\n(?: {2}.*\n)+/m, '? concurrency\n: {group: ci-push}\n');
    expect(() => checkPushConcurrency(shared)).toThrow('workflow.concurrency shares a group across pushes');
    const uniqueJob = "  extra: {concurrency: '${{ github.sha }}'}\n";
    expect(() => checkPushConcurrency(workflow + uniqueJob)).not.toThrow();
    expect(() => checkPushConcurrency(workflow + uniqueJob + '  later: {concurrency: ci-push}\n'))
      .toThrow('jobs.later.concurrency shares a group across pushes');
  });

  it('fails closed on unsupported YAML and duplicate keys', () => {
    const job = (lines: string) => workflow.replace(/^( {4})runs-on:/m, `${lines}\n$1runs-on:`);
    const unsupported = [
      job('    <<: *shared'), // merge key from an anchor
      job('    concurrency: &shared ci-push'),
      job('    concurrency: !!str ci-push'),
      job('    concurrency: |\n      ci-push'),
      workflow.replace(/^jobs:\n/m, '---\njobs:\n'),
    ];
    for (const text of unsupported) {
      expect(text).not.toBe(workflow);
      expect(() => checkPushConcurrency(text)).toThrow(/unsupported YAML/);
    }
    // Duplicate keys are rejected too (a second, later value must not hide).
    expect(() => checkPushConcurrency(job('    runs-on: ubuntu-latest'))).toThrow(/duplicate key/);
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
      const unparsable = workflow.replace(/^(\s+)group:\s*.+$/m, '$1? [group]\n$1: ci-push');
      expect(() => concurrencySettings(unparsable)).toThrow(/unsupported YAML/);
      // Concurrency declared only inside a job (not at the top level) is still declared.
      const jobLevel = workflow
        .replace(/^concurrency:\n(?:[ \t]+.*\n)*/m, '')
        .replace(/^( {4})runs-on:/m, '$1concurrency: ci-push\n$1runs-on:');
      expect(() => checkPushConcurrency(jobLevel)).toThrow('jobs.test.concurrency shares a group across pushes');
    });
  });

  it('does not point e2e at a deployed site; Playwright starts its own server', () => {
    expect(code).not.toMatch(/BASE_URL/);
  });
});

/** The `github` context fields the concurrency expressions may read. */
type Context = Record<string, string>;
type Value = string | boolean;

type Concurrency = {
  declared: boolean;
  shorthand: boolean;
  group?: string;
  cancel?: string;
};

function concurrencyDeclarations(text: string): [string, Yaml][] {
  const parsed = parseWorkflow(text);
  const jobs = asMapping(parsed.jobs, 'jobs');
  const declarations: [string, Yaml][] = [];
  if (Object.hasOwn(parsed, 'concurrency')) declarations.push(['workflow', parsed.concurrency]);
  for (const [name, job] of Object.entries(jobs)) {
    const path = `jobs.${name}`;
    const mapping = asMapping(job, path);
    if (Object.hasOwn(mapping, 'concurrency')) declarations.push([path, mapping.concurrency]);
  }
  return declarations;
}

function checkPushConcurrency(text: string) {
  for (const [path, value] of concurrencyDeclarations(text)) {
    const { group } = readConcurrency(value, `${path}.concurrency`);
    const groups = ['101', '102', '103'].map((runId) =>
      String(evaluate(group, {
        event_name: 'push', ref: 'refs/heads/main', sha: `sha-${runId}`, run_id: runId, run_number: runId,
      })).toLowerCase(),
    );
    if (groups.includes('') || new Set(groups).size !== groups.length) {
      throw new Error(`${path}.concurrency shares a group across pushes or produces an empty group`);
    }
  }
}

function concurrencySettings(text: string = workflow): Concurrency {
  const top = concurrencyDeclarations(text).find(([path]) => path === 'workflow');
  if (!top) return { declared: false, shorthand: false };
  return { declared: true, ...readConcurrency(top[1], 'workflow.concurrency') };
}

function readConcurrency(value: Yaml, path: string): { shorthand: boolean; group: string; cancel?: string } {
  if (typeof value === 'string' && value !== '') return { shorthand: true, group: value };
  let group: string | undefined;
  let cancel: string | undefined;
  for (const [key, field] of Object.entries(asMapping(value, path))) {
    if (typeof field !== 'string') throw new Error(`${path}.${key} is not a scalar`);
    if (key === 'group') group = field;
    else if (key === 'cancel-in-progress') cancel = field;
    else throw new Error(`unrecognized concurrency key: ${key}`);
  }
  if (!group) throw new Error(`${path} is declared without a group`);
  return { shorthand: false, group, cancel };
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
 * block sequences, implicit and explicit scalar keys, flow mappings, lists of
 * plain scalars, and comments. Reject syntax outside this subset, including
 * collection keys, anchors, aliases, merge keys, tags and block scalars.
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
      /^(?:'((?:[^']|'')*)'|("(?:[^"\\]|\\.)*")|([A-Za-z0-9_$][^:#'"\[\]{},]*?|[A-Za-z0-9_$]))[ \t]*:(?:[ \t]+(.*)|)$/,
    );
    if (!m) return undefined;
    const key = m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2] ? doubleQuoted(m[2], no) : m[3];
    if (key === '<<') fail(no, 'merge key');
    return { key, rest: m[4] ?? '' };
  }

  function doubleQuoted(value: string, no: number): string {
    try {
      return JSON.parse(value);
    } catch {
      fail(no, 'unsupported escape in double-quoted scalar');
    }
  }

  function add(out: Mapping, key: string, value: Yaml, no: number) {
    if (Object.hasOwn(out, key)) throw new Error(`duplicate key at line ${no}: ${key}`);
    out[key] = value;
  }

  function flowMapping(rest: string, no: number): Mapping {
    const out: Mapping = Object.create(null);
    // Keep commas inside quoted scalars and nested collections in their entry.
    const tokens = /'(?:[^']|'')*'|"(?:[^"\\]|\\.)*"|[^'",{}\[\]#]+|./g;
    const stack = ['}'];
    let start = 1;
    for (const token of rest.slice(1).matchAll(tokens)) {
      const at = token.index + 1;
      const char = token[0];
      if (stack.length === 1 && (char === ',' || char === '}')) {
        let entry = rest.slice(start, at).trim().replace(/^\?\s+/, '');
        // JSON-style quoted keys may omit the space after the colon.
        entry = entry.replace(/^('(?:[^']|'')*'|"(?:[^"\\]|\\.)*")\s*:\s*/, '$1: ');
        if (entry) {
          const pair = keyLine(entry, no);
          if (!pair) fail(no, 'expected scalar key in flow mapping');
          add(out, pair.key, pair.rest ? scalar(pair.rest, no) : null, no);
        } else if (char === ',') {
          fail(no, 'empty flow mapping entry');
        }
        start = at + 1;
        if (char === '}' && /^\s*(?:#.*)?$/.test(rest.slice(start))) return out;
      }
      if (char === '{' || char === '[') stack.push(char === '{' ? '}' : ']');
      if ((char === '}' || char === ']') && stack.pop() !== char) fail(no, 'mismatched flow delimiter');
      if (char === '#' || char === '"' || char === "'") fail(no, 'unsupported flow mapping entry');
    }
    fail(no, 'unterminated flow mapping');
  }

  function scalar(rest: string, no: number): Yaml {
    let m: RegExpMatchArray | null;
    if (rest.startsWith("'")) {
      if (!(m = rest.match(/^'((?:[^']|'')*)'(?:[ \t]+#.*)?$/))) fail(no, 'bad single-quoted scalar');
      return m[1].replace(/''/g, "'");
    }
    if (rest.startsWith('"')) {
      if (!(m = rest.match(/^("(?:[^"\\]|\\.)*")(?:[ \t]+#.*)?$/))) fail(no, 'bad double-quoted scalar');
      return doubleQuoted(m[1], no);
    }
    if (rest.startsWith('{')) return flowMapping(rest, no);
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
    if (lines[pos].text.startsWith('{')) {
      const line = lines[pos++];
      return flowMapping(line.text, line.no);
    }
    return isItem(lines[pos]) ? sequence(indent) : mapping(indent);
  }

  function mapping(indent: number): Mapping {
    const out: Mapping = Object.create(null);
    while (pos < lines.length && lines[pos].indent >= indent) {
      const line = lines[pos];
      if (line.indent > indent) fail(line.no, 'unexpected indentation');
      if (isItem(line)) fail(line.no, 'sequence item inside a mapping');
      if (/^\?\s/.test(line.text)) {
        const entry = keyLine(`${line.text.slice(2).trim()}:`, line.no);
        if (!entry) fail(line.no, 'expected explicit scalar key');
        const valueLine = lines[++pos];
        const value = valueLine?.text.match(/^:(?:[ \t]+(.*)|)$/);
        if (!valueLine || valueLine.indent !== indent || !value) fail(line.no, 'expected explicit key value');
        const rest = value[1] ?? '';
        if (rest && keyLine(rest, valueLine.no)) {
          const column = indent + valueLine.text.length - rest.length;
          lines[pos] = { indent: column, text: rest, no: valueLine.no };
          add(out, entry.key, mapping(column), line.no);
        } else {
          pos++;
          add(out, entry.key, rest ? scalar(rest, valueLine.no) : nested(indent), line.no);
        }
        continue;
      }
      const entry = keyLine(line.text, line.no);
      if (!entry) fail(line.no, `not a key: value line: ${line.text}`);
      pos++;
      add(out, entry.key, entry.rest === '' ? nested(indent) : scalar(entry.rest, line.no), line.no);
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
  const root = asMapping(block(0), 'workflow');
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
