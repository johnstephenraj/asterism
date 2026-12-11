/*
 * Starter skies. Each one puts an example big idea in the middle and a few
 * example points around it, in mixed states, so a new user sees gold, blue
 * and hollow stars from the first second and can change or delete any of it.
 *
 * The proof here is placeholder proof ("Your notes from 8 user interviews"),
 * never a citation to a real publication. The reading levels are set so the
 * example shows every state; they say nothing about any real document.
 */
import { type Claim, type ClaimType, type Project, type ReadingLevel, type Source, type TemplateId, emptyProject, normalizeProject } from './model';
import { sampleProject } from './sample';

interface Seed {
  title: string;
  /** id, short name, kind, text, ids of the points it rests on, ids of its proof */
  points: [string, string, ClaimType, string, string[], string[]][];
  /** id, what the proof is, how far it has been read */
  proof: [string, string, ReadingLevel][];
}

const SEEDS: Record<Exclude<TemplateId, 'blank'>, Seed> = {
  thesis: {
    title: 'Short videos are changing how students study',
    points: [
      ['th-watch', 'Students watch more short videos', 'MEASURED', 'Students watch more short videos than they did five years ago.', [], ['thp-survey']],
      ['th-short', 'Study sessions got shorter', 'DIRECT', 'In my diary study, study sessions got shorter over the term.', [], ['thp-diary']],
      ['th-teach', 'Teachers see a change', 'STATED', 'Teachers say homework habits have changed.', [], ['thp-teachers']],
      ['th-attn', 'Attention spans are shrinking', 'DEBATED', 'Attention spans are shrinking.', [], []],
      ['th-cause', 'Videos drive the change', 'MINE', 'Short videos are a cause of the change, not just a sign of it.', ['th-watch', 'th-short'], []],
    ],
    proof: [
      ['thp-survey', 'Example: a student media survey you found', 'NOT_READ'],
      ['thp-diary', 'Example: your own diary study, weeks 1 to 6', 'READ'],
      ['thp-teachers', 'Example: notes from talks with 3 teachers', 'PART_READ'],
    ],
  },
  work: {
    title: 'We should launch in March',
    points: [
      ['wk-ask', 'Customers keep asking for it', 'DIRECT', 'Customers keep asking when this will be ready.', [], ['wkp-tickets']],
      ['wk-cost', 'We can afford the launch', 'STATED', 'The launch fits inside this quarter’s budget.', [], ['wkp-budget']],
      ['wk-team', 'The team has time', 'STATED', 'The team has time in March to support a launch.', [], []],
      ['wk-rival', 'No rival launches in March', 'STATED', 'No big competitor is launching in March.', [], ['wkp-news']],
      ['wk-ready', 'Support will be ready', 'MINE', 'Support will be ready for the questions a launch brings.', ['wk-team'], []],
    ],
    proof: [
      ['wkp-tickets', 'Example: support tickets from last quarter', 'READ'],
      ['wkp-budget', 'Example: the budget sheet from finance', 'NOT_READ'],
      ['wkp-news', 'Example: a roundup of competitor news', 'PART_READ'],
    ],
  },
  business: {
    title: 'People will pay for this',
    points: [
      ['bz-problem', 'The problem is real', 'DIRECT', 'The people I talked to have this problem every week.', [], ['bzp-interviews']],
      ['bz-workaround', 'They pay for a workaround', 'STATED', 'They already pay for a clumsy workaround today.', [], ['bzp-tools']],
      ['bz-price', '$12 a month feels fair', 'MINE', 'Twelve dollars a month feels fair to them.', [], []],
      ['bz-reach', 'First 10 users are reachable', 'STATED', 'I can reach my first ten users through two online groups.', [], ['bzp-groups']],
      ['bz-build', 'It can be built in 6 weeks', 'MINE', 'A first version can be built in six weeks.', ['bz-price'], []],
    ],
    proof: [
      ['bzp-interviews', 'Example: notes from 8 user interviews', 'READ'],
      ['bzp-tools', 'Example: prices of the tools they use now', 'NOT_READ'],
      ['bzp-groups', 'Example: the list of groups to post in', 'ABSTRACT'],
    ],
  },
  hobby: {
    title: 'I can learn guitar in 90 days',
    points: [
      ['hb-time', 'I can practise 20 minutes a day', 'DIRECT', 'My calendar has room for 20 minutes of practice a day.', [], ['hbp-calendar']],
      ['hb-chords', 'Beginners learn open chords fast', 'STATED', 'Beginners learn the open chords within a few weeks.', [], ['hbp-course']],
      ['hb-songs', 'I know 3 songs I want to play', 'MINE', 'I have three songs I want to be able to play.', [], []],
      ['hb-guitar', 'My guitar is playable', 'DIRECT', 'My guitar is set up well enough to learn on.', [], ['hbp-shop']],
      ['hb-teacher', 'A teacher would speed it up', 'STATED', 'A few lessons with a teacher would speed things up.', [], ['hbp-lessons']],
    ],
    proof: [
      ['hbp-calendar', 'Example: my calendar for next month', 'READ'],
      ['hbp-course', 'Example: a beginner course outline', 'NOT_READ'],
      ['hbp-shop', 'Example: the shop’s check-up note', 'READ'],
      ['hbp-lessons', 'Example: lesson prices nearby', 'NOT_READ'],
    ],
  },
  topic: {
    title: 'The printing press changed Europe fast',
    points: [
      ['tp-cheap', 'Books got much cheaper', 'STATED', 'Printed books cost far less than copied ones.', [], ['tpp-chapter']],
      ['tp-read', 'More people learned to read', 'MEASURED', 'Literacy rose within a century of the press.', [], ['tpp-article']],
      ['tp-spread', 'Ideas spread faster', 'MINE', 'Ideas spread faster than they had before.', ['tp-cheap', 'tp-read'], []],
      ['tp-reform', 'It helped the Reformation', 'DEBATED', 'The press helped the Reformation take hold.', [], []],
      ['tp-scribes', 'Scribes lost their trade', 'STATED', 'Copying by hand stopped being a living.', [], ['tpp-podcast']],
    ],
    proof: [
      ['tpp-chapter', 'Example: chapter 3 of the history book I’m reading', 'READ'],
      ['tpp-article', 'Example: an article on literacy rates', 'NOT_READ'],
      ['tpp-podcast', 'Example: a podcast episode on scribes', 'ABSTRACT'],
    ],
  },
};

