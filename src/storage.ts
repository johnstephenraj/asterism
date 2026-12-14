/*
 * The only code that touches localStorage. The collection is authoritative:
 * one write changes the current sky, its contents and any deletion recovery.
 * The old key also holds a version-1 copy of the current sky for existing readers.
 */
import { type Project, hasNewerSchema, newId, normalizeProject } from './model';
import { assess } from './rules';

export const STORAGE_KEY = 'asterism.project.v1';
export const SKIES_KEY = 'asterism.skies.v1';
export const TOUR_SNAPSHOT_KEY = 'asterism.tour.snapshot.v1';

type SkySlot = 'sky' | 'tour-snapshot';

export type LoadResult =
  | { kind: 'empty' }
  | { kind: 'ok'; project: Project }
  | { kind: 'newer' }
  | { kind: 'unreadable' };

export type SaveResult = 'saved' | 'newer' | 'refused';

interface SkyEntry {
  id: string;
  updatedAt: string;
  project: Project;
}

export interface SkySummary {
  id: string;
  title: string;
  updatedAt: string;
  counts: ReturnType<typeof assess>['counts'];
}

interface Collection {
  version: 1;
  currentId: string | null;
  skies: SkyEntry[];
  deleted: { entry: SkyEntry; index: number } | null;
}

type CollectionRead = { collection: Collection; needsMigration: boolean } | 'newer' | 'unreadable';

export type CurrentSky =
  | { kind: 'ok'; entry: SkyEntry | null; deletedTitle: string | null }
  | { kind: 'newer' | 'unreadable' };

export interface StorageAdapter {
  initializeSkies(sample: Project): SaveResult;
  currentSky(): CurrentSky;
  listSkies(): SkySummary[];
  loadSky(id: string): Project | null;
  selectSky(id: string): SaveResult;
  createSky(project: Project): SaveResult;
  saveSky(id: string, project: Project, expected?: Project): SaveResult;
  deleteSky(id: string): SaveResult;
  restoreSky(): SaveResult;
  load(slot?: SkySlot): LoadResult;
  save(project: Project, slot?: SkySlot): SaveResult;
  clear(slot: SkySlot): void;
  export(project: Project): string;
  import(text: string): Project;
  getPref(key: string, ifBlocked?: string | null): string | null;
  setPref(key: string, value: string): void;
}

const ls = (): Storage => globalThis.localStorage;
const currentEntry = (collection: Collection) => collection.skies.find((sky) => sky.id === collection.currentId) ?? collection.skies[0] ?? null;
const timestamp = () => new Date().toISOString();

function readProject(raw: string | null): LoadResult {
  if (raw === null) return { kind: 'empty' };
  try {
    const value: unknown = JSON.parse(raw);
    if (hasNewerSchema(value)) return { kind: 'newer' };
    return { kind: 'ok', project: normalizeProject(value) };
  } catch {
    return { kind: 'unreadable' };
  }
}

function readCollection(): CollectionRead {
  try {
    const legacy = readProject(ls().getItem(STORAGE_KEY));
    if (legacy.kind === 'newer') return 'newer';

    const raw = ls().getItem(SKIES_KEY);
    if (raw === null) {
      // Step 4.2 stored tour edits in the active slot. Recover its original sky
      // before migrating if a tour was interrupted.
      const snapshot = readProject(ls().getItem(TOUR_SNAPSHOT_KEY));
      const previous = snapshot.kind === 'ok' ? snapshot : legacy;
      const entry = previous.kind === 'ok'
        ? { id: 'sky-original', project: previous.project, updatedAt: timestamp() }
        : null;
      return {
        collection: { version: 1, currentId: entry?.id ?? null, skies: entry ? [entry] : [], deleted: null },
        needsMigration: true,
      };
    }

    const collection: Collection = JSON.parse(raw);
    if (collection?.version > 1) return 'newer';
    if (collection?.version !== 1 || !Array.isArray(collection.skies) ||
        (collection.currentId !== null && typeof collection.currentId !== 'string')) return 'unreadable';
    const entries = collection.deleted ? [...collection.skies, collection.deleted.entry] : collection.skies;
    if (entries.some((entry) => hasNewerSchema(entry?.project))) return 'newer';
    if (collection.deleted !== null &&
        (!Number.isInteger(collection.deleted?.index) || collection.deleted.index < 0)) return 'unreadable';
    const ids = new Set<string>();
    for (const entry of entries) {
      if (typeof entry?.id !== 'string' || !entry.id || ids.has(entry.id) || typeof entry.updatedAt !== 'string') return 'unreadable';
      entry.project = normalizeProject(entry.project);
      ids.add(entry.id);
    }
    return { collection, needsMigration: false };
  } catch {
    return 'unreadable';
  }
}

