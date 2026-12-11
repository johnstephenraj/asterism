/*
 * The Step 2.1 acceptance test from the spec, on a desktop screen.
 * Item 6 (drag, reload, zoom, pan, Reset view) is in step2.spec.ts, tests 4
 * and 5, which run on this same build. The phone checks are in
 * step2-1-phone.spec.ts.
 */
import { type Page, expect, test } from '@playwright/test';
import { START, freshSample } from './helpers';

// Since Step 3 a first visit opens "pick your sky"; closing it leaves the sample.
const fresh = (page: Page) => freshSample(page);

test('1. the sample opens at 0 · 11 · 2, with a “Take the tour” pill on the Sky, no menu needed', async ({ page }) => {
  await fresh(page);
  await expect(page.getByTestId('count-top')).toHaveText(START);
  const pill = page.getByTestId('tour-pill');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(pill).toBeVisible();
  await expect(pill).toHaveText('Take the tour');
  await expect(pill).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'test-results/shots/step2-1-1-home.png' });
});

test('2. the tour from the pill: step 1, “Tap the glowing blue star”, step 3, Undo back to 0 · 11 · 2', async ({ page }) => {
  await fresh(page);
  const tour = page.getByTestId('tour');
  await expect(tour).toBeHidden();

  // Five steps since Step 3: the big idea, colour, tap, Read, what's missing.
  await page.getByTestId('tour-pill').click();
  await expect(tour).toHaveAttribute('data-step', 'idea');
  await expect(tour).toContainText('Your big idea sits in the middle.');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toHaveAttribute('data-step', 'colour');
  await tour.getByRole('button', { name: 'Next' }).click();

  await expect(tour).toHaveAttribute('data-step', 'click');
  await expect(tour.locator('.tour-text')).toHaveText('Tap the glowing blue star.');
  const target = page.locator('[data-tour-target]');
  await expect(target).toHaveAttribute('data-state', 'THIN');
  await expect(target.locator('.tour-ring')).toBeAttached(); // the glow around it
  await expect(page.getByTestId('tour-arrow')).toBeVisible(); // the arrow over it
  // The arrow points at that star: it sits right above it (once the Sky has
  // finished flying there, so both are measured in the same frame).
  const offset = () =>
    page.evaluate(() => {
      const a = document.querySelector('[data-testid="tour-arrow"]')!.getBoundingClientRect();
      const s = document.querySelector('[data-tour-target] .hit')!.getBoundingClientRect();
      return { dx: Math.abs(a.x + a.width / 2 - (s.x + s.width / 2)), above: a.bottom < s.y + s.height / 2 };
    });
  await expect.poll(async () => (await offset()).dx).toBeLessThan(1);
  expect((await offset()).above).toBe(true);
  await page.screenshot({ path: 'test-results/shots/step2-1-2-tour-step2.png' });
  await target.locator('.hit').click();

  await expect(tour).toHaveAttribute('data-step', 'read');
  await expect(tour).toContainText('Mark proof you read — watch it turn gold.');
  await page.locator('.levels .tour-target').click();
  await expect(tour).toHaveAttribute('data-step', 'missing');
  await expect(page.getByTestId('count-top')).toHaveText('1 holds · 10 thin · 2 open');
  await tour.getByRole('button', { name: 'Undo tour changes' }).click();
  await expect(page.getByTestId('count-top')).toHaveText(START);
});

