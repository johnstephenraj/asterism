/*
 * Step 3.2 on a phone (Pixel 7 emulation, touch). Simulated, not a real device.
 */
import { expect, test } from '@playwright/test';
import { START, freshSample, settled } from './helpers';

const shot = (name: string) => ({ path: `test-results/shots/step3-2-phone-${name}.png` });
type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
const inside = (a: Box, w: number, h: number) => a.x >= 0 && a.y >= 0 && a.x + a.width <= w && a.y + a.height <= h;

test('1 at 390px: one tap on New sky reaches the templates, which are solid, with the footer inside', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await freshSample(page, { tap: true });
  const pill = page.getByTestId('new-sky');
  await expect(pill).toBeInViewport({ ratio: 1 });
  await pill.tap();
  const welcome = page.getByTestId('welcome');
  await expect(welcome.locator('.tpl-card')).toHaveCount(6);
  await expect(welcome.locator('.tpl-card').first()).toBeInViewport();
  await page.screenshot(shot('templates'));
  // Scroll to the end of the panel: the footer line is inside the border.
  await welcome.locator('.welcome-fine').scrollIntoViewIfNeeded();
  const panel = (await welcome.boundingBox())!;
  const fine = (await welcome.locator('.welcome-fine').boundingBox())!;
  expect(fine.y + fine.height).toBeLessThanOrEqual(panel.y + panel.height - 8);
  await page.screenshot(shot('templates-end'));
  await welcome.getByTestId('template-business').tap();
  await expect(welcome).toBeHidden();
  await expect(page.getByTestId('idea-label')).toContainText('People will pay for this');
  await expect(pill).toBeVisible();
});

test('3 at 390px: a selected star shows its whole name and its whole 32px edge handle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await freshSample(page, { tap: true });
  for (const id of ['c-5518', 'c-fab', 'c-half', 'c-323', 'c-third']) {
    await page.getByTestId(`star-${id}`).locator('.hit').tap();
    await expect(page.getByTestId('sheet')).toBeVisible();
    await page.waitForTimeout(500);
    await settled(page);
    const star = page.getByTestId(`star-${id}`);
    const handle = (await star.locator('.connect-hit').boundingBox())!;
    const name = (await star.locator('text.label').boundingBox())!;
    const sheet = (await page.getByTestId('sheet').boundingBox())!;
    const plus = (await page.getByTestId('plus').boundingBox())!;
    expect(handle.width, `${id} handle width`).toBeGreaterThanOrEqual(32);
    expect(handle.height, `${id} handle height`).toBeGreaterThanOrEqual(32);
    expect(overlaps(handle, name), `${id}: the handle covers the name`).toBe(false);
    expect(inside(handle, 390, sheet.y), `${id}: handle on screen, above the card`).toBe(true);
    expect(inside(name, 390, sheet.y), `${id}: name on screen, above the card`).toBe(true);
    expect(overlaps(name, plus), `${id}: the + covers the name`).toBe(false);
    await expect(star.locator('text.label')).not.toHaveClass(/near-plus/);
    if (id === 'c-5518') await page.screenshot(shot('selected'));
    await page.getByRole('button', { name: 'Close card' }).tap();
    await expect(page.getByTestId('sheet')).toBeHidden();
  }
  // Only the selected star has a handle.
  await expect(page.locator('.connect-hit')).toHaveCount(0);
});

test('4 + 5 at 390px: the card leads with the next step; tour step 5 is clean, with the card aside', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await freshSample(page, { tap: true });
  await page.getByTestId('star-c-5518').locator('.hit').tap();
  const next = page.getByTestId('card-next');
  await expect(next.getByRole('button', { name: 'Mark proof you read' })).toBeInViewport({ ratio: 1 });
  expect((await next.boundingBox())!.y).toBeLessThan((await page.getByTestId('card-lead').boundingBox())!.y);
  await page.screenshot(shot('card'));
  await page.getByRole('button', { name: 'Close card' }).tap();

  const tour = page.getByTestId('tour');
  await page.getByTestId('tour-pill').tap();
  await tour.getByRole('button', { name: 'Next' }).tap();
  await page.screenshot(shot('tour-2'));
  await tour.getByRole('button', { name: 'Next' }).tap();
  await page.locator('[data-tour-target] .hit').tap();
  await expect(tour).toHaveAttribute('data-step', 'read');
  const target = page.locator('.levels .tour-target');
  await expect(target).toBeInViewport();
  await expect(page.getByTestId('claim-card').locator('.btn.pri')).toHaveCount(0);
  await page.screenshot(shot('tour-4'));
  await target.tap();
  await expect(tour).toHaveAttribute('data-step', 'missing');
  await expect(page.getByTestId('sheet')).toBeHidden();
  await page.waitForTimeout(400);
  await expect(page.getByTestId('flash')).toHaveCount(0);
  const tb = (await tour.boundingBox())!;
  expect(inside(tb, 390, 844)).toBe(true);
  for (const name of ['Back', 'Skip tour', 'Undo tour changes']) await expect(tour.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
  // The star that just turned gold is in the open sky: under the bubble, clear of the bottom controls.
  await settled(page);
  const gold = (await page.getByTestId('star-c-5518').locator('.body').boundingBox())!;
  expect(gold.y, 'gold star below the tour bubble').toBeGreaterThan(tb.y + tb.height);
  for (const sel of ['[data-testid="plus"]', '[data-testid="tour-pill"]', '[data-testid="legend"]', '.legend-limit']) {
    const b = await page.locator(sel).boundingBox();
    if (b) expect(overlaps(gold, b), `gold star under ${sel}`).toBe(false);
  }
  await page.screenshot(shot('tour-5'));
});

