/*
 * The rules. Every claim state comes from here, from the reading record and
 * the claim graph alone. Nothing is guessed and nothing is scored by a model:
 * the same record always gives the same result.
 *
 *  OPEN   Nothing behind it yet. A MINE claim needs claims under it (or a
 *         source); any other kind needs a source.
 *  THIN   Backed, but its sources are not read (Abstract counts as not
 *         read), or it rests on a claim that is THIN or OPEN.
 *  HOLDS  Backed by a source marked Part read or Read, and nothing under it
 *         is weak.
 *
 * Weakness travels upward: a claim resting on a THIN or an OPEN claim is
 * THIN. Only the thesis itself can be OPEN while resting on claims: it is
 * OPEN when it has no claims under it or when one directly under it is OPEN.
 */
import {
  type Claim,
  type ClaimState,
  type Project,
  type ReadingLevel,
  type Source,
  LEVEL_INFO,
  claimName,
  claimsAbove,
  countsAsRead,
  sourceName,
} from './model';

export type ReasonCode =
  | 'needs-claims'
  | 'needs-source'
  | 'source-not-read'
  | 'rests-on-open'
  | 'rests-on-thin'
  | 'loop';

export interface Reason {
  code: ReasonCode;
  text: string;
  /** For source-not-read: the sources behind it that are not read. */
  sourceIds?: string[];
  /** For rests-on-*: the weak claim underneath. */
  claimId?: string;
}

export interface ClaimAssessment {
  state: ClaimState;
  /** Why it is not HOLDS. Empty when it holds. */
  reasons: Reason[];
}

export interface Assessment {
  byId: Record<string, ClaimAssessment>;
  counts: Record<ClaimState, number>;
  thesis: ClaimAssessment;
  /** Claims that no other claim rests on: they sit directly under the thesis. */
  topLevelIds: string[];
}

export function topLevelClaimIds(project: Project): string[] {
  const under = new Set(project.claims.flatMap((c) => c.restsOnClaimIds));
  return project.claims.filter((c) => !under.has(c.id)).map((c) => c.id);
}

export function assess(project: Project): Assessment {
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const byId: Record<string, ClaimAssessment> = {};
  const visiting = new Set<string>();

  function visit(claim: Claim): ClaimAssessment {
    const done = byId[claim.id];
    if (done) return done;

    visiting.add(claim.id);
    const under = claim.restsOnClaimIds.map((id) => claims.get(id)).filter((c): c is Claim => !!c);
    const backing = claim.sourceIds.map((id) => sources.get(id)).filter((s): s is Source => !!s);
    // Work out everything underneath first; a loop (only possible in data
    // that skipped normalizeProject) is reported, never followed.
    const below = under.map((child) => (visiting.has(child.id) ? null : visit(child)));
    visiting.delete(claim.id);

    const nothingBehind = claim.type === 'MINE' ? under.length === 0 && backing.length === 0 : backing.length === 0;

    let result: ClaimAssessment;
    if (nothingBehind) {
      result = {
        state: 'OPEN',
        reasons: [
          claim.type === 'MINE'
            ? { code: 'needs-claims', text: 'Your own point, with nothing under it yet.' }
            : { code: 'needs-source', text: 'No proof behind it yet.' },
        ],
      };
    } else {
      const reasons: Reason[] = [];
      if (backing.length && !backing.some((s) => countsAsRead(s.readingLevel))) {
        reasons.push({
          code: 'source-not-read',
          sourceIds: backing.map((s) => s.id),
          text:
            backing.length === 1
              ? `Its proof, ${sourceName(backing[0])}, is marked “${LEVEL_INFO[backing[0].readingLevel].name}”.`
              : `None of its ${backing.length} pieces of proof is marked part read or read.`,
        });
      }
      under.forEach((child, i) => {
        const r = below[i];
        if (!r) reasons.push({ code: 'loop', claimId: child.id, text: `Rests on itself through ${claimName(child)}.` });
        else if (r.state === 'OPEN')
          reasons.push({ code: 'rests-on-open', claimId: child.id, text: `Rests on a point with nothing behind it: ${claimName(child)}.` });
        else if (r.state === 'THIN')
          reasons.push({ code: 'rests-on-thin', claimId: child.id, text: `Rests on a point that needs proof: ${claimName(child)}.` });
      });
      result = { state: reasons.length ? 'THIN' : 'HOLDS', reasons };
    }

    byId[claim.id] = result;
    return result;
  }

  project.claims.forEach(visit);

  const counts: Record<ClaimState, number> = { HOLDS: 0, THIN: 0, OPEN: 0 };
  for (const c of project.claims) counts[byId[c.id].state]++;

  const topLevelIds = topLevelClaimIds(project);
  return { byId, counts, thesis: assessThesis(project, byId, topLevelIds), topLevelIds };
}

