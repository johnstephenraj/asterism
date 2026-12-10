/*
 * Step 2 acceptance, phone item, on a Pixel 7 screen with touch: tap a star,
 * the card opens as a bottom panel, and the reading buttons work. Also checks
 * touch pan and pinch zoom, sent as real touch events.
 */
import { expect, test } from '@playwright/test';

test('7. on a phone, tap a star: a bottom panel opens and the reading buttons work', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Skip tour' }).tap();

  const vp = page.viewportSize()!;
  const count = page.getByTestId('count-top');
  await expect(count).toHaveText('0 holds · 11 thin · 2 open');
  await page.screenshot({ path: 'test-results/shots/step2-7-phone-sky.png' });

  const star = page.getByTestId('star-c-5518');
  await star.locator('.hit').tap();
  const sheet = page.getByTestId('sheet');
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(400); // rise animation
  const box = (await sheet.boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(vp.height); // sits on the bottom edge
  expect(Math.round(box.width)).toBe(vp.width); // full width
  expect(box.y).toBeGreaterThan(vp.height * 0.4); // a peek, with the sky still visible above
  await expect(page.getByTestId('card-type')).toHaveText('MEASURED');
  await page.screenshot({ path: 'test-results/shots/step2-7-phone-card.png' });

  const read = page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true });
  await read.scrollIntoViewIfNeeded();
  await read.tap();
  await expect(star).toHaveAttribute('data-state', 'HOLDS');
  await expect(count).toHaveText('1 holds · 10 thin · 2 open');
  await expect(page.getByTestId('card-state')).toContainText('HOLDS');
});

test('7b. on a phone, drag empty sky to pan and pinch to zoom', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Skip tour' }).tap();
  const svg = page.locator('svg.map-svg');
  const view = async () => (await svg.getAttribute('data-view'))!.split(',').map(Number);
  const [k0, x0, y0] = await view();

  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });

  // One finger on empty sky, near the bottom-left corner: pan.
  await touch('touchStart', [{ x: 40, y: 760 }]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: 40 + i * 15, y: 760 - i * 10 }]);
  await touch('touchEnd', []);
  await page.waitForTimeout(800);
  const [, x1, y1] = await view();
  expect(x1 - x0).toBeGreaterThan(100);
  expect(y0 - y1).toBeGreaterThan(60);

  // Two fingers spreading apart: pinch to zoom in.
  await touch('touchStart', [{ x: 160, y: 520 }, { x: 240, y: 520 }]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: 160 - i * 10, y: 520 }, { x: 240 + i * 10, y: 520 }]);
  await touch('touchEnd', []);
  const [k2] = await view();
  expect(k2).toBeGreaterThan(k0 * 1.8);
});