test('fix 2 at 390x844: a star panned beside the + is brought clear when tapped; its handle centre starts a connect drag, not Add', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await freshSample(page, { tap: true });
  const star = page.getByTestId('star-c-5518');
  // Pan the sky so "55% and 18% fabricated" sits near the right edge, level with where the + goes when a card opens.
  const s = (await star.locator('.body').boundingBox())!;
  const cx = s.x + s.width / 2, cy = s.y + s.height / 2;
  const [tx, ty] = [300, 340];
  await page.mouse.move(cx - 40, cy - 70);
  await page.mouse.down();
  for (let i = 1; i <= 15; i++) await page.mouse.move(cx - 40 + ((tx - cx) * i) / 15, cy - 70 + ((ty - cy) * i) / 15);
  await page.waitForTimeout(400); // no glide
  await page.mouse.up();
  await settled(page);
  const panned = (await star.locator('.body').boundingBox())!;
  expect(Math.abs(panned.x + panned.width / 2 - tx), 'star panned near the right edge').toBeLessThan(12);

  await star.locator('.hit').tap();
  await expect(page.getByTestId('sheet')).toBeVisible();
  await page.waitForTimeout(500);
  await settled(page);
  const handle = (await star.locator('.connect-hit').boundingBox())!;
  const name = (await star.locator('text.label').boundingBox())!;
  const body = (await star.locator('.body').boundingBox())!;
  const plus = (await page.getByTestId('plus').boundingBox())!;
  const sheet = (await page.getByTestId('sheet').boundingBox())!;
  for (const [what, b] of [['handle', handle], ['name', name], ['star', body]] as const) {
    expect(overlaps(b, plus), `the + covers the ${what}`).toBe(false);
    expect(inside(b, 390, sheet.y), `${what} on screen, above the card`).toBe(true);
  }
  expect(overlaps(handle, name), 'the handle covers the name').toBe(false);
  await page.screenshot(shot('fix2-selected-near-edge'));

  // The handle centre gets the touch, and a touch-drag from it starts connecting.
  const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  const under = await page.evaluate(({ x, y }) => {
    const hit = document.elementFromPoint(x, y);
    return hit?.closest('[data-connect-handle]') ? 'connection handle' : hit?.outerHTML.slice(0, 120);
  }, from);
  expect(under, `at ${from.x}, ${from.y}`).toBe('connection handle');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ ...p, id: i })) });
  await touch('touchStart', [from]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: from.x - i * 6, y: from.y - i * 8 }]);
  await expect(page.getByTestId('drag-hint')).toContainText('Drag from the edge to connect. Release on empty sky');
  await expect(page.locator('.plus-menu')).toHaveCount(0);
  await touch('touchEnd', []);
  await expect(page.locator('.plus-menu')).toHaveCount(0);
  await expect(page.getByTestId('count-top')).toHaveText(START);
});

test('fix 3 at 390px: after removing a connection, opening Add leaves Undo visible and tappable; it restores the connection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await freshSample(page, { tap: true });
  await page.getByTestId('star-c-fab').locator('.hit').tap();
  const row = page.getByTestId('claim-card').locator('.rests li').filter({ hasText: '55% and 18% fabricated' });
  const links = async () =>
    (await page.evaluate(() => JSON.parse(localStorage.getItem('asterism.project.v1')!))).claims.find((c: { id: string }) => c.id === 'c-fab').restsOnClaimIds;
  const before = await links();
  await row.getByRole('button', { name: 'Remove' }).tap();
  await expect.poll(links).not.toContain('c-5518');
  const notice = page.getByTestId('connection-notice');
  await page.getByTestId('plus').tap();
  await expect(page.locator('.plus-menu')).toBeVisible();
  await expect(notice).toHaveCSS('opacity', '1');
  expect(overlaps((await page.locator('.plus-menu').boundingBox())!, (await notice.boundingBox())!), 'the notice clears the Add menu').toBe(false);
  await expect(notice.getByRole('button', { name: 'Undo' })).toBeInViewport({ ratio: 1 });
  await page.screenshot(shot('fix3-undo-with-add'));
  await notice.getByRole('button', { name: 'Undo' }).tap();
  await expect.poll(links).toEqual(before);
  await expect(notice).toHaveText('Connection restored.');
});

