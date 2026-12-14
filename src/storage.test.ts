/*
 * Step 4.2: the storage adapter (the only code that touches localStorage),
 * parked fix A (a newer sky in storage) and parked fix B (malformed
 * schemaVersion values).
 */
import { afterEach, expect, it, vi } from 'vitest';
import currentJson from '../fixtures/schema/current.json?raw';
import futureJson from '../fixtures/schema/future.json?raw';
import legacyJson from '../fixtures/schema/legacy.json?raw';
import { assess } from './rules';
import { sampleProject } from './sample';
import { SKIES_KEY, STORAGE_KEY, TOUR_SNAPSHOT_KEY, storage } from './storage';
import { templateProject } from './templates';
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

it.each([currentJson, legacyJson])('migrates a single sky once, preserving its graph and assessment (%#)', (json) => {
  const map = givenStorage({ [STORAGE_KEY]: json });
  const before = storage.import(json);
  expect(storage.initializeSkies(sampleProject())).toBe('saved');
  const [sky] = storage.listSkies();
  expect(sky).toMatchObject({ title: before.thesis.title, counts: assess(before).counts });
  expect(Number.isNaN(Date.parse(sky.updatedAt))).toBe(false);
  expect(storage.loadSky(sky.id)).toEqual(before);
  expect(assess(storage.loadSky(sky.id)!)).toEqual(assess(before));
  const migrated = map.get(SKIES_KEY);
  expect(storage.initializeSkies(sampleProject())).toBe('saved');
  expect(storage.listSkies()).toEqual([sky]);
  expect(map.get(SKIES_KEY)).toBe(migrated);
});

it('recovers an interrupted Step 4.2 tour before migrating', () => {
  const map = givenStorage({ [STORAGE_KEY]: currentJson, [TOUR_SNAPSHOT_KEY]: legacyJson });
  expect(storage.initializeSkies(sampleProject())).toBe('saved');
  expect(storage.load()).toEqual({ kind: 'ok', project: storage.import(legacyJson) });
  expect(map.has(TOUR_SNAPSHOT_KEY)).toBe(false);
});

it('creates independent entries, selects by id, updates the title, and deletes and restores', () => {
  givenStorage({});
  const sky = templateProject('work');
  expect(storage.createSky(sky)).toBe('saved');
  expect(storage.createSky(sky)).toBe('saved');
  const [first, second] = storage.listSkies();
  expect(first.id).not.toBe(second.id);
  expect(storage.selectSky(first.id)).toBe('saved');
  expect(storage.currentSky()).toMatchObject({ entry: { id: first.id } });
  const renamed = { ...sky, thesis: { ...sky.thesis, title: 'March launch decision' } };
  expect(storage.saveSky(first.id, renamed)).toBe('saved');
  expect(storage.loadSky(first.id)).toEqual(renamed);
  expect(storage.loadSky(second.id)).toEqual(sky);
  expect(storage.listSkies()[0].title).toBe(renamed.thesis.title);
  expect(storage.deleteSky(second.id)).toBe('saved');
  expect(storage.loadSky(second.id)).toBeNull();
  expect(storage.currentSky()).toMatchObject({ entry: { id: first.id } });
  expect(storage.restoreSky()).toBe('saved');
  expect(storage.loadSky(second.id)).toEqual(sky);
  expect(storage.restoreSky()).toBe('refused');
});

it('falls back after deleting the current sky, including when there are no remaining entries', () => {
  givenStorage({ [STORAGE_KEY]: currentJson });
  expect(storage.initializeSkies(sampleProject())).toBe('saved');
  expect(storage.createSky(templateProject('work'))).toBe('saved');
  const [first, second] = storage.listSkies();
  expect(storage.deleteSky(second.id)).toBe('saved');
  expect(storage.currentSky()).toMatchObject({ entry: { id: first.id } });
  expect(storage.load()).toEqual({ kind: 'ok', project: storage.import(currentJson) });
  expect(storage.deleteSky(first.id)).toBe('saved');
  expect(storage.initializeSkies(sampleProject())).toBe('saved');
  expect(storage.listSkies()).toEqual([]);
  expect(storage.currentSky()).toMatchObject({ entry: null, deletedTitle: first.title });
  expect(storage.saveSky(first.id, sampleProject())).toBe('refused');
  expect(storage.restoreSky()).toBe('saved');
  expect(storage.currentSky()).toMatchObject({ entry: { id: first.id }, deletedTitle: null });
});

it('refuses to overwrite changes made to the same sky in another tab', () => {
  givenStorage({});
  const original = sampleProject();
  expect(storage.createSky(original)).toBe('saved');
  const [sky] = storage.listSkies();
  const edited = { ...original, thesis: { ...original.thesis, title: 'Updated elsewhere' } };
  expect(storage.saveSky(sky.id, edited, original)).toBe('saved');
  expect(storage.saveSky(sky.id, templateProject('work'), original)).toBe('refused');
  expect(storage.loadSky(sky.id)).toEqual(edited);
});

it('creates an imported sky alongside the current sky, even for the same source file', () => {
  givenStorage({ [STORAGE_KEY]: currentJson });
  expect(storage.initializeSkies(sampleProject())).toBe('saved');
  const [first] = storage.listSkies();
  const imported = storage.import(currentJson);
  expect(storage.createSky(imported)).toBe('saved');
  const [before, after] = storage.listSkies();
  expect(before).toEqual(first);
  expect(after.id).not.toBe(first.id);
  expect(storage.loadSky(first.id)).toEqual(imported);
  expect(storage.loadSky(after.id)).toEqual(imported);
  expect(storage.currentSky()).toMatchObject({ entry: { id: after.id, project: imported } });
});

it('preserves newer skies anywhere in the collection, including the deletion recovery', () => {
  const map = givenStorage({});
  expect(storage.createSky(sampleProject())).toBe('saved');
  expect(storage.createSky(templateProject('work'))).toBe('saved');
  const [first, second] = storage.listSkies();
  expect(storage.deleteSky(first.id)).toBe('saved');
  const collection = JSON.parse(map.get(SKIES_KEY)!);
  collection.deleted.entry.project = JSON.parse(futureJson);
  const newer = JSON.stringify(collection);
  map.set(SKIES_KEY, newer);
  expect(storage.currentSky()).toEqual({ kind: 'newer' });
  expect(storage.createSky(sampleProject())).toBe('newer');
  expect(storage.saveSky(second.id, sampleProject())).toBe('newer');
  expect(storage.deleteSky(second.id)).toBe('newer');
  expect(storage.restoreSky()).toBe('newer');
  expect(map.get(SKIES_KEY)).toBe(newer);
});

it('keeps the active selection and skies when the collection write fails', () => {
  const map = givenStorage({ [STORAGE_KEY]: currentJson });
  expect(storage.initializeSkies(sampleProject())).toBe('saved');
  const [first] = storage.listSkies();
  const before = [...map.entries()];
  vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (key === SKIES_KEY) throw new Error('quota exceeded');
    map.set(key, value);
  });
  expect(storage.createSky(templateProject('work'))).toBe('refused');
  expect(storage.deleteSky(first.id)).toBe('refused');
  expect([...map.entries()]).toEqual(before);
  expect(storage.currentSky()).toMatchObject({ entry: { id: first.id }, deletedTitle: null });
});
