/*
 * "Pick your sky": the first thing a new visitor sees, floating over the
 * living Sky. One tap on a card starts that sky. Shown once by itself;
 * Menu → "Start a new sky" and "What is this?" bring it back.
 */
import { useEffect, useRef, useState } from 'react';
import { TEMPLATES, TEMPLATE_INFO, type TemplateId } from '../model';

/** A tiny constellation for each card: same stars, different colours. */
const GLYPH: Record<TemplateId, ('h' | 't' | 'o')[]> = {
  thesis: ['t', 'h', 'h', 'o', 't'],
  work: ['h', 't', 'o', 'h', 't'],
  business: ['h', 't', 'o', 't', 'o'],
  hobby: ['h', 't', 'o', 'h', 't'],
  topic: ['h', 't', 't', 'o', 't'],
  blank: ['o', 'o', 'o', 'o', 'o'],
};
const SPOTS = [
  [8, 9],
  [33, 6],
  [40, 26],
  [12, 30],
  [27, 36],
];
const PREVIEW: Record<TemplateId, string> = {
  thesis: 'Points about student habits, attention and short videos.',
  work: 'Customer demand, launch cost and whether the team is ready.',
  business: 'The problem, pricing and finding the first users.',
  hobby: 'Practice time, beginner skills and songs to learn.',
  topic: 'Book costs, literacy and how ideas spread.',
  blank: 'Start with your own idea; add points as you go.',
};

function Glyph({ id }: { id: TemplateId }) {
  return (
    <svg className="tpl-glyph" viewBox="0 0 48 44" width="48" height="44" aria-hidden="true">
      {SPOTS.map(([x, y], i) => (
        <line key={`l${i}`} x1={24} y1={20} x2={x} y2={y} className="tpl-line" />
      ))}
      <path d="M24 13 25.6 18.4 31 20 25.6 21.6 24 27 22.4 21.6 17 20 22.4 18.4Z" className="tpl-core" />
      {SPOTS.map(([x, y], i) => {
        const k = GLYPH[id][i];
        return <circle key={i} cx={x} cy={y} r={k === 'h' ? 3.2 : k === 't' ? 2.5 : 2.7} className={`tpl-dot tpl-${k}`} />;
      })}
    </svg>
  );
}

export function Welcome({
  choosing: startChoosing = false,
  onPick,
  onTour,
  onSample,
  onClose,
}: {
  /** Open straight on the templates (the Sky's "New sky" pill). */
  choosing?: boolean;
  onPick: (t: TemplateId) => void;
  onTour: () => void;
  onSample: () => void;
  onClose: () => void;
}) {
  const [choosing, setChoosing] = useState(startChoosing);
  const ref = useRef<HTMLDivElement>(null);
  const wasChoosing = useRef<boolean | null>(null);

  // Focus the first choice that is actually on screen: the first of the three
  // choices, or the first template. Going Back lands on "Start my sky".
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const back = wasChoosing.current === true && !choosing;
    wasChoosing.current = choosing;
    const target = choosing
      ? root.querySelector<HTMLElement>('.tpl-card')
      : back
        ? root.querySelector<HTMLElement>('[data-choice="start"]')
        : root.querySelector<HTMLElement>('.welcome-choices button');
    target?.focus({ preventScroll: !choosing });
  }, [choosing]);

  // Escape closes; Tab stays inside the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose();
      if (e.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled])')];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = ref.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="welcome-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-h" data-testid="welcome" ref={ref}>
        <button type="button" className="welcome-close" aria-label="Close and look around" onClick={onClose}>
          ✕
        </button>
        <p className="kicker welcome-kicker">Asterism</p>
        <h2 id="welcome-h" className="welcome-h">
          What can you actually stand behind?
        </h2>
        <p className="welcome-line">Put your big idea in the middle. Add points around it. You bring the proof; Asterism checks what it is holding up.</p>
        <p className="welcome-example"><b>Example</b> “We should launch in March” → “Customers want this” → “12 customer interviews, read.” A connection means <i>this point rests on that</i>.</p>
        <p className="welcome-limit">
          <strong><span className="w-gold">Gold</span> is solid. <span className="w-blue">Blue</span> needs proof. <span className="w-coral">Hollow</span> is just a guess so far.</strong>
          <br />
          Gold means backed by proof you marked read. Asterism does not check if that proof is true or credible — you do.
        </p>
        {!choosing ? <div className="welcome-choices">
          <button type="button" className="btn pri" onClick={onTour}>Take the tour</button>
          <button type="button" className="btn pri" data-choice="start" onClick={() => setChoosing(true)}>Start my sky</button>
          <button type="button" className="btn" onClick={onSample}>See sample</button>
        </div> : <>
        <button type="button" className="linkish" onClick={() => setChoosing(false)}>← Back</button>
        <p className="welcome-line">Choose a starting point. These are examples you can change.</p>
        <ul className="tpl-grid">
          {TEMPLATES.map((t) => (
            <li key={t}>
              <button type="button" className={`tpl-card tpl-${t}`} onClick={() => onPick(t)} data-testid={`template-${t}`}>
                <Glyph id={t} />
                <span className="tpl-name">{TEMPLATE_INFO[t].name}</span>
                <span className="tpl-example">{t === 'blank' ? 'Your own big idea, from scratch' : `“${TEMPLATE_INFO[t].example}”`}</span>
                <span className="tpl-example">{PREVIEW[t]}</span>
              </button>
            </li>
          ))}
        </ul>
        </>}
        <p className="fine welcome-fine">Everything stays in this browser. No account, nothing sent anywhere.</p>
      </div>
    </div>
  );
}
