import { describe, expect, it } from 'vitest';
import { type Claim, type Project, type Source, STATE_PLAIN, newId, normalizeProject } from './model';
import { assess, countLine, nextStep, thesisNextStep } from './rules';
import { sampleProject } from './sample';

const src = (id: string, readingLevel: Source['readingLevel'] = 'NOT_READ'): Source => ({
  id, title: id, authors: '', year: '', doi: '', citedAs: '', url: '', note: '', readingLevel, savedPassages: [],
});
const cl = (id: string, type: Claim['type'], sourceIds: string[] = [], restsOnClaimIds: string[] = []): Claim => ({
  id, thesisId: 't', text: id, label: '', type, sourceIds, restsOnClaimIds,
});
const proj = (claims: Claim[], sources: Source[]): Project => ({
  schemaVersion: 1, version: 1, thesis: { id: 't', title: 'T', createdAt: '' }, claims, sources, starPositions: {}, notes: [], template: 'thesis',
});
const setLevel = (p: Project, id: string, level: Source['readingLevel']): Project => ({
  ...p, sources: p.sources.map((s) => (s.id === id ? { ...s, readingLevel: level } : s)),
});

describe('sample thesis', () => {
  it('has 13 claims, 8 sources, all not read', () => {
    const p = sampleProject();
    expect(p.claims).toHaveLength(13);
    expect(p.sources).toHaveLength(8);
    expect(p.sources.every((s) => s.readingLevel === 'NOT_READ')).toBe(true);
  });
  it('starts at 0 holds · 11 thin · 2 open', () => {
    expect(countLine(assess(sampleProject()).counts)).toBe('0 holds · 11 thin · 2 open');
  });
  it('marking one source READ updates the claims waiting on it', () => {
    const p = setLevel(sampleProject(), 's-govtech', 'READ');
    const a = assess(p);
    expect(a.byId['c-5518'].state).toBe('HOLDS');
    expect(a.byId['c-fab'].state).toBe('THIN'); // others under it are still weak
    expect(countLine(a.counts)).toBe('1 holds · 10 thin · 2 open');
  });
  it('is deterministic', () => {
    expect(assess(sampleProject())).toEqual(assess(sampleProject()));
  });
});

describe('rules', () => {
  it('non-MINE claim with no source is OPEN; with a READ source it HOLDS', () => {
    expect(assess(proj([cl('a', 'STATED')], [])).byId.a.state).toBe('OPEN');
    expect(assess(proj([cl('a', 'STATED', ['s'])], [src('s', 'READ')])).byId.a.state).toBe('HOLDS');
  });
  it('abstract counts as not read; part read counts as read', () => {
    expect(assess(proj([cl('a', 'STATED', ['s'])], [src('s', 'ABSTRACT')])).byId.a.state).toBe('THIN');
    expect(assess(proj([cl('a', 'STATED', ['s'])], [src('s', 'PART_READ')])).byId.a.state).toBe('HOLDS');
  });
  it('MINE needs claims under it', () => {
    expect(assess(proj([cl('m', 'MINE')], [])).byId.m.state).toBe('OPEN');
    const p = proj([cl('m', 'MINE', [], ['a']), cl('a', 'STATED', ['s'])], [src('s', 'READ')]);
    expect(assess(p).byId.m.state).toBe('HOLDS');
  });
  it('weakness travels upward, and resting on OPEN gives THIN, not OPEN', () => {
    const p = proj(
      [cl('top', 'MINE', [], ['mid']), cl('mid', 'MINE', [], ['low']), cl('low', 'STATED', ['s'])],
      [src('s', 'NOT_READ')],
    );
    const a = assess(p);
    expect([a.byId.low.state, a.byId.mid.state, a.byId.top.state]).toEqual(['THIN', 'THIN', 'THIN']);
    const q = proj([cl('top', 'MINE', [], ['open']), cl('open', 'MEASURED')], []);
    expect(assess(q).byId.top.state).toBe('THIN');
    expect(assess(q).thesis.state).toBe('THIN');
  });
  it('a read source does not save a claim resting on a weak claim', () => {
    const p = proj([cl('a', 'STATED', ['s1'], ['b']), cl('b', 'STATED', ['s2'])], [src('s1', 'READ'), src('s2')]);
    expect(assess(p).byId.a.state).toBe('THIN');
  });
  it('only the thesis can be OPEN while resting on claims', () => {
    const a = assess(proj([cl('open', 'MEASURED')], []));
    expect(a.thesis.state).toBe('OPEN');
    expect(assess(proj([], [])).thesis.state).toBe('OPEN');
  });
  it('a new claim, then a READ source behind it: OPEN → THIN → HOLDS', () => {
    let p = sampleProject();
    const id = newId('c');
    p = { ...p, claims: [...p.claims, cl(id, 'STATED')] };
    expect(assess(p).byId[id].state).toBe('OPEN');
    p = { ...p, sources: [...p.sources, src('s-new')], claims: p.claims.map((c) => (c.id === id ? { ...c, sourceIds: ['s-new'] } : c)) };
    expect(assess(p).byId[id].state).toBe('THIN');
    p = setLevel(p, 's-new', 'READ');
    expect(assess(p).byId[id].state).toBe('HOLDS');
  });
  it('next step for a thin MINE claim names the unread source most claims under it wait on', () => {
    const p = sampleProject();
    expect(nextStep(p, assess(p), 'c-fab').sourceId).toBeDefined();
    expect(nextStep(p, assess(p), 'c-scale').text).toBe('Add proof behind it.');
  });
});

