import { afterEach, expect, it, vi } from 'vitest';
import corruptJson from '../fixtures/schema/corrupt.json?raw';
import currentJson from '../fixtures/schema/current.json?raw';
import futureJson from '../fixtures/schema/future.json?raw';
import legacyJson from '../fixtures/schema/legacy.json?raw';
import { assess } from './rules';
import { sampleProject } from './sample';
import {
  STORAGE_KEY, clearTourSnapshot, downloadProject, loadProject, readProjectFile, saveTourSnapshot, storeProject,
} from './store';

const open = (json: string) => readProjectFile(new File([json], 'sky.json', { type: 'application/json' }));

function givenStorage(entries: Record<string, string>) {
  const storage = new Map(Object.entries(entries));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  return storage;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('migrates a legacy backup with identical points, proof, connections and states', async () => {
  const legacy = JSON.parse(legacyJson);
  expect(legacy).not.toHaveProperty('schemaVersion');
  const migrated = await open(legacyJson);
  expect(migrated).toEqual({ ...legacy, schemaVersion: 1 });
  const assessment = assess(migrated);
  expect(assessment.counts).toEqual({ HOLDS: 2, THIN: 2, OPEN: 1 });
  expect(Object.fromEntries(Object.entries(assessment.byId).map(([id, point]) => [id, point.state]))).toEqual({
    'wk-ask': 'HOLDS',
    'wk-cost': 'THIN',
    'wk-team': 'OPEN',
    'wk-rival': 'HOLDS',
    'wk-ready': 'THIN',
  });
});

it('loads a legacy local save and writes it back with schema version 1', () => {
  const storage = givenStorage({ [STORAGE_KEY]: legacyJson });
  const project = loadProject();
  const expected = { ...JSON.parse(legacyJson), schemaVersion: 1 };
  expect(project).toEqual(expected);
  expect(storeProject(project)).toBe(true);
  expect(JSON.parse(storage.get(STORAGE_KEY)!)).toEqual(expected);
});

it('treats an explicit schemaVersion 0 like a legacy sky and migrates it to version 1', async () => {
  const legacy = JSON.parse(legacyJson);
  const migrated = await open(JSON.stringify({ ...legacy, schemaVersion: 0 }));
  expect(migrated).toEqual({ ...legacy, schemaVersion: 1, version: 1 });
});

it('round-trips the actual version 1 sample export without changing fields or counts', async () => {
  const current = await open(currentJson);
  const sample = sampleProject();
  expect(current).toEqual({ ...sample, thesis: { ...sample.thesis, createdAt: current.thesis.createdAt } });
  expect(current.schemaVersion).toBe(1);
  expect(current).toEqual(JSON.parse(currentJson));

  vi.useFakeTimers();
  const createUrl = vi.spyOn(URL, 'createObjectURL');
  const link = { click: vi.fn(), remove: vi.fn() };
  vi.stubGlobal('document', { createElement: () => link, body: { appendChild: vi.fn() } });
  downloadProject(current);
  expect(link.click).toHaveBeenCalledOnce();
  expect(createUrl).toHaveBeenCalledOnce();
  const [blob] = createUrl.mock.calls[0];
  vi.runAllTimers();

  if (!(blob instanceof Blob)) throw new Error('The export did not create a file blob.');
  const exported = await blob.text();
  expect(JSON.parse(exported)).toEqual(current);
  const reopened = await open(exported);
  expect(reopened).toEqual(current);
  expect(assess(reopened)).toEqual(assess(current));
  expect(assess(reopened).counts).toEqual({ HOLDS: 0, THIN: 11, OPEN: 2 });
});

it('refuses a future-version backup before normalizing it', async () => {
  const message = 'This sky needs a newer version of Asterism to open, so your current sky is unchanged.';
  await expect(open(futureJson)).rejects.toThrow(message);
  await expect(open('{"schemaVersion":2}')).rejects.toThrow(message);
});

it('preserves newer local saves and tour snapshots when saving or clearing the fallback', () => {
  const snapshotKey = 'asterism.tour.snapshot.v1';
  const storage = givenStorage({ [STORAGE_KEY]: futureJson, [snapshotKey]: futureJson });
  const fallback = loadProject();
  expect(fallback.thesis.id).toBe('t-sample');
  expect(storeProject(fallback)).toBe(false);
  saveTourSnapshot(fallback);
  clearTourSnapshot();
  expect(storage.get(STORAGE_KEY)).toBe(futureJson);
  expect(storage.get(snapshotKey)).toBe(futureJson);
});

it('refuses a structurally broken sky and invalid JSON', async () => {
  await expect(open(corruptJson)).rejects.toThrow('This file is not an Asterism thesis');
  await expect(open('{"thesis":')).rejects.toThrow('This file is not valid JSON');
});