test('3. a quiet top: count in one small pill, search at the top, zoom / Centre bottom-right, the Sky first', async ({ page }) => {
  await fresh(page);
  const vp = page.viewportSize()!;

  const count = page.getByTestId('count-top');
  await expect(count).toHaveCount(1);
  const c = (await count.boundingBox())!;
  expect(c.y).toBeLessThan(40);
  expect(c.height).toBeLessThanOrEqual(40);
  expect(c.width).toBeLessThan(260);

  const search = (await page.getByRole('combobox', { name: 'Search points and proof' }).boundingBox())!;
  expect(search.y).toBeLessThan(40);
  expect(Math.abs(search.x + search.width / 2 - vp.width / 2)).toBeLessThan(4); // centred

  for (const name of ['Zoom in', 'Zoom out', 'Centre on thesis']) {
    const b = (await page.getByRole('button', { name }).boundingBox())!;
    expect(b.x + b.width).toBeGreaterThan(vp.width - 80);
    expect(b.y).toBeGreaterThan(vp.height / 2);
  }

  // The Sky fills the screen, and only those few pills float on it.
  const sky = (await page.locator('svg.map-svg').boundingBox())!;
  expect(sky.width).toBe(vp.width);
  expect(sky.height).toBe(vp.height);
  await expect(page.locator('.brand')).toBeHidden();
  await expect(page.locator('.legend')).toHaveCount(0);
  const floating = ['[data-testid="count-top"]', '.search input', 'nav.tabs', '.menu-btn', '[data-testid="tour-pill"]', '.map-controls'];
  let area = 0;
  for (const sel of floating) {
    const b = (await page.locator(sel).boundingBox())!;
    area += b.width * b.height;
  }
  expect(area / (vp.width * vp.height)).toBeLessThan(0.1);
  // The other views are still there, as quiet tabs (renamed in Step 3).
  for (const name of ['Sky', 'What’s missing', 'Proof', 'Writing']) {
    await expect(page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true })).toBeVisible();
  }
});

test('4. tap a blue star: the card leads with “Needs proof” (Step 3 wording), and keeps the THIN tag, type, sources and next step', async ({ page }) => {
  await fresh(page);
  await page.getByTestId('star-c-5518').locator('.hit').click();
  const card = page.getByTestId('claim-card');
  const lead = page.getByTestId('card-lead');
  await expect(lead).toHaveText('Needs proof');
  // Plain words first, the tag underneath.
  // (Measured in one frame: the card may still be sliding up.)
  const leadAbove = await page.evaluate(() => {
    const l = document.querySelector('[data-testid="card-lead"]')!.getBoundingClientRect();
    const t = document.querySelector('[data-testid="card-state"]')!.getBoundingClientRect();
    return l.bottom <= t.top;
  });
  expect(leadAbove).toBe(true);
  await expect(card.locator('.card-lead')).toHaveCount(1);
  await expect(page.getByTestId('card-state')).toContainText('THIN');
  await expect(page.getByTestId('card-type')).toHaveText('MEASURED');
  await expect(page.getByTestId('card-source-s-govtech')).toContainText('GovTech n.d.');
  await expect(page.getByTestId('card-next')).toContainText('Read GovTech n.d., at least the part you rely on.');
  await page.screenshot({ path: 'test-results/shots/step2-1-4-card.png' });

  // The other two leads.
  await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();
  await expect(lead).toHaveText('You can stand behind this');
  await page.getByTestId('star-c-record').locator('.hit').click();
  await expect(lead).toHaveText('Nothing behind this yet');
  await expect(page.getByTestId('card-state')).toContainText('OPEN');
});

test('5. “What if I read this?”: Keep / Cancel show in the peek without dragging; Cancel returns; Keep saves', async ({ page }) => {
  await fresh(page);
  const count = page.getByTestId('count-top');
  const sheet = page.getByTestId('sheet');
  const star = page.getByTestId('star-c-323');
  await star.locator('.hit').click();
  await expect(sheet).toHaveAttribute('data-snap', 'peek');

  await page.getByRole('button', { name: 'What if I read this?' }).click();
  const keep = page.getByRole('button', { name: 'Keep it — mark as Read' });
  const cancel = page.getByTestId('preview-box').getByRole('button', { name: 'Cancel preview' });
  await expect(keep).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await expect(sheet).toHaveAttribute('data-snap', 'peek'); // never dragged up
  await expect(page.getByTestId('preview-box')).toContainText('Preview — not saved yet');
  await expect(count).toHaveText(`${START} → 1 holds · 10 thin · 2 open`);
  await page.screenshot({ path: 'test-results/shots/step2-1-5-preview.png' });

  await cancel.click();
  await expect(count).toHaveText(START);
  await expect(star).toHaveAttribute('data-state', 'THIN');

  await page.getByRole('button', { name: 'What if I read this?' }).click();
  await expect(keep).toBeInViewport({ ratio: 1 });
  await keep.click();
  await expect(count).toHaveText('1 holds · 10 thin · 2 open');
  await expect(star).toHaveAttribute('data-state', 'HOLDS');
  const level = await page.evaluate(
    () => JSON.parse(localStorage.getItem('asterism.project.v1')!).sources.find((s: { id: string }) => s.id === 's-psypost').readingLevel,
  );
  expect(level).toBe('READ');
});
