/*
 * Step 5.1: guards the flagship README and the public-repo hygiene it depends on.
 * - The Mermaid architecture diagram is structurally valid for GitHub's
 *   renderer (a strict check of the flowchart subset it uses: every edge joins
 *   declared nodes, subgraphs are balanced, labels are quoted) and shows what
 *   the spec asks for, with planned parts dashed and labelled, never solid.
 * - The README's sample counts match the fixed rules on the sample thesis.
 * - The README's tour step count matches the step count Tour.tsx shows.
 * - Every repo path the README points at exists.
 * - .gitignore keeps secrets, loop logs and build output out of the repo.
 */
import { describe, expect, it } from 'vitest';
import readme from '../README.md?raw';
import gitignore from '../.gitignore?raw';
import workflow from '../.github/workflows/ci.yml?raw';
import dockerfile from '../Dockerfile?raw';
import licence from '../LICENSE?raw';
import tourSource from './views/Tour.tsx?raw';
import type { Claim, Project, Source } from './model';
import { assess, countLine } from './rules';
import { sampleProject } from './sample';

const repoFiles = Object.keys(
  import.meta.glob([
    '../*.{md,json,ts,html}',
    '../src/**/*.{ts,tsx,css}',
    '../e2e/*.ts',
    '../scripts/*.sh',
    '../docs/*',
    '../fixtures/schema/*.json',
    '../public/fonts/*',
    '../.github/workflows/*.yml',
  ]),
).map((key) => key.replace(/^\.\.\//, '').replace(/^\.\//, 'src/')); // Vite writes globs under src/ as ./

function mermaidBlocks(md: string): string[] {
  return [...md.matchAll(/^```mermaid\r?\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
}

interface Diagram {
  nodes: Map<string, { label: string; planned: boolean }>;
  subgraphs: Map<string, string>;
  edges: { from: string; to: string; dashed: boolean; label?: string }[];
  classDefs: Map<string, string>;
}

const ID = '[A-Za-z][A-Za-z0-9_]*';
// Node shapes used: ["rect"], [("cylinder")], {{"hexagon"}}. Labels must be quoted.
const NODE = new RegExp(`^(${ID})(\\["[^"]*"\\]|\\[\\("[^"]*"\\)\\]|\\{\\{"[^"]*"\\}\\})(:::(${ID}))?$`);
const EDGE = new RegExp(`^(${ID})\\s+(-->|-\\.->)(\\|"([^"]*)"\\|)?\\s+(${ID})$`);
const SUBGRAPH = new RegExp(`^subgraph\\s+(${ID})\\["([^"]*)"\\]$`);
const CLASSDEF = new RegExp(`^classDef\\s+(${ID})\\s+(.+)$`);

/** Parses the flowchart subset the README uses. Anything else throws. */
function parseFlowchart(src: string): Diagram {
  const lines = src.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('%%'));
  if (!/^flowchart (LR|RL|TB|TD|BT)$/.test(lines[0] ?? '')) throw new Error(`bad header: ${lines[0]}`);
  const d: Diagram = { nodes: new Map(), subgraphs: new Map(), edges: [], classDefs: new Map() };
  let depth = 0;
  for (const line of lines.slice(1)) {
    let m: RegExpMatchArray | null;
    if ((m = line.match(SUBGRAPH))) {
      if (d.subgraphs.has(m[1]) || d.nodes.has(m[1])) throw new Error(`duplicate id ${m[1]}`);
      d.subgraphs.set(m[1], m[2]);
      depth++;
    } else if (line === 'end') {
      if (--depth < 0) throw new Error('unbalanced end');
    } else if ((m = line.match(NODE))) {
      if (d.nodes.has(m[1]) || d.subgraphs.has(m[1])) throw new Error(`duplicate id ${m[1]}`);
      if (m[1] === 'end') throw new Error('"end" cannot be a node id');
      const label = m[2].replace(/^[[({]+"|"[\])}]+$/g, '');
      d.nodes.set(m[1], { label, planned: m[4] === 'planned' });
      if (m[4] && m[4] !== 'planned') throw new Error(`unknown class ${m[4]}`);
    } else if ((m = line.match(EDGE))) {
      d.edges.push({ from: m[1], to: m[5], dashed: m[2] === '-.->', label: m[4] });
    } else if ((m = line.match(CLASSDEF))) {
      d.classDefs.set(m[1], m[2]);
    } else {
      throw new Error(`unsupported line: ${line}`);
    }
  }
  if (depth !== 0) throw new Error('unclosed subgraph');
  for (const e of d.edges) {
    for (const id of [e.from, e.to]) if (!d.nodes.has(id)) throw new Error(`edge to undeclared node ${id}`);
  }
  for (const n of d.nodes.values()) if (/[`]/.test(n.label)) throw new Error(`backtick in label ${n.label}`);
  return d;
}

describe('README architecture diagram', () => {
  const blocks = mermaidBlocks(readme);
  const diagram = parseFlowchart(blocks[0] ?? '');
  const find = (re: RegExp) => [...diagram.nodes].filter(([, n]) => re.test(n.label)).map(([id]) => id);
  const one = (re: RegExp) => {
    const ids = find(re);
    expect(ids, `exactly one node matching ${re}`).toHaveLength(1);
    return ids[0];
  };

  it('has exactly one Mermaid block, and it parses as a valid flowchart', () => {
    expect(blocks).toHaveLength(1);
    expect(() => parseFlowchart(blocks[0])).not.toThrow();
  });

  it('the strict parser rejects broken diagrams', () => {
    expect(() => parseFlowchart('flowchart LR\n  a["A"]\n  a --> b')).toThrow(/undeclared/);
    expect(() => parseFlowchart('flowchart LR\n  subgraph s["S"]\n  a["A"]')).toThrow(/unclosed/);
    expect(() => parseFlowchart('flowchart LR\n  a[A]')).toThrow(/unsupported/);
    expect(() => parseFlowchart('graph LR\n  a["A"]')).toThrow(/header/);
  });

  it('shows the browser app, pure core, storage adapter, localStorage, team-loop, GitHub Actions and Vercel', () => {
    const ui = one(/React UI/);
    const rules = one(/^rules\.ts/);
    const adapter = one(/^storage\.ts.*StorageAdapter/);
    const ls = one(/^localStorage$/);
    one(/team-loop/);
    one(/GitHub Actions/);
    one(/^Vercel/);
    expect([...diagram.subgraphs.values()].some((s) => /pure core/i.test(s))).toBe(true);
    const solid = (from: string, to: string) => diagram.edges.some((e) => e.from === from && e.to === to && !e.dashed);
    expect(solid(ui, rules)).toBe(true);
    expect(solid(adapter, ls)).toBe(true);
    // Only the storage adapter touches localStorage.
    expect(diagram.edges.filter((e) => e.to === ls).map((e) => e.from)).toEqual([adapter]);
  });

  it('matches the code: the core imports no storage, the adapter is the only localStorage user', () => {
    const sources = import.meta.glob(['./*.ts', './*.tsx', './views/*.tsx', '!./*.test.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const users = Object.entries(sources)
      .filter(([, text]) => /\blocalStorage\s*[.;)]|globalThis\.localStorage/.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')))
      .map(([path]) => path);
    expect(users).toEqual(['./storage.ts']);
    for (const core of ['./rules.ts', './model.ts']) {
      expect(sources[core]).not.toMatch(/from '(react|\.\/storage|\.\/store)'/);
    }
  });

  it('shows CI after the push and a manual deploy, never GitHub deploying to Vercel', () => {
    const gh = one(/^GitHub repository$/);
    const ci = one(/GitHub Actions/);
    const vercel = one(/^Vercel/);
    expect(diagram.edges.some((e) => e.from === gh && e.to === ci)).toBe(true);
    expect(diagram.edges.some((e) => e.from === gh && e.to === vercel)).toBe(false);
    expect(diagram.edges.some((e) => e.from === ci && e.to === vercel)).toBe(false);
    const deployers = diagram.edges.filter((e) => e.to === vercel).map((e) => diagram.nodes.get(e.from)!.label);
    expect(deployers).toHaveLength(1);
    expect(deployers[0]).toMatch(/manual deploy/i);
  });

  it('draws planned backend and platform parts dashed and labelled planned, not as built', () => {
    expect(diagram.classDefs.get('planned')).toMatch(/stroke-dasharray/);
    const planned = [...diagram.nodes].filter(([, n]) => n.planned).map(([id]) => id);
    expect(planned.length).toBeGreaterThanOrEqual(2);
    expect(find(/backend/i).every((id) => planned.includes(id))).toBe(true);
    expect(find(/platform/i).every((id) => planned.includes(id))).toBe(true);
    expect([...diagram.subgraphs.values()]).toContain('Planned, not built');
    for (const e of diagram.edges) {
      const touchesPlanned = planned.includes(e.from) || planned.includes(e.to);
      expect(e.dashed, `${e.from} -> ${e.to}`).toBe(touchesPlanned);
      if (touchesPlanned) expect(e.label).toBe('planned');
    }
  });
});

describe('README content', () => {
  it('states the sample counts the fixed rules give', () => {
    const line = countLine(assess(sampleProject()).counts);
    expect(line).toBe('0 holds · 11 thin · 2 open');
    expect(readme).toContain(`**${line}**`);
  });

  it('states the HOLDS and THIN rules as the code applies them', () => {
    const src = (id: string, readingLevel: Source['readingLevel']): Source => ({
      id, title: id, authors: '', year: '', doi: '', citedAs: '', url: '', note: '', readingLevel, savedPassages: [],
    });
    const cl = (id: string, type: Claim['type'], sourceIds: string[] = [], restsOn: string[] = []): Claim => ({
      id, thesisId: 't', text: id, label: '', type, sourceIds, restsOnClaimIds: restsOn,
    });
    const proj = (claims: Claim[], sources: Source[]): Project => ({
      schemaVersion: 1, version: 1, thesis: { id: 't', title: 'T', createdAt: '' }, claims, sources, starPositions: {}, notes: [], template: 'thesis',
    });
    // The case the README spells out: MINE, no source attached, resting only on claims that hold.
    const mine = proj([cl('m', 'MINE', [], ['a', 'b']), cl('a', 'STATED', ['s']), cl('b', 'MEASURED', ['r'])], [src('s', 'READ'), src('r', 'PART_READ')]);
    expect(assess(mine).byId.m.state).toBe('HOLDS');
    // ...and it stops holding as soon as one of them does not.
    expect(assess({ ...mine, sources: [src('s', 'READ'), src('r', 'ABSTRACT')] }).byId.m.state).toBe('THIN');
    // A source on the claim itself must count as read, even when everything under it holds.
    const own = proj([cl('m', 'MINE', ['u'], ['a']), cl('a', 'STATED', ['s'])], [src('u', 'NOT_READ'), src('s', 'READ')]);
    expect(assess(own).byId.m.state).toBe('THIN');
    const weak = proj([cl('a', 'STATED', ['s'], ['b']), cl('b', 'MEASURED', ['u'])], [src('s', 'READ'), src('u', 'ABSTRACT')]);
    expect(assess(weak).byId.a.state).toBe('THIN');

    const holds = readme.match(/^- \*\*HOLDS:\*\* (.+)$/m)?.[1] ?? '';
    expect(holds).toMatch(/not OPEN/);
    expect(holds).toMatch(/at least one of its sources counts as read if it has any/);
    expect(holds).toMatch(/every claim it rests on HOLDS/);
    expect(holds).toMatch(/\(MINE\) with no source attached directly HOLDS when all the claims it rests on hold/);
    const rows = readme.split(/\r?\n/);
    expect(rows).toContain(
      '| Gold | **HOLDS** | Solid | At least one attached source counts as read, and every claim it rests on holds. ' +
      'A claim of your own (MINE) can also hold with no attached sources if it rests on one or more claims that all hold. |',
    );
    expect(rows).toContain(
      '| Blue | **THIN** | Needs proof | A claim with backing stays thin when it has attached sources and none counts as read, even if every claim it rests on holds. ' +
      'It also stays thin when it rests on a THIN or OPEN claim, even if an attached source counts as read. |',
    );
    expect(rows).toContain(
      '| Coral, hollow | **OPEN** | Guess | A claim has no attached sources. For a claim of your own (MINE), it also has no claims underneath it. |',
    );
  });

  it('credits John Stephen with no placeholder or link in the author section', () => {
    expect(readme.split(/^## Author\r?$/m)[1]?.trim()).toBe('Built by John Stephen.');
  });

  it('describes the Writing check as finding citations missing from the source record', () => {
    const writing = readme.match(/^- \*\*Writing:\*\* (.+)$/m)?.[1] ?? '';
    expect(writing).toContain('citations that have no matching source in your record');
    expect(writing).not.toMatch(/claims (?:not in|missing from) (?:your|the) record/i);
  });

  it('states the Node.js version exercised in CI', () => {
    const ciVersion = workflow.match(/^\s+node-version: (\d+)$/m)?.[1];
    expect(ciVersion).toBe('26');
    const run = readme.match(/^## Run it\r?\n\r?\n(.+)$/m)?.[1];
    expect(run).toBe(`Use Node.js ${ciVersion}, the version exercised in CI. You can install it with nvm.`);
  });

  it('states the tour step count the app shows', () => {
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    const shown = Number(tourSource.match(/\{n\} of (\d+)</)?.[1]);
    const dots = tourSource.match(/\{\[([\d, ]+)\]\.map/)?.[1].split(',').length;
    expect(shown).toBe(5);
    expect(dots).toBe(shown);
    const stated = [...readme.matchAll(/\b(\w+)-step tour\b/g)].map((m) => m[1]);
    expect(stated).toEqual([words[shown]]);
  });

  it('points only at files that exist in the repo', () => {
    const linked = [...readme.matchAll(/\]\(((?!https?:)[^)#\s]+)\)/g)].map((m) => m[1]);
    const ticked = [...readme.matchAll(/`([A-Za-z0-9_./-]+\.(?:ts|tsx|md|json|yml|sh|png))`/g)].map((m) => m[1]);
    const paths = [...new Set([...linked, ...ticked])].filter((p) => !p.includes('*') && !p.startsWith('.team-loop/'));
    expect(linked).toContain('docs/asterism-sky.png');
    expect(repoFiles).toContain('src/rules.ts');
    const missing = paths.filter((p) => !repoFiles.includes(p));
    expect(missing).toEqual([]);
  });

  it('lists every build spec in the repo', () => {
    const specs = repoFiles.filter((p) => /^asterism-.*\.md$/.test(p));
    expect(specs.length).toBeGreaterThan(10);
    for (const spec of specs) expect(readme).toContain(`\`${spec}\``);
  });

  it('states the MIT licence used by the repo and keeps deploy manual', () => {
    expect(licence).toMatch(/^MIT License\r?$/m);
    expect(readme).toMatch(/^## Licence\r?\n\r?\n\*\*MIT\*\* — see LICENSE\./m);
    expect(readme).toMatch(/Vercel is not connected to GitHub/);
  });

  it('documents the Docker image tag, port, health check, and size command', () => {
    const section = readme.match(/^## Run with Docker\r?\n([\s\S]*?)^## /m)?.[1];
    const build = workflow.match(/^\s+run: (docker build --tag (\S+) \.)$/m);
    const port = dockerfile.match(/^EXPOSE ([1-9]\d+)$/m)?.[1];
    expect(section).toBeDefined();
    expect(build).not.toBeNull();
    expect(port).toBe('8080');
    expect(section).toContain(build![1]);
    expect(section).toContain(`docker run --rm --init --publish 127.0.0.1:${port}:${port} ${build![2]}`);
    expect(section).toContain(`curl -i http://127.0.0.1:${port}/healthz`);
    expect(section).toContain(`docker image inspect --format '{{.Size}}' ${build![2]}`);
  });
});

describe('.gitignore', () => {
  const entries = gitignore.split(/\r?\n/).map((l) => l.trim());
  it.each(['.env*', '.team-loop/', 'dist', 'node_modules', '.vercel', 'test-results'])('ignores %s', (entry) => {
    expect(entries).toContain(entry);
  });
});
