import { type Page, expect, test } from '@playwright/test';
import legacy from '../fixtures/schema/legacy.json' with { type: 'json' };
import { START, freshSample } from './helpers';

const savedSky = (page: Page) => page.evaluate(() => localStorage.getItem('asterism.project.v1'));

async function openSkyFile(page: Page, name: string) {
  await page.getByRole('button', { name: 'Menu' }).tap();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Open a file' }).tap();
  await (await chooser).setFiles(`fixtures/schema/${name}.json`);
}

test.beforeEach(async ({ page }) => {
  await freshSample(page, { tap: true });
});

test('opens a legacy sky through the file picker and keeps the migrated save after reload', async ({ page }) => {
  await expect(page.getByTestId('count-top')).toHaveText(START);
  expect(JSON.parse((await savedSky(page))!)).toHaveProperty('schemaVersion', 1);
  await openSkyFile(page, 'legacy');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(legacy.thesis.title);
  await expect(page.getByTestId('count-top')).toHaveText('2 holds · 2 thin · 1 open');
  const expected = { ...legacy, schemaVersion: 1 };
  await expect.poll(async () => JSON.parse((await savedSky(page))!)).toEqual(expected);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(legacy.thesis.title);
  await expect(page.getByTestId('count-top')).toHaveText('2 holds · 2 thin · 1 open');
  expect(JSON.parse((await savedSky(page))!)).toEqual(expected);
});

for (const [fixture, message] of [
  ['future', 'This sky needs a newer version of Asterism to open, so your current sky is unchanged.'],
  ['corrupt', 'This file is not an Asterism thesis: it has no thesis, claims and sources.'],
]) {
  test(`refuses a ${fixture} file and preserves the current sky`, async ({ page }) => {
    await expect(page.getByTestId('count-top')).toHaveText(START);
    const before = await savedSky(page);
    expect(before).not.toBeNull();
    await openSkyFile(page, fixture);
    const error = page.getByTestId('message');
    await expect(error).toBeVisible();
    const text = await error.textContent();
    expect(text?.trim()).toBe(`${message} OK`);
    await expect(page.getByRole('dialog', { name: 'Keep a copy of this sky?' })).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(JSON.parse(before!).thesis.title);
    await expect(page.getByTestId('count-top')).toHaveText(START);
    expect(await savedSky(page)).toBe(before);
  });
}
