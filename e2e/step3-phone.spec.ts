/*
 * Step 3 on a phone (Pixel 7 emulation, touch). Simulated, not a real device.
 */
import { type Page, expect, test } from '@playwright/test';

const shot = (name: string) => ({ path: `test-results/shots/step3-phone-${name}.png` });

async function firstVisit(page: Page) {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

const boxOf = (page: Page, sels: string[]) =>
  page.evaluate((s) => s.map((q) => {
    const e = document.querySelector(q);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return r.width && r.height ? { q, x: r.left, y: r.top, w: r.width, h: r.height } : null;
  }), sels);

function noOverlap(boxes: ({ q: string; x: number; y: number; w: number; h: number } | null)[], W: number, label: string) {
  const bs = boxes.filter(Boolean) as { q: string; x: number; y: number; w: number; h: number }[];
  for (let i = 0; i < bs.length; i++) {
    expect(bs[i].x, `${bs[i].q} left edge ${label}`).toBeGreaterThanOrEqual(-0.5);
    expect(bs[i].x + bs[i].w, `${bs[i].q} right edge ${label}`).toBeLessThanOrEqual(W + 0.5);
    for (let j = i + 1; j < bs.length; j++) {
      const [a, b] = [bs[i], bs[j]];
      const o = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
      expect(o, `${a.q} overlaps ${b.q} ${label}`).toBe(false);
    }
  }
}

test('Step 3.1 at 390px shows three welcome choices before template previews', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await firstVisit(page);
  const welcome = page.getByTestId('welcome');
  await expect(page.getByTestId('tour')).toHaveCount(0);
  const choices = welcome.locator('.welcome-choices').getByRole('button');
  await expect(choices).toHaveText(['Take the tour', 'Start my sky', 'See sample']);
  await expect(welcome.locator('.tpl-card')).toHaveCount(0);
  await expect(welcome.locator('.welcome-limit')).toContainText('Gold is solid. Blue needs proof. Hollow is just a guess so far.');
  await expect(welcome.locator('.welcome-limit')).toContainText(/marked read.*true or credible/i);
  await choices.getByText('Start my sky').tap();
  await expect(welcome.locator('.tpl-card')).toHaveCount(6);
  const work = welcome.getByTestId('template-work');
  await expect(work).toContainText('We should launch in March');
  await expect(work).toContainText('Customer demand, launch cost and whether the team is ready.');
  for (const card of await welcome.locator('.tpl-card').all()) {
    await expect(card.locator('.tpl-example')).toHaveCount(2);
  }
});

