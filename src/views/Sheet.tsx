/*
 * The card that rises from the bottom when a star is tapped, Apple Maps
 * style: it opens at a peek height, drags up for full details, and drags
 * down (or a tap on empty sky) to close. The Sky stays visible behind it.
 */
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  type Project,
  type ReadingLevel,
  LEVEL_INFO,
  READING_LEVELS,
  STATE_INFO,
  STATE_PLAIN,
  TEMPLATE_INFO,
  TYPE_INFO,
  claimName,
  countsAsRead,
  sourceName,
} from '../model';
import { type Assessment, type PlainAction, countLine, nextStep, plainAction, thesisNextStep } from '../rules';
import { StateBadge } from '../ui';

/* ----------------------------------------------------------- the sheet */

function useViewportHeight() {
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vh;
}

export function BottomSheet({
  label,
  onClose,
  onHeight,
  clearOf,
  children,
}: {
  label: string;
  onClose: () => void;
  /** Reports the height it covers, so the Sky can keep stars out from under it. */
  onHeight: (px: number) => void;
  /** An element the card's top stays below (the tour bubble on a short phone). */
  clearOf?: string;
  children: ReactNode;
}) {
  const vh = useViewportHeight();
  const [clearBottom, setClearBottom] = useState(0);
  useEffect(() => {
    const el = clearOf ? document.querySelector(clearOf) : null;
    if (!el) return setClearBottom(0);
    const measure = () => setClearBottom(Math.round(el.getBoundingClientRect().bottom));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [clearOf, vh]);
  // Tall enough that a preview's Keep / Cancel show without dragging the card up.
  // (The preview box also scrolls itself into view inside the card.)
  const roomH = clearBottom ? Math.max(240, vh - clearBottom - 8) : Infinity;
  const peekH = Math.min(roomH, 520, Math.max(400, Math.round(vh * 0.55)));
  const fullH = Math.max(peekH, vh - 72);
  const [snap, setSnap] = useState<'peek' | 'full'>('peek');
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const height = dragH ?? (snap === 'full' ? fullH : peekH);

  useEffect(() => {
    onHeight(height);
  }, [height, onHeight]);
  useEffect(() => () => onHeight(0), [onHeight]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, h: height, moved: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true;
    setDragH(Math.max(60, Math.min(fullH, d.h - dy)));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) {
      setSnap((s) => (s === 'peek' ? 'full' : 'peek'));
      return;
    }
    const h = dragH ?? height;
    setDragH(null);
    if (h < peekH * 0.6) onClose();
    else setSnap(h > (peekH + fullH) / 2 ? 'full' : 'peek');
  };

  return (
    <section
      className={`sheet${dragH !== null ? ' dragging' : ''}`}
      style={{ height }}
      role="dialog"
      aria-label={label}
      data-testid="sheet"
      data-snap={snap}
    >
      <div
        className="sheet-grab"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          drag.current = null;
          setDragH(null);
        }}
      >
        <button
          type="button"
          className="grabber"
          aria-label={snap === 'peek' ? 'Show full details' : 'Show less'}
          onClick={() => setSnap((s) => (s === 'peek' ? 'full' : 'peek'))}
        />
        <button type="button" className="sheet-close" aria-label="Close card" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="sheet-body">{children}</div>
    </section>
  );
}

/* ------------------------------------------------------- reading levels */

