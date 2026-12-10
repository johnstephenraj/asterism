import { describe, expect, it } from 'vitest';
import { checkDraft, findCitations, splitSentences } from './draftCheck';
import { SAMPLE_DRAFT, sampleProject } from './sample';

describe('citations', () => {
  it('reads author–date forms', () => {
    const c = findCitations('As shown (Kim et al., 2020; Obi, 2019) and Rivera (2021) argued (Okafor & Lindqvist, 2024).');
    expect(c.map((x) => `${x.first}|${x.year}`)).toEqual(['Kim|2020', 'Obi|2019', 'Okafor|2024', 'Rivera|2021']);
  });
  it('ignores brackets that are not citations', () => {
    expect(findCitations('Written (before 1994) and after (n = 184).')).toEqual([]);
  });
  it('does not split on n.d. or et al.', () => {
    expect(splitSentences('One (GovTech, n.d.). Two by Kim et al. 2020 here. Three.')).toHaveLength(3);
  });
});

describe('the example draft against the sample thesis', () => {
  const r = checkDraft(SAMPLE_DRAFT, sampleProject());
  const kinds = r.findings.map((f) => f.kind);

  it('flags a citation to a work not in Sources', () => {
    const f = r.findings.filter((x) => x.kind === 'not-in-record');
    expect(f).toHaveLength(1);
    expect(f[0].excerpt).toContain('Okafor');
  });
  it('flags citations to works not read', () => {
    expect(r.findings.filter((x) => x.kind === 'not-read').map((x) => x.sourceId).sort()).toEqual(['s-bloomberg', 's-govtech']);
  });
  it('flags copied wording, and accepts it in quotation marks', () => {
    expect(r.findings.filter((x) => x.kind === 'copied').map((x) => x.sourceId).sort()).toEqual(['s-govtech', 's-psypost']);
    expect(r.findings.filter((x) => x.kind === 'quoted').map((x) => x.sourceId)).toEqual(['s-bloomberg']);
  });
  it('flags a figure with no source, and not years', () => {
    const figs = r.findings.filter((x) => x.kind === 'figure');
    expect(figs).toHaveLength(1);
    expect(figs[0].excerpt).toBe('12%');
  });
  it('finds nothing else', () => {
    expect(kinds.length).toBe(7);
  });
  it('a read source is no longer flagged as not read', () => {
    const p = sampleProject();
    p.sources = p.sources.map((s) => (s.id === 's-govtech' ? { ...s, readingLevel: 'READ' } : s));
    expect(checkDraft(SAMPLE_DRAFT, p).findings.some((f) => f.kind === 'not-read' && f.sourceId === 's-govtech')).toBe(false);
  });
});
