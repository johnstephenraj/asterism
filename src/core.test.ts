/*
 * Step 4.2: the core engine (rules.ts, on top of model.ts) runs in plain
 * Node, with no React, no DOM and no storage. Same inputs, same outputs.
 */
import { expect, it } from 'vitest';
import { type Project, emptyProject } from './model';
import { assess, countLine, plainAction, weakestFirst, whatIfRead, withReadingLevel } from './rules';
import { sampleProject } from './sample';

const coreSources = import.meta.glob(['./rules.ts', './model.ts', './sample.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

it('runs here with no DOM and with storage access denied', () => {
  expect(typeof window).toBe('undefined');
  expect(typeof document).toBe('undefined');
  // Node 25+ may expose Web Storage globals, so deny them explicitly: any
  // touch of localStorage / sessionStorage during the run fails the test.
  const names = ['localStorage', 'sessionStorage'] as const;
  const saved = names.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)] as const);
  const touched: string[] = [];
  for (const n of names) {
    Object.defineProperty(globalThis, n, {
      configurable: true,
      get() {
        touched.push(n);
        throw new Error(`core touched ${n}`);
      },
    });
  }
  try {
    const p = sampleProject();
    const a = assess(p);
    expect(countLine(a.counts)).toBe('0 holds · 11 thin · 2 open');
    whatIfRead(p, p.sources[0].id, a);
    weakestFirst(p, a);
    for (const c of p.claims) plainAction(p, a, c.id);
    expect(touched).toEqual([]);
  } finally {
    for (const [n, d] of saved) {
      if (d) Object.defineProperty(globalThis, n, d);
      else delete (globalThis as Record<string, unknown>)[n];
    }
  }
});

it('imports nothing from React, the DOM or storage', () => {
  expect(Object.keys(coreSources).sort()).toEqual(['./model.ts', './rules.ts', './sample.ts']);
  for (const [file, text] of Object.entries(coreSources)) {
    const imports = [...text.matchAll(/^import[^;]*from\s+'([^']+)'/gm)].map((m) => m[1]);
    expect(imports.every((m) => m === './model'), `${file} imports ${imports.join(', ')}`).toBe(true);
    expect(text, file).not.toMatch(/localStorage|sessionStorage|document\.|window\.|navigator\./);
  }
});

it('keeps the sample at 0 holds, 11 thin, 2 open, the same every time', () => {
  const first = assess(sampleProject());
  expect(first.counts).toEqual({ HOLDS: 0, THIN: 11, OPEN: 2 });
  expect(assess(sampleProject())).toEqual(first);
});

function chain(level: 'NOT_READ' | 'READ'): Project {
  // top rests on middle; middle is backed by an unread or read proof.
  const p = emptyProject('Chain');
  return {
    ...p,
    sources: [
      { ...source('s-top'), readingLevel: 'READ' },
      { ...source('s-mid'), readingLevel: level },
    ],
    claims: [
      claim(p, 'top', ['mid'], ['s-top']),
      claim(p, 'mid', [], ['s-mid']),
    ],
  };
}
function source(id: string) {
  return { id, title: id, authors: '', year: '', doi: '', citedAs: '', url: '', note: '', readingLevel: 'NOT_READ' as const, savedPassages: [] };
}
function claim(p: Project, id: string, restsOnClaimIds: string[], sourceIds: string[]) {
  return { id, thesisId: p.thesis.id, text: id, label: id, type: 'DIRECT' as const, restsOnClaimIds, sourceIds };
}

it('carries weakness upward: a read point resting on a thin one is thin', () => {
  const a = assess(chain('NOT_READ'));
  expect(a.byId.mid.state).toBe('THIN');
  expect(a.byId.top.state).toBe('THIN');
  expect(a.byId.top.reasons).toEqual([expect.objectContaining({ code: 'rests-on-thin', claimId: 'mid' })]);
  expect(a.thesis.state).toBe('THIN');

  const fixed = assess(chain('READ'));
  expect(fixed.byId.mid.state).toBe('HOLDS');
  expect(fixed.byId.top.state).toBe('HOLDS');
  expect(fixed.thesis.state).toBe('HOLDS');
});

it('previews "what if I read this?" exactly as really marking it read, without changing the record', () => {
  const p = sampleProject();
  const before = JSON.stringify(p);
  const now = assess(p);
  let anyChange = false;
  for (const s of p.sources) {
    const preview = whatIfRead(p, s.id, now);
    const marked = withReadingLevel(p, s.id, 'READ');
    expect(preview.project).toEqual(marked);
    expect(preview.a).toEqual(assess(marked));
    const changed = p.claims.filter((c) => assess(marked).byId[c.id].state !== now.byId[c.id].state).map((c) => c.id);
    expect([...preview.changed].sort()).toEqual(changed.sort());
    expect(whatIfRead(p, s.id)).toEqual(preview);
    anyChange ||= changed.length > 0;
  }
  expect(anyChange).toBe(true);
  expect(JSON.stringify(p)).toBe(before);
});

it('orders weakest first and picks plain next steps from the record alone', () => {
  const p = sampleProject();
  const a = assess(p);
  const order = weakestFirst(p, a).map((c) => a.byId[c.id].state);
  expect(order.slice(0, 2)).toEqual(['OPEN', 'OPEN']);
  expect(order.slice(2).every((s) => s === 'THIN')).toBe(true);
  expect(weakestFirst(p, a)).toEqual(weakestFirst(sampleProject(), assess(sampleProject())));
  for (const c of p.claims) expect(plainAction(p, a, c.id).kind).not.toBe('none');
});
