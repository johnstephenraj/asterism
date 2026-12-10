import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Claim,
  type Project,
  type ReadingLevel,
  type Source,
  type StarPosition,
  claimName,
  countsAsRead,
  emptyProject,
  sourceName,
} from './model';
import { assess, countLine } from './rules';
import { sampleProject } from './sample';
import {
  clearTourSnapshot,
  downloadProject,
  markTourSeen,
  readProjectFile,
  saveTourSnapshot,
  tourSeen,
  useProject,
} from './store';
import { DraftCheck } from './views/DraftCheck';
import { ClaimForm, SourceForm, ThesisForm } from './views/forms';
import { Ledger } from './views/Ledger';
import { SkySearch } from './views/Search';
import { BottomSheet, ClaimCard, ThesisCard } from './views/Sheet';
import { SkyMap } from './views/SkyMap';
import { Sources } from './views/Sources';
import { type TourStep, TourBubble } from './views/Tour';

type View = 'sky' | 'ledger' | 'sources' | 'draft';
const VIEWS: { id: View; name: string; short: string }[] = [
  { id: 'sky', name: 'Sky', short: 'Sky' },
  { id: 'ledger', name: 'Ledger', short: 'Ledger' },
  { id: 'sources', name: 'Sources', short: 'Sources' },
  { id: 'draft', name: 'Draft check', short: 'Draft' },
];

type Editing = { kind: 'claim'; id?: string } | { kind: 'source'; id?: string } | { kind: 'thesis' } | null;

interface Tour {
  step: TourStep;
  claimId: string;
  sourceId: string;
  /** The user's own thesis was put aside for the tour, and comes back at the end. */
  ownAside: boolean;
}

function withLevel(p: Project, sourceId: string, level: ReadingLevel): Project {
  return { ...p, sources: p.sources.map((s) => (s.id === sourceId ? { ...s, readingLevel: level } : s)) };
}

/** The tour's blue star: a THIN claim whose own source is not read. */
function tourTarget(p: Project): { claimId: string; sourceId: string } | null {
  const a = assess(p);
  const ok = (id: string) => a.byId[id]?.state === 'THIN' && a.byId[id].reasons.some((r) => r.code === 'source-not-read');
  const id = ok('c-5518') ? 'c-5518' : p.claims.find((c) => ok(c.id))?.id;
  if (!id) return null;
  const sourceId = a.byId[id].reasons.find((r) => r.code === 'source-not-read')!.sourceIds![0];
  return { claimId: id, sourceId };
}