function writeCollection(collection: Collection): SaveResult {
  try {
    ls().setItem(SKIES_KEY, JSON.stringify(collection));
  } catch {
    return 'refused';
  }

  // The compatibility copy is best effort. The collection already contains
  // the complete transaction, including the active selection and Undo.
  try {
    const legacy = readProject(ls().getItem(STORAGE_KEY));
    if (legacy.kind === 'empty' || legacy.kind === 'ok') {
      const entry = currentEntry(collection);
      if (entry) ls().setItem(STORAGE_KEY, JSON.stringify(entry.project));
      else ls().removeItem(STORAGE_KEY);
    }
  } catch {
    /* The collection is already saved. */
  }
  return 'saved';
}

function appendSky(collection: Collection, project: Project) {
  let id: string;
  do {
    id = newId('sky');
  } while (collection.skies.some((sky) => sky.id === id) || collection.deleted?.entry.id === id);
  collection.skies.push({ id, project, updatedAt: timestamp() });
  collection.currentId = id;
}

function changeCollection(change: (collection: Collection) => boolean): SaveResult {
  const result = readCollection();
  if (typeof result === 'string') return result === 'newer' ? 'newer' : 'refused';
  if (!change(result.collection)) return 'refused';
  return writeCollection(result.collection);
}

export const storage: StorageAdapter = {
  initializeSkies(sample) {
    const result = readCollection();
    if (typeof result === 'string') return result === 'newer' ? 'newer' : 'refused';
    if (!result.needsMigration) return 'saved';
    if (!currentEntry(result.collection)) appendSky(result.collection, sample);
    const saved = writeCollection(result.collection);
    if (saved === 'saved') storage.clear('tour-snapshot');
    return saved;
  },

  currentSky() {
    const result = readCollection();
    if (typeof result === 'string') return { kind: result };
    return {
      kind: 'ok',
      entry: currentEntry(result.collection),
      deletedTitle: result.collection.deleted ? result.collection.deleted.entry.project.thesis.title : null,
    };
  },

  listSkies() {
    const result = readCollection();
    if (typeof result === 'string') return [];
    return result.collection.skies.map(({ id, updatedAt, project }) => ({
      id, updatedAt, title: project.thesis.title, counts: assess(project).counts,
    }));
  },

  loadSky(id) {
    const result = readCollection();
    if (typeof result === 'string') return null;
    return result.collection.skies.find((sky) => sky.id === id)?.project ?? null;
  },

  selectSky(id) {
    return changeCollection((collection) => {
      if (!collection.skies.some((sky) => sky.id === id)) return false;
      collection.currentId = id;
      return true;
    });
  },

  createSky(project) {
    return changeCollection((collection) => {
      appendSky(collection, project);
      return true;
    });
  },

  saveSky(id, project, expected) {
    return changeCollection((collection) => {
      const entry = collection.skies.find((sky) => sky.id === id);
      if (!entry) return false;
      if (expected && JSON.stringify(entry.project) !== JSON.stringify(normalizeProject(expected))) return false;
      Object.assign(entry, { project, updatedAt: timestamp() });
      return true;
    });
  },

  deleteSky(id) {
    return changeCollection((collection) => {
      const index = collection.skies.findIndex((sky) => sky.id === id);
      if (index < 0) return false;
      const currentId = currentEntry(collection)?.id;
      const [entry] = collection.skies.splice(index, 1);
      collection.deleted = { entry, index };
      collection.currentId = currentId === id ? collection.skies[0]?.id ?? null : currentId ?? null;
      return true;
    });
  },

  restoreSky() {
    return changeCollection((collection) => {
      if (!collection.deleted) return false;
      const { entry, index } = collection.deleted;
      collection.skies.splice(index, 0, entry);
      collection.currentId ??= entry.id;
      collection.deleted = null;
      return true;
    });
  },

  load(slot = 'sky') {
    if (slot === 'tour-snapshot') {
      try {
        return readProject(ls().getItem(TOUR_SNAPSHOT_KEY));
      } catch {
        return { kind: 'unreadable' };
      }
    }
    const current = storage.currentSky();
    if (current.kind !== 'ok') return { kind: current.kind };
    return current.entry ? { kind: 'ok', project: current.entry.project } : { kind: 'empty' };
  },

  save(project, slot = 'sky') {
    if (slot === 'tour-snapshot') {
      try {
        if (readProject(ls().getItem(TOUR_SNAPSHOT_KEY)).kind === 'newer') return 'newer';
        ls().setItem(TOUR_SNAPSHOT_KEY, JSON.stringify(project));
        return 'saved';
      } catch {
        return 'refused';
      }
    }
    return changeCollection((collection) => {
      const entry = currentEntry(collection);
      if (entry) Object.assign(entry, { project, updatedAt: timestamp() });
      else appendSky(collection, project);
      return true;
    });
  },

  clear(slot) {
    if (slot === 'sky') {
      const current = storage.currentSky();
      if (current.kind === 'ok' && current.entry) storage.deleteSky(current.entry.id);
      return;
    }
    try {
      if (readProject(ls().getItem(TOUR_SNAPSHOT_KEY)).kind !== 'newer') ls().removeItem(TOUR_SNAPSHOT_KEY);
    } catch {
      /* Storage is blocked. */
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
      /* Preferences are a convenience, separate from the record. */
    }
  },
};
