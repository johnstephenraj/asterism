import { useEffect, useRef } from 'react';
import { countLine } from '../rules';
import type { SkySummary } from '../storage';

export function Skies({ skies, currentId, deletedTitle, onOpen, onDelete, onRestore, onNew, onClose }: {
  skies: SkySummary[];
  currentId: string | null;
  deletedTitle: string | null;
  onOpen: (id: string) => void;
  onDelete: (id: string, title: string) => boolean;
  onRestore: () => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    closeButton.current?.focus();
    return () => dialog.close();
  }, []);
  const close = () => {
    ref.current?.close();
    onClose();
  };

  return (
    <dialog ref={ref} className="modal replace-modal skies-modal" aria-labelledby="skies-title" onCancel={(e) => {
      e.preventDefault();
      close();
    }}>
      <div className="modal-head">
        <h2 id="skies-title">Skies</h2>
        <button ref={closeButton} type="button" className="btn small" onClick={close}>Close</button>
      </div>
      {deletedTitle !== null && (
        <p className="skies-undo" role="status">
          <span>Deleted “{deletedTitle || 'Untitled sky'}”.</span>
          <button ref={undoButton} type="button" className="btn small" onClick={() => {
            closeButton.current?.focus();
            onRestore();
          }}>Undo</button>
        </p>
      )}
      {skies.length ? (
        <ul className="skies-list">
          {skies.map(({ id, title, counts }) => (
            <li key={id} aria-current={id === currentId ? 'true' : undefined}>
              <div>
                <strong>{title || 'Untitled sky'}</strong>
                <span className="skies-count">{countLine(counts)}{id === currentId && ' · Current'}</span>
              </div>
              <div className="skies-actions">
                {id !== currentId && <button type="button" className="btn small" onClick={() => onOpen(id)} aria-label={`Open ${title || 'Untitled sky'}`}>Open</button>}
                <button type="button" className="btn small danger" onClick={() => {
                  if (onDelete(id, title)) requestAnimationFrame(() => undoButton.current?.focus());
                }} aria-label={`Delete ${title || 'Untitled sky'}`}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p>No saved skies.</p>}
      <div className="form-actions">
        <button type="button" className="btn pri" onClick={() => {
          ref.current?.close();
          onNew();
        }}>New sky</button>
      </div>
    </dialog>
  );
}