function assessThesis(project: Project, byId: Record<string, ClaimAssessment>, top: string[]): ClaimAssessment {
  if (!top.length) {
    return { state: 'OPEN', reasons: [{ code: 'needs-claims', text: 'No points under it yet.' }] };
  }
  const reasons: Reason[] = [];
  for (const id of top) {
    const claim = project.claims.find((c) => c.id === id)!;
    const st = byId[id].state;
    if (st === 'OPEN') reasons.push({ code: 'rests-on-open', claimId: id, text: `Rests on a point with nothing behind it: ${claimName(claim)}.` });
    if (st === 'THIN') reasons.push({ code: 'rests-on-thin', claimId: id, text: `Rests on a point that needs proof: ${claimName(claim)}.` });
  }
  const state: ClaimState = reasons.some((r) => r.code === 'rests-on-open') ? 'OPEN' : reasons.length ? 'THIN' : 'HOLDS';
  return { state, reasons };
}

/** "0 holds · 11 thin · 2 open" */
export function countLine(counts: Record<ClaimState, number>): string {
  return `${counts.HOLDS} holds · ${counts.THIN} thin · ${counts.OPEN} open`;
}

/** For each source not yet read, the claims that are thin because of it. */
export function claimsWaitingOn(project: Project, a: Assessment): Map<string, string[]> {
  const waiting = new Map<string, string[]>();
  for (const c of project.claims) {
    const reason = a.byId[c.id].reasons.find((r) => r.code === 'source-not-read');
    for (const sid of reason?.sourceIds ?? []) {
      if (!waiting.has(sid)) waiting.set(sid, []);
      waiting.get(sid)!.push(c.id);
    }
  }
  return waiting;
}

export interface NextStep {
  text: string;
  sourceId?: string;
  claimId?: string;
}

/**
 * The one step that would move a claim most, by fixed rules:
 *  - OPEN: give it what it is missing (a source, or claims under it).
 *  - THIN because its own sources are not read: read the one that the most
 *    claims wait on.
 *  - THIN only because of something under it: read the unread source that
 *    the most claims under it wait on; failing that, fill the first open
 *    claim under it.
 */
export function nextStep(project: Project, a: Assessment, claimId: string): NextStep {
  const claim = project.claims.find((c) => c.id === claimId);
  const result = a.byId[claimId];
  if (!claim || !result) return { text: '' };
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const waiting = claimsWaitingOn(project, a);
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

  if (result.state === 'HOLDS') return { text: 'Nothing needed: it holds.' };

  if (result.state === 'OPEN') {
    return claim.type === 'MINE'
      ? { text: 'Add a point it rests on, or proof behind it.', claimId }
      : { text: 'Add proof behind it.', claimId };
  }

  const own = result.reasons.find((r) => r.code === 'source-not-read');
  if (own?.sourceIds?.length) {
    const best = pickMost(own.sourceIds, (id) => waiting.get(id)?.length ?? 0);
    const n = waiting.get(best)?.length ?? 0;
    return {
      text: `Read ${sourceName(sources.get(best)!)}, at least the part you rely on. ${plural(n, 'One point waits', 'points wait')} on it.`,
      sourceId: best,
    };
  }

  return stepFromBelow(project, a, claim.restsOnClaimIds, claimId) ?? { text: 'Remove the loop in what it rests on.', claimId };
}

/**
 * The thesis card uses the same logic, with the claims directly under the
 * thesis standing in for "what it rests on".
 */
export function thesisNextStep(project: Project, a: Assessment): NextStep {
  if (!project.claims.length) return { text: 'Add the first point your big idea rests on.' };
  if (a.thesis.state === 'HOLDS') return { text: 'Nothing needed: it holds.' };
  return stepFromBelow(project, a, a.topLevelIds, null) ?? { text: 'Nothing needed: it holds.' };
}

/**
 * Something weak underneath: look through the weak claims below, nearest
 * first. Read the unread source the most of them wait on; failing that,
 * fill the first open claim.
 */
function stepFromBelow(project: Project, a: Assessment, startIds: string[], selfId: string | null): NextStep | null {
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  const waiting = claimsWaitingOn(project, a);
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

  const order: string[] = [];
  const seen = new Set<string>(selfId ? [selfId] : []);
  const queue = [...startIds];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id) || !claims.has(id)) continue;
    seen.add(id);
    if (a.byId[id].state === 'HOLDS') continue;
    order.push(id);
    queue.push(...claims.get(id)!.restsOnClaimIds);
  }

  const localCount = new Map<string, number>();
  for (const id of order) {
    const r = a.byId[id].reasons.find((x) => x.code === 'source-not-read');
    for (const sid of r?.sourceIds ?? []) localCount.set(sid, (localCount.get(sid) ?? 0) + 1);
  }
  if (localCount.size) {
    const best = pickMost([...localCount.keys()], (id) => localCount.get(id)! * 1000 + (waiting.get(id)?.length ?? 0));
    const n = localCount.get(best)!;
    return {
      text: `Under it: read ${stop(sourceName(sources.get(best)!))} ${plural(n, 'One point', 'points')} under it ${n === 1 ? 'waits' : 'wait'} on it.`,
      sourceId: best,
    };
  }

  const open = order.find((id) => a.byId[id].state === 'OPEN');
  if (open) {
    const c = claims.get(open)!;
    return c.type === 'MINE'
      ? { text: `Under it: add a point under “${claimName(c)}”.`, claimId: open }
      : { text: `Under it: add proof for “${claimName(c)}”.`, claimId: open };
  }
  return null;
}

