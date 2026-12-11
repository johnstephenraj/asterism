/*
 * What's missing (the ledger): every point, weakest first, each with one
 * plain thing to do next. The order and the actions come from the rules.
 */
import { type Project, STATE_PLAIN, TEMPLATE_INFO, TYPE_INFO, claimName, sourceName } from '../model';
import { type Assessment, type PlainAction, countLine, nextStep, plainAction, progress, weakestFirst } from '../rules';
import { LevelTag, StateBadge } from '../ui';

export function Ledger({
  project,
  a,
  onAdd,
  onEdit,
  onDelete,
  onAction,
}: {
  project: Project;
  a: Assessment;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  /** Do the row's plain action: read a proof, add proof, add a point. */
  onAction: (action: PlainAction, rowId: string) => void;
}) {
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  const rows = weakestFirst(project, a);
  const pr = progress(a);
  const centre = TEMPLATE_INFO[project.template].centre;

  return (
    <section aria-label="What's missing" className="ledger">
      <div className="view-head">
        <div>
          <h2>What’s missing</h2>
          <p className="fine">
            Weakest first, so you always know what to do next. {pr.line}. <span data-testid="count-ledger">{countLine(a.counts)}</span>
          </p>
        </div>
        <button type="button" className="btn pri" onClick={onAdd}>
          + Add a point
        </button>
      </div>

      <div className="thesis-row">
        <span className="kicker">{centre}</span>
        <span className="thesis-row-text">{project.thesis.title || 'No big idea written yet.'}</span>
        <StateBadge state={a.thesis.state} />
      </div>

      {rows.length === 0 ? (
        <p className="empty">No points yet. Add the first point your big idea rests on.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Point</th>
              <th scope="col">State</th>
              <th scope="col">Rests on</th>
              <th scope="col">What to do</th>
              <th scope="col">
                <span className="sr">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const r = a.byId[c.id];
              const step = nextStep(project, a, c.id);
              const act = plainAction(project, a, c.id);
              return (
                <tr key={c.id} data-testid={`row-${c.id}`} data-state={r.state}>
                  <td>
                    <b className="row-name">{claimName(c)}</b>
                    {c.label.trim() && <p className="row-text">{c.text}</p>}
                    <span className={`type type-${c.type.toLowerCase()}`} title={TYPE_INFO[c.type].gloss}>
                      {c.type}
                    </span>
                  </td>
                  <td>
                    <span className={`row-plain lead-${r.state.toLowerCase()}`}>{STATE_PLAIN[r.state]}</span>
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
                    {act.kind === 'none' ? (
                      <span className="fine">Nothing to do: it holds.</span>
                    ) : (
                      <>
                        <button type="button" className="btn small act" data-testid={`action-${c.id}`} onClick={() => onAction(act, c.id)}>
                          {act.label}
                        </button>
                        <p className="fine next-detail">{step.text}</p>
                      </>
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
