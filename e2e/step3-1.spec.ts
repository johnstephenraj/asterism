import { type Locator, type Page, expect, test } from '@playwright/test';
import { freshSample, menu, settled } from './helpers';

const FROM = 'wk-ask';
const TO = 'wk-cost';
const star = (page: Page, id: string) => page.getByTestId(`star-${id}`);
const notice = (page: Page) => page.getByTestId('connection-notice');
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('asterism.project.v1')!));
const links = async (page: Page, id: string): Promise<string[]> =>
  (await stored(page)).claims.find((c: { id: string }) => c.id === id).restsOnClaimIds;

async function workSky(page: Page) {
  await freshSample(page);
  await menu(page, 'Start a new sky');
  await page.getByRole('button', { name: 'Start my sky' }).click();
  await page.getByTestId('template-work').click();
  await settled(page);
}

async function centre(locator: Locator) {
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function startConnect(page: Page) {
  const body = await centre(star(page, FROM).locator('.hit'));
  const target = await centre(star(page, TO).locator('.hit'));
  const handle = star(page, FROM).locator('.connect-hit');
  await expect(handle).toHaveCount(0);
  await page.mouse.move(body.x, body.y);
  await expect(page.getByText('Drag from the edge to connect', { exact: true })).toBeVisible();
  const from = await centre(handle);
  const hit = (await handle.boundingBox())!;
  expect(hit.width).toBeGreaterThanOrEqual(32);
  expect(hit.height).toBeGreaterThanOrEqual(32);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await expect(star(page, TO).getByTestId('connect-target')).toBeVisible();
}

test('Undo after connecting removes the edge and remains available after six seconds', async ({ page }) => {
  await page.clock.install();
  await workSky(page);
  await startConnect(page);
  await page.mouse.up();
  await expect.poll(() => links(page, TO)).toContain(FROM);
  await expect(notice(page)).toContainText('Connected:');
  await page.clock.fastForward(6000);
  await notice(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => links(page, TO)).not.toContain(FROM);
  await expect(notice(page)).toHaveText('Connection removed.');
  await expect(page.getByTestId(`new-link-${TO}>${FROM}`)).toHaveCount(0);
});

test('Remove in the point card removes the edge and Undo restores it', async ({ page }) => {
  await freshSample(page);
  await star(page, 'c-fab').locator('.hit').click();
  const row = page.getByTestId('claim-card').locator('.rests li').filter({ hasText: '55% and 18% fabricated' });
  const before = await links(page, 'c-fab');
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(() => links(page, 'c-fab')).not.toContain('c-5518');
  await expect(notice(page)).toContainText('Connection removed.');
  await notice(page).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => links(page, 'c-fab')).toEqual(before);
  await expect(row).toBeVisible();
  await expect(notice(page)).toHaveText('Connection restored.');
});

test('Escape cancels an edge drag even when the pointer is over a valid target', async ({ page }) => {
  await workSky(page);
  const before = await stored(page);
  await startConnect(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('connect-target')).toHaveCount(0);
  await page.mouse.up();
  expect(await stored(page)).toEqual(before);
  await expect(notice(page)).toHaveCount(0);
});

test('Dragging the star body onto another star changes position only', async ({ page }) => {
  await workSky(page);
  const from = await centre(star(page, FROM).locator('.hit'));
  const to = await centre(star(page, TO).locator('.hit'));
  const before = await stored(page);
  const count = await page.getByTestId('count-top').innerText();
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await expect(page.getByTestId('connect-target')).toHaveCount(0);
  await page.mouse.up();
  await expect.poll(async () => (await stored(page)).starPositions[FROM]).toBeDefined();
  const moved = await centre(star(page, FROM).locator('.hit'));
  expect(moved.x).toBeCloseTo(to.x, 0);
  expect(moved.y).toBeCloseTo(to.y, 0);
  expect((await stored(page)).claims).toEqual(before.claims);
  await expect(page.getByTestId('count-top')).toHaveText(count);
});

test('Backup downloads the edited sky without replacing it, and Escape cancels and restores focus', async ({ page }) => {
  await freshSample(page);
  await star(page, 'c-5518').locator('.hit').click();
  await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Close card' }).click();
  const before = await stored(page);
  await menu(page, 'Load the sample');
  const dialog = page.getByRole('dialog', { name: 'Keep a copy of this sky?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download .json backup' }).click(),
  ]);
  expect(backup.suggestedFilename()).toMatch(/\.json$/);
  const fs = (await import('node:' + 'fs')) as { readFileSync: (path: string, encoding: string) => string };
  expect(JSON.parse(fs.readFileSync(await backup.path(), 'utf8'))).toEqual(before);
  await expect(dialog).toBeVisible();
  expect(await stored(page)).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
  expect(await stored(page)).toEqual(before);
});

test('The colour key, gold card, and tour explain what gold can tell you', async ({ page }) => {
  await workSky(page);
  await expect(page.locator('.legend-limit')).toContainText(/marked read.*true or credible/i);
  await star(page, FROM).locator('.hit').click();
  await expect(page.getByTestId('claim-card').locator('.card-gloss')).toContainText(/marked read.*true or credible/i);
  await page.getByRole('button', { name: 'Close card' }).click();
  await page.getByTestId('tour-pill').click();
  const tour = page.getByTestId('tour');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText(/marked read.*true or credible/i);
});