export function LevelButtons({
  label,
  level,
  onLevel,
  tourTarget,
}: {
  label: string;
  level: ReadingLevel;
  onLevel: (l: ReadingLevel) => void;
  tourTarget?: boolean;
}) {
  return (
    <div className="segmented levels" role="group" aria-label={label}>
      {READING_LEVELS.map((l) => (
        <button
          key={l}
          type="button"
          className={`${level === l ? 'on' : ''}${tourTarget && l === 'READ' && level !== 'READ' ? ' tour-target' : ''}`}
          aria-pressed={level === l}
          title={LEVEL_INFO[l].name}
          onClick={() => onLevel(l)}
        >
          {LEVEL_INFO[l].button}
        </button>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------- claim card */

export interface PreviewInfo {
  sourceId: string;
  /** The assessment as if that source were read. */
  a: Assessment;
}

export function ClaimCard({
  project,
  a,
  claimId,
  preview,
  tourSourceId,
  onLevel,
  onPreview,
  onKeep,
  onCancelPreview,
  onOpen,
  onEdit,
  onDelete,
  onAddProof,
  onAddNote,
  onEditNote,
  onDeleteNote,
  onNextAction,
  onRemoveLink,
}: {
  project: Project;
  a: Assessment;
  claimId: string;
  preview: PreviewInfo | null;
  tourSourceId: string | null;
  onLevel: (sourceId: string, l: ReadingLevel) => void;
  onPreview: (sourceId: string) => void;
  onKeep: () => void;
  onCancelPreview: () => void;
  onOpen: (claimId: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddProof: () => void;
  onAddNote: () => void;
  onEditNote: (noteId: string) => void;
  onDeleteNote: (noteId: string) => void;
  onNextAction: (action: PlainAction) => void;
  onRemoveLink: (claimId: string) => void;
}) {
  const cardRef = useRef<HTMLElement>(null);
  // Tour step 4: bring the one glowing Read button into view inside the card.
  useEffect(() => {
    if (!tourSourceId) return;
    const t = setTimeout(() => cardRef.current?.querySelector('.levels .tour-target')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
    return () => clearTimeout(t);
  }, [tourSourceId, claimId]);
  const claim = project.claims.find((c) => c.id === claimId);
  if (!claim) return null;
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  const real = a.byId[claim.id];
  const pv = preview?.a.byId[claim.id];
  const step = nextStep(project, a, claim.id);
  const action = plainAction(project, a, claim.id);
  const notes = project.notes.filter((n) => n.claimId === claim.id);

  // A point that needs something opens with what to do; its state follows, smaller.
  // A solid point has nothing to do, so it opens with its state as before.
  const nextFirst = action.kind !== 'none';
  const nextBox = (
    <div className={`next-box${nextFirst ? ' next-lead' : ''}`} data-testid="card-next">
      <span className="kicker">Next step</span>
      <p>{step.text}</p>
      {action.kind !== 'none' && (
        // In the tour only the Read button it points at glows.
        <button type="button" className={`btn${tourSourceId ? '' : ' pri'} next-action`} onClick={() => onNextAction(action)}>
          {action.label}
        </button>
      )}
    </div>
  );

  return (
    <article className="card" data-testid="claim-card" data-claim={claim.id} ref={cardRef}>
      {nextFirst && nextBox}
      <p className={`card-lead lead-${real.state.toLowerCase()}${nextFirst ? ' secondary' : ''}`} data-testid="card-lead">
        {STATE_PLAIN[real.state]}
      </p>
      <div className="card-state" data-testid="card-state">
        <StateBadge state={real.state} />
        <span className="type-tag" data-testid="card-type" title={TYPE_INFO[claim.type].gloss}>
          {claim.type}
        </span>
        {pv && pv.state !== real.state && (
          <>
            <span aria-hidden="true">→</span>
            <StateBadge state={pv.state} />
            <span className="fine">in the preview</span>
          </>
        )}
      </div>
      <h2 className="card-title">{claimName(claim)}</h2>
      {claim.label.trim() && <p className="card-text">{claim.text}</p>}
      {!pv && <p className="fine card-gloss">{STATE_INFO[real.state].gloss}{real.state === 'HOLDS' && ' Gold only means backed by proof you marked read. Asterism does not check whether it is true or credible — you do.'}</p>}

      {!nextFirst && nextBox}

      <h3 className="kicker">Proof behind it</h3>
      {claim.sourceIds.length === 0 ? (
        <p className="fine">No proof yet.{claim.type === 'MINE' ? ' Your own points can rest on other points instead.' : ''}</p>
      ) : (
        <ul className="card-sources">
          {claim.sourceIds.map((sid) => {
            const s = sources.get(sid)!;
            const previewing = preview?.sourceId === sid;
            return (
              <li key={sid} className={previewing ? 'previewing' : ''} data-testid={`card-source-${sid}`}>
                <div className="cs-head">
                  <b>{sourceName(s)}</b>
                  <span className="fine">{s.title}</span>
                </div>
                <LevelButtons
                  label={`Reading level for ${sourceName(s)}`}
                  level={s.readingLevel}
                  onLevel={(l) => onLevel(sid, l)}
                  tourTarget={tourSourceId === sid}
                />
                {!countsAsRead(s.readingLevel) && !previewing && (
                  <button type="button" className="btn small whatif" onClick={() => onPreview(sid)}>
                    What if I read this?
                  </button>
                )}
                {previewing && preview && (
                  <PreviewBox project={project} a={a} preview={preview} onKeep={onKeep} onCancel={onCancelPreview} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="btn small add-proof" onClick={onAddProof}>
        + Add your proof
      </button>

      <h3 className="kicker">Rests on these points</h3>
      {claim.restsOnClaimIds.length === 0 ? (
        <p className="fine">No points under it. Drag from a star’s edge handle to connect it; dragging its body only moves it.</p>
      ) : (
        <ul className="rests">
          {claim.restsOnClaimIds.map((id) => (
            <li key={id}>
              <button type="button" className="linkish" onClick={() => onOpen(id)}>
                {claimName(claims.get(id)!)}
              </button>
              <StateBadge state={a.byId[id].state} />
              <button type="button" className="linkish danger" onClick={() => onRemoveLink(id)}>Remove</button>
            </li>
          ))}
        </ul>
      )}

      {real.reasons.length > 0 && (
        <>
          <h3 className="kicker">Why</h3>
          <ul className="reasons">
            {real.reasons.map((r, i) => (
              <li key={i}>{r.text}</li>
            ))}
          </ul>
        </>
      )}

      <section className="card-notes" data-testid="card-notes" aria-label="Notes">
        <h3 className="kicker">Notes</h3>
        <p className="fine">Notes don’t make a point solid. Proof does.</p>
        {notes.length > 0 && (
          <ul className="notes">
            {notes.map((n) => (
              <li key={n.id} data-testid={`note-${n.id}`}>
                {n.title.trim() && <b className="note-title">{n.title}</b>}
                {n.text.trim() && <p className="note-text">{n.text}</p>}
                <div className="note-actions">
                  <button type="button" className="linkish" onClick={() => onEditNote(n.id)} aria-label={`Edit note ${n.title || n.text}`}>
                    Edit
                  </button>
                  <button type="button" className="linkish danger" onClick={() => onDeleteNote(n.id)} aria-label={`Delete note ${n.title || n.text}`}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="btn small" onClick={onAddNote}>
          + Add a note
        </button>
      </section>

      <div className="card-actions">
        <button type="button" className="btn small" onClick={onEdit}>
          Edit point
        </button>
        <button type="button" className="btn small danger" onClick={onDelete}>
          Delete point
        </button>
      </div>
    </article>
  );
}

function PreviewBox({
  project,
  a,
  preview,
  onKeep,
  onCancel,
}: {
  project: Project;
  a: Assessment;
  preview: PreviewInfo;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const s = project.sources.find((x) => x.id === preview.sourceId);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [preview.sourceId]);
  return (
    <div className="preview-box" role="status" data-testid="preview-box" ref={ref}>
      <p className="preview-flag">Preview — not saved yet</p>
      <p>
        If you read <b>{s ? sourceName(s) : 'this proof'}</b>:
      </p>
      <p className="preview-counts">
        <span>{countLine(a.counts)}</span> <span aria-hidden="true">→</span> <b>{countLine(preview.a.counts)}</b>
      </p>
      <div className="preview-actions">
        <button type="button" className="btn pri" onClick={onKeep}>
          Keep it — mark as Read
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel preview
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- thesis card */

export function ThesisCard({
  project,
  a,
  onOpen,
  onAddClaim,
  onEditThesis,
}: {
  project: Project;
  a: Assessment;
  onOpen: (claimId: string) => void;
  onAddClaim: () => void;
  onEditThesis: () => void;
}) {
  const centre = TEMPLATE_INFO[project.template].centre;
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  return (
    <article className="card" data-testid="thesis-card">
      <p className={`card-lead lead-${a.thesis.state.toLowerCase()}`} data-testid="card-lead">
        {a.thesis.state === 'OPEN' && project.claims.length ? 'Something under it is still a guess' : STATE_PLAIN[a.thesis.state]}
      </p>
      <div className="card-state">
        <StateBadge state={a.thesis.state} />
        <span className="type-tag">{centre.toUpperCase()}</span>
        <span className="fine card-count">{countLine(a.counts)}</span>
      </div>
      <h2 className="card-title thesis-sentence">{project.thesis.title || 'No big idea written yet.'}</h2>
      {a.thesis.state === 'OPEN' && project.claims.length > 0 && (
        <p className="fine">Your big idea stays hollow while any point directly under it has nothing behind it.</p>
      )}
      <div className="next-box" data-testid="card-next">
        <span className="kicker">Next step</span>
        <p>{thesisNextStep(project, a).text}</p>
      </div>
      <h3 className="kicker">Points directly under it</h3>
      {a.topLevelIds.length === 0 ? (
        <p className="fine">No points yet. Tap empty sky, or the + button, to add one.</p>
      ) : (
        <ul className="rests">
          {a.topLevelIds.map((id) => (
            <li key={id}>
              <button type="button" className="linkish" onClick={() => onOpen(id)}>
                {claimName(claims.get(id)!)}
              </button>
              <StateBadge state={a.byId[id].state} />
            </li>
          ))}
        </ul>
      )}
      <div className="card-actions">
        <button type="button" className="btn small pri" onClick={onAddClaim}>
          + Add a point
        </button>
        <button type="button" className="btn small" onClick={onEditThesis}>
          Edit big idea
        </button>
      </div>
      <p className="fine keep-note">
        Your work is kept only in this browser. Save a copy from the menu before you clear browser data.
      </p>
    </article>
  );
}

