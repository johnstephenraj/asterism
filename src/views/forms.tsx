import { type FormEvent, useMemo, useState } from 'react';
import {
  type Claim,
  type Note,
  type Project,
  type ReadingLevel,
  type Source,
  CLAIM_TYPES,
  LEVEL_INFO,
  READING_LEVELS,
  TYPE_INFO,
  claimName,
  claimsAbove,
  newId,
  sourceName,
} from '../model';
import { assess } from '../rules';
import { LevelTag, Modal, StateBadge } from '../ui';

/* ------------------------------------------------------------------ claim */

export function ClaimForm({
  project,
  claim,
  onSave,
  onClose,
}: {
  project: Project;
  /** Undefined to add a new claim. */
  claim?: Claim;
  onSave: (c: Claim) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Claim>(
    () =>
      claim ?? {
        id: newId('c'),
        thesisId: project.thesis.id,
        text: '',
        label: '',
        type: 'STATED',
        restsOnClaimIds: [],
        sourceIds: [],
      },
  );
  const set = (patch: Partial<Claim>) => setDraft((d) => ({ ...d, ...patch }));
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  // A claim cannot rest on itself or on anything that rests on it.
  const above = useMemo(() => (claim ? claimsAbove(project, claim.id) : new Set<string>()), [project, claim]);
  const others = project.claims.filter((c) => c.id !== draft.id && !above.has(c.id));

  // The state this claim would have, by the same rules, before saving.
  const preview = useMemo(() => {
    const claims = claim ? project.claims.map((c) => (c.id === draft.id ? draft : c)) : [...project.claims, draft];
    return assess({ ...project, claims }).byId[draft.id];
  }, [project, claim, draft]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.text.trim()) return;
    onSave({ ...draft, text: draft.text.trim(), label: draft.label.trim() });
  };

  return (
    <Modal title={claim ? 'Edit point' : 'Add a point'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          <span>Point</span>
          <textarea
            required
            rows={3}
            value={draft.text}
            onChange={(e) => set({ text: e.target.value })}
            placeholder="One sentence a reader could check."
          />
        </label>
        <label>
          <span>Short name for the sky <i>(optional)</i></span>
          <input value={draft.label} onChange={(e) => set({ label: e.target.value })} maxLength={48} />
        </label>
        <fieldset>
          <legend>Kind of point</legend>
          <div className="choices">
            {CLAIM_TYPES.map((t) => (
              <label key={t} className="choice">
                <input type="radio" name="type" checked={draft.type === t} onChange={() => set({ type: t })} />
                <b>{TYPE_INFO[t].name}</b>
                <small>{TYPE_INFO[t].gloss}</small>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Proof behind it</legend>
          {project.sources.length === 0 && <p className="fine">No proof yet. Add it in Proof.</p>}
          <div className="checklist">
            {project.sources.map((s) => (
              <label key={s.id}>
                <input
                  type="checkbox"
                  checked={draft.sourceIds.includes(s.id)}
                  onChange={() => set({ sourceIds: toggle(draft.sourceIds, s.id) })}
                />
                <span>{sourceName(s)}</span>
                <LevelTag level={s.readingLevel} />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Points it rests on</legend>
          {others.length === 0 && <p className="fine">No other points it could rest on.</p>}
          <div className="checklist">
            {others.map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  checked={draft.restsOnClaimIds.includes(c.id)}
                  onChange={() => set({ restsOnClaimIds: toggle(draft.restsOnClaimIds, c.id) })}
                />
                <span>{claimName(c)}</span>
              </label>
            ))}
          </div>
          <p className="fine">A point nothing else rests on backs up your big idea directly.</p>
        </fieldset>

        <div className="preview" aria-live="polite">
          <span>With this, it would be</span> <StateBadge state={preview.state} />
          {preview.reasons[0] && <span className="fine"> {preview.reasons[0].text}</span>}
        </div>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn pri" disabled={!draft.text.trim()}>
            {claim ? 'Save point' : 'Add point'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ----------------------------------------------------------------- source */

export function SourceForm({
  project,
  source,
  onSave,
  onClose,
}: {
  project: Project;
  source?: Source;
  /** The source, and the claims it should back. */
  onSave: (s: Source, backs: string[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Source>(
    () =>
      source ?? {
        id: newId('s'),
        title: '',
        authors: '',
        year: '',
        doi: '',
        citedAs: '',
        url: '',
        note: '',
        readingLevel: 'NOT_READ',
        savedPassages: [],
      },
  );
  const [backs, setBacks] = useState<string[]>(() =>
    source ? project.claims.filter((c) => c.sourceIds.includes(source.id)).map((c) => c.id) : [],
  );
  const set = (patch: Partial<Source>) => setDraft((d) => ({ ...d, ...patch }));
  const setPassage = (id: string, patch: { text?: string; page?: string }) =>
    set({ savedPassages: draft.savedPassages.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  const valid = draft.title.trim() || draft.authors.trim() || draft.citedAs.trim();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const clean: Source = {
      ...draft,
      title: draft.title.trim(),
      authors: draft.authors.trim(),
      year: draft.year.trim(),
      doi: draft.doi.trim(),
      citedAs: draft.citedAs.trim(),
      url: draft.url.trim(),
      note: draft.note.trim(),
      savedPassages: draft.savedPassages.filter((p) => p.text.trim()),
    };
    onSave(clean, backs);
  };

  return (
    <Modal title={source ? 'Edit proof' : 'Add proof'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          <span>Title</span>
          <input value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <div className="row">
          <label className="grow">
            <span>Authors <i>(separate with ;)</i></span>
            <input value={draft.authors} onChange={(e) => set({ authors: e.target.value })} placeholder="Rivera, Ana; Obi, K." />
          </label>
          <label className="narrow">
            <span>Year</span>
            <input value={draft.year} onChange={(e) => set({ year: e.target.value })} inputMode="numeric" />
          </label>
        </div>
        <div className="row">
          <label className="grow">
            <span>Cited in your writing as <i>(optional)</i></span>
            <input value={draft.citedAs} onChange={(e) => set({ citedAs: e.target.value })} placeholder="Rivera 2021" />
          </label>
          <label className="grow">
            <span>DOI <i>(optional)</i></span>
            <input value={draft.doi} onChange={(e) => set({ doi: e.target.value })} placeholder="10.1000/xyz123" />
          </label>
        </div>
        <label>
          <span>Link <i>(optional)</i></span>
          <input value={draft.url} onChange={(e) => set({ url: e.target.value })} type="url" />
        </label>

        <fieldset>
          <legend>How far have you read it?</legend>
          <div className="segmented">
            {READING_LEVELS.map((l: ReadingLevel) => (
              <label key={l} className={draft.readingLevel === l ? 'on' : ''}>
                <input type="radio" name="level" checked={draft.readingLevel === l} onChange={() => set({ readingLevel: l })} />
                {LEVEL_INFO[l].button}
              </label>
            ))}
          </div>
          <p className="fine">Abstract counts as not read. Part read means you read the part you cite.</p>
        </fieldset>

        <fieldset>
          <legend>Saved passages <i>(exact words, for Check my writing)</i></legend>
          {draft.savedPassages.map((p) => (
            <div className="passage-edit" key={p.id}>
              <textarea rows={2} value={p.text} onChange={(e) => setPassage(p.id, { text: e.target.value })} aria-label="Passage text" />
              <input value={p.page} onChange={(e) => setPassage(p.id, { page: e.target.value })} placeholder="Page" aria-label="Page" />
              <button
                type="button"
                className="btn ghost"
                onClick={() => set({ savedPassages: draft.savedPassages.filter((x) => x.id !== p.id) })}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn"
            onClick={() => set({ savedPassages: [...draft.savedPassages, { id: newId('p'), text: '', page: '' }] })}
          >
            + Add a passage
          </button>
        </fieldset>

        <label>
          <span>Note <i>(optional)</i></span>
          <textarea rows={2} value={draft.note} onChange={(e) => set({ note: e.target.value })} />
        </label>

        <fieldset>
          <legend>Points it backs up</legend>
          {project.claims.length === 0 && <p className="fine">No points yet.</p>}
          <div className="checklist">
            {project.claims.map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  checked={backs.includes(c.id)}
                  onChange={() => setBacks((b) => (b.includes(c.id) ? b.filter((x) => x !== c.id) : [...b, c.id]))}
                />
                <span>{claimName(c)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn pri" disabled={!valid}>
            {source ? 'Save proof' : 'Add proof'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ----------------------------------------------------------------- thesis */

export function ThesisForm({
  title,
  centre,
  onSave,
  onClose,
}: {
  title: string;
  /** What the big idea is called in this sky: Thesis, Decision, Goal… */
  centre: string;
  onSave: (title: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(title);
  return (
    <Modal title="Your big idea" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(value.trim());
        }}
      >
        <label>
          <span>Your {centre.toLowerCase()}, in one sentence someone could disagree with</span>
          <textarea rows={3} value={value} onChange={(e) => setValue(e.target.value)} placeholder="We should launch in March" />
        </label>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn pri">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------- quick: a point */

/** One line, and the point is on the sky. Its kind is "Mine": your own point. */
export function QuickPointForm({
  project,
  under,
  onSave,
  onClose,
}: {
  project: Project;
  /** Preset: the point the new one backs up. Empty: it backs up the big idea directly. */
  under?: string;
  onSave: (c: Claim, backsUp: string | null) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [up, setUp] = useState(under ?? '');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSave(
      { id: newId('c'), thesisId: project.thesis.id, text: text.trim(), label: '', type: 'MINE', restsOnClaimIds: [], sourceIds: [] },
      up || null,
    );
  };
  return (
    <Modal title="Add a point" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          <span>Your point</span>
          <textarea required rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Customers keep asking for it" />
        </label>
        <label>
          <span>It backs up</span>
          <select value={up} onChange={(e) => setUp(e.target.value)}>
            <option value="">Your big idea, directly</option>
            {project.claims.map((c) => (
              <option key={c.id} value={c.id}>
                {claimName(c)}
              </option>
            ))}
          </select>
        </label>
        <p className="fine">It starts hollow: nothing behind it yet. Add proof to it, or points under it.</p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn pri" disabled={!text.trim()}>
            Add point
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------- quick: proof */

export function QuickProofForm({
  project,
  claimId,
  onSave,
  onClose,
}: {
  project: Project;
  /** Preset: the point it backs up. */
  claimId?: string;
  onSave: (s: Source, backs: string[]) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [backs, setBacks] = useState(claimId ?? project.claims[0]?.id ?? '');
  const [level, setLevel] = useState<ReadingLevel>('NOT_READ');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !backs) return;
    onSave(
      {
        id: newId('s'),
        title: title.trim(),
        authors: '',
        year: '',
        doi: '',
        citedAs: '',
        url: url.trim(),
        note: '',
        readingLevel: level,
        savedPassages: [],
      },
      [backs],
    );
  };
  return (
    <Modal title="Add proof" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          <span>What is the proof?</span>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A report, a page, a conversation, a receipt…" />
        </label>
        <label>
          <span>Link <i>(optional)</i></span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" />
        </label>
        <label>
          <span>Which point does it back up?</span>
          <select required value={backs} onChange={(e) => setBacks(e.target.value)}>
            {project.claims.length === 0 && <option value="">Add a point first</option>}
            {project.claims.map((c) => (
              <option key={c.id} value={c.id}>
                {claimName(c)}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Have you read it?</legend>
          <div className="segmented" role="group" aria-label="Have you read it?">
            {READING_LEVELS.map((l) => (
              <button key={l} type="button" className={level === l ? 'on' : ''} aria-pressed={level === l} onClick={() => setLevel(l)}>
                {LEVEL_INFO[l].button}
              </button>
            ))}
          </div>
          <p className="fine">Only Part read or Read makes a point solid. An abstract does not count.</p>
        </fieldset>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn pri" disabled={!title.trim() || !backs}>
            Add proof
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------------- notes */

export function NoteForm({
  project,
  note,
  claimId,
  onSave,
  onClose,
}: {
  project: Project;
  /** Undefined to add a new note. */
  note?: Note;
  /** Preset: the point the note is on. */
  claimId?: string;
  onSave: (n: Note) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Note>(
    () => note ?? { id: newId('n'), claimId: claimId ?? project.claims[0]?.id ?? '', title: '', text: '', createdAt: new Date().toISOString() },
  );
  const ok = !!draft.claimId && !!(draft.title.trim() || draft.text.trim());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ok) onSave({ ...draft, title: draft.title.trim(), text: draft.text.trim() });
  };
  return (
    <Modal title={note ? 'Edit note' : 'Add a note'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {!note && !claimId && (
          <label>
            <span>On which point?</span>
            <select value={draft.claimId} onChange={(e) => setDraft({ ...draft, claimId: e.target.value })}>
              {project.claims.length === 0 && <option value="">Add a point first</option>}
              {project.claims.map((c) => (
                <option key={c.id} value={c.id}>
                  {claimName(c)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>Note title</span>
          <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Ask Priya about this" />
        </label>
        <label>
          <span>Note</span>
          <textarea rows={4} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
        </label>
        <p className="fine">Notes don’t make a point solid. Proof does.</p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn pri" disabled={!ok}>
            Save note
          </button>
        </div>
      </form>
    </Modal>
  );
}
