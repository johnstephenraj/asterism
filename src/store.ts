/*
 * Persistence. The whole thesis lives in this browser's localStorage under
 * one key. Nothing is sent anywhere. A saved .json file is the only backup.
 */
import { useEffect, useState } from 'react';
import { type Project, normalizeProject } from './model';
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

/** Returns false if the browser refused to store it (full, or blocked). */
export function storeProject(p: Project): boolean {
  try {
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

export function fileName(p: Project): string {
  const slug = p.thesis.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .split('-')
    .filter(Boolean)
    .slice(0, 6)
    .join('-');
  const day = new Date().toISOString().slice(0, 10);
  return `asterism-${slug || 'thesis'}-${day}.json`;
}

export function downloadProject(p: Project): void {
  const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(p);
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
    localStorage.removeItem(TOUR_SNAPSHOT_KEY);
  } catch {
    /* ignore */
  }
}