test('3 on a phone: welcome fits, a template in one tap, tap to add, touch-drag to connect, Read turns it gold', async ({ page }) => {
  await firstVisit(page);
  const vp = page.viewportSize()!;
  const welcome = page.getByTestId('welcome');
  await expect(welcome).toBeVisible();
  const wb = (await welcome.boundingBox())!;
  expect(wb.x).toBeGreaterThanOrEqual(0);
  expect(wb.x + wb.width).toBeLessThanOrEqual(vp.width);
  await page.screenshot(shot('welcome'));
  await welcome.getByRole('button', { name: 'Start my sky' }).tap();
  await page.getByTestId('template-work').tap();
  await expect(page.getByTestId('idea-label')).toBeInViewport();
  await page.screenshot(shot('work'));

  // Tap empty sky (low, left of centre, away from stars and controls).
  const spot = await page.evaluate(() => {
    const avoid = [...document.querySelectorAll('.star .hit, .thesis .hit, .idea-label, .label, .count-pill, .search, .tabs, .menu-btn, .left-stack, .map-centre, .map-controls')]
      .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
    for (let y = 0.3; y < 0.75; y += 0.03)
      for (let x = 0.15; x < 0.85; x += 0.05) {
        const p = { x: Math.round(innerWidth * x), y: Math.round(innerHeight * y) };
        if (avoid.every((r) => p.x < r.left - 36 || p.x > r.right + 36 || p.y < r.top - 36 || p.y > r.bottom + 36)) return p;
      }
    throw new Error('no empty spot');
  });
  await page.touchscreen.tap(spot.x, spot.y);
  const ask = page.getByTestId('add-here');
  await expect(ask).toBeVisible();
  const ab = (await ask.boundingBox())!;
  expect(ab.x).toBeGreaterThanOrEqual(0);
  expect(ab.x + ab.width).toBeLessThanOrEqual(vp.width);
  // A tap high on the sky puts the bubble below the spot; it still fits.
  await ask.getByRole('button', { name: 'Cancel' }).tap();
  await page.touchscreen.tap(60, 250);
  await expect(ask).toBeVisible();
  await ask.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
  const hb = (await ask.boundingBox())!;
  expect(hb.x).toBeGreaterThanOrEqual(0);
  expect(hb.x + hb.width).toBeLessThanOrEqual(vp.width);
  await ask.getByRole('button', { name: 'Cancel' }).tap();
  await page.touchscreen.tap(spot.x, spot.y);
  await ask.getByLabel('Your point').fill('We have a checklist');
  await ask.getByRole('button', { name: 'Add point' }).tap();
  const claims = await page.evaluate(() => JSON.parse(localStorage.getItem('asterism.project.v1')!).claims);
  const id = claims[claims.length - 1].id;
  const star = page.getByTestId(`star-${id}`);
  await expect(star).toHaveAttribute('data-state', 'OPEN');

  // Touch-drag it onto "We can afford the launch".
  const target = page.getByTestId('star-wk-cost');
  await star.locator('.hit').tap();
  await expect(page.getByTestId('sheet')).toBeVisible();
  const handle = star.locator('.connect-hit');
  await handle.tap({ trial: true }); // wait for the selected handle to stabilize and receive input
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [{ ...point, id: 0 }] : [] });
  const pointer = await handle.evaluateHandle((hit) => {
    const start = { captured: false };
    // The document listener runs after the app handles pointerdown on the SVG.
    document.addEventListener('pointerdown', (event) => {
      start.captured = event.pointerType === 'touch' && event.target === hit &&
        hit.closest('svg')!.hasPointerCapture(event.pointerId);
    }, { once: true });
    return start;
  });
  const handleBox = (await handle.boundingBox())!;
  const from = { x: handleBox.x + handleBox.width / 2, y: handleBox.y + handleBox.height / 2 };
  const underFinger = await handle.evaluate((el, { x, y }) => {
    const hit = document.elementFromPoint(x, y);
    return hit === el ? 'connection handle' : hit?.outerHTML.slice(0, 200);
  }, from);
  expect(underFinger, `at ${from.x}, ${from.y}`).toBe('connection handle');
  await touch('touchStart', from);
  await expect.poll(() => pointer.evaluate((start) => start.captured), {
    message: 'the map captured the touch that began on the connection handle',
  }).toBe(true);
  await pointer.dispose();

  // Pointerdown stops the map animation. Aim at the target in that view.
  const targetBox = (await target.locator('.hit').boundingBox())!;
  const dx = targetBox.x + targetBox.width / 2 - from.x;
  const dy = targetBox.y + targetBox.height / 2 - from.y;
  const distance = Math.hypot(dx, dy);
  const move = async (fraction: number) => {
    const point = { x: from.x + dx * fraction, y: from.y + dy * fraction };
    await touch('touchMove', point);
    // CDP acknowledging input does not tell us that the app drew this move.
    await expect.poll(() => page.evaluate(({ x, y }) => {
      const line = document.querySelector<SVGLineElement>('.tether-group line');
      if (!line) return Infinity;
      const { left, top } = line.ownerSVGElement!.getBoundingClientRect();
      return Math.hypot(left + line.x2.baseVal.value - x, top + line.y2.baseVal.value - y);
    }, point), { message: 'the rendered connection tether follows the touch' }).toBeLessThan(2);
  };
  // Cross the touch drag threshold, then wait for each rendered move before continuing.
  const first = Math.min(1, 24 / distance);
  await move(first);
  const remainingSteps = Math.ceil(Math.max(0, distance - 24) / 32);
  for (let step = 1; step <= remainingSteps; step++) {
    await move(first + (1 - first) * step / remainingSteps);
  }
  await expect(target.getByTestId('connect-target')).toBeAttached();
  await page.screenshot(shot('connecting'));
  await touch('touchEnd');
  await expect.poll(async () => {
    const p = await page.evaluate(() => JSON.parse(localStorage.getItem('asterism.project.v1')!));
    return p.claims.find((x: { id: string }) => x.id === 'wk-cost').restsOnClaimIds;
  }).toContain(id);

  // Add proof from the selected point's card and mark it read.
  await page.getByTestId('claim-card').getByRole('button', { name: '+ Add your proof' }).tap();
  const form = page.getByRole('dialog', { name: 'Add proof' });
  await form.getByLabel('What is the proof?').fill('Ops checklist');
  await form.getByLabel('Which point does it back up?').selectOption(id);
  await form.getByRole('button', { name: 'Read', exact: true }).tap();
  await form.getByRole('button', { name: 'Add proof' }).tap();
  await expect(star).toHaveAttribute('data-state', 'HOLDS');
  await expect(page.getByTestId('flash')).toHaveText('That point holds now.');
  await expect(page.getByTestId('count-plain')).toHaveText('3 of 6 points are solid');
});

test('3 on phones 360–412 wide: nothing overlaps; the big idea shows; + stays clear of the card', async ({ page }) => {
  await firstVisit(page);
  await page.getByTestId('welcome').getByRole('button', { name: 'Close and look around' }).tap();
  const top = ['[data-testid="count-pill"]', '[data-testid="new-sky"]', '.search input', 'nav.tabs', '.menu-btn'];
  const bottom = ['[data-testid="legend"]', '.legend-limit', '[data-testid="tour-pill"]', '[data-testid="plus"]', '.map-controls', '[data-testid="idea-label"]'];
  for (const w of [360, 375, 390, 412]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.waitForTimeout(200);
    await expect(page.locator('.legend-limit')).toBeVisible();
    await expect(page.getByTestId('new-sky')).toBeInViewport({ ratio: 1 }); // Step 3.2: the way back to the templates
    noOverlap(await boxOf(page, [...top, ...bottom]), w, `at ${w}px`);
    await expect(page.getByTestId('idea-label')).toBeInViewport();
    if (w === 390) await page.screenshot(shot('390'));

    await page.getByTestId('star-c-5518').locator('.hit').tap();
    await expect(page.getByTestId('sheet')).toBeVisible();
    await page.waitForTimeout(450);
    const plus = (await page.getByTestId('plus').boundingBox())!;
    const sheet = (await page.getByTestId('sheet').boundingBox())!;
    expect(plus.y + plus.height, `+ above the card at ${w}px`).toBeLessThanOrEqual(sheet.y + 0.5);
    noOverlap(await boxOf(page, [...top, '[data-testid="plus"]']), w, `with a card at ${w}px`);
    if (w === 390) await page.screenshot(shot('390-card'));
    await page.getByRole('button', { name: 'Close card' }).tap();
    await expect(page.getByTestId('sheet')).toBeHidden();
  }

  // The tour bubble fits too.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('tour-pill').tap();
  const tb = (await page.getByTestId('tour').boundingBox())!;
  expect(tb.x).toBeGreaterThanOrEqual(0);
  expect(tb.x + tb.width).toBeLessThanOrEqual(390);
  await page.screenshot(shot('390-tour'));
});