export default function App() {
  const { project, setProject, saved } = useProject();
  const a = useMemo(() => assess(project), [project]);
  const [view, setView] = useState<View>('sky');
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [flyTo, setFlyTo] = useState<{ id: string; nonce: number } | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [sheetH, setSheetH] = useState(0);
  const [focusSource, setFocusSource] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [tour, setTour] = useState<Tour | null>(null);
  const tourSnapshot = useRef<Project | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const update = (fn: (p: Project) => Project) => setProject((p) => fn(p));
  const onSheetHeight = useCallback((h: number) => setSheetH(h), []);

  /* ------------------------------------------------------------ preview */

  const previewProject = useMemo(() => (preview ? withLevel(project, preview, 'READ') : null), [project, preview]);
  const pa = useMemo(() => (previewProject ? assess(previewProject) : null), [previewProject]);
  const previewChanged = useMemo(() => {
    const out = new Set<string>();
    if (pa) for (const c of project.claims) if (pa.byId[c.id].state !== a.byId[c.id].state) out.add(c.id);
    return out;
  }, [pa, a, project.claims]);

  /* ---------------------------------------------------------- selection */

  const select = (id: string | null) => {
    if (id !== selected) setPreview(null);
    setSelected(id);
  };
  const openAndFly = (id: string) => {
    select(id);
    setFlyTo({ id, nonce: Date.now() });
  };

  // The selected claim was deleted.
  useEffect(() => {
    if (selected && selected !== 'thesis' && !project.claims.some((c) => c.id === selected)) setSelected(null);
  }, [project.claims, selected]);

  /* ------------------------------------------------------------- claims */

  const saveClaim = (c: Claim) => {
    update((p) => {
      const exists = p.claims.some((x) => x.id === c.id);
      return { ...p, claims: exists ? p.claims.map((x) => (x.id === c.id ? c : x)) : [...p.claims, c] };
    });
    setEditing(null);
    if (view === 'sky') openAndFly(c.id);
  };

  const deleteClaim = (id: string) => {
    const c = project.claims.find((x) => x.id === id);
    if (!c || !confirm(`Delete the claim “${claimName(c)}”? Claims that rest on it will no longer rest on it.`)) return;
    update((p) => {
      const starPositions = { ...p.starPositions };
      delete starPositions[id];
      return {
        ...p,
        starPositions,
        claims: p.claims
          .filter((x) => x.id !== id)
          .map((x) => ({ ...x, restsOnClaimIds: x.restsOnClaimIds.filter((r) => r !== id) })),
      };
    });
    if (selected === id) select(null);
  };

  const moveStar = (id: string, pos: StarPosition) =>
    update((p) => ({ ...p, starPositions: { ...p.starPositions, [id]: pos } }));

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

  const setLevel = (id: string, level: ReadingLevel) => {
    setPreview(null);
    update((p) => withLevel(p, id, level));
  };

  const deleteSource = (id: string) => {
    const s = project.sources.find((x) => x.id === id);
    if (!s || !confirm(`Delete the source “${sourceName(s)}”? Claims backed by it will lose it.`)) return;
    update((p) => ({
      ...p,
      sources: p.sources.filter((x) => x.id !== id),
      claims: p.claims.map((c) => ({ ...c, sourceIds: c.sourceIds.filter((x) => x !== id) })),
    }));
  };

  /* --------------------------------------------------------------- tour */

  const startTour = () => {
    const fresh = sampleProject();
    const target = tourTarget(fresh);
    if (!target) return;
    if (tour) {
      // Already touring: start again from step 1. The thesis put aside at the
      // start stays put aside, and still comes back at the end.
      setProject(fresh);
      setSelected(null);
      setPreview(null);
      setMenuOpen(false);
      setResetNonce((n) => n + 1);
      setTour({ ...tour, ...target, step: 'thesis' });
      return;
    }
    tourSnapshot.current = project;
    saveTourSnapshot(project);
    markTourSeen();
    setProject(fresh);
    setView('sky');
    setSelected(null);
    setPreview(null);
    setMenuOpen(false);
    setResetNonce((n) => n + 1);
    setTour({ step: 'thesis', ...target, ownAside: project.thesis.id !== fresh.thesis.id });
  };

  /** Ends the tour. With restore, the thesis from before the tour comes back. */
  const endTour = (restore: boolean) => {
    if (restore && tourSnapshot.current) setProject(tourSnapshot.current);
    tourSnapshot.current = null;
    clearTourSnapshot();
    setTour(null);
    setSelected(null);
    setPreview(null);
  };

  // First visit: the tour starts by itself, once. A snapshot left by a tour
  // that was cut short has already been put back by loadProject.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    clearTourSnapshot();
    if (!tourSeen()) startTour();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Moving through the tour as the user does each thing.
  useEffect(() => {
    if (!tour) return;
    const read = countsAsRead(project.sources.find((s) => s.id === tour.sourceId)?.readingLevel ?? 'NOT_READ');
    if (tour.step === 'click' && selected === tour.claimId) setTour({ ...tour, step: 'read' });
    else if (tour.step === 'read' && read) setTour({ ...tour, step: 'done' });
    else if (tour.step === 'read' && selected !== tour.claimId) setTour({ ...tour, step: 'click' });
  }, [tour, selected, project.sources]);

  const tourHighlight = !tour ? null : tour.step === 'thesis' ? 'thesis' : tour.step === 'click' ? tour.claimId : null;

  /* --------------------------------------------------------- the thesis */

  /** Anything that replaces the whole thesis ends a tour first, putting the user's own work back. */
  const leaveTour = () => {
    if (tour) endTour(true);
  };

  const replaceWith = (p: Project, note: string) => {
    setProject(p);
    setSelected(null);
    setPreview(null);
    setFocusSource(null);
    setMessage(note);
    setResetNonce((n) => n + 1);
  };

  const onOpenFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const p = await readProjectFile(file);
      if (!confirm('Open this file? It replaces the thesis now in this browser. Save a copy first if you want to keep it.')) return;
      leaveTour();
      replaceWith(p, `Opened ${file.name}: ${p.claims.length} claims, ${p.sources.length} sources.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'That file could not be opened.');
    }
  };

  const onNew = () => {
    if (!confirm('Start a new, empty thesis? The one now in this browser is removed. Save a copy first if you want to keep it.')) return;
    leaveTour();
    replaceWith(emptyProject(''), 'Started an empty thesis.');
    setEditing({ kind: 'thesis' });
  };

  const onSample = () => {
    if (!confirm('Load the sample thesis? It replaces the thesis now in this browser.')) return;
    leaveTour();
    replaceWith(sampleProject(), 'Loaded the sample thesis.');
  };

  const goTo = (v: View) => {
    if (v !== 'sky' && tour) endTour(tour.step === 'done' ? tour.ownAside : true);
    setPreview(null);
    setMenuOpen(false);
    setView(v);
  };

  const showSource = (id: string) => {
    setFocusSource(id);
    goTo('sources');
  };

  const pickSource = (id: string) => {
    const backed = project.claims.find((c) => c.sourceIds.includes(id));
    if (backed) openAndFly(backed.id);
    else showSource(id);
  };

  // Escape closes the card (when no form is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || editing) return;
      if (menuOpen) setMenuOpen(false);
      else if (selected) select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* ------------------------------------------------------------- render */

  const realCount = countLine(a.counts);
  const sky = view === 'sky';
  const displayProject = previewProject ?? project;
  const displayA = pa ?? a;
  const hasMoved = Object.keys(project.starPositions).length > 0;
  const selectedClaim = project.claims.find((c) => c.id === selected);

  return (
    <div className={`app ${sky ? 'on-sky' : 'on-page'}${pa ? ' is-previewing' : ''}`}>
      <header className="bar">
        <div className="brand" aria-label="Asterism">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M12 1.5 13.3 10.7 22.5 12 13.3 13.3 12 22.5 10.7 13.3 1.5 12 10.7 10.7Z" fill="#f3d58a" />
          </svg>
          <b>ASTERISM</b>
        </div>
        <p className={`count-pill${pa ? ' previewing' : ''}`} key={pa ? `p-${countLine(pa.counts)}` : realCount} data-testid="count-top">
          {pa ? (
            <>
              {realCount} <span aria-hidden="true">→</span> <b>{countLine(pa.counts)}</b>
            </>
          ) : (
            realCount
          )}
        </p>
        <nav className="tabs" aria-label="Views">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              className={view === v.id ? 'on' : ''}
              aria-label={v.name}
              aria-current={view === v.id ? 'page' : undefined}
              onClick={() => goTo(v.id)}
            >
              <span className="t-long">{v.name}</span>
              <span className="t-short">{v.short}</span>
            </button>
          ))}
        </nav>
        <div className="menu-wrap">
          <button type="button" className="menu-btn" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
              <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
          {menuOpen && (
            <>
              <div className="menu-scrim" onClick={() => setMenuOpen(false)} />
              <div className="menu" role="menu" aria-label="Thesis menu">
                <button role="menuitem" type="button" onClick={() => (setMenuOpen(false), downloadProject(project))}>
                  Save a copy (.json)
                </button>
                <button role="menuitem" type="button" onClick={() => (setMenuOpen(false), fileInput.current?.click())}>
                  Open a file
                </button>
                <button role="menuitem" type="button" onClick={() => (setMenuOpen(false), onNew())}>
                  New thesis
                </button>
                <button role="menuitem" type="button" onClick={() => (setMenuOpen(false), onSample())}>
                  Load the sample
                </button>
                <hr />
                <button role="menuitem" type="button" onClick={startTour}>
                  Take the tour
                </button>
                {hasMoved && (
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      update((p) => ({ ...p, starPositions: {} }));
                    }}
                  >
                    Put the stars back in place
                  </button>
                )}
                <p className="menu-note">
                  Your work is kept only in this browser. If you clear your browser data, it is gone unless you saved a copy.
                </p>
              </div>
            </>
          )}
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={onOpenFile} data-testid="open-file" />
        </div>
      </header>

      {!saved && (
        <p className="storage-warn" role="alert">
          This browser refused to store your latest change. Save a copy from the menu now.
        </p>
      )}

      {sky ? (
        <div className="sky-screen">
          <SkyMap
            project={displayProject}
            a={displayA}
            selectedId={selected}
            previewChanged={previewChanged}
            highlight={tourHighlight}
            flyTo={flyTo}
            resetNonce={resetNonce}
            bottomInset={sheetH}
            topExtra={(tour ? 210 : 0) + (pa ? (window.innerWidth < 720 ? 120 : 56) : 0)}
            bottomLeft={
              (
                <button type="button" className="tour-pill" onClick={startTour} data-testid="tour-pill">
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                    <path d="M12 2.5 13.3 10.7 21.5 12 13.3 13.3 12 21.5 10.7 13.3 2.5 12 10.7 10.7Z" fill="currentColor" />
                  </svg>
                  Take the tour
                </button>
              )
            }
            onSelect={select}
            onMoveStar={moveStar}
          />
          <p className="sr" data-testid="count" aria-live="polite">
            {realCount}
          </p>

          <div className="float-top">
            {/* The thesis star carries the thesis on the Sky; the heading stays for screen readers. */}
            <h1 className="sr">{project.thesis.title || 'No thesis sentence yet'}</h1>
            <SkySearch project={project} a={a} onPickClaim={openAndFly} onPickSource={pickSource} />
            {pa && (
              <div className="preview-banner" role="status" data-testid="preview-banner">
                {/* The count pill above already shows real → preview. */}
                <b>Preview — not saved yet</b>
                <button type="button" className="btn small" onClick={() => setPreview(null)}>
                  Cancel preview
                </button>
              </div>
            )}
            {message && (
              <p className="toast" role="status">
                {message}{' '}
                <button type="button" className="btn ghost small" onClick={() => setMessage(null)}>
                  OK
                </button>
              </p>
            )}
          </div>

          {tour && (
            <TourBubble
              step={tour.step}
              countText={realCount}
              ownThesisAside={tour.ownAside}
              onNext={() => {
                setTour({ ...tour, step: 'click' });
                setFlyTo({ id: tour.claimId, nonce: Date.now() });
              }}
              onSkip={() => endTour(true)}
              onUndo={() => endTour(true)}
              onKeep={() => endTour(false)}
            />
          )}

          {selected && (
            <BottomSheet
              label={selectedClaim ? `Claim: ${claimName(selectedClaim)}` : 'The thesis'}
              onClose={() => select(null)}
              onHeight={onSheetHeight}
            >
              {selected === 'thesis' ? (
                <ThesisCard
                  project={project}
                  a={a}
                  onOpen={openAndFly}
                  onAddClaim={() => setEditing({ kind: 'claim' })}
                  onEditThesis={() => setEditing({ kind: 'thesis' })}
                />
              ) : (
                <ClaimCard
                  project={project}
                  a={a}
                  claimId={selected}
                  preview={preview && pa ? { sourceId: preview, a: pa } : null}
                  tourSourceId={tour?.step === 'read' ? tour.sourceId : null}
                  onLevel={setLevel}
                  onPreview={setPreview}
                  onKeep={() => preview && setLevel(preview, 'READ')}
                  onCancelPreview={() => setPreview(null)}
                  onOpen={openAndFly}
                  onEdit={() => setEditing({ kind: 'claim', id: selected })}
                  onDelete={() => deleteClaim(selected)}
                />
              )}
            </BottomSheet>
          )}
        </div>
      ) : (
        <main className="page">
          <div className="page-thesis">
            <p className="kicker">Thesis</p>
            <h1 className="thesis-title">
              {project.thesis.title || <span className="fine">No thesis sentence yet.</span>}{' '}
              <button type="button" className="btn ghost small" onClick={() => setEditing({ kind: 'thesis' })}>
                Edit
              </button>
            </h1>
          </div>
          {message && (
            <p className="message" role="status">
              {message}{' '}
              <button type="button" className="btn ghost small" onClick={() => setMessage(null)}>
                Dismiss
              </button>
            </p>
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
          <footer className="foot">
            <p>
              <b>Your work is kept only in this browser.</b> If you clear your browser data, it is gone unless you saved a
              copy as a file (menu → Save a copy).
            </p>
            <p className="fine">Asterism writes nothing for you and sends nothing anywhere. States come from fixed rules, not a model.</p>
          </footer>
        </main>
      )}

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
      {editing?.kind === 'thesis' && (
        <ThesisForm
          title={project.thesis.title}
          onSave={(title) => {
            update((p) => ({ ...p, thesis: { ...p.thesis, title } }));
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