describe('save and open', () => {
  it('a JSON round trip gives back the same thesis', () => {
    const p = setLevel(sampleProject(), 's-the', 'PART_READ');
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back).toEqual(p);
    expect(assess(back)).toEqual(assess(p));
  });
  it('rejects a file that is not a thesis', () => {
    expect(() => normalizeProject({ hello: 1 })).toThrow();
  });
});

describe('Step 2: star positions and the thesis card', () => {
  it('a Step 1 file with no positions still opens, with every star in its usual place', () => {
    const p = sampleProject();
    const { schemaVersion: _schema, starPositions: _drop, ...step1 } = p;
    expect(normalizeProject(JSON.parse(JSON.stringify(step1))).starPositions).toEqual({});
  });
  it('positions survive save and open; positions for missing claims or bad numbers are dropped', () => {
    const p = { ...sampleProject(), starPositions: { 'c-old': { x: 120.5, y: 880 } } };
    const raw = JSON.parse(JSON.stringify(p));
    raw.starPositions['c-gone'] = { x: 1, y: 2 };
    raw.starPositions['c-fab'] = { x: 'left', y: 2 };
    expect(normalizeProject(raw).starPositions).toEqual({ 'c-old': { x: 120.5, y: 880 } });
  });
  it('moving a star never changes a state', () => {
    const p = sampleProject();
    const moved = { ...p, starPositions: { 'c-5518': { x: 0, y: 0 }, 'c-fab': { x: 999, y: 3 } } };
    expect(assess(moved)).toEqual(assess(p));
  });
  it('the thesis card uses the same next-step logic', () => {
    const p = sampleProject();
    expect(thesisNextStep(p, assess(p)).text).toMatch(/^Under it: read /);
    expect(thesisNextStep(proj([], []), assess(proj([], []))).text).toBe('Add the first point your big idea rests on.');
    const holds = proj([cl('a', 'STATED', ['s'])], [src('s', 'READ')]);
    expect(thesisNextStep(holds, assess(holds)).text).toBe('Nothing needed: it holds.');
  });
});

describe('Step 2.1: plain words', () => {
  it('each state leads with the same plain words, every time', () => {
    expect(STATE_PLAIN).toEqual({
      HOLDS: 'You can stand behind this',
      THIN: 'Needs proof',
      OPEN: 'Nothing behind this yet',
    });
    const a = assess(sampleProject());
    expect(STATE_PLAIN[a.byId['c-5518'].state]).toBe('Needs proof');
    expect(STATE_PLAIN[a.byId['c-record'].state]).toBe('Nothing behind this yet');
  });
});
