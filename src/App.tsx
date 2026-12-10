import { type ChangeEvent, useMemo, useRef, useState } from 'react';
import { type Claim, type Project, type ReadingLevel, type Source, emptyProject, claimName, sourceName } from './model';
import { assess, countLine } from './rules';
import { sampleProject } from './sample';
import { downloadProject, readProjectFile, useProject } from './store';
import { DraftCheck } from './views/DraftCheck';
import { ClaimForm, SourceForm } from './views/forms';
import { Ledger } from './views/Ledger';
import { Sky } from './views/Sky';
import { Sources } from './views/Sources';

type View = 'sky' | 'ledger' | 'sources' | 'draft';
const VIEWS: { id: View; name: string }[] = [
  { id: 'sky', name: 'Sky' },
  { id: 'ledger', name: 'Ledger' },
  { id: 'sources', name: 'Sources' },
  { id: 'draft', name: 'Draft check' },
];

type Editing =
  | { kind: 'claim'; id?: string }
  | { kind: 'source'; id?: string }
  | null;

export default function App() {
  const { project, setProject, saved } = useProject();
  const a = useMemo(() => assess(project), [project]);
  const [view, setView] = useState<View>('sky');
  const [selected, setSelected] = useState<string | null>(null);
  const [focusSource, setFocusSource] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const update = (fn: (p: Project) => Project) => setProject((p) => fn(p));

  /* ------------------------------------------------------------- claims */

  const saveClaim = (c: Claim) => {
    update((p) => {
      const exists = p.claims.some((x) => x.id === c.id);
      return { ...p, claims: exists ? p.claims.map((x) => (x.id === c.id ? c : x)) : [...p.claims, c] };
    });
    setEditing(null);
    setSelected(c.id);
  };

  const deleteClaim = (id: string) => {
    const c = project.claims.find((x) => x.id === id);
    if (!c || !confirm(`Delete the claim “${claimName(c)}”? Claims that rest on it will no longer rest on it.`)) return;
    update((p) => ({
      ...p,
      claims: p.claims
        .filter((x) => x.id !== id)
        .map((x) => ({ ...x, restsOnClaimIds: x.restsOnClaimIds.filter((r) => r !== id) })),
    }));
    if (selected === id) setSelected(null);
  };

  /* ------------------------------------------------------------ sources */

  const saveSource = (s: Source, backs: string[]) => {
    update((p) => {
      const exists = p.sources.some((x) => x.id === s.id);
      return {
        ...p,
        sources: exists ? p.sources.map((x) => (x.id === s.id ? s : x)) : [...p.sources, s],
        claims: p.claims.map((c) => {
          const has = c.sourceIds.includes(s.id);
          const want = backs.includes(c.id);
          if (has === want) return c;
          return { ...c, sourceIds: want ? [...c.sourceIds, s.id] : c.sourceIds.filter((x) => x !== s.id) };
        }),
      };
    });
    setEditing(null);
  };

  const setLevel = (id: string, level: ReadingLevel) =>
    update((p) => ({ ...p, sources: p.sources.map((s) => (s.id === id ? { ...s, readingLevel: level } : s)) }));

  const deleteSource = (id: string) => {
    const s = project.sources.find((x) => x.id === id);
    if (!s || !confirm(`Delete the source “${sourceName(s)}”? Claims backed by it will lose it.`)) return;
    update((p) => ({
      ...p,
      sources: p.sources.filter((x) => x.id !== id),
      claims: p.claims.map((c) => ({ ...c, sourceIds: c.sourceIds.filter((x) => x !== id) })),
    }));
  };

  /* --------------------------------------------------------- the thesis */

  const replaceWith = (p: Project, note: string) => {
    setProject(p);
    setSelected(null);
    setFocusSource(null);
    setMessage(note);
  };

  const onOpenFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const p = await readProjectFile(file);
      if (!confirm('Open this file? It replaces the thesis now in this browser. Save a copy first if you want to keep it.'))
        return;
      replaceWith(p, `Opened ${file.name}: ${p.claims.length} claims, ${p.sources.length} sources.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'That file could not be opened.');
    }
  };

  const onNew = () => {
    if (!confirm('Start a new, empty thesis? The one now in this browser is removed. Save a copy first if you want to keep it.'))
      return;
    replaceWith(emptyProject(''), 'Started an empty thesis.');
    setEditingTitle(true);
  };

  const onSample = () => {
    if (!confirm('Load the sample thesis? It replaces the thesis now in this browser.')) return;
    replaceWith(sampleProject(), 'Loaded the sample thesis.');
  };

  const showSource = (id: string) => {
    setFocusSource(id);
    setView('sources');
  };

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M12 1.5 13.3 10.7 22.5 12 13.3 13.3 12 22.5 10.7 13.3 1.5 12 10.7 10.7Z" fill="#f3d58a" />
          </svg>
          <b>ASTERISM</b>
        </div>
        <div className="file-actions">
          <button type="button" className="btn" onClick={() => downloadProject(project)}>
            Save a copy (.json)
          </button>
          <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
            Open a file
          </button>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={onOpenFile} data-testid="open-file" />
          <button type="button" className="btn ghost" onClick={onNew}>
            New thesis
          </button>
          <button type="button" className="btn ghost" onClick={onSample}>
            Sample
          </button>
        </div>
      </header>

      <div className="thesis-bar">
        <p className="kicker">Thesis</p>
        {editingTitle ? (
          <form
            className="title-form"
            onSubmit={(e) => {
              e.preventDefault();
              const value = new FormData(e.currentTarget).get('title')?.toString().trim() ?? '';
              update((p) => ({ ...p, thesis: { ...p.thesis, title: value } }));
              setEditingTitle(false);
            }}
          >
            <input name="title" defaultValue={project.thesis.title} autoFocus placeholder="Your thesis, in one sentence a reader could disagree with." />
            <button className="btn pri" type="submit">
              Save
            </button>
          </form>
        ) : (
          <h1 className="thesis-title">
            {project.thesis.title || <span className="fine">No thesis sentence yet.</span>}{' '}
            <button type="button" className="btn ghost small" onClick={() => setEditingTitle(true)}>
              Edit
            </button>
          </h1>
        )}
        <p className="count-line" data-testid="count-top">
          {countLine(a.counts)}
        </p>
      </div>

      <nav className="tabs" aria-label="Views">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={view === v.id ? 'on' : ''}
            aria-current={view === v.id ? 'page' : undefined}
            onClick={() => setView(v.id)}
          >
            {v.name}
          </button>
        ))}
      </nav>

      {message && (
        <p className="message" role="status">
          {message}{' '}
          <button type="button" className="btn ghost small" onClick={() => setMessage(null)}>
            Dismiss
          </button>
        </p>
      )}

      <main>
        {view === 'sky' && (
          <Sky
            project={project}
            a={a}
            selected={selected}
            onSelect={setSelected}
            onEditClaim={(id) => setEditing({ kind: 'claim', id })}
            onAddClaim={() => setEditing({ kind: 'claim' })}
          />
        )}
        {view === 'ledger' && (
          <Ledger
            project={project}
            a={a}
            onAdd={() => setEditing({ kind: 'claim' })}
            onEdit={(id) => setEditing({ kind: 'claim', id })}
            onDelete={deleteClaim}
            onShowSource={showSource}
          />
        )}
        {view === 'sources' && (
          <Sources
            project={project}
            a={a}
            focus={focusSource}
            onLevel={setLevel}
            onAdd={() => setEditing({ kind: 'source' })}
            onEdit={(id) => setEditing({ kind: 'source', id })}
            onDelete={deleteSource}
          />
        )}
        {view === 'draft' && <DraftCheck project={project} />}
      </main>

      <footer className="foot">
        <p>
          <b>Your work is kept only in this browser.</b> If you clear your browser data, it is gone unless you saved a
          copy as a file. {!saved && <b className="warn">This browser refused to store your latest change: save a copy now.</b>}
        </p>
        <p className="fine">Asterism writes nothing for you and sends nothing anywhere. States come from fixed rules, not a model.</p>
      </footer>

      {editing?.kind === 'claim' && (
        <ClaimForm
          project={project}
          claim={editing.id ? project.claims.find((c) => c.id === editing.id) : undefined}
          onSave={saveClaim}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'source' && (
        <SourceForm
          project={project}
          source={editing.id ? project.sources.find((s) => s.id === editing.id) : undefined}
          onSave={saveSource}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
