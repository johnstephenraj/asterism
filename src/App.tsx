import { type ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Claim,
  type ClaimState,
  type Note,
  type Project,
  type ReadingLevel,
  type Source,
  type StarPosition,
  type TemplateId,
  STATE_SHORT,
  TEMPLATE_INFO,
  claimName,
  claimsAbove,
  clip,
  countsAsRead,
  newId,
  sourceName,
} from './model';
import { agentSummary, toMarkdown } from './exportText';
import {
  type PlainAction,
  assess,
  countLine,
  plainAction,
  progress,
  weakestFirst,
  whatIfRead,
  withReadingLevel,
} from './rules';
import { sampleProject } from './sample';
import { downloadSkyPicture } from './skyPicture';
import { storage } from './storage';
import {
  copyText,
  downloadProject,
  downloadText,
  fileBase,
  legendShown,
  markTourSeen,
  markWelcomeSeen,
  NEWER_SKY_MESSAGE,
  readProjectFile,
  setLegendShown,
  useProject,
  welcomeSeen,
} from './store';
import { isPristine, templateProject } from './templates';
import { DraftCheck } from './views/DraftCheck';
import { ClaimForm, NoteForm, QuickPointForm, QuickProofForm, SourceForm, ThesisForm } from './views/forms';
import { Ledger } from './views/Ledger';
import { SkySearch } from './views/Search';
import { BottomSheet, ClaimCard, ThesisCard } from './views/Sheet';
import { SkyMap } from './views/SkyMap';
import { Sources } from './views/Sources';
import { type TourStep, TourBubble } from './views/Tour';
import { Welcome } from './views/Welcome';
import { Skies } from './views/Skies';

type View = 'sky' | 'ledger' | 'sources' | 'draft';
const VIEWS: { id: View; name: string; short: string }[] = [
  { id: 'sky', name: 'Sky', short: 'Sky' },
  { id: 'ledger', name: 'What’s missing', short: 'Missing' },
  { id: 'sources', name: 'Proof', short: 'Proof' },
  { id: 'draft', name: 'Writing', short: 'Writing' },
];

type Editing =
  | { kind: 'claim'; id?: string }
  | { kind: 'source'; id?: string }
  | { kind: 'thesis' }
  | { kind: 'quick-point'; under?: string }
  | { kind: 'quick-proof'; claimId?: string }
  | { kind: 'note'; id?: string; claimId?: string }
  | null;

interface Tour {
  step: TourStep;
  claimId: string;
  sourceId: string;
  /** The user's own sky was put aside for the tour, and comes back at the end. */
  ownAside: boolean;
}

type ConnectionAction = { upperId: string; lowerId: string } & (
  | { kind: 'connect' }
  | { kind: 'remove'; position: number }
);

type ConnectionNotice = {
  text: string;
  undo?: ConnectionAction;
};

interface PendingSky {
  project: Project;
  note: string;
  fromFile?: boolean;
  editTitle?: boolean;
}

