/*
 * The data model, and the code that turns anything read from storage or a
 * file into a valid thesis. A claim's state is never stored: it is always
 * worked out from the record by the rules in rules.ts.
 */

export const CLAIM_TYPES = ['DIRECT', 'MEASURED', 'STATED', 'DEBATED', 'MINE'] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

export const READING_LEVELS = ['NOT_READ', 'ABSTRACT', 'PART_READ', 'READ'] as const;
export type ReadingLevel = (typeof READING_LEVELS)[number];

export type ClaimState = 'HOLDS' | 'THIN' | 'OPEN';

export interface Thesis {
  id: string;
  /** The thesis itself, in one sentence. */
  title: string;
  createdAt: string;
}

export interface Claim {
  id: string;
  thesisId: string;
  text: string;
  /** A short name for the sky. Optional: the text is shortened if empty. */
  label: string;
  type: ClaimType;
  /** The claims this one rests on (the ones under it). */
  restsOnClaimIds: string[];
  sourceIds: string[];
}

export interface SavedPassage {
  id: string;
  /** The exact words from the source. */
  text: string;
  page: string;
}

export interface Source {
  id: string;
  title: string;
  authors: string;
  year: string;
  doi: string;
  /** How the source is cited in the draft, such as "Rivera 2021". Optional. */
  citedAs: string;
  url: string;
  note: string;
  readingLevel: ReadingLevel;
  savedPassages: SavedPassage[];
}

/**
 * A note on a point: anything the writer wants to remember about it. A note
 * never changes a state. Only proof that has been read makes a point solid.
 */
export interface Note {
  id: string;
  claimId: string;
  title: string;
  text: string;
  createdAt: string;
}

/** The kind of sky, chosen from the starter templates. It changes words only, never rules. */
export const TEMPLATES = ['thesis', 'work', 'business', 'hobby', 'topic', 'blank'] as const;
export type TemplateId = (typeof TEMPLATES)[number];

export const TEMPLATE_INFO: Record<TemplateId, { name: string; centre: string; example: string }> = {
  thesis: { name: 'Thesis', centre: 'Thesis', example: 'Short videos are changing how students study' },
  work: { name: 'Work decision', centre: 'Decision', example: 'We should launch in March' },
  business: { name: 'Business idea', centre: 'Idea', example: 'People will pay for this' },
  hobby: { name: 'Learn a hobby', centre: 'Goal', example: 'I can learn guitar in 90 days' },
  topic: { name: 'Book or topic', centre: 'Topic', example: 'The printing press changed Europe fast' },
  blank: { name: 'Start blank', centre: 'Big idea', example: 'Your own big idea, from scratch' },
};

/** Where a star sits in the sky, in sky coordinates (the thesis is at 500, 500). */
export interface StarPosition {
  x: number;
  y: number;
}

const SCHEMA_VERSION = 1;

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION;
  version: 1;
  thesis: Thesis;
  claims: Claim[];
  sources: Source[];
  /**
   * Stars the writer dragged somewhere else. Position only: it never changes
   * a state, what a claim rests on, or its sources. Claims not listed here
   * sit where the automatic layout puts them.
   */
  starPositions: Record<string, StarPosition>;
  /** Notes on points. Files from before Step 3 have none. */
  notes: Note[];
  /** Which starter sky this began as. Files from before Step 3 are theses. */
  template: TemplateId;
}

export const TYPE_INFO: Record<ClaimType, { name: string; gloss: string }> = {
  DIRECT: { name: 'Direct', gloss: 'You examined the evidence yourself.' },
  MEASURED: { name: 'Measured', gloss: 'A study reports a result and how it was obtained.' },
  STATED: { name: 'Stated', gloss: 'An author says so. A report, not a measurement.' },
  DEBATED: { name: 'Debated', gloss: 'Careful sources disagree.' },
  MINE: { name: 'Mine', gloss: 'Your own point. It rests on other points, or on proof.' },
};

export const LEVEL_INFO: Record<ReadingLevel, { name: string; button: string }> = {
  NOT_READ: { name: 'Not read', button: 'Not read' },
  ABSTRACT: { name: 'Abstract only', button: 'Abstract' },
  PART_READ: { name: 'Read the part I cite', button: 'Part read' },
  READ: { name: 'Read in full', button: 'Read' },
};

