/*
 * Step 4.2 parked fixes, through the real UI on a simulated phone
 * (Playwright's Pixel 7 emulation, not a real device).
 *  A: a newer-version sky already in browser storage shows one plain,
 *     honest message, and is never overwritten.
 *  B: malformed schemaVersion values are refused with the plain message,
 *     and the current sky is untouched.
 */
import { type Page, expect, test } from '@playwright/test';
import current from '../fixtures/schema/current.json' with { type: 'json' };
import future from '../fixtures/schema/future.json' with { type: 'json' };
import { START, freshSample } from './helpers';

// Node's Buffer, which Playwright runs on; the project has no @types/node.
declare const Buffer: { from(text: string): Uint8Array };

const KEY = 'asterism.project.v1';
const NEWER =
  'The sky saved in this browser was made by a newer version of Asterism, so it can’t open here yet. ' +
  'It is unchanged, and nothing you do here will be saved over it.';
const REFUSED = 'This browser refused to store your latest change. Save a copy from the menu now.';

const savedSky = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);

test('A: a newer sky in storage shows the plain newer-version message and is never overwritten', async ({ page }) => {
  await freshSample(page, { tap: true });
  const futureText = JSON.stringify(future);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, futureText]);
  await page.reload();

  const banner = page.getByTestId('newer-sky');
  await expect(banner).toHaveText(NEWER);
  await expect(page.getByText(REFUSED)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(page.getByTestId('count-top')).toHaveText(START);
  expect(await savedSky(page)).toBe(futureText);

  // Make a real change through the card: it is not saved over the newer sky.
  await page.getByTestId('star-c-5518').locator('.hit').tap();
  const whatIf = page.getByRole('button', { name: 'What if I read this?' });
  await whatIf.scrollIntoViewIfNeeded();
  await whatIf.tap();
  await page.getByRole('button', { name: 'Keep it — mark as Read' }).tap();
  await expect(page.getByTestId('count-top')).not.toHaveText(START);
  await expect(banner).toHaveText(NEWER);
  await expect(page.getByText(REFUSED)).toHaveCount(0);
  expect(await savedSky(page)).toBe(futureText);

  await page.reload();
  await expect(page.getByTestId('newer-sky')).toHaveText(NEWER);
  await expect(page.getByTestId('count-top')).toHaveText(START);
  expect(await savedSky(page)).toBe(futureText);
});

test('A: an ordinary sky shows neither message', async ({ page }) => {
  await freshSample(page, { tap: true });
  await expect(page.getByTestId('count-top')).toHaveText(START);
  await expect(page.getByTestId('newer-sky')).toHaveCount(0);
  await expect(page.getByText(REFUSED)).toHaveCount(0);
});

for (const bad of [1.5, '2', null]) {
  test(`B: refuses a file with schemaVersion ${JSON.stringify(bad)} and keeps the current sky`, async ({ page }) => {
    await freshSample(page, { tap: true });
    await expect(page.getByTestId('count-top')).toHaveText(START);
    const before = await savedSky(page);
    expect(before).not.toBeNull();

    await page.getByRole('button', { name: 'Menu' }).tap();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: 'Open a file' }).tap();
    await (await chooser).setFiles({
      name: 'malformed.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...current, schemaVersion: bad })),
    });

    const error = page.getByTestId('message');
    await expect(error).toBeVisible();
    expect((await error.textContent())?.trim()).toBe('This file has an invalid Asterism schema version. OK');
    await expect(page.getByRole('dialog', { name: 'Keep a copy of this sky?' })).toBeHidden();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(JSON.parse(before!).thesis.title);
    await expect(page.getByTestId('count-top')).toHaveText(START);
    expect(await savedSky(page)).toBe(before);
  });
}
