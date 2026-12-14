/*
 * The app's side of persistence: the React hook, the .json file and
 * clipboard helpers, and the small preferences. None of it touches
 * localStorage; everything goes through the storage adapter in storage.ts.
 * Nothing is sent anywhere. A saved .json file is the only backup.
 */
import { useEffect, useState } from 'react';
import { type Project } from './model';
import { sampleProject } from './sample';
import { STORAGE_KEY, storage } from './storage';

export { STORAGE_KEY };
const DRAFT_KEY = 'asterism.draft.v1';

/** Shown, instead of the storage-refused warning, while a newer sky is kept in this browser. */
export const NEWER_SKY_MESSAGE =
  'The sky saved in this browser was made by a newer version of Asterism, so it can’t open here yet. ' +
  'It is unchanged, and nothing you do here will be saved over it.';

/** The sky to open, and whether a newer sky in storage had to be left alone. */
export function loadProjectState(): { project: Project; newerSky: boolean } {
  // A tour was left halfway: put back the thesis from before it.
  // (App clears the snapshot once it has loaded.)
  const interrupted = peekTourSnapshot();
  const stored = storage.load('sky');
  const newerSky = stored.kind === 'newer';
  if (interrupted) return { project: interrupted, newerSky };
  // Empty, unreadable or newer storage: fall back to the sample rather than crash.
  return { project: stored.kind === 'ok' ? stored.project : sampleProject(), newerSky };
}

export function loadProject(): Project {
  return loadProjectState().project;
}

/** Returns false when storage failed or already holds a newer sky. */
export function storeProject(p: Project): boolean {
  return storage.save(p) === 'saved';
}

export function useProject() {
  const [initial] = useState(loadProjectState);
  const [project, setProject] = useState<Project>(initial.project);
  const [saved, setSaved] = useState(true);
  const [newerSky, setNewerSky] = useState(initial.newerSky);
  useEffect(() => {
    const result = storage.save(project);
    setSaved(result === 'saved');
    setNewerSky(result === 'newer');
  }, [project]);
  return { project, setProject, saved, newerSky };
}

export function loadDraft(): string | null {
  return storage.getPref(DRAFT_KEY);
}

export function storeDraft(text: string): void {
  storage.setPref(DRAFT_KEY, text);
}

/* ------------------------------------------------------------------ files */

/** "asterism-we-should-launch-in-march-2026-12-11", without an extension. */
export function fileBase(p: Project): string {
  const slug = p.thesis.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .split('-')
    .filter(Boolean)
    .slice(0, 6)
    .join('-');
  const day = new Date().toISOString().slice(0, 10);
  return `asterism-${slug || 'sky'}-${day}`;
}

export function fileName(p: Project): string {
  return `${fileBase(p)}.json`;
}

export function downloadProject(p: Project): void {
  downloadText(storage.export(p), fileName(p), 'application/json');
}

export function downloadText(text: string, name: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readProjectFile(file: File): Promise<Project> {
  return storage.import(await file.text());
}

/** Copies text to the clipboard. Returns false if the browser refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older or locked-down browsers: the hidden-textarea way.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/* ------------------------------------------------------ small preferences */

const flag = (key: string) => storage.getPref(key);
const setFlag = (key: string, value: string) => storage.setPref(key, value);

const WELCOME_KEY = 'asterism.welcome.v1';
const LEGEND_KEY = 'asterism.legend.v1';
const CONNECT_HINT_KEY = 'asterism.connect-hint.v1';

/** The "pick your sky" panel was dismissed once: it does not open by itself again. */
export function welcomeSeen(): boolean {
  return flag(WELCOME_KEY) === 'seen';
}
export function markWelcomeSeen(): void {
  setFlag(WELCOME_KEY, 'seen');
}
export function legendShown(): boolean {
  return flag(LEGEND_KEY) !== 'hidden';
}
export function setLegendShown(shown: boolean): void {
  setFlag(LEGEND_KEY, shown ? 'shown' : 'hidden');
}
export function connectHintSeen(): boolean {
  return flag(CONNECT_HINT_KEY) === 'seen';
}
export function markConnectHintSeen(): void {
  setFlag(CONNECT_HINT_KEY, 'seen');
}

/* ------------------------------------------------------------------- tour */

const TOUR_KEY = 'asterism.tour.v1';

export function tourSeen(): boolean {
  return storage.getPref(TOUR_KEY, 'seen') === 'seen'; // storage blocked: never nag
}

export function markTourSeen(): void {
  setFlag(TOUR_KEY, 'seen');
}

/**
 * The thesis that was open when the tour started. The tour runs on a fresh
 * sample; this is kept so it can be put back even if the tab is closed
 * halfway through the tour.
 */
export function saveTourSnapshot(p: Project): void {
  storage.save(p, 'tour-snapshot'); // a newer snapshot is kept as it is
}

export function peekTourSnapshot(): Project | null {
  const snap = storage.load('tour-snapshot');
  return snap.kind === 'ok' ? snap.project : null;
}

export function clearTourSnapshot(): void {
  storage.clear('tour-snapshot');
}