export const STATE_INFO: Record<ClaimState, { name: string; gloss: string }> = {
  HOLDS: { name: 'Holds', gloss: 'Backed by proof you have read, and nothing under it is weak.' },
  THIN: { name: 'Thin', gloss: 'Backed, but by proof not read yet (an abstract does not count), or by a weaker point.' },
  OPEN: { name: 'Open', gloss: 'Nothing behind it yet.' },
};

/** What each state means for the writer, in plain words. The card leads with these. */
export const STATE_PLAIN: Record<ClaimState, string> = {
  HOLDS: 'You can stand behind this',
  THIN: 'Needs proof',
  OPEN: 'Nothing behind this yet',
};

/** The legend's short words for each colour. */
export const STATE_SHORT: Record<ClaimState, string> = {
  HOLDS: 'Solid',
  THIN: 'Needs proof',
  OPEN: 'Guess',
};

/** Part read and read count as read. Abstract counts as not read. */
export function countsAsRead(level: ReadingLevel): boolean {
  return level === 'PART_READ' || level === 'READ';
}

export function newId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}

export function emptyProject(title = '', template: TemplateId = 'blank'): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    version: 1,
    thesis: { id: newId('t'), title, createdAt: new Date().toISOString() },
    claims: [],
    sources: [],
    starPositions: {},
    notes: [],
    template,
  };
}

export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  let cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  if (space > max * 0.6) cut = cut.slice(0, space);
  return cut.replace(/[\s,;:.]+$/, '') + '…';
}

export function claimName(claim: Claim): string {
  return claim.label.trim() || clip(claim.text, 40) || 'Untitled point';
}

/** A short name for a source: how it is cited, else first author and year, else its title. */
export function sourceName(source: Source): string {
  if (source.citedAs.trim()) return source.citedAs.trim();
  const first = source.authors.split(/\s*;\s*|\s+and\s+|\s+&\s+/)[0]?.trim() ?? '';
  const surname = first.includes(',') ? first.split(',')[0].trim() : first;
  const year = source.year.trim() || 'n.d.';
  if (surname) return `${surname} ${year}`;
  return clip(source.title, 36) || 'Unnamed proof';
}

/* ------------------------------------------------------------ validation */

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function hasNewerSchema(raw: unknown): boolean {
  return isObject(raw) && typeof raw.schemaVersion === 'number'
    && Number.isInteger(raw.schemaVersion) && raw.schemaVersion > SCHEMA_VERSION;
}

/**
 * Accepts anything parsed from storage or from a file. Returns a project in
 * which every field is present, every reference points at something that
 * exists, and no claim rests on itself, directly or through others.
 * Throws if the input is not an Asterism thesis at all.
 */
