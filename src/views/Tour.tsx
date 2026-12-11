/*
 * The tour: five steps on a fresh copy of the sample, and the user does
 * steps 3 and 4 for real. The user's own sky is put aside and comes back on
 * Undo, on Skip, or on a reload halfway through. The tour logic lives in
 * App; this is only the bubble.
 */
import { STATE_SHORT } from '../model';

export type TourStep = 'idea' | 'colour' | 'click' | 'read' | 'missing' | 'explore';

const N: Record<Exclude<TourStep, 'explore'>, number> = { idea: 1, colour: 2, click: 3, read: 4, missing: 5 };

export function TourBubble({
  step,
  countText,
  firstMissing,
  onNext,
  onBack,
  onSkip,
  onUndo,
  onStartOwn,
  onKeep,
}: {
  step: Exclude<TourStep, 'explore'>;
  countText: string;
  /** Step 5: the weakest point and what to do about it. */
  firstMissing: { name: string; action: string } | null;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  onUndo: () => void;
  onStartOwn: () => void;
  onKeep: () => void;
}) {
  const n = N[step];
  return (
    <div className="tour" role="dialog" aria-label="Tour" data-testid="tour" data-step={step}>
      <p className="tour-n">
        <span>{n} of 5</span>
        <span className="tour-dots" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((i) => (
            <i key={i} className={i <= n ? 'on' : ''} />
          ))}
        </span>
      </p>

      {step === 'idea' && (
        <>
          <p className="tour-text">Your big idea sits in the middle. Your points sit around it.</p>
          <p className="tour-sub">“We should launch in March” → “Customers want this” → “12 customer interviews, read.” A connection means this point rests on that. You bring the proof; Asterism checks what it holds up.</p>
        </>
      )}
      {step === 'colour' && (
        <>
          <p className="tour-text">Colour is honesty.</p>
          <ul className="tour-legend">
            {/* one line of words per colour, so a long one wraps under itself, in reading order */}
            <li>
              <i className="lg lg-holds" />
              <span><b>Gold</b> is backed by proof you marked read. Asterism does not check whether the proof is true or credible — you do.</span>
            </li>
            <li>
              <i className="lg lg-thin" />
              <span><b>Blue</b> {STATE_SHORT.THIN.toLowerCase()}: there is proof, not read yet.</span>
            </li>
            <li>
              <i className="lg lg-open" />
              <span><b>Hollow</b> is just a {STATE_SHORT.OPEN.toLowerCase()} so far.</span>
            </li>
          </ul>
        </>
      )}
      {step === 'click' && (
        <>
          <p className="tour-text">Tap the glowing blue star.</p>
          <p className="tour-sub">The one with the gold arrow over it.</p>
        </>
      )}
      {step === 'read' && (
        <>
          <p className="tour-text">Mark proof you read — watch it turn gold.</p>
          <p className="tour-sub">The glowing Read button, in the card below. You bring the proof; Asterism checks what it holds up.</p>
        </>
      )}
      {step === 'missing' && (
        <>
          <p className="tour-text">That point holds now. {countText}.</p>
          <p className="tour-sub">
            <b>What’s missing</b> lists your weakest point first, so you always know what to do next.
            {firstMissing && (
              <>
                {' '}
                First up: “{firstMissing.name}” — <b>{firstMissing.action}</b>.
              </>
            )}
          </p>
        </>
      )}

      <div className="tour-actions">
        {step === 'missing' ? (
          <>
            <button type="button" className="btn pri" onClick={onUndo}>
              Undo tour changes
            </button>
            <button type="button" className="btn" onClick={onStartOwn}>
              Start my own sky
            </button>
            <button type="button" className="btn" onClick={onKeep}>
              Keep exploring
            </button>
          </>
        ) : (
          (step === 'idea' || step === 'colour') && (
            <button type="button" className="btn pri" onClick={onNext}>
              Next
            </button>
          )
        )}
      </div>
      <div className="tour-nav">
        <button type="button" className="linkish" onClick={onBack} disabled={step === 'idea'}>
          Back
        </button>
        <button type="button" className="linkish" onClick={onSkip}>
          Skip tour
        </button>
      </div>
    </div>
  );
}
