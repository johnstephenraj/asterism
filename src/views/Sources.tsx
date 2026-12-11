import { useEffect } from 'react';
import { type Project, type ReadingLevel, LEVEL_INFO, READING_LEVELS, claimName, sourceName } from '../model';
import { type Assessment, claimsWaitingOn } from '../rules';

export function Sources({
  project,
  a,
  focus,
  onLevel,
  onAdd,
  onEdit,
  onDelete,
}: {
  project: Project;
  a: Assessment;
  /** A source to scroll to, when arriving from the ledger. */
  focus: string | null;
  onLevel: (id: string, level: ReadingLevel) => void;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const waiting = claimsWaitingOn(project, a);
  const claims = new Map(project.claims.map((c) => [c.id, c]));

  useEffect(() => {
    if (focus) document.getElementById(`source-${focus}`)?.scrollIntoView({ block: 'center' });
  }, [focus]);

  return (
    <section aria-label="Proof" className="sources">
      <div className="view-head">
        <div>
          <h2>Proof</h2>
          <p className="fine">
            Everything your points rest on. Mark each one honestly: an abstract counts as not read; part read means you read
            the part you rely on.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={onAdd}>
          + Add proof
        </button>
      </div>

      {project.sources.length === 0 && <p className="empty">No proof yet.</p>}

      <ul className="source-list">
        {project.sources.map((s) => {
          const backs = project.claims.filter((c) => c.sourceIds.includes(s.id));
          const wait = waiting.get(s.id) ?? [];
          return (
            <li key={s.id} id={`source-${s.id}`} className={`source-card${focus === s.id ? ' focus' : ''}`} data-testid={`source-${s.id}`}>
              <div className="source-main">
                <p className="source-name">{sourceName(s)}</p>
                <h3 className="source-title">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer noopener">
                      {s.title || 'Untitled'}
                    </a>
                  ) : (
                    s.title || 'Untitled'
                  )}
                </h3>
                <p className="fine">
                  {[s.authors, s.year].filter(Boolean).join(' · ') || 'No authors or year recorded'}
                  {s.doi && (
                    <>
                      {' · '}DOI{' '}
                      <a href={`https://doi.org/${s.doi}`} target="_blank" rel="noreferrer noopener">
                        {s.doi}
                      </a>
                    </>
                  )}
                </p>
                {s.note && <p className="source-note">{s.note}</p>}
                {s.savedPassages.length > 0 && (
                  <ul className="passages">
                    {s.savedPassages.map((p) => (
                      <li key={p.id}>
                        “{p.text}”{p.page && <span className="fine"> p. {p.page}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="fine backs">
                  {backs.length
                    ? `Backs up: ${backs.map(claimName).join('; ')}.`
                    : 'No point rests on it yet.'}
                  {wait.length > 0 && (
                    <b className="waiting">
                      {' '}
                      {wait.length === 1 ? '1 point needs' : `${wait.length} points need`} it read
                      {wait.length <= 3 ? `: ${wait.map((id) => claimName(claims.get(id)!)).join('; ')}` : ''}.
                    </b>
                  )}
                </p>
              </div>

              <div className="source-side">
                <div className="segmented" role="group" aria-label={`Reading level for ${sourceName(s)}`}>
                  {READING_LEVELS.map((l) => (
                    <button
                      key={l}
                      type="button"
                      className={s.readingLevel === l ? 'on' : ''}
                      aria-pressed={s.readingLevel === l}
                      title={LEVEL_INFO[l].name}
                      onClick={() => onLevel(s.id, l)}
                    >
                      {LEVEL_INFO[l].button}
                    </button>
                  ))}
                </div>
                <div className="source-actions">
                  <button type="button" className="btn small" onClick={() => onEdit(s.id)}>
                    Edit
                  </button>
                  <button type="button" className="btn small danger" onClick={() => onDelete(s.id)}>
                    Delete
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
