/*
 * Step 4.2: the storage adapter (the only code that touches localStorage),
 * parked fix A (a newer sky in storage) and parked fix B (malformed
 * schemaVersion values).
 */
import { afterEach, expect, it, vi } from 'vitest';
import currentJson from '../fixtures/schema/current.json?raw';
import futureJson from '../fixtures/schema/future.json?raw';
import { assess } from './rules';
import { sampleProject } from './sample';
import { STORAGE_KEY, TOUR_SNAPSHOT_KEY, storage } from './storage';
import { NEWER_SKY_MESSAGE, loadProject, loadProjectState, readProjectFile, storeProject, tourSeen } from './store';

function givenStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value),
    removeItem: (key: string) => map.delete(key),
  });
  return map;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it('saves and loads under the Step 4.1 key and format, and exports what it imports', () => {
  const map = givenStorage({});
  expect(storage.load()).toEqual({ kind: 'empty' });
  const sky = sampleProject();
  expect(storage.save(sky)).toBe('saved');
  expect(JSON.parse(map.get(STORAGE_KEY)!)).toEqual(sky);
  expect(JSON.parse(map.get(STORAGE_KEY)!).schemaVersion).toBe(1);
  expect(storage.load()).toEqual({ kind: 'ok', project: sky });
  const text = storage.export(sky);
  expect(text).toBe(JSON.stringify(sky, null, 2));
  expect(storage.import(text)).toEqual(sky);
  expect(assess(storage.import(text)).counts).toEqual({ HOLDS: 0, THIN: 11, OPEN: 2 });
});

it('keeps the tour snapshot in its own slot', () => {
  const map = givenStorage({});
  const sky = sampleProject();
  expect(storage.save(sky, 'tour-snapshot')).toBe('saved');
  expect(map.has(STORAGE_KEY)).toBe(false);
  expect(storage.load('tour-snapshot')).toEqual({ kind: 'ok', project: sky });
  storage.clear('tour-snapshot');
  expect(map.has(TOUR_SNAPSHOT_KEY)).toBe(false);
});

it('fix A: a newer sky in storage is reported as newer, never as refused, and never overwritten', () => {
  const map = givenStorage({ [STORAGE_KEY]: futureJson });
  expect(storage.load()).toEqual({ kind: 'newer' });
  const state = loadProjectState();
  expect(state.newerSky).toBe(true);
  expect(state.project.thesis.id).toBe('t-sample');
  expect(storage.save(state.project)).toBe('newer');
  expect(storeProject(state.project)).toBe(false);
  storage.clear('sky');
  expect(map.get(STORAGE_KEY)).toBe(futureJson);
  expect(NEWER_SKY_MESSAGE).toMatch(/made by a newer version of Asterism, so it can’t open here yet/);
  expect(NEWER_SKY_MESSAGE).toMatch(/unchanged/);
});

it('fix A: an ordinary sky is not reported as newer', () => {
  givenStorage({ [STORAGE_KEY]: currentJson });
  expect(loadProjectState().newerSky).toBe(false);
});

for (const bad of [1.5, '2', null]) {
  it(`fix B: refuses schemaVersion ${JSON.stringify(bad)} with the plain message, current sky untouched`, async () => {
    const mine = { ...sampleProject(), thesis: { ...sampleProject().thesis, title: 'My own sky' } };
    const map = givenStorage({ [STORAGE_KEY]: JSON.stringify(mine) });
    const before = map.get(STORAGE_KEY);
    const file = JSON.stringify({ ...JSON.parse(currentJson), schemaVersion: bad });

    const message = 'This file has an invalid Asterism schema version.';
    expect(() => storage.import(file)).toThrow(message);
    await expect(readProjectFile(new File([file], 'sky.json'))).rejects.toThrow(message);

    expect(map.get(STORAGE_KEY)).toBe(before);
    expect(loadProject().thesis.title).toBe('My own sky');
  });
}

it('blocked storage: nothing crashes, saving is refused, the tour never nags', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  expect(storage.load()).toEqual({ kind: 'unreadable' });
  expect(storage.save(sampleProject())).toBe('refused');
  expect(storage.getPref('x')).toBeNull();
  expect(tourSeen()).toBe(true);
  expect(loadProjectState()).toEqual({ project: expect.objectContaining({ thesis: expect.objectContaining({ id: 't-sample' }) }), newerSky: false });
});
