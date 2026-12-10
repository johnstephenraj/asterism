/*
 * The guided first try: three steps on the sample thesis, and the user does
 * step 3 for real. The tour logic lives in App; this is only the bubble.
 */
export type TourStep = 'thesis' | 'click' | 'read' | 'done';

const STEPS: Record<Exclude<TourStep, 'done'>, { n: number; text: string }> = {
  thesis: { n: 1, text: 'This is your thesis. It’s OPEN because claims under it are open.' },
  click: { n: 2, text: 'Tap the glowing blue star.' },
  read: { n: 3, text: 'Try marking its source as Read — watch it turn gold.' },
};

export function TourBubble({
  step,
  countText,
  ownThesisAside,
  onNext,
  onSkip,
  onUndo,
  onKeep,
}: {
  step: TourStep;
  countText: string;
  /** The user's own thesis was put aside for the tour. */
  ownThesisAside: boolean;
  onNext: () => void;
  onSkip: () => void;
  onUndo: () => void;
  onKeep: () => void;
}) {
  if (step === 'done') {
    return (
      <div className="tour" role="dialog" aria-label="Tour" data-testid="tour" data-step="done">
        <p className="tour-n">Done</p>
        <p className="tour-text">It turned gold: that claim holds now. {countText}.</p>
        <p className="tour-sub">
          {ownThesisAside
            ? 'Undo the tour to get your own thesis back.'
            : 'Undo to put the sample back as it was, or keep exploring.'}
        </p>
        <div className="tour-actions">
          <button type="button" className="btn pri" onClick={onUndo}>
            Undo tour changes
          </button>
          {!ownThesisAside && (
            <button type="button" className="btn" onClick={onKeep}>
              Keep exploring
            </button>
          )}
        </div>
      </div>
    );
  }
  const s = STEPS[step];
  return (
    <div className="tour" role="dialog" aria-label="Tour" data-testid="tour" data-step={step}>
      <p className="tour-n">{s.n} of 3</p>
      <p className="tour-text">{s.text}</p>
      {step === 'click' && (
        <p className="tour-sub">It has a gold arrow over it. Blue means THIN: it is backed, but by something not read yet.</p>
      )}
      {ownThesisAside && step === 'thesis' && (
        <p className="tour-sub">The tour uses the sample thesis. Yours comes back when it ends.</p>
      )}
      <div className="tour-actions">
        {step === 'thesis' && (
          <button type="button" className="btn pri" onClick={onNext}>
            Next
          </button>
        )}
        <button type="button" className="btn ghost" onClick={onSkip}>
          Skip tour
        </button>
      </div>
    </div>
  );
}
