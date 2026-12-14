import { type Page, expect, test } from '@playwright/test';
import { START } from './helpers';

const sample = 'Chatbots make fluent text cheap and unreliable';
const work = 'We should launch in March';
const workCounts = '2 holds · 2 thin · 1 open';

async function openSkies(page: Page) {
  await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  await page.getByRole('menuitem', { name: 'Skies', exact: true }).tap();
  return page.getByRole('dialog', { name: 'Skies', exact: true });
}

test('creates, switches, reloads, confirms deletion and undoes it on a simulated phone', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Close and look around' }).tap();
  await expect(page.getByTestId('count-top')).toHaveText(START);

  let dialog = await openSkies(page);
  await dialog.getByRole('button', { name: 'New sky', exact: true }).tap();
  await page.getByTestId('template-work').tap();
  await expect(page.getByTestId('count-top')).toHaveText(workCounts);

  dialog = await openSkies(page);
  const sampleRow = dialog.getByRole('listitem').filter({ hasText: sample });
  const workRow = dialog.getByRole('listitem').filter({ hasText: work });
  await expect(sampleRow).toContainText(START);
  await expect(workRow).toContainText(workCounts);
  await expect(workRow).toHaveAttribute('aria-current', 'true');

  // A narrow screen still shows both rows, their actions, and the new-sky button.
  for (const width of [360, 390, 412]) {
    await page.setViewportSize({ width, height: 780 });
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'New sky', exact: true })).toBeInViewport({ ratio: 1 });
    for (const row of [sampleRow, workRow]) {
      const title = (await row.locator('strong').boundingBox())!;
      const actions = (await row.locator('.skies-actions').boundingBox())!;
      expect(title.x + title.width).toBeLessThanOrEqual(actions.x);
      expect(actions.x + actions.width).toBeLessThanOrEqual(width);
      for (const button of await row.getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 });
    }
  }
  await sampleRow.getByRole('button', { name: `Open ${sample}` }).tap();
  await expect(page.getByTestId('count-top')).toHaveText(START);
  await page.reload();
  await expect(page.getByTestId('count-top')).toHaveText(START);
  dialog = await openSkies(page);
  await expect(sampleRow).toHaveAttribute('aria-current', 'true');
  await workRow.getByRole('button', { name: `Open ${work}` }).tap();
  await page.reload();
  await expect(page.getByTestId('count-top')).toHaveText(workCounts);

  dialog = await openSkies(page);
  const deleteWork = workRow.getByRole('button', { name: `Delete ${work}` });
  page.once('dialog', (confirmation) => confirmation.dismiss());
  await deleteWork.tap();
  await expect(workRow).toHaveAttribute('aria-current', 'true');
  page.once('dialog', (confirmation) => confirmation.accept());
  await deleteWork.tap();
  await expect(workRow).toHaveCount(0);
  await expect(sampleRow).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('count-top')).toHaveText(START);
  await expect(dialog.getByRole('button', { name: 'Undo', exact: true })).toBeInViewport({ ratio: 1 });

  await page.reload();
  await expect(page.getByTestId('count-top')).toHaveText(START);
  dialog = await openSkies(page);
  await expect(workRow).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Undo', exact: true }).tap();
  await expect(workRow).toContainText(workCounts);
  await expect(sampleRow).toHaveAttribute('aria-current', 'true');
  await workRow.getByRole('button', { name: `Open ${work}` }).tap();
  await page.reload();
  await expect(page.getByTestId('count-top')).toHaveText(workCounts);
});