/** The tour's blue star: a THIN point whose own proof is not read. */
function tourTarget(p: Project): { claimId: string; sourceId: string } | null {
  const a = assess(p);
  const ok = (id: string) => a.byId[id]?.state === 'THIN' && a.byId[id].reasons.some((r) => r.code === 'source-not-read');
  const id = ok('c-5518') ? 'c-5518' : p.claims.find((c) => ok(c.id))?.id;
  if (!id) return null;
  const sourceId = a.byId[id].reasons.find((r) => r.code === 'source-not-read')!.sourceIds![0];
  return { claimId: id, sourceId };
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function App() {
  const { project: savedProject, id: skyId, setProject: setSavedProject, saved, newerSky, changeSkies, deletedTitle } = useProject();
  const [tourProject, setTourProject] = useState<Project | null>(null);
  const project = tourProject ?? savedProject;
  const setProject = tourProject ? setTourProject : setSavedProject;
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
  const [skiesOpen, setSkiesOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ text: string; t: number } | null>(null);
  const [tour, setTour] = useState<Tour | null>(null);
  const [welcomeOpen, setWelcomeOpen] = useState(() => !welcomeSeen());
  /** "start": the three first choices; "choose": straight to the templates (the New sky pill). */
  const [welcomeMode, setWelcomeMode] = useState<'start' | 'choose'>('start');
  /** What opened the welcome, so closing it (or cancelling a replace) puts focus back there. */
  const welcomeFrom = useRef<HTMLElement | null>(null);
  const [pendingReplace, setPendingReplace] = useState<PendingSky | null>(null);
  const [legendOpen, setLegendOpen] = useState(legendShown);
  const [addHere, setAddHere] = useState<{ world: StarPosition; screen: { x: number; y: number } } | null>(null);
  const [bursts, setBursts] = useState<Record<string, number>>({});
  const [newLinks, setNewLinks] = useState<Record<string, number>>({});
  const [connectionNotice, setConnectionNotice] = useState<ConnectionNotice | null>(null);
  const [editUndo, setEditUndo] = useState<{ before: Project; after: Project; text: string } | null>(null);
  const [born, setBorn] = useState<Record<string, number>>({});
  /** Bumped whenever the whole sky is replaced, so no burst fires for a sky that was swapped in. */
  const [epoch, setEpoch] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  const update = (fn: (p: Project) => Project) => {
    setEditUndo(null);
    if (tourProject) setTourProject((p) => p && fn(p));
    else setSavedProject(fn);
  };
  const onSheetHeight = useCallback((h: number) => setSheetH(h), []);
  const say = (text: string) => setFlash({ text, t: Date.now() });

  const recoverableEdit = (text: string, change: (p: Project) => Project) => {
    const after = change(project);
    setProject(after);
    setEditUndo({ before: project, after, text });
  };
  const canUndoEdit = editUndo && editUndo.after === project;

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2800);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    if (!connectionNotice) return;
    const timer = setTimeout(() => setConnectionNotice(null), connectionNotice.undo ? 7000 : 2800);
    return () => clearTimeout(timer);
  }, [connectionNotice]);

  /* ------------------------------------------------------------ preview */

  // The what-if itself is worked out by the core rules (whatIfRead), never saved.
  const whatIf = useMemo(() => (preview ? whatIfRead(project, preview, a) : null), [project, preview, a]);
  const previewProject = whatIf?.project ?? null;
  const pa = whatIf?.a ?? null;
  const previewChanged = useMemo(() => whatIf?.changed ?? new Set<string>(), [whatIf]);

  /* ------------------------------------------------ "that point holds now" */

  const lastStates = useRef<{ key: string; states: Record<string, ClaimState> } | null>(null);
  useEffect(() => {
    const key = `${project.thesis.id}:${epoch}`;
    const states: Record<string, ClaimState> = {};
    for (const c of project.claims) states[c.id] = a.byId[c.id].state;
    const prev = lastStates.current;
    lastStates.current = { key, states };
    if (!prev || prev.key !== key) return;
    const turned = project.claims.filter((c) => prev.states[c.id] && prev.states[c.id] !== 'HOLDS' && states[c.id] === 'HOLDS');
    if (!turned.length) return;
    if (!reducedMotion()) {
      const t = performance.now();
      setBursts((b) => ({ ...b, ...Object.fromEntries(turned.map((c) => [c.id, t])) }));
    }
    // In the tour, step 5's bubble says it already; a second notice would cover the tour.
    if (tour && tour.step !== 'explore') return;
    say(turned.length === 1 ? 'That point holds now.' : `${turned.length} points hold now.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, project, epoch]);

  /* ---------------------------------------------------------- selection */

  const select = (id: string | null) => {
    if (id !== selected) setPreview(null);
    setSelected(id);
    setPlusOpen(false);
    if (id) setAddHere(null);
  };
  const openAndFly = (id: string) => {
    select(id);
    setFlyTo({ id, nonce: Date.now() });
  };

  // The selected point was deleted.
  useEffect(() => {
    if (selected && selected !== 'thesis' && !project.claims.some((c) => c.id === selected)) setSelected(null);
  }, [project.claims, selected]);

  /* ------------------------------------------------------------- points */

  const saveClaim = (c: Claim) => {
    const previous = project.claims.find((point) => point.id === c.id);
    const removesSupport = previous && (
      previous.sourceIds.some((id) => !c.sourceIds.includes(id)) ||
      previous.restsOnClaimIds.some((id) => !c.restsOnClaimIds.includes(id))
    );
    const change = (p: Project) => {
      const exists = p.claims.some((x) => x.id === c.id);
      return { ...p, claims: exists ? p.claims.map((x) => (x.id === c.id ? c : x)) : [...p.claims, c] };
    };
    if (removesSupport) recoverableEdit('Point updated.', change);
    else update(change);
    setEditing(null);
    if (view === 'sky') openAndFly(c.id);
  };

  /** A new point, from the + button, a tap on the sky, or What's missing. */
  const addPoint = (c: Claim, backsUp: string | null, at?: StarPosition) => {
    update((p) => ({
      ...p,
      claims: [...p.claims.map((x) => (x.id === backsUp ? { ...x, restsOnClaimIds: [...x.restsOnClaimIds, c.id] } : x)), c],
      starPositions: at ? { ...p.starPositions, [c.id]: at } : p.starPositions,
    }));
    setBorn((b) => ({ ...b, [c.id]: performance.now() }));
    if (backsUp) setNewLinks((l) => ({ ...l, [`${backsUp}>${c.id}`]: performance.now() }));
    setEditing(null);
    setAddHere(null);
    say(`Added “${clip(claimName(c), 40)}”. Tap it to add proof or find its connection handle.`);
    if (view === 'sky' && !at) setFlyTo({ id: c.id, nonce: Date.now() });
  };

  const deleteClaim = (id: string) => {
    const c = project.claims.find((x) => x.id === id);
    if (!c || !confirm(`Delete the point “${claimName(c)}”? Points that rest on it will no longer rest on it, and its notes go too.`)) return;
    recoverableEdit('Point deleted.', (p) => {
      const starPositions = { ...p.starPositions };
      delete starPositions[id];
      return {
        ...p,
        starPositions,
        notes: p.notes.filter((n) => n.claimId !== id),
        claims: p.claims.filter((x) => x.id !== id).map((x) => ({ ...x, restsOnClaimIds: x.restsOnClaimIds.filter((r) => r !== id) })),
      };
    });
    if (selected === id) select(null);
  };

  const moveStar = (id: string, pos: StarPosition) => update((p) => ({ ...p, starPositions: { ...p.starPositions, [id]: pos } }));

  const changeConnection = (upperId: string, lowerId: string, add: boolean, position?: number) => {
    update((p) => ({
      ...p,
      claims: p.claims.map((c) => {
        if (c.id !== upperId) return c;
        const links = c.restsOnClaimIds.filter((id) => id !== lowerId);
        if (add) links.splice(position ?? links.length, 0, lowerId);
        return { ...c, restsOnClaimIds: links };
      }),
    }));
  };

  /** Dragged “from” onto “to”: from backs up to, so to now rests on from. */
  const connect = (fromId: string, toId: string) => {
    const from = project.claims.find((c) => c.id === fromId);
    const to = project.claims.find((c) => c.id === toId);
    if (!from || !to) return;
    if (to.restsOnClaimIds.includes(fromId)) return say(`Already connected: “${clip(claimName(from), 30)}” backs up “${clip(claimName(to), 30)}”.`);
    if (claimsAbove(project, toId).has(fromId) || from.restsOnClaimIds.includes(toId))
      return say(`Can’t connect them that way: “${clip(claimName(from), 30)}” already rests on “${clip(claimName(to), 30)}”.`);
    changeConnection(toId, fromId, true);
    setNewLinks((l) => ({ ...l, [`${toId}>${fromId}`]: performance.now() }));
    setConnectionNotice({
      text: `Connected: “${clip(claimName(from), 30)}” backs up “${clip(claimName(to), 30)}”.`,
      undo: { kind: 'connect', upperId: toId, lowerId: fromId },
    });
  };
  const removeConnection = (upperId: string, lowerId: string) => {
    const position = project.claims.find((c) => c.id === upperId)?.restsOnClaimIds.indexOf(lowerId) ?? -1;
    if (position < 0) return;
    changeConnection(upperId, lowerId, false);
    setConnectionNotice({ text: 'Connection removed.', undo: { kind: 'remove', upperId, lowerId, position } });
  };
  const undoConnection = () => {
    const action = connectionNotice?.undo;
    if (!action) return;
    const { kind, upperId, lowerId } = action;
    const upper = project.claims.find((c) => c.id === upperId);
    const lower = project.claims.find((c) => c.id === lowerId);
    if (!upper || !lower || (kind === 'remove' && claimsAbove(project, upperId).has(lowerId))) {
      setConnectionNotice({ text: 'That connection can no longer be undone.' });
      return;
    }
    if (kind === 'remove') changeConnection(upperId, lowerId, true, action.position);
    else changeConnection(upperId, lowerId, false);
    setConnectionNotice({ text: kind === 'connect' ? 'Connection removed.' : 'Connection restored.' });
  };

  /* ------------------------------------------------------------ proof */

  const saveSource = (s: Source, backs: string[]) => {
    const previous = project.sources.find((source) => source.id === s.id);
    const removesPassage = previous?.savedPassages.some((passage) => !s.savedPassages.some((saved) => saved.id === passage.id));
    const removesSupport = project.claims.some((c) => c.sourceIds.includes(s.id) && !backs.includes(c.id));
    const change = (p: Project) => {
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
    };
    if (removesPassage || removesSupport) recoverableEdit('Proof updated.', change);
    else update(change);
    setEditing(null);
  };

  const setLevel = (id: string, level: ReadingLevel) => {
    setPreview(null);
    update((p) => withReadingLevel(p, id, level));
  };

  const deleteSource = (id: string) => {
    const s = project.sources.find((x) => x.id === id);
    if (!s || !confirm(`Delete the proof “${sourceName(s)}”? Points backed by it will lose it.`)) return;
    recoverableEdit('Proof deleted.', (p) => ({
      ...p,
      sources: p.sources.filter((x) => x.id !== id),
      claims: p.claims.map((c) => ({ ...c, sourceIds: c.sourceIds.filter((x) => x !== id) })),
    }));
  };

  /* -------------------------------------------------------------- notes */

  const saveNote = (n: Note) => {
    update((p) => ({ ...p, notes: p.notes.some((x) => x.id === n.id) ? p.notes.map((x) => (x.id === n.id ? n : x)) : [...p.notes, n] }));
    setEditing(null);
  };
  const deleteNote = (id: string) => {
    const n = project.notes.find((x) => x.id === id);
    if (!n || !confirm(`Delete the note “${clip(n.title || n.text, 40)}”?`)) return;
    recoverableEdit('Note deleted.', (p) => ({ ...p, notes: p.notes.filter((x) => x.id !== id) }));
  };

  /* --------------------------------------------------------------- tour */

  const startTour = () => {
    const fresh = sampleProject();
    const target = tourTarget(fresh);
    if (!target) return;
    setConnectionNotice(null);
    setEditUndo(null);
    setWelcomeOpen(false);
    markWelcomeSeen();
    setMenuOpen(false);
    setPlusOpen(false);
    setAddHere(null);
    setSelected(null);
    setPreview(null);
    setEpoch((e) => e + 1);
    setResetNonce((n) => n + 1);
    if (tour) {
      // Already touring: start again from step 1. The sky put aside at the
      // start stays put aside, and still comes back at the end.
      setTourProject(fresh);
      setTour({ ...tour, ...target, step: 'idea' });
      return;
    }
    markTourSeen();
    setTourProject(fresh);
    setView('sky');
    setTour({ step: 'idea', ...target, ownAside: project.thesis.id !== fresh.thesis.id || !isPristine(project) });
  };

  /** Ends the tour. With restore, the sky from before the tour comes back. */
  const endTour = (restore: boolean) => {
    setConnectionNotice(null);
    setEditUndo(null);
    if (restore) {
      setEpoch((e) => e + 1);
      setResetNonce((n) => n + 1);
    } else if (tourProject) setSavedProject(tourProject);
    setTourProject(null);
    setTour(null);
    setSelected(null);
    setPreview(null);
  };

  // Step 5: once the card has gone, centre the gold star in the open sky.
  const flyAfterCard = useRef<string | null>(null);
  useEffect(() => {
    if (!flyAfterCard.current || sheetH !== 0) return;
    const id = flyAfterCard.current;
    flyAfterCard.current = null;
    setFlyTo({ id, nonce: Date.now() });
  }, [sheetH, tour?.step]);

  // Moving through the tour as the user does each thing.
  useEffect(() => {
    if (!tour) return;
    const read = countsAsRead(project.sources.find((s) => s.id === tour.sourceId)?.readingLevel ?? 'NOT_READ');
    if (tour.step === 'click' && selected === tour.claimId) setTour({ ...tour, step: 'read' });
    else if (tour.step === 'read' && read) {
      // Step 5's bubble is tall: the card steps aside, and the sky brings the
      // star that just turned gold to the middle of what is left. Back reopens it.
      setSelected(null);
      flyAfterCard.current = tour.claimId;
      setTour({ ...tour, step: 'missing' });
    }
    else if (tour.step === 'read' && selected !== tour.claimId) setTour({ ...tour, step: 'click' });
  }, [tour, selected, project.sources]);

  const tourBack = () => {
    if (!tour) return;
    if (tour.step === 'colour') setTour({ ...tour, step: 'idea' });
    else if (tour.step === 'click') setTour({ ...tour, step: 'colour' });
    else if (tour.step === 'read') {
      setSelected(null);
      setTour({ ...tour, step: 'click' });
    } else if (tour.step === 'missing') {
      // Back to step 4: the proof goes back to not read, so it can be marked again.
      update((p) => withReadingLevel(p, tour.sourceId, 'NOT_READ'));
      setSelected(tour.claimId);
      setTour({ ...tour, step: 'read' });
    }
  };
  const tourNext = () => {
    if (!tour) return;
    if (tour.step === 'idea') setTour({ ...tour, step: 'colour' });
    else if (tour.step === 'colour') {
      setTour({ ...tour, step: 'click' });
      setFlyTo({ id: tour.claimId, nonce: Date.now() });
    }
  };

  const tourHighlight = !tour ? null : tour.step === 'idea' ? 'thesis' : tour.step === 'click' ? tour.claimId : null;

  /* ------------------------------------------------------- the whole sky */

  const resetSkyView = () => {
    if (tour) endTour(true);
    setConnectionNotice(null);
    setEditUndo(null);
    setEpoch((e) => e + 1);
    setSelected(null);
    setPreview(null);
    setFocusSource(null);
    setAddHere(null);
    setFlyTo(null);
    flyAfterCard.current = null;
    setBursts({});
    setNewLinks({});
    setBorn({});
    setPlusOpen(false);
    setEditing(null);
    setResetNonce((n) => n + 1);
  };

  const closeSkies = (restoreFocus = true) => {
    setSkiesOpen(false);
    if (restoreFocus) requestAnimationFrame(() => menuButton.current?.focus());
  };

  const skyChangeFailed = () => {
    if (skiesOpen) closeSkies();
    setMessage('This browser could not save that change to your skies. Use the menu to save a copy of the current sky.');
  };

  const applySky = (next: PendingSky, replace = false) => {
    const result = changeSkies(() => replace && skyId
      ? storage.saveSky(skyId, next.project, savedProject)
      : storage.createSky(next.project));
    if (!result) return skyChangeFailed();
    resetSkyView();
    if (replace && !next.fromFile && skyId === result.id) {
      setEditUndo({ before: savedProject, after: result.project, text: 'Sky replaced.' });
    }
    if (!next.fromFile) setView('sky');
    if (next.editTitle) setEditing({ kind: 'thesis' });
    say(next.note);
  };

  const onOpenFile = async (e: ChangeEvent<HTMLInputElement>, replace = false) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const p = await readProjectFile(file);
      offerSky({
        project: p,
        note: `Opened ${file.name}: ${p.claims.length} points, ${p.sources.length} pieces of proof.`,
        fromFile: true,
      }, replace);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'That file could not be opened.');
    }
  };

  const offerSky = (next: PendingSky, replace = false) => {
    markWelcomeSeen();
    setWelcomeOpen(false);
    if (skyId && (replace || !isPristine(savedProject))) setPendingReplace(next);
    else applySky(next);
  };

  const startSky = (t: TemplateId) => {
    offerSky({
      project: templateProject(t),
      note: t === 'blank' ? 'A blank sky. Write your big idea, then tap empty sky to add points.' : 'Example points: tap any to change it, or tap empty sky to add your own.',
      editTitle: t === 'blank',
    });
  };

  const onSample = () => {
    offerSky({ project: sampleProject(), note: 'The sample: a real thesis, held to its own rules.' });
  };

  const switchSky = (id: string) => {
    if (!changeSkies(() => storage.selectSky(id))) return skyChangeFailed();
    closeSkies();
    resetSkyView();
    setView('sky');
  };

  const deleteSky = (id: string, title: string) => {
    if (!confirm(`Delete “${title || 'Untitled sky'}”? You can undo the most recent sky deletion from Skies.`)) return false;
    if (!changeSkies(() => storage.deleteSky(id))) {
      skyChangeFailed();
      return false;
    }
    if (id === skyId) {
      resetSkyView();
      setView('sky');
    }
    return true;
  };

  const restoreSky = () => {
    if (!changeSkies(storage.restoreSky)) return skyChangeFailed();
    if (!skyId) resetSkyView();
  };

  const closeWelcome = useCallback(() => {
    markWelcomeSeen();
    setWelcomeOpen(false);
    const back = welcomeFrom.current;
    welcomeFrom.current = null;
    if (back?.isConnected) requestAnimationFrame(() => back.focus());
  }, []);

  /** Opens the welcome: the three first choices, or straight to the templates. */
  const openWelcome = (mode: 'start' | 'choose', from: HTMLElement | null = null) => {
    welcomeFrom.current = from;
    setWelcomeMode(mode);
    setMenuOpen(false);
    setPlusOpen(false);
    setAddHere(null);
    setWelcomeOpen(true);
  };

  const goTo = (v: View) => {
    if (v !== 'sky' && tour && tour.step !== 'explore') endTour(tour.step === 'missing' ? tour.ownAside : true);
    setPreview(null);
    setMenuOpen(false);
    setPlusOpen(false);
    setAddHere(null);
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

  const onRowAction = (act: PlainAction, rowId: string) => {
    if (act.kind === 'read' && act.sourceId) showSource(act.sourceId);
    else if (act.kind === 'add-proof') setEditing({ kind: 'quick-proof', claimId: act.claimId });
    else if (act.kind === 'add-point') setEditing({ kind: 'quick-point', under: act.claimId });
    else setEditing({ kind: 'claim', id: rowId });
  };

  /* -------------------------------------------------------- take it away */

  const menuAct = (fn: () => void) => () => {
    setMenuOpen(false);
    fn();
  };
  const downloadMarkdown = () => downloadText(toMarkdown(project, a), `${fileBase(project)}.md`, 'text/markdown');
  const copySummary = async () => {
    const ok = await copyText(agentSummary(project, a));
    if (ok) say('Copied. This local summary is ready for your notes or an AI agent. Nothing was sent anywhere.');
    else setMessage('This browser would not let Asterism copy. Try Download as Markdown instead.');
  };
  const downloadPicture = async () => {
    try {
      await downloadSkyPicture(project, fileBase(project));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'The picture could not be made in this browser.');
    }
  };

  /* -------------------------------------------------- taps on the sky */

  const onTapEmpty = (world: StarPosition, screen: { x: number; y: number }) => {
    if (plusOpen) return setPlusOpen(false), false;
    if (selected) return select(null), false;
    if (addHere) return setAddHere(null), false;
    if (tour && tour.step !== 'explore') return false;
    setAddHere({ world, screen });
    return true;
  };
  const onViewGesture = useCallback(() => {
    setAddHere(null);
    setPlusOpen(false);
  }, []);

  // Escape closes the newest thing open (when no form is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.key !== 'Escape' || editing || welcomeOpen || pendingReplace || skiesOpen) return;
      if (menuOpen) setMenuOpen(false);
      else if (plusOpen) setPlusOpen(false);
      else if (addHere) setAddHere(null);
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
  const pr = progress(a);
  const centre = TEMPLATE_INFO[project.template].centre;
  const firstWeak = weakestFirst(project, a)[0];
  const firstMissing =
    firstWeak && a.byId[firstWeak.id].state !== 'HOLDS' ? { name: clip(claimName(firstWeak), 36), action: plainAction(project, a, firstWeak.id).label } : null;
  const touring = tour && tour.step !== 'explore' ? tour : null;

  return (
    <div className={`app ${sky ? 'on-sky' : 'on-page'}${pa ? ' is-previewing' : ''}${selected ? ' has-card' : ''}`}>
      <header className="bar">
        <div className="brand" aria-label="Asterism">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M12 1.5 13.3 10.7 22.5 12 13.3 13.3 12 22.5 10.7 13.3 1.5 12 10.7 10.7Z" fill="#f3d58a" />
          </svg>
          <b>ASTERISM</b>
        </div>
        <div className="top-left">
        <div className={`count-pill${pa ? ' previewing' : ''}`} data-testid="count-pill">
          <svg className="ring" viewBox="0 0 36 36" width="34" height="34" data-testid="progress-ring" data-pct={pr.pct} aria-hidden="true">
            <circle cx="18" cy="18" r="14" className="ring-track" />
            <circle cx="18" cy="18" r="14" className="ring-fill" pathLength={100} strokeDasharray={`${pr.pct} 100`} transform="rotate(-90 18 18)" />
            <text x="18" y="21.5" textAnchor="middle" className="ring-pct">
              {pr.pct}%
            </text>
          </svg>
          <span className="count-lines">
            <span className="count-plain" data-testid="count-plain">
              {pr.line}
            </span>
            <span className="count-line" key={pa ? `p-${countLine(pa.counts)}` : realCount} data-testid="count-top">
              {pa ? (
                <>
                  {realCount}{' '}
                  <span className="pv-to">
                    <span aria-hidden="true">→</span> <b>{countLine(pa.counts)}</b>
                  </span>
                </>
              ) : (
                realCount
              )}
            </span>
          </span>
        </div>
        {sky && (
          <button
            type="button"
            className="new-sky-pill"
            data-testid="new-sky"
            aria-label="New sky: pick a template"
            title="Start a new sky from a template"
            onClick={(e) => {
              // Always a way back to the templates: a preview is dropped (it was never
              // saved), and a tour ends the way "Start my own" ends it, putting back
              // the sky from before the tour.
              const from = e.currentTarget;
              if (tour) endTour(true);
              if (preview) setPreview(null);
              openWelcome('choose', from);
            }}
          >
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <rect x="1.5" y="1.5" width="5" height="5" rx="1.2" />
              <rect x="9.5" y="1.5" width="5" height="5" rx="1.2" />
              <rect x="1.5" y="9.5" width="5" height="5" rx="1.2" />
              <rect x="9.5" y="9.5" width="5" height="5" rx="1.2" />
            </svg>
            <span>New sky</span>
          </button>
        )}
        </div>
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
          <button ref={menuButton} type="button" className="menu-btn" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
              <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
          {menuOpen && (
            <>
              <div className="menu-scrim" onClick={() => setMenuOpen(false)} />
              <div className="menu" role="menu" aria-label="Sky menu">
                <button role="menuitem" type="button" onClick={menuAct(() => setSkiesOpen(true))}>
                  Skies
                </button>
                <button role="menuitem" type="button" onClick={menuAct(() => openWelcome('start'))}>
                  Start a new sky
                </button>
                <button role="menuitem" type="button" onClick={menuAct(() => openWelcome('start'))}>
                  What is this?
                </button>
                <button role="menuitem" type="button" onClick={menuAct(onSample)}>
                  Load the sample
                </button>
                <hr />
                <button role="menuitem" type="button" onClick={menuAct(() => downloadProject(project))}>
                  Save a copy (.json)
                </button>
                <button role="menuitem" type="button" onClick={menuAct(() => fileInput.current?.click())}>
                  Open a file
                </button>
                {skyId && (
                  <button role="menuitem" type="button" onClick={menuAct(() => replaceInput.current?.click())}>
                    Replace from a file
                  </button>
                )}
                <hr />
                <p className="menu-head">Take it with you</p>
                <button role="menuitem" type="button" onClick={menuAct(downloadMarkdown)}>
                  Download as Markdown (.md)
                </button>
                <button role="menuitem" type="button" onClick={menuAct(copySummary)}>
                  Copy local summary (for notes or an AI agent)
                </button>
                <p className="menu-note">Made on your device. Asterism sends nothing anywhere.</p>
                <button role="menuitem" type="button" onClick={menuAct(downloadPicture)}>
                  Download Sky picture (.png)
                </button>
                <hr />
                <button role="menuitem" type="button" onClick={startTour}>
                  Take the tour
                </button>
                {hasMoved && (
                  <button role="menuitem" type="button" onClick={menuAct(() => recoverableEdit('Star positions reset.', (p) => ({ ...p, starPositions: {} })))}>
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
          <input ref={replaceInput} type="file" accept=".json,application/json" hidden onChange={(e) => void onOpenFile(e, true)} />
        </div>
      </header>

      {newerSky ? (
        <p className="storage-warn" role="alert" data-testid="newer-sky">
          {NEWER_SKY_MESSAGE}
        </p>
      ) : !saved && (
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
            topExtra={(touring ? 230 : 0) + (pa ? (window.innerWidth < 720 ? 120 : 56) : 0) + (tour?.step === 'explore' ? 52 : 0)}
            idea={{
              kicker: `${centre.toUpperCase()} · ${(pa ?? a).thesis.state}`,
              text: project.thesis.title || 'Tap here to write your big idea',
            }}
            bursts={bursts}
            newLinks={newLinks}
            born={born}
            pendingSpot={addHere?.world ?? null}
            bottomLeft={
              <div className="left-stack">
                <button
                  type="button"
                  className={`legend-pill${legendOpen ? ' open' : ''}`}
                  aria-expanded={legendOpen}
                  aria-label={legendOpen ? 'Hide the colour key' : 'Show the colour key'}
                  data-testid="legend"
                  onClick={() => {
                    setLegendShown(!legendOpen);
                    setLegendOpen((o) => !o);
                  }}
                >
                  {(['HOLDS', 'THIN', 'OPEN'] as ClaimState[]).map((st) => (
                    <span key={st} className="lg-item">
                      <i className={`lg lg-${st.toLowerCase()}`} />
                      {legendOpen && <span>{STATE_SHORT[st]}</span>}
                    </span>
                  ))}
                  {!legendOpen && <span className="lg-key">Key</span>}
                </button>
                {legendOpen && <span className="legend-limit">Gold means proof you marked read; Asterism cannot verify whether it is true or credible.</span>}
                <button type="button" className="tour-pill" onClick={startTour} data-testid="tour-pill" aria-label="Take the tour">
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                    <path d="M12 2.5 13.3 10.7 21.5 12 13.3 13.3 12 21.5 10.7 13.3 2.5 12 10.7 10.7Z" fill="currentColor" />
                  </svg>
                  <span className="tp-text">Take the tour</span>
                </button>
              </div>
            }
            bottomCentre={
              <div className="plus-wrap">
                {plusOpen && (
            <div className="plus-menu" role="menu" aria-label="Add">
                    <button role="menuitem" type="button" onClick={() => (setPlusOpen(false), setEditing({ kind: 'quick-point' }))}>
                      <b>Add a point</b>
                      <span>Something your big idea rests on</span>
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className={`plus-btn${plusOpen ? ' open' : ''}`}
                  aria-label="Add"
                  aria-expanded={plusOpen}
                  data-testid="plus"
                  onClick={() => {
                    setAddHere(null);
                    setPlusOpen((o) => !o);
                  }}
                >
                  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            }
            onSelect={select}
            onMoveStar={moveStar}
            onConnect={connect}
            onTapEmpty={onTapEmpty}
            onViewGesture={onViewGesture}
            quiet={!!touring}
          />
          <p className="sr" data-testid="count" aria-live="polite">
            {realCount}
          </p>

          <div className="float-top">
            {/* The big idea's sentence sits under its star; the heading is for screen readers. */}
            <h1 className="sr">{project.thesis.title || 'No big idea written yet'}</h1>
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
            {tour?.step === 'explore' && (
              <div className="explore-banner" role="status" data-testid="explore-banner">
                <span>Exploring the sample. Your own sky is safe.</span>
                <button type="button" className="btn small pri" onClick={() => endTour(true)}>
                  Back to my sky
                </button>
              </div>
            )}
          </div>

          {addHere && <AddHere screen={addHere.screen} onAdd={(text) => addPoint(newPoint(project, text), null, addHere.world)} onCancel={() => setAddHere(null)} />}

          {touring && (
            <TourBubble
              step={touring.step as Exclude<TourStep, 'explore'>}
              countText={realCount}
              firstMissing={firstMissing}
              onNext={tourNext}
              onBack={tourBack}
              onSkip={() => endTour(true)}
              onUndo={() => endTour(true)}
              onStartOwn={() => {
                endTour(true);
                openWelcome('start');
              }}
              onKeep={() => (tour!.ownAside ? setTour({ ...tour!, step: 'explore' }) : endTour(false))}
            />
          )}

          {selected && (
            <BottomSheet
              label={selectedClaim ? `Point: ${claimName(selectedClaim)}` : 'Your big idea'}
              onClose={() => select(null)}
              onHeight={onSheetHeight}
              clearOf={touring ? '[data-testid="tour"]' : undefined}
            >
              {selected === 'thesis' ? (
                <ThesisCard
                  project={project}
                  a={a}
                  onOpen={openAndFly}
                  onAddClaim={() => setEditing({ kind: 'quick-point' })}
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
                  onAddProof={() => setEditing({ kind: 'quick-proof', claimId: selected })}
                  onAddNote={() => setEditing({ kind: 'note', claimId: selected })}
                  onEditNote={(id) => setEditing({ kind: 'note', id })}
                  onDeleteNote={deleteNote}
                  onNextAction={(act) => onRowAction(act, selected)}
                  onRemoveLink={(id) => removeConnection(selected, id)}
                />
              )}
            </BottomSheet>
          )}
        </div>
      ) : (
        <main className="page">
          <div className="page-thesis">
            <p className="kicker">{centre}</p>
            <h1 className="thesis-title">
              {project.thesis.title || <span className="fine">No big idea written yet.</span>}{' '}
              <button type="button" className="btn ghost small" onClick={() => setEditing({ kind: 'thesis' })}>
                Edit
              </button>
            </h1>
          </div>
          {tour?.step === 'explore' && (
            <p className="message" role="status">
              Exploring the sample. Your own sky is safe.{' '}
              <button type="button" className="btn small pri" onClick={() => endTour(true)}>
                Back to my sky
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
              onAction={onRowAction}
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
              <b>Your work is kept only in this browser.</b> If you clear your browser data, it is gone unless you saved a copy as a
              file (menu → Save a copy).
            </p>
            <p className="fine">Asterism writes nothing for you and sends nothing anywhere. States come from fixed rules, not a model.</p>
          </footer>
        </main>
      )}

      {(flash || message || connectionNotice || canUndoEdit) && (
        <div className={`notices${sky ? '' : ' on-page'}`} style={sky ? { bottom: sheetH + 92 + (plusOpen ? 96 : 0) } : undefined}>
          {message && (
            <p className="toast" role="status" data-testid="message">
              {message}{' '}
              <button type="button" className="btn ghost small" onClick={() => setMessage(null)}>
                OK
              </button>
            </p>
          )}
          {flash && (
            <p className="toast flash" role="status" key={flash.t} data-testid="flash">
              {flash.text}
            </p>
          )}
          {connectionNotice && (
            // Stays visible (lifted above the Add menu) so its Undo can still be tapped.
            <p className="toast conn-toast" role="status" data-testid="connection-notice">
              {connectionNotice.text}{' '}
              {connectionNotice.undo && <button type="button" className="linkish" onClick={undoConnection}>Undo</button>}
            </p>
          )}
          {canUndoEdit && (
            <p className="toast conn-toast" role="status" data-testid="edit-notice">
              {editUndo.text}{' '}
              <button type="button" className="linkish" onClick={() => {
                setProject(editUndo.before);
                setEditUndo(null);
                say('Change undone.');
              }}>Undo</button>
            </p>
          )}
        </div>
      )}

      {skiesOpen && (
        <Skies
          skies={storage.listSkies()}
          currentId={skyId}
          deletedTitle={deletedTitle}
          onOpen={switchSky}
          onDelete={deleteSky}
          onRestore={restoreSky}
          onClose={closeSkies}
          onNew={() => {
            closeSkies(false);
            if (tour) endTour(true);
            if (preview) setPreview(null);
            openWelcome('choose', menuButton.current);
          }}
        />
      )}
      {welcomeOpen && <Welcome key={welcomeMode} choosing={welcomeMode === 'choose'} onPick={startSky} onTour={startTour} onSample={onSample} onClose={closeWelcome} />}
      {pendingReplace && (
        <ReplaceDialog
          fromFile={pendingReplace.fromFile}
          onBackup={() => downloadProject(savedProject)}
          onCancel={() => {
            setPendingReplace(null);
            const back = welcomeFrom.current?.isConnected ? welcomeFrom.current : menuButton.current;
            welcomeFrom.current = null;
            back?.focus();
          }}
          onApply={(replace) => {
            setPendingReplace(null);
            welcomeFrom.current = null;
            menuButton.current?.focus();
            applySky(pendingReplace, replace);
          }}
        />
      )}

      {editing?.kind === 'claim' && (
        <ClaimForm
          project={project}
          claim={editing.id ? project.claims.find((c) => c.id === editing.id) : undefined}
          onSave={saveClaim}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'quick-point' && (
        <QuickPointForm project={project} under={editing.under} onSave={(c, up) => addPoint(c, up)} onClose={() => setEditing(null)} />
      )}
      {editing?.kind === 'source' && (
        <SourceForm
          project={project}
          source={editing.id ? project.sources.find((s) => s.id === editing.id) : undefined}
          onSave={saveSource}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'quick-proof' && (
        <QuickProofForm project={project} claimId={editing.claimId} onSave={saveSource} onClose={() => setEditing(null)} />
      )}
      {editing?.kind === 'note' && (
        <NoteForm
          project={project}
          note={editing.id ? project.notes.find((n) => n.id === editing.id) : undefined}
          claimId={editing.claimId}
          onSave={saveNote}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'thesis' && (
        <ThesisForm
          title={project.thesis.title}
          centre={centre}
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

/** A point of your own: it rests on points or proof, so either can make it solid. */
function newPoint(project: Project, text: string): Claim {
  return { id: newId('c'), thesisId: project.thesis.id, text: text.trim(), label: '', type: 'MINE', restsOnClaimIds: [], sourceIds: [] };
}

function ReplaceDialog({ fromFile, onBackup, onCancel, onApply }: {
  fromFile?: boolean;
  onBackup: () => void;
  onCancel: () => void;
  onApply: (replace: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [backedUp, setBackedUp] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    cancelButton.current?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal replace-modal"
      aria-labelledby="replace-title"
      onCancel={(e) => {
        e.preventDefault();
        e.currentTarget.close();
        onCancel();
      }}
    >
      <h2 id="replace-title">Keep a copy of this sky?</h2>
      <p>{fromFile
        ? 'Open the file as a new sky, or download a backup before replacing the current sky.'
        : 'Keep the current sky and start another, or download a backup before replacing it.'}</p>
      <div className="form-actions">
        <button type="button" className="btn pri" onClick={() => { ref.current?.close(); onApply(false); }}>Keep both</button>
        <button type="button" className="btn" onClick={() => { onBackup(); setBackedUp(true); }}>Download .json backup</button>
        <button type="button" className="btn" disabled={fromFile && !backedUp} onClick={() => { ref.current?.close(); onApply(true); }}>Replace</button>
        <button ref={cancelButton} type="button" className="btn" onClick={() => { ref.current?.close(); onCancel(); }}>Cancel</button>
      </div>
    </dialog>
  );
}

/** "Add a point here?": a small glass prompt where the sky was tapped (top of the screen on phones). */
function AddHere({ screen, onAdd, onCancel }: { screen: { x: number; y: number }; onAdd: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onAdd(text);
  };
  const w = typeof window !== 'undefined' ? window.innerWidth : 1000;
  const left = Math.min(Math.max(screen.x, 170), w - 170);
  const below = screen.y < 260;
  return (
    <form
      className={`add-here${below ? ' below' : ''}`}
      style={{ left, top: screen.y }}
      onSubmit={submit}
      data-testid="add-here"
      role="dialog"
      aria-label="Add a point here?"
    >
      <p className="add-here-q">Add a point here?</p>
      <input
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Your point"
        placeholder="e.g. Customers want this"
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      />
      <div className="add-here-actions">
        <button type="button" className="btn small ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn small pri" disabled={!text.trim()}>
          Add point
        </button>
      </div>
    </form>
  );
}
