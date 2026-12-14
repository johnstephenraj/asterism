/*
 * The storage adapter. This is the only file that touches localStorage.
 * Everything else (store.ts, App, views) goes through `storage` below, so a
 * different backing store later means replacing this one file.
 *
 * The format is exactly what Step 4.1 shipped: one JSON sky under
 * "asterism.project.v1" with schemaVersion 1. A sky written by a newer
 * Asterism is never overwritten or removed.
 */
import { type Project, hasNewerSchema, normalizeProject } from './model';

export const STORAGE_KEY = 'asterism.project.v1';
export const TOUR_SNAPSHOT_KEY = 'asterism.tour.snapshot.v1';

/** Where a whole sky can be kept: the user's sky, or the one put aside during the tour. */
export type SkySlot = 'sky' | 'tour-snapshot';

const SLOT_KEYS: Record<SkySlot, string> = { sky: STORAGE_KEY, 'tour-snapshot': TOUR_SNAPSHOT_KEY };

export type LoadResult =
  | { kind: 'empty' }
  | { kind: 'ok'; project: Project }
  /** Made by a newer Asterism. Left exactly as it is. */
  | { kind: 'newer' }
  /** Not readable (broken JSON, not a sky, or storage blocked). */
  | { kind: 'unreadable' };

/** saved; newer = a newer sky is there and was kept; refused = the browser would not store it. */
export type SaveResult = 'saved' | 'newer' | 'refused';

export interface StorageAdapter {
  load(slot?: SkySlot): LoadResult;
  save(project: Project, slot?: SkySlot): SaveResult;
  /** Forget a slot. A newer sky is never removed. */
  clear(slot: SkySlot): void;
  /** The .json backup text for a sky. */
  export(project: Project): string;
  /** A sky from .json backup text. Throws an Error with a plain message when it cannot open. */
  import(text: string): Project;
  /**
   * Small preferences and the draft: plain strings, never part of the record.
   * `ifBlocked` is returned when the browser refuses storage altogether.
   */
  getPref(key: string, ifBlocked?: string | null): string | null;
  setPref(key: string, value: string): void;
}

/** Read at call time, so tests can swap the global and a blocked storage only fails the call. */
const ls = (): Storage => globalThis.localStorage;

function rawIsNewer(raw: string | null): boolean {
  if (raw === null) return false;
  try {
    return hasNewerSchema(JSON.parse(raw));
  } catch {
    return false;
  }
}

export const localStorageAdapter: StorageAdapter = {
  load(slot = 'sky') {
    let raw: string | null;
    try {
      raw = ls().getItem(SLOT_KEYS[slot]);
    } catch {
      return { kind: 'unreadable' };
    }
    if (!raw) return { kind: 'empty' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { kind: 'unreadable' };
    }
    if (hasNewerSchema(parsed)) return { kind: 'newer' };
    try {
      return { kind: 'ok', project: normalizeProject(parsed) };
    } catch {
      return { kind: 'unreadable' };
    }
  },

  save(project, slot = 'sky') {
    try {
      const key = SLOT_KEYS[slot];
      if (rawIsNewer(ls().getItem(key))) return 'newer';
      ls().setItem(key, JSON.stringify(project));
      return 'saved';
    } catch {
      return 'refused';
    }
  },

  clear(slot) {
    try {
      const key = SLOT_KEYS[slot];
      if (rawIsNewer(ls().getItem(key))) return;
      ls().removeItem(key);
    } catch {
      /* ignore */
    }
  },

  export(project) {
    return JSON.stringify(project, null, 2);
  },

  import(text) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('This file is not valid JSON, so it cannot be an Asterism thesis.');
    }
    return normalizeProject(parsed);
  },

  getPref(key, ifBlocked = null) {
    try {
      return ls().getItem(key);
    } catch {
      return ifBlocked;
    }
  },

  setPref(key, value) {
    try {
      ls().setItem(key, value);
    } catch {
      /* ignore: preferences are a convenience, not part of the record */
    }
  },
};

/** The adapter the app uses today. */
export const storage: StorageAdapter = localStorageAdapter;
