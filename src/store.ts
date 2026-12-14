/*
 * Persistence. The whole thesis lives in this browser's localStorage under
 * one key. Nothing is sent anywhere. A saved .json file is the only backup.
 */
import { useEffect, useState } from 'react';
import { type Project, hasNewerSchema, normalizeProject } from './model';
import { sampleProject } from './sample';

export const STORAGE_KEY = 'asterism.project.v1';
const DRAFT_KEY = 'asterism.draft.v1';

export function loadProject(): Project {
  // A tour was left halfway: put back the thesis from before it.
  // (App clears the snapshot once it has loaded.)
  const interrupted = peekTourSnapshot();
  if (interrupted) return interrupted;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeProject(JSON.parse(raw));
  } catch {
    // Unreadable storage: fall back to the sample rather than crash.
  }
  return sampleProject();
}

/** Preserve an unreadable newer sky even when the app displays a fallback. */
function storedSkyIsNewer(key: string): boolean {
  const raw = localStorage.getItem(key);
  if (raw === null) return false;
  try {
    return hasNewerSchema(JSON.parse(raw));
  } catch {
    return false;
  }
}

/** Returns false when storage failed or already holds a newer sky. */
export function storeProject(p: Project): boolean {
  try {
    if (storedSkyIsNewer(STORAGE_KEY)) return false;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export function useProject() {
  const [project, setProject] = useState<Project>(loadProject);
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    setSaved(storeProject(project));
  }, [project]);
  return { project, setProject, saved };
}

export function loadDraft(): string | null {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

export function storeDraft(text: string): void {
  try {
    localStorage.setItem(DRAFT_KEY, text);
  } catch {
    /* ignore: the draft is a convenience, not part of the record */
  }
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
  downloadText(JSON.stringify(p, null, 2), fileName(p), 'application/json');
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
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON, so it cannot be an Asterism thesis.');
  }
  return normalizeProject(parsed);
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

function flag(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function setFlag(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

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
const TOUR_SNAPSHOT_KEY = 'asterism.tour.snapshot.v1';

export function tourSeen(): boolean {
  try {
    return localStorage.getItem(TOUR_KEY) === 'seen';
  } catch {
    return true; // storage blocked: never nag
  }
}

export function markTourSeen(): void {
  try {
    localStorage.setItem(TOUR_KEY, 'seen');
  } catch {
    /* ignore */
  }
}

/**
 * The thesis that was open when the tour started. The tour runs on a fresh
 * sample; this is kept so it can be put back even if the tab is closed
 * halfway through the tour.
 */
export function saveTourSnapshot(p: Project): void {
  try {
    if (storedSkyIsNewer(TOUR_SNAPSHOT_KEY)) return;
    localStorage.setItem(TOUR_SNAPSHOT_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function peekTourSnapshot(): Project | null {
  try {
    const raw = localStorage.getItem(TOUR_SNAPSHOT_KEY);
    return raw ? normalizeProject(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function clearTourSnapshot(): void {
  try {
    if (storedSkyIsNewer(TOUR_SNAPSHOT_KEY)) return;
    localStorage.removeItem(TOUR_SNAPSHOT_KEY);
  } catch {
    /* ignore */
  }
}
