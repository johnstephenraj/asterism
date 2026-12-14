/*
 * Step 3: starter skies, notes, plain actions, progress, and the two text
 * exports. The rules themselves are unchanged and tested in rules.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { agentSummary, toMarkdown } from './exportText';
import { TEMPLATES, TEMPLATE_INFO, normalizeProject } from './model';
import { assess, plainAction, progress, weakestFirst } from './rules';
import { sampleProject } from './sample';
import { isPristine, templateProject } from './templates';

describe('starter skies', () => {
  it('each template starts a sky with its big idea and 4 to 6 points in mixed states', () => {
    for (const t of TEMPLATES) {
      const p = templateProject(t);
      expect(p.template).toBe(t);
      if (t === 'blank') {
        expect(p.claims).toHaveLength(0);
        expect(p.thesis.title).toBe('');
        continue;
      }
      expect(p.thesis.title).toBe(TEMPLATE_INFO[t].example);
      expect(p.claims.length).toBeGreaterThanOrEqual(4);
      expect(p.claims.length).toBeLessThanOrEqual(6);
      const c = assess(p).counts;
      expect(c.HOLDS, t).toBeGreaterThan(0);
      expect(c.THIN, t).toBeGreaterThan(0);
      expect(c.OPEN, t).toBeGreaterThan(0);
    }
  });

  it('the examples the spec names are there', () => {
    expect(templateProject('work').thesis.title).toBe('We should launch in March');
    expect(templateProject('hobby').thesis.title).toBe('I can learn guitar in 90 days');
    expect(templateProject('business').thesis.title).toBe('People will pay for this');
  });

  it('no template cites a real publication: every piece of proof is marked as an example', () => {
    for (const t of TEMPLATES) for (const s of templateProject(t).sources) expect(s.title).toMatch(/^Example: /);
  });

  it('a fresh sky, the sample, or an empty sky can be replaced without asking; edited ones cannot', () => {
    expect(isPristine(sampleProject())).toBe(true);
    for (const t of TEMPLATES) expect(isPristine(templateProject(t)), t).toBe(true);
    const edited = templateProject('work');
    edited.sources[1].readingLevel = 'READ';
    expect(isPristine(edited)).toBe(false);
    const moved = sampleProject();
    moved.starPositions['c-old'] = { x: 1, y: 2 };
    expect(isPristine(moved)).toBe(false);
    const namedBlank = templateProject('blank');
    namedBlank.thesis.title = 'My own big idea';
    expect(isPristine(namedBlank)).toBe(false);
  });

  it('the sample is still 0 holds · 11 thin · 2 open', () => {
    expect(assess(sampleProject()).counts).toEqual({ HOLDS: 0, THIN: 11, OPEN: 2 });
  });
});

describe('notes', () => {
  const withNotes = () => ({
    ...sampleProject(),
    notes: [
      { id: 'n-1', claimId: 'c-5518', title: 'Find the study', text: 'The news piece names it.', createdAt: '2026-12-11' },
      { id: 'n-2', claimId: 'c-gone', title: 'Orphan', text: 'Its point no longer exists.', createdAt: '' },
      { id: 'n-3', claimId: 'c-323', title: '', text: '   ', createdAt: '' },
    ],
  });

  it('are kept on points that exist, with something written; others are dropped', () => {
    const p = normalizeProject(JSON.parse(JSON.stringify(withNotes())));
    expect(p.notes.map((n) => n.id)).toEqual(['n-1']);
  });

  it('never change a state', () => {
    const p = normalizeProject(JSON.parse(JSON.stringify(withNotes())));
    expect(assess(p).byId).toEqual(assess(sampleProject()).byId);
  });

  it('a Step 1 or Step 2 file, with no notes or template, still opens as a thesis', () => {
    const old = JSON.parse(JSON.stringify(sampleProject()));
    delete old.schemaVersion;
    delete old.notes;
    delete old.template;
    delete old.starPositions;
    const p = normalizeProject(old);
    expect(p.notes).toEqual([]);
    expect(p.template).toBe('thesis');
    expect(assess(p).counts).toEqual({ HOLDS: 0, THIN: 11, OPEN: 2 });
  });

  it('the template choice survives a save and open', () => {
    const p = normalizeProject(JSON.parse(JSON.stringify(templateProject('hobby'))));
    expect(p.template).toBe('hobby');
  });
});

describe('what is missing', () => {
  it('lists the weakest first, and among equals the one more points rest on', () => {
    const p = sampleProject();
    const order = weakestFirst(p, assess(p));
    expect(order.slice(0, 2).map((c) => c.id)).toEqual(['c-scale', 'c-record']); // c-scale has a point resting on it
    const states = order.map((c) => assess(p).byId[c.id].state);
    expect(states).toEqual(['OPEN', 'OPEN', ...Array(11).fill('THIN')]);
  });

  it('gives each point one plain action', () => {
    const p = sampleProject();
    const a = assess(p);
    expect(plainAction(p, a, 'c-5518')).toMatchObject({ label: 'Mark proof you read', kind: 'read', sourceId: 's-govtech' });
    expect(plainAction(p, a, 'c-scale')).toMatchObject({ label: 'Add your proof', kind: 'add-proof', claimId: 'c-scale' });
    const w = templateProject('business');
    expect(plainAction(w, assess(w), 'bz-price')).toMatchObject({ label: 'Add a point', kind: 'add-point' });
    expect(plainAction(w, assess(w), 'bz-build')).toMatchObject({ label: 'Add a point', claimId: 'bz-price' }); // fix what it rests on
    expect(plainAction(w, assess(w), 'bz-problem').kind).toBe('none');
  });

  it('progress says how many points are solid', () => {
    expect(progress(assess(sampleProject()))).toMatchObject({ holds: 0, total: 13, pct: 0, line: '0 of 13 points are solid' });
    const w = templateProject('work');
    expect(progress(assess(w))).toMatchObject({ holds: 2, total: 5, pct: 40, line: '2 of 5 points are solid' });
    expect(progress(assess(templateProject('blank'))).line).toBe('No points yet');
  });
});

describe('take it with you', () => {
  const p = { ...sampleProject(), notes: [{ id: 'n-1', claimId: 'c-5518', title: 'Find the study', text: 'The news piece names it.', createdAt: '' }] };
  const a = assess(p);

  it('Markdown: a readable file with [[wikilinks]], states, proof with reading level, and notes', () => {
    const md = toMarkdown(p, a);
    expect(md.startsWith(`# ${p.thesis.title}`)).toBe(true);
    expect(md).toContain('0 of 13 points are solid · 0 holds · 11 thin · 2 open');
    expect(md).toContain('### Chatbots invent references');
    expect(md).toContain('- Rests on: [[55% and 18% fabricated]], [[32.3% of 300 in psychology]], [[Rates differ by model]], [[146,932 in one year]]');
    expect(md).toContain('- Supports: [[Chatbots invent references]]');
    expect(md).toContain('- State: Needs proof (THIN)');
    expect(md).toContain('GovTech n.d.: AI-hallucinated citations are changing academic research (Not read)');
    expect(md).toContain('**Find the study**: The news piece names it.');
    // weakest first
    expect(md.indexOf('### 146,932 in one year')).toBeLessThan(md.indexOf('### 55% and 18% fabricated'));
  });

  it('Markdown links never break Obsidian: no [ ] # ^ | inside a link', () => {
    const q = sampleProject();
    q.claims[0].label = 'A [weird] #name | here';
    q.claims[1].label = 'A [weird] #name | here';
    const md = toMarkdown(q);
    const links = [...md.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1]);
    for (const l of links) expect(l).not.toMatch(/[[\]#^|]/);
    expect(links).toContain('A weird name here');
    expect(links).toContain('A weird name here (2)'); // two points, two distinct links
  });

  it('the AI summary is plain text, weakest point first, and says it was made by fixed rules', () => {
    const s = agentSummary(p, a);
    expect(s).toContain('No AI wrote or judged any of this.');
    expect(s).toContain('OVERALL: OPEN');
    const first = s.split('\n').find((l) => /^1\. /.test(l))!;
    expect(first).toBe('1. [OPEN] 146,932 in one year');
    expect(s).toContain('Do next: Add your proof.');
    expect(s).toContain('Note: Find the study - The news piece names it.');
    expect(s).toContain('Please treat THIN and OPEN points as unproven.');
  });
});
