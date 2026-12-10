import { useMemo } from 'react';
import { type Project, STATE_INFO, TYPE_INFO, claimName, clip, sourceName } from '../model';
import { type Assessment, countLine, nextStep } from '../rules';
import { LevelTag, StateBadge } from '../ui';

interface Placed {
  id: string;
  x: number;
  y: number;
  depth: number;
}

const SIZE = 1000;
const HALF = SIZE / 2;

/**
 * A radial tree: the thesis in the centre, claims directly under it on the
 * first ring, the claims they rest on further out. A claim that two claims
 * rest on is placed once, under the first, and linked to both.
 */
function layout(project: Project, topLevelIds: string[]): Map<string, Placed> {
  const byId = new Map(project.claims.map((c) => [c.id, c]));
  const children = new Map<string, string[]>();
  const depth = new Map<string, number>();
  const queue = topLevelIds.map((id) => ({ id, d: 1 }));
  const rootKids: string[] = [];
  for (const id of topLevelIds) depth.set(id, 1), rootKids.push(id);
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
    if (weight.has(id)) return weight.get(id)!;
    const kids = children.get(id) ?? [];
    const v = Math.max(1, kids.reduce((s, k) => s + w(k), 0));
    weight.set(id, v);
    return v;
  };
  const maxDepth = Math.max(1, ...depth.values());
  const ring = Math.min(210, 400 / maxDepth);

  const placed = new Map<string, Placed>();
  const place = (ids: string[], from: number, to: number) => {
    const total = ids.reduce((s, id) => s + w(id), 0) || 1;
    let at = from;
    for (const id of ids) {
      const span = ((to - from) * w(id)) / total;
      const angle = at + span / 2;
      const d = depth.get(id)!;
      const r = d * ring;
      placed.set(id, { id, depth: d, x: HALF + r * Math.cos(angle), y: HALF + r * Math.sin(angle) });
      place(children.get(id) ?? [], at, at + span);
      at += span;
    }
  };
  place(rootKids, -Math.PI / 2, (3 * Math.PI) / 2);
  return placed;
}

/** Faint background stars, the same every time. */
const DUST = Array.from({ length: 90 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { x: r(1) * SIZE, y: r(2) * SIZE, r: 0.6 + r(3) * 1.2, o: 0.15 + r(4) * 0.35 };
});