test('fix 1 at 360-412px: New sky stays on screen in the tour and a preview, overlapping nothing, and leads to the templates', async ({ page }) => {
  const sels = ['[data-testid="count-pill"]', '[data-testid="new-sky"]', '.search input', 'nav.tabs', '.menu-btn', '[data-testid="tour"]', '[data-testid="preview-banner"]'];
  const check = async (label: string, w: number) => {
    await expect(page.getByTestId('new-sky'), `${label} at ${w}px`).toBeInViewport({ ratio: 1 });
    const boxes: { s: string; b: Box }[] = [];
    for (const s of sels) {
      const b = (await page.locator(s).count()) ? await page.locator(s).first().boundingBox() : null;
      if (b) boxes.push({ s, b }); // hidden ones (e.g. the search during the tour) take no space
    }
    for (let i = 0; i < boxes.length; i++) {
      expect(inside(boxes[i].b, w, 2000), `${label}: ${boxes[i].s} on screen at ${w}px`).toBe(true);
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i].b, boxes[j].b), `${label}: ${boxes[i].s} overlaps ${boxes[j].s} at ${w}px`).toBe(false);
    }
  };
  for (const w of [360, 375, 390, 412]) {
    await page.setViewportSize({ width: w, height: 844 });
    await freshSample(page, { tap: true });
    await page.getByTestId('tour-pill').tap();
    await expect(page.getByTestId('tour')).toBeVisible();
    await check('tour', w);
    await page.getByTestId('tour').getByRole('button', { name: 'Skip tour' }).tap();
    await page.getByTestId('star-c-5518').locator('.hit').tap();
    const whatIf = page.getByRole('button', { name: 'What if I read this?' });
    await whatIf.scrollIntoViewIfNeeded();
    await whatIf.tap();
    await expect(page.getByTestId('preview-banner')).toBeVisible();
    await check('preview', w);
    if (w === 390) await page.screenshot(shot('fix1-preview-pill'));
    await page.getByTestId('new-sky').tap();
    await expect(page.getByTestId('welcome').locator('.tpl-card')).toHaveCount(6);
    await expect(page.getByTestId('preview-banner')).toBeHidden();
  }
});

test('tour on short and tall phones: at 390x667 the step-4 card starts below the bubble; at 390x844 step 5 never cuts the big idea line', async ({ page }) => {
  for (const height of [667, 844]) {
    await page.setViewportSize({ width: 390, height });
    await freshSample(page, { tap: true });
    const tour = page.getByTestId('tour');
    await page.getByTestId('tour-pill').tap();
    await tour.getByRole('button', { name: 'Next' }).tap();
    await tour.getByRole('button', { name: 'Next' }).tap();
    await page.locator('[data-tour-target] .hit').tap();
    await expect(tour).toHaveAttribute('data-step', 'read');
    await page.waitForTimeout(500);
    const bubble = (await tour.boundingBox())!;
    const sheet = (await page.getByTestId('sheet').boundingBox())!;
    expect(sheet.y, `${height}: the card starts below the tour bubble`).toBeGreaterThanOrEqual(bubble.y + bubble.height);
    await expect(page.locator('.levels .tour-target')).toBeInViewport({ ratio: 1 });
    if (height === 667) await page.screenshot(shot('tour-4-667'));

    await page.locator('.levels .tour-target').tap();
    await expect(tour).toHaveAttribute('data-step', 'missing');
    await page.waitForTimeout(900);
    await settled(page);
    // The big idea's line is either clear of the + and the bottom-left controls, or faded like a star name.
    const idea = page.getByTestId('idea-label');
    const ideaBox = (await idea.boundingBox())!;
    const covers = [];
    for (const sel of ['[data-testid="plus"]', '[data-testid="tour-pill"]', '[data-testid="legend"]']) {
      const b = await page.locator(sel).boundingBox();
      if (b && overlaps(ideaBox, b)) covers.push(sel);
    }
    if (covers.length) {
      await expect(idea, `${height}: covered by ${covers.join(', ')} but not faded`).toHaveClass(/near-plus/);
      await expect(idea).toHaveCSS('opacity', '0.16');
    }
    if (height === 844) await page.screenshot(shot('tour-5-844'));
  }
});