export function normalizeProject(raw: unknown): Project {
  if (hasNewerSchema(raw)) {
    throw new Error('This sky needs a newer version of Asterism to open, so your current sky is unchanged.');
  }
  if (!isObject(raw) || !isObject(raw.thesis) || !Array.isArray(raw.claims) || !Array.isArray(raw.sources)) {
    throw new Error('This file is not an Asterism thesis: it has no thesis, claims and sources.');
  }
  // Missing schemaVersion means version 0. Its fields carry straight over
  // to version 1, using the same defaults for earlier skies as before.
  const schemaVersion = raw.schemaVersion === undefined ? 0 : raw.schemaVersion;
  if (schemaVersion !== 0 && schemaVersion !== SCHEMA_VERSION) {
    throw new Error('This file has an invalid Asterism schema version.');
  }

  const t = raw.thesis;
  const thesis: Thesis = {
    id: str(t.id) || newId('t'),
    title: str(t.title),
    createdAt: str(t.createdAt) || new Date().toISOString(),
  };

  const sourceIds = new Set<string>();
  const sources: Source[] = [];
  for (const s of raw.sources) {
    if (!isObject(s)) continue;
    let id = str(s.id);
    if (!id || sourceIds.has(id)) id = newId('s');
    sourceIds.add(id);
    const level = READING_LEVELS.includes(s.readingLevel as ReadingLevel)
      ? (s.readingLevel as ReadingLevel)
      : 'NOT_READ';
    const passages: SavedPassage[] = [];
    if (Array.isArray(s.savedPassages)) {
      for (const p of s.savedPassages) {
        if (!isObject(p) || !str(p.text).trim()) continue;
        passages.push({ id: str(p.id) || newId('p'), text: str(p.text), page: str(p.page) });
      }
    }
    sources.push({
      id,
      title: str(s.title),
      authors: str(s.authors),
      year: str(s.year),
      doi: str(s.doi),
      citedAs: str(s.citedAs),
      url: str(s.url),
      note: str(s.note),
      readingLevel: level,
      savedPassages: passages,
    });
  }

  const claimIds = new Set<string>();
  const claims: Claim[] = [];
  for (const c of raw.claims) {
    if (!isObject(c)) continue;
    let id = str(c.id);
    if (!id || claimIds.has(id)) id = newId('c');
    claimIds.add(id);
    claims.push({
      id,
      thesisId: thesis.id,
      text: str(c.text),
      label: str(c.label),
      type: CLAIM_TYPES.includes(c.type as ClaimType) ? (c.type as ClaimType) : 'STATED',
      restsOnClaimIds: Array.isArray(c.restsOnClaimIds) ? c.restsOnClaimIds.map(str) : [],
      sourceIds: Array.isArray(c.sourceIds) ? c.sourceIds.map(str) : [],
    });
  }

  // Keep only references to things that exist, once each.
  for (const c of claims) {
    c.sourceIds = [...new Set(c.sourceIds)].filter((id) => sourceIds.has(id));
    c.restsOnClaimIds = [...new Set(c.restsOnClaimIds)].filter((id) => claimIds.has(id) && id !== c.id);
  }
  breakCycles(claims);

  // Positions: only for claims that exist, and only real numbers. Files from
  // Step 1 have none, and load with every star in its automatic place.
  const starPositions: Record<string, StarPosition> = {};
  if (isObject(raw.starPositions)) {
    for (const [id, p] of Object.entries(raw.starPositions)) {
      if (!claimIds.has(id) || !isObject(p)) continue;
      const x = Number(p.x);
      const y = Number(p.y);
      if (Number.isFinite(x) && Number.isFinite(y)) starPositions[id] = { x, y };
    }
  }

  // Notes: only on points that exist, and only with something written.
  const notes: Note[] = [];
  const noteIds = new Set<string>();
  if (Array.isArray(raw.notes)) {
    for (const n of raw.notes) {
      if (!isObject(n) || !claimIds.has(str(n.claimId))) continue;
      if (!str(n.title).trim() && !str(n.text).trim()) continue;
      let id = str(n.id);
      if (!id || noteIds.has(id)) id = newId('n');
      noteIds.add(id);
      notes.push({ id, claimId: str(n.claimId), title: str(n.title), text: str(n.text), createdAt: str(n.createdAt) || thesis.createdAt });
    }
  }
  const template: TemplateId = TEMPLATES.includes(raw.template as TemplateId) ? (raw.template as TemplateId) : 'thesis';

  return { schemaVersion: SCHEMA_VERSION, version: 1, thesis, claims, sources, starPositions, notes, template };
}

/** Drops any "rests on" link that would make a claim rest on itself. First come, first kept. */
function breakCycles(claims: Claim[]): void {
  const kept = new Map<string, string[]>(claims.map((c) => [c.id, []]));
  const reaches = (from: string, to: string): boolean => {
    const stack = [from];
    const seen = new Set<string>();
    while (stack.length) {
      const at = stack.pop()!;
      if (at === to) return true;
      if (seen.has(at)) continue;
      seen.add(at);
      stack.push(...(kept.get(at) ?? []));
    }
    return false;
  };
  for (const c of claims) {
    c.restsOnClaimIds = c.restsOnClaimIds.filter((child) => {
      if (reaches(child, c.id)) return false;
      kept.get(c.id)!.push(child);
      return true;
    });
  }
}

/** Every claim that rests on this one, directly or further up. Used to stop loops in the form. */
export function claimsAbove(project: Project, claimId: string): Set<string> {
  const parents = new Map<string, string[]>();
  for (const c of project.claims) {
    for (const child of c.restsOnClaimIds) {
      if (!parents.has(child)) parents.set(child, []);
      parents.get(child)!.push(c.id);
    }
  }
  const out = new Set<string>();
  const stack = [...(parents.get(claimId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    stack.push(...(parents.get(id) ?? []));
  }
  return out;
}
