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
  TYPE_INFO,
  claimName,
  countsAsRead,
  sourceName,
} from '../model';
import { type Assessment, countLine, nextStep, thesisNextStep } from '../rules';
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
  children,
}: {
  label: string;
  onClose: () => void;
  /** Reports the height it covers, so the Sky can keep stars out from under it. */
  onHeight: (px: number) => void;
  children: ReactNode;
}) {
  const vh = useViewportHeight();
  // Tall enough that a preview's Keep / Cancel show without dragging the card up.
  // (The preview box also scrolls itself into view inside the card.)
  const peekH = Math.min(520, Math.max(400, Math.round(vh * 0.55)));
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
}) {
  const claim = project.claims.find((c) => c.id === claimId);
  if (!claim) return null;
  const sources = new Map(project.sources.map((s) => [s.id, s]));
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  const real = a.byId[claim.id];
  const pv = preview?.a.byId[claim.id];
  const step = nextStep(project, a, claim.id);

  return (
    <article className="card" data-testid="claim-card" data-claim={claim.id}>
      <p className={`card-lead lead-${real.state.toLowerCase()}`} data-testid="card-lead">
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
      {!pv && <p className="fine card-gloss">{STATE_INFO[real.state].gloss}</p>}

      <div className="next-box" data-testid="card-next">
        <span className="kicker">Next step</span>
        <p>{step.text}</p>
      </div>

      <h3 className="kicker">Sources behind it</h3>
      {claim.sourceIds.length === 0 ? (
        <p className="fine">No source yet.{claim.type === 'MINE' ? ' Your own claims can rest on other claims instead.' : ''}</p>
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

      <h3 className="kicker">Rests on</h3>
      {claim.restsOnClaimIds.length === 0 ? (
        <p className="fine">No claims under it.</p>
      ) : (
        <ul className="rests">
          {claim.restsOnClaimIds.map((id) => (
            <li key={id}>
              <button type="button" className="linkish" onClick={() => onOpen(id)}>
                {claimName(claims.get(id)!)}
              </button>
              <StateBadge state={a.byId[id].state} />
            </li>
          ))}
        </ul>
      )}

      {real.reasons.length > 0 && (
        <>
          <h3 className="kicker">Why it is {real.state.toLowerCase()}</h3>
          <ul className="reasons">
            {real.reasons.map((r, i) => (
              <li key={i}>{r.text}</li>
            ))}
          </ul>
        </>
      )}

      <div className="card-actions">
        <button type="button" className="btn small" onClick={onEdit}>
          Edit claim
        </button>
        <button type="button" className="btn small danger" onClick={onDelete}>
          Delete claim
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
        If you read <b>{s ? sourceName(s) : 'this source'}</b>:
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
  const claims = new Map(project.claims.map((c) => [c.id, c]));
  return (
    <article className="card" data-testid="thesis-card">
      <p className={`card-lead lead-${a.thesis.state.toLowerCase()}`} data-testid="card-lead">
        {a.thesis.state === 'OPEN' && project.claims.length ? 'Something under it is still open' : STATE_PLAIN[a.thesis.state]}
      </p>
      <div className="card-state">
        <StateBadge state={a.thesis.state} />
        <span className="type-tag">THESIS</span>
        <span className="fine card-count">{countLine(a.counts)}</span>
      </div>
      <h2 className="card-title thesis-sentence">{project.thesis.title || 'No thesis sentence yet.'}</h2>
      {a.thesis.state === 'OPEN' && project.claims.length > 0 && (
        <p className="fine">The thesis is open while any claim directly under it is open.</p>
      )}
      <div className="next-box" data-testid="card-next">
        <span className="kicker">Next step</span>
        <p>{thesisNextStep(project, a).text}</p>
      </div>
      <h3 className="kicker">Directly under it</h3>
      {a.topLevelIds.length === 0 ? (
        <p className="fine">No claims yet.</p>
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
          + Add a claim
        </button>
        <button type="button" className="btn small" onClick={onEditThesis}>
          Edit thesis
        </button>
      </div>
      <p className="fine keep-note">
        Your work is kept only in this browser. Save a copy from the menu before you clear browser data.
      </p>
    </article>
  );
}