/** Ends a sentence with one full stop, even after "n.d.". */
function stop(text: string): string {
  return text.endsWith('.') ? text : `${text}.`;
}

/** The id with the highest score; on a tie, the one that comes first. */
function pickMost(ids: string[], score: (id: string) => number): string {
  let best = ids[0];
  for (const id of ids) if (score(id) > score(best)) best = id;
  return best;
}

/* ------------------------------------------------------- what's missing */

const WEAKNESS: Record<ClaimState, number> = { OPEN: 0, THIN: 1, HOLDS: 2 };

/**
 * Every point, weakest first: nothing behind it, then needs proof, then
 * solid. Among equals, the one the most other points rest on comes first,
 * then the order they were added.
 */
export function weakestFirst(project: Project, a: Assessment): Claim[] {
  const impact = new Map(project.claims.map((c) => [c.id, claimsAbove(project, c.id).size]));
  return project.claims
    .map((c, i) => ({ c, i }))
    .sort(
      (x, y) =>
        WEAKNESS[a.byId[x.c.id].state] - WEAKNESS[a.byId[y.c.id].state] ||
        impact.get(y.c.id)! - impact.get(x.c.id)! ||
        x.i - y.i,
    )
    .map((x) => x.c);
}

export interface PlainAction {
  /** Two or three words: "Read this proof", "Add proof", "Add a point". */
  label: string;
  kind: 'read' | 'add-proof' | 'add-point' | 'fix' | 'none';
  /** For read: the proof to read. */
  sourceId?: string;
  /** For add-proof and add-point: the point to add it to. */
  claimId?: string;
}

/** The one plain thing to do next for a point, from the same rules as nextStep. */
export function plainAction(project: Project, a: Assessment, claimId: string): PlainAction {
  const state = a.byId[claimId]?.state;
  if (!state || state === 'HOLDS') return { label: 'Nothing to do', kind: 'none' };
  const step = nextStep(project, a, claimId);
    if (step.sourceId) return { label: 'Mark proof you read', kind: 'read', sourceId: step.sourceId };
  const target = step.claimId ? project.claims.find((c) => c.id === step.claimId) : undefined;
  if (!target) return { label: 'Fix what it rests on', kind: 'fix', claimId };
  // A point of your own with nothing behind it is filled with points under it.
  return target.type === 'MINE' && a.byId[target.id].state === 'OPEN'
    ? { label: 'Add a point', kind: 'add-point', claimId: target.id }
    : { label: 'Add your proof', kind: 'add-proof', claimId: target.id };
}

/* -------------------------------------------------- what if I read this? */

/** The same record with one proof set to a new reading level. */
export function withReadingLevel(project: Project, sourceId: string, level: ReadingLevel): Project {
  return { ...project, sources: project.sources.map((s) => (s.id === sourceId ? { ...s, readingLevel: level } : s)) };
}

export interface WhatIf {
  /** The record as it would be. Never saved by this function. */
  project: Project;
  a: Assessment;
  /** The points whose state would change. */
  changed: Set<string>;
}

/**
 * "What if I read this?": the record with the proof marked Read, worked out
 * by the same rules as a real mark, and the points that would change.
 */
export function whatIfRead(project: Project, sourceId: string, now: Assessment = assess(project)): WhatIf {
  const next = withReadingLevel(project, sourceId, 'READ');
  const a = assess(next);
  const changed = new Set<string>();
  for (const c of project.claims) if (a.byId[c.id].state !== now.byId[c.id].state) changed.add(c.id);
  return { project: next, a, changed };
}

/** How many points hold, out of all of them. */
export function progress(a: Assessment): { holds: number; total: number; pct: number; line: string } {
  const total = a.counts.HOLDS + a.counts.THIN + a.counts.OPEN;
  const holds = a.counts.HOLDS;
  const pct = total ? Math.round((holds / total) * 100) : 0;
  const line = total === 0 ? 'No points yet' : `${holds} of ${total} ${total === 1 ? 'point is' : 'points are'} solid`;
  return { holds, total, pct, line };
}