/** A fresh starter sky. Every call gives the same ids, so a fresh one can be recognised. */
export function templateProject(id: TemplateId): Project {
  if (id === 'blank') return emptyProject('', 'blank');
  const seed = SEEDS[id];
  const thesisId = `t-${id}`;
  const sources: Source[] = seed.proof.map(([sid, title, readingLevel]) => ({
    id: sid,
    title,
    authors: '',
    year: '',
    doi: '',
    citedAs: '',
    url: '',
    note: '',
    readingLevel,
    savedPassages: [],
  }));
  const claims: Claim[] = seed.points.map(([cid, label, type, text, restsOnClaimIds, sourceIds]) => ({
    id: cid,
    thesisId,
    label,
    type,
    text,
    restsOnClaimIds,
    sourceIds,
  }));
  return normalizeProject({
    version: 1,
    thesis: { id: thesisId, title: seed.title, createdAt: new Date().toISOString() },
    claims,
    sources,
    starPositions: {},
    notes: [],
    template: id,
  });
}

/** Everything that makes a sky someone's work. Ids and dates are left out on purpose for blank skies. */
function fingerprint(p: Project): string {
  return JSON.stringify([p.thesis.id, p.thesis.title, p.claims, p.sources, p.notes, p.starPositions]);
}

/**
 * True when nothing in this sky is the user's own work yet: it is the sample
 * or a starter sky exactly as it began, or an empty sky. Replacing such a sky
 * needs no warning.
 */
export function isPristine(p: Project): boolean {
  if (!p.claims.length && !p.sources.length && !p.notes.length && !p.thesis.title.trim()) return true;
  const fp = fingerprint(p);
  if (fp === fingerprint(sampleProject())) return true;
  return (Object.keys(SEEDS) as (keyof typeof SEEDS)[]).some((t) => fp === fingerprint(templateProject(t)));
}
