import { type ClaimState, type Project, TYPE_INFO, claimName, sourceName } from '../model';
import { type Assessment, countLine, nextStep } from '../rules';
import { LevelTag, StateBadge } from '../ui';

const ORDER: Record<ClaimState, number> = { OPEN: 0, THIN: 1, HOLDS: 2 };

export function Ledger({
  project,
  a,
  onAdd,
  onEdit,
  onDelete,
  onShowSource,
}: {
  project: Project;
  a: Assessment;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onShowSource: (id: string) => void;
}) {
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  // Gaps first: OPEN, then THIN, then HOLDS. Within a state, the order they were added.
  const rows = project.claims
    .map((c, i) => ({ c, i }))
    .sort((x, y) => ORDER[a.byId[x.c.id].state] - ORDER[a.byId[y.c.id].state] || x.i - y.i)
    .map((x) => x.c);

  return (
    <section aria-label="Ledger" className="ledger">
      <div className="view-head">
        <div>
          <h2>Claim ledger</h2>
          <p className="fine">
            Every claim, gaps first. <span data-testid="count-ledger">{countLine(a.counts)}</span>
          </p>
        </div>
        <button type="button" className="btn pri" onClick={onAdd}>
          + Add a claim
        </button>
      </div>

      <div className="thesis-row">
        <span className="kicker">Thesis</span>
        <span className="thesis-row-text">{project.thesis.title || 'No thesis sentence yet.'}</span>
        <StateBadge state={a.thesis.state} />
      </div>

      {rows.length === 0 ? (
        <p className="empty">No claims yet. Add the first claim your thesis rests on.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Claim</th>
              <th scope="col">Type</th>
              <th scope="col">State</th>
              <th scope="col">Rests on</th>
              <th scope="col">Next step</th>
              <th scope="col">
                <span className="sr">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const r = a.byId[c.id];
              const step = nextStep(project, a, c.id);
              return (
                <tr key={c.id} data-testid={`row-${c.id}`} data-state={r.state}>
                  <td>
                    <b className="row-name">{claimName(c)}</b>
                    {c.label.trim() && <p className="row-text">{c.text}</p>}
                  </td>
                  <td>
                    <span className={`type type-${c.type.toLowerCase()}`} title={TYPE_INFO[c.type].gloss}>
                      {TYPE_INFO[c.type].name}
                    </span>
                  </td>
                  <td>
                    <StateBadge state={r.state} />
                  </td>
                  <td>
                    <ul className="rests">
                      {c.sourceIds.map((id) => (
                        <li key={id}>
                          {sourceName(sources.get(id)!)} <LevelTag level={sources.get(id)!.readingLevel} />
                        </li>
                      ))}
                      {c.restsOnClaimIds.map((id) => (
                        <li key={id}>
                          {claimName(claims.get(id)!)} <StateBadge state={a.byId[id].state} />
                        </li>
                      ))}
                      {!c.sourceIds.length && !c.restsOnClaimIds.length && <li className="fine">Nothing yet</li>}
                    </ul>
                  </td>
                  <td className="next">
                    {step.sourceId ? (
                      <button type="button" className="linkish" onClick={() => onShowSource(step.sourceId!)}>
                        {step.text}
                      </button>
                    ) : r.state === 'OPEN' && step.claimId === c.id ? (
                      <button type="button" className="linkish" onClick={() => onEdit(c.id)}>
                        {step.text}
                      </button>
                    ) : (
                      step.text
                    )}
                  </td>
                  <td className="actions">
                    <button type="button" className="btn small" onClick={() => onEdit(c.id)}>
                      Edit
                    </button>
                    <button type="button" className="btn small danger" onClick={() => onDelete(c.id)}>
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