export function Sky({
  project,
  a,
  selected,
  onSelect,
  onEditClaim,
  onAddClaim,
}: {
  project: Project;
  a: Assessment;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onEditClaim: (id: string) => void;
  onAddClaim: () => void;
}) {
  const placed = useMemo(() => layout(project, a.topLevelIds), [project, a.topLevelIds]);
  const sel = project.claims.find((c) => c.id === selected);
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const claims = new Map(project.claims.map((c) => [c.id, c]));

  return (
    <section className="sky-view" aria-label="Sky">
      <div className="sky-wrap">
        <p className="count" data-testid="count">
          {countLine(a.counts)}
        </p>
        <svg
          className="sky"
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={`The thesis and its claims as stars. ${countLine(a.counts)}.`}
          onClick={(e) => e.target === e.currentTarget && onSelect(null)}
        >
          <defs>
            <filter id="glow" x="-200%" y="-200%" width="500%" height="500%">
              <feGaussianBlur stdDeviation="5" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <radialGradient id="core">
              <stop offset="0" stopColor="#fffaf0" />
              <stop offset="1" stopColor="#f3d58a" />
            </radialGradient>
          </defs>
          {DUST.map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#cfd8ff" opacity={d.o} pointerEvents="none" />
          ))}

          {/* links: thesis → top-level claims, claim → each claim it rests on */}
          {a.topLevelIds.map((id) => {
            const p = placed.get(id);
            return p ? (
              <line key={`t-${id}`} x1={HALF} y1={HALF} x2={p.x} y2={p.y} className={`link link-${a.byId[id].state.toLowerCase()}`} />
            ) : null;
          })}
          {project.claims.flatMap((c) =>
            c.restsOnClaimIds.map((child) => {
              const p = placed.get(c.id);
              const q = placed.get(child);
              return p && q ? (
                <line key={`${c.id}-${child}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={`link link-${a.byId[child].state.toLowerCase()}`} />
              ) : null;
            }),
          )}

          {/* the thesis */}
          <g className={`thesis-star thesis-${a.thesis.state.toLowerCase()}`} onClick={() => onSelect(null)}>
            <circle cx={HALF} cy={HALF} r="34" className="halo" />
            <path
              d={`M${HALF} ${HALF - 26} L${HALF + 5} ${HALF - 5} L${HALF + 26} ${HALF} L${HALF + 5} ${HALF + 5} L${HALF} ${HALF + 26} L${HALF - 5} ${HALF + 5} L${HALF - 26} ${HALF} L${HALF - 5} ${HALF - 5}Z`}
              fill="url(#core)"
              filter="url(#glow)"
            />
            <text x={HALF} y={HALF + 52} textAnchor="middle" className="star-label thesis-label">
              THESIS · {a.thesis.state}
            </text>
          </g>

          {/* the claims */}
          {project.claims.map((c) => {
            const p = placed.get(c.id);
            if (!p) return null;
            const st = a.byId[c.id].state;
            const isSel = c.id === selected;
            const below = p.y >= HALF - 4;
            return (
              <g
                key={c.id}
                className={`star star-${st.toLowerCase()}${isSel ? ' selected' : ''}`}
                data-testid={`star-${c.id}`}
                data-state={st}
                role="button"
                tabIndex={0}
                aria-label={`${claimName(c)}: ${st}`}
                aria-pressed={isSel}
                onClick={() => onSelect(isSel ? null : c.id)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(isSel ? null : c.id))}
              >
                <circle cx={p.x} cy={p.y} r="22" className="hit" />
                {isSel && <circle cx={p.x} cy={p.y} r="17" className="sel-ring" />}
                {st === 'HOLDS' && <circle cx={p.x} cy={p.y} r="8" className="body" filter="url(#glow)" />}
                {st === 'THIN' && (
                  <>
                    <circle cx={p.x} cy={p.y} r="12" className="aura" />
                    <circle cx={p.x} cy={p.y} r="5.5" className="body" />
                  </>
                )}
                {st === 'OPEN' && <circle cx={p.x} cy={p.y} r="7.5" className="body" />}
                <text x={p.x} y={below ? p.y + 34 : p.y - 26} textAnchor="middle" className="star-label">
                  {clip(claimName(c), 30)}
                </text>
              </g>
            );
          })}
        </svg>
        <ul className="legend" aria-label="Key">
          <li><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" className="lg-holds" /></svg> Holds</li>
          <li><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.6" className="lg-thin" /></svg> Thin</li>
          <li><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.6" className="lg-open" /></svg> Open</li>
        </ul>
      </div>

      <aside className="sky-panel" aria-live="polite">
        {sel ? (
          <>
            <p className="kicker">{TYPE_INFO[sel.type].name} claim</p>
            <h2 className="panel-title">{claimName(sel)}</h2>
            <p className="claim-text">{sel.text}</p>
            <p>
              <StateBadge state={a.byId[sel.id].state} /> <span className="fine">{STATE_INFO[a.byId[sel.id].state].gloss}</span>
            </p>
            {a.byId[sel.id].reasons.length > 0 && (
              <ul className="reasons">
                {a.byId[sel.id].reasons.map((r, i) => (
                  <li key={i}>{r.text}</li>
                ))}
              </ul>
            )}
            <h3 className="kicker">Rests on</h3>
            <ul className="rests">
              {sel.sourceIds.map((id) => (
                <li key={id}>
                  {sourceName(sources.get(id)!)} <LevelTag level={sources.get(id)!.readingLevel} />
                </li>
              ))}
              {sel.restsOnClaimIds.map((id) => (
                <li key={id}>
                  <button type="button" className="linkish" onClick={() => onSelect(id)}>
                    {claimName(claims.get(id)!)}
                  </button>{' '}
                  <StateBadge state={a.byId[id].state} />
                </li>
              ))}
              {!sel.sourceIds.length && !sel.restsOnClaimIds.length && <li className="fine">Nothing yet.</li>}
            </ul>
            <h3 className="kicker">Next step</h3>
            <p className="next">{nextStep(project, a, sel.id).text}</p>
            <button type="button" className="btn" onClick={() => onEditClaim(sel.id)}>
              Edit claim
            </button>
          </>
        ) : (
          <>
            <p className="kicker">The thesis</p>
            <p className="thesis-big">{project.thesis.title || 'No thesis sentence yet.'}</p>
            <p>
              <StateBadge state={a.thesis.state} />
            </p>
            {a.thesis.reasons.some((r) => r.code === 'rests-on-open' || r.code === 'needs-claims') && (
              <p className="fine">The thesis is open while any claim directly under it is open.</p>
            )}
            <p className="fine">Select a star to see what it rests on and the one step that would move it most.</p>
            <button type="button" className="btn pri" onClick={onAddClaim}>
              + Add a claim
            </button>
          </>
        )}
      </aside>
    </section>
  );
}
