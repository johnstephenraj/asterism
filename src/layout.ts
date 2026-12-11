/*
 * Where each star sits when the user has not moved it: a radial tree around
 * the big idea, in a 1000 × 1000 sky with the big idea at (500, 500). Shared
 * by the Sky and the Sky picture, so both put every star in the same place.
 */
import { type Project, type StarPosition } from './model';

export const CENTRE = 500;

/**
 * A radial tree: claims directly under the thesis on the first ring, the
 * claims they rest on further out. A claim that two claims rest on is placed
 * once, under the first, and linked to both.
 */
export function layout(project: Project, topLevelIds: string[]): Map<string, StarPosition> {
  const byId = new Map(project.claims.map((c) => [c.id, c]));
  const children = new Map<string, string[]>();
  const depth = new Map<string, number>();
  const queue = topLevelIds.map((id) => ({ id, d: 1 }));
  for (const id of topLevelIds) depth.set(id, 1);
  while (queue.length) {
    const { id, d } = queue.shift()!;
    const kids: string[] = [];
    for (const child of byId.get(id)?.restsOnClaimIds ?? []) {
      if (depth.has(child)) continue;
      depth.set(child, d + 1);
      kids.push(child);
      queue.push({ id: child, d: d + 1 });
    }
    children.set(id, kids);
  }

  const weight = new Map<string, number>();
  const w = (id: string): number => {
    if (!weight.has(id)) weight.set(id, Math.max(1, (children.get(id) ?? []).reduce((s, k) => s + w(k), 0)));
    return weight.get(id)!;
  };
  const ring = Math.min(210, 400 / Math.max(1, ...depth.values()));

  const placed = new Map<string, StarPosition>();
  const place = (ids: string[], from: number, to: number) => {
    const total = ids.reduce((s, id) => s + w(id), 0) || 1;
    let at = from;
    for (const id of ids) {
      const span = ((to - from) * w(id)) / total;
      const angle = at + span / 2;
      const r = depth.get(id)! * ring;
      placed.set(id, { x: CENTRE + r * Math.cos(angle), y: CENTRE + r * Math.sin(angle) });
      place(children.get(id) ?? [], at, at + span);
      at += span;
    }
  };
  place(topLevelIds, -Math.PI / 2, (3 * Math.PI) / 2);
  return placed;
}


/** Every star's place: where the user put it, else where the layout puts it. */
export function positions(project: Project, topLevelIds: string[]): Map<string, StarPosition> {
  const base = layout(project, topLevelIds);
  for (const [id, p] of Object.entries(project.starPositions)) if (base.has(id)) base.set(id, p);
  return base;
}
