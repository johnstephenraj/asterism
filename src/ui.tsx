import { type ReactNode, useEffect, useRef } from 'react';
import { type ClaimState, type ReadingLevel, LEVEL_INFO, STATE_INFO } from './model';

/** The small star used for a state everywhere outside the sky. */
export function StateMark({ state, size = 14 }: { state: ClaimState; size?: number }) {
  return (
    <svg className={`mark mark-${state.toLowerCase()}`} width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      {state === 'HOLDS' && <circle cx="8" cy="8" r="5" />}
      {state === 'THIN' && <circle cx="8" cy="8" r="3.6" />}
      {state === 'OPEN' && <circle cx="8" cy="8" r="4.6" strokeWidth="1.6" />}
    </svg>
  );
}

export function StateBadge({ state }: { state: ClaimState }) {
  return (
    <span className={`badge badge-${state.toLowerCase()}`} title={STATE_INFO[state].gloss}>
      <StateMark state={state} size={12} />
      {state}
    </span>
  );
}

export function LevelTag({ level }: { level: ReadingLevel }) {
  return <span className={`level level-${level.toLowerCase().replace('_', '-')}`}>{LEVEL_INFO[level].button}</span>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, textarea, select')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="btn ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
