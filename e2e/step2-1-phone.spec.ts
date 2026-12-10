/*
 * Step 2.1 on a phone (Pixel 7, touch): the pill, the quiet top, the
 * plain-words card, and Keep / Cancel visible in the peek.
 */
import { expect, test } from '@playwright/test';

test('2.1 on a phone: pill, quiet top, plain words, Keep / Cancel in the peek', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const vp = page.viewportSize()!;
  await expect(page.getByTestId('tour-pill')).toBeVisible();
  await page.getByRole('button', { name: 'Skip tour' }).tap();
  await page.screenshot({ path: 'test-results/shots/step2-1-phone-home.png' });

  // Top: search and menu, then the count pill and the views, none overlapping.
  const boxes = await Promise.all(
    ['.search input', '.menu-btn', '[data-testid="count-top"]', 'nav.tabs'].map(async (s) => (await page.locator(s).boundingBox())!),
  );
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      expect(overlap, `top items ${i} and ${j} overlap`).toBe(false);
    }
  for (const b of boxes) expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
  await expect(page.getByRole('button', { name: 'Draft check' })).toBeVisible(); // short label, full name kept

  const star = page.getByTestId('star-c-5518');
  await star.locator('.hit').tap();
  await expect(page.getByTestId('card-lead')).toHaveText('Needs reading');
  await expect(page.getByTestId('card-state')).toContainText('THIN');
  await page.screenshot({ path: 'test-results/shots/step2-1-phone-card.png' });

  const whatIf = page.getByRole('button', { name: 'What if I read this?' });
  await whatIf.scrollIntoViewIfNeeded();
  await whatIf.tap();
  const keep = page.getByRole('button', { name: 'Keep it — mark as Read' });
  await expect(keep).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('preview-box').getByRole('button', { name: 'Cancel preview' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('sheet')).toHaveAttribute('data-snap', 'peek');
  // The longer count (real → preview) and the banner still fit at the top, apart.
  const top = await Promise.all(
    ['.search input', '[data-testid="count-top"]', '[data-testid="preview-banner"]'].map(async (s) => (await page.locator(s).boundingBox())!),
  );
  for (let i = 0; i < top.length; i++) {
    expect(top[i].x + top[i].width).toBeLessThanOrEqual(vp.width);
    for (let j = i + 1; j < top.length; j++) {
      const [a, b] = [top[i], top[j]];
      expect(a.y + a.height <= b.y || b.y + b.height <= a.y, `preview top items ${i} and ${j} overlap`).toBe(true);
    }
  }
  await page.screenshot({ path: 'test-results/shots/step2-1-phone-preview.png' });
  await keep.tap();
  await expect(star).toHaveAttribute('data-state', 'HOLDS');
  await expect(page.getByTestId('count-top')).toHaveText('1 holds · 10 thin · 2 open');
  await expect(page.getByTestId('card-lead')).toHaveText('You can stand behind this');
});
