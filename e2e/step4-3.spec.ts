import { type Page, expect, test } from '@playwright/test';
import current from '../fixtures/schema/current.json' with { type: 'json' };
import legacy from '../fixtures/schema/legacy.json' with { type: 'json' };
import { START, freshSample, menu, tab } from './helpers';

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('asterism.project.v1')!));

async function openFile(page: Page, item: string, file: string) {
  const chooser = page.waitForEvent('filechooser');
  await menu(page, item);
  await (await chooser).setFiles(`fixtures/schema/${file}.json`);
}

test('opens a file alongside edited work and requires a backup before replacing a sky', async ({ page }) => {
  await freshSample(page);
  await page.getByTestId('star-c-5518').locator('.hit').click();
  await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Close card' }).click();
  const edited = await stored(page);

  await openFile(page, 'Open a file', 'legacy');
  const options = page.getByRole('dialog', { name: 'Keep a copy of this sky?' });
  await expect(options.getByRole('button', { name: 'Replace', exact: true })).toBeDisabled();
  await options.getByRole('button', { name: 'Keep both' }).click();
  await expect(page.getByTestId('count-top')).toHaveText('2 holds · 2 thin · 1 open');
  const imported = await stored(page);
  expect(imported).toEqual({ ...legacy, schemaVersion: 1 });

  await openFile(page, 'Replace from a file', 'current');
  const replace = options.getByRole('button', { name: 'Replace', exact: true });
  await expect(replace).toBeDisabled();
  const download = page.waitForEvent('download');
  await options.getByRole('button', { name: 'Download .json backup' }).click();
  const backup = await download;
  const fs = (await import('node:' + 'fs')) as { readFileSync: (path: string, encoding: string) => string };
  expect(JSON.parse(fs.readFileSync(await backup.path(), 'utf8'))).toEqual(imported);
  expect(await stored(page)).toEqual(imported);
  await replace.click();
  await expect(page.getByTestId('count-top')).toHaveText(START);
  expect(await stored(page)).toEqual(current);

  await menu(page, 'Skies');
  const skies = page.getByRole('dialog', { name: 'Skies', exact: true });
  const rows = skies.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: START })).toHaveAttribute('aria-current', 'true');
  await rows.filter({ hasText: '1 holds · 10 thin · 2 open' }).getByRole('button', { name: /Open/ }).click();
  expect(await stored(page)).toEqual(edited);
});

test('undo restores deleted point data, an edited connection, and a sky replaced by a template', async ({ page }) => {
  await freshSample(page);
  const before = {
    ...current,
    notes: [{ id: 'note-1', claimId: 'c-5518', title: 'Reading notes', text: 'Keep this context', createdAt: current.thesis.createdAt }],
    starPositions: { 'c-5518': { x: 290, y: 450 } },
  };
  await page.evaluate((project) => {
    localStorage.removeItem('asterism.skies.v1');
    localStorage.setItem('asterism.project.v1', JSON.stringify(project));
  }, before);
  await page.reload();
  await tab(page, 'What’s missing').click();
  const row = page.getByTestId('row-c-5518');
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row).toHaveCount(0);
  const deleted = await stored(page);
  expect(deleted.notes).toEqual([]);
  expect(deleted.starPositions).toEqual({});
  expect(deleted.claims.some((point: { restsOnClaimIds: string[] }) => point.restsOnClaimIds.includes('c-5518'))).toBe(false);

  const undo = page.getByTestId('edit-notice').getByRole('button', { name: 'Undo' });
  await undo.click();
  await expect(row).toBeVisible();
  expect(await stored(page)).toEqual(before);

  await page.getByTestId('row-c-fab').getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Edit point' });
  await form.getByRole('checkbox', { name: '55% and 18% fabricated' }).uncheck();
  await form.getByRole('button', { name: 'Save point' }).click();
  const edited = await stored(page);
  expect(edited.claims.find((point: { id: string }) => point.id === 'c-fab').restsOnClaimIds).not.toContain('c-5518');
  await undo.click();
  expect(await stored(page)).toEqual(before);

  await menu(page, 'Start a new sky');
  await page.getByRole('button', { name: 'Start my sky' }).click();
  await page.getByTestId('template-work').click();
  await page.getByRole('dialog', { name: 'Keep a copy of this sky?' }).getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(page.getByTestId('count-top')).toHaveText('2 holds · 2 thin · 1 open');
  await undo.click();
  expect(await stored(page)).toEqual(before);
});

test('a tour in a second sky keeps it selected and preserves both skies after reload', async ({ page }) => {
  await freshSample(page);
  await page.getByTestId('new-sky').click();
  await page.getByTestId('template-work').click();
  const own = await stored(page);
  await menu(page, 'Take the tour');
  await expect(page.getByTestId('count-top')).toHaveText(START);
  expect(await stored(page)).toEqual(own);
  const tour = page.getByTestId('tour');
  await tour.getByRole('button', { name: 'Next' }).click();
  await tour.getByRole('button', { name: 'Next' }).click();
  await page.locator('[data-tour-target] .hit').click();
  await page.locator('.levels .tour-target').click();
  await expect(tour).toHaveAttribute('data-step', 'missing');
  await page.reload();
  await expect(page.getByTestId('count-top')).toHaveText('2 holds · 2 thin · 1 open');
  expect(await stored(page)).toEqual(own);
  await menu(page, 'Skies');
  const skies = page.getByRole('dialog', { name: 'Skies', exact: true });
  await expect(skies.getByRole('listitem')).toHaveCount(2);
  await expect(skies.getByRole('listitem').filter({ hasText: START })).toBeVisible();
});
