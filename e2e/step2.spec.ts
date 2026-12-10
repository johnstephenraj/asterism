/*
 * The Step 2 acceptance test from the spec, item by item, on a desktop
 * screen. The phone item is in step2-phone.spec.ts.
 */
import { type Locator, type Page, expect, test } from '@playwright/test';

const START = '0 holds · 11 thin · 2 open';
const shot = (name: string) => ({ path: `test-results/shots/step2-${name}.png` });

async function fresh(page: Page, { skipTour = true } = {}) {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('tour')).toBeVisible(); // a first visit starts the tour
  if (skipTour) await page.getByRole('button', { name: 'Skip tour' }).click();
}

async function centre(l: Locator) {
  const b = (await l.locator('.hit').boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('asterism.project.v1')!));
const levelOf = async (page: Page, id: string) =>
  (await stored(page)).sources.find((s: { id: string }) => s.id === id).readingLevel;

test('1. open the sample, click a blue star: its card shows claim, type, state, sources and next step', async ({ page }) => {
  await fresh(page);
  const count = page.getByTestId('count-top');
  await expect(count).toHaveText(START);

  const star = page.getByTestId('star-c-5518');
  await expect(star).toHaveAttribute('data-state', 'THIN');
  await star.click();
  const sheet = page.getByTestId('sheet');
  await expect(sheet).toBeVisible();
  const card = page.getByTestId('claim-card');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('55% and 18% fabricated');
  await expect(card).toContainText('55% of GPT-3.5 citations and 18% of GPT-4 citations were fabricated');
  await expect(page.getByTestId('card-type')).toHaveText('MEASURED');
  await expect(page.getByTestId('card-state')).toContainText('THIN');
  await expect(page.getByTestId('card-source-s-govtech')).toContainText('GovTech n.d.');
  await expect(page.getByTestId('card-next')).toContainText('Read GovTech n.d., at least the part you cite.');
  await page.screenshot(shot('1-card'));

  // Another star switches the card; the thesis star opens the thesis card.
  await page.getByTestId('star-c-323').locator('.hit').click();
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('32.3% of 300 in psychology');
  await page.keyboard.press('Escape'); // since Step 2.1 the taller card can cover the thesis
  await page.getByTestId('thesis-star').locator('.hit').click();
  const thesis = page.getByTestId('thesis-card');
  await expect(thesis).toContainText(START);
  await expect(thesis).toContainText('OPEN');
  await expect(thesis.getByTestId('card-next')).toContainText('Under it:');

  // Empty sky closes it.
  await page.mouse.click(60, 520);
  await expect(sheet).toBeHidden();

  // Hover shows a tooltip with the claim and its state.
  await page.getByTestId('star-c-bias').hover();
  await expect(page.getByRole('tooltip')).toContainText('biased against people writing in English');
  await expect(page.getByRole('tooltip')).toContainText('THIN');

  // Search flies to a star and opens it.
  await page.getByRole('combobox', { name: 'Search claims and sources' }).fill('psypost');
  await page.getByRole('option', { name: /PsyPost/ }).click();
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('32.3% of 300 in psychology');
});

test('2. mark its source Read in the card: the star turns gold with an animation, the count and Ledger change', async ({ page }) => {
  await fresh(page);
  const star = page.getByTestId('star-c-5518');
  await star.click();
  await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();

  await expect(star).toHaveAttribute('data-state', 'HOLDS');
  await expect(page.getByTestId('count-top')).toHaveText('1 holds · 10 thin · 2 open');
  await expect(page.getByTestId('card-state')).toContainText('HOLDS');
  // The colour change is animated: a pulse ring, and a fill transition on the star.
  await expect(page.getByTestId('pulse-c-5518')).toBeAttached();
  const transition = await star.locator('.body').evaluate((el) => getComputedStyle(el).transitionProperty + ' ' + getComputedStyle(el).transitionDuration);
  expect(transition).toContain('fill');
  expect(transition).toMatch(/0\.9s/);
  await page.waitForTimeout(400);
  await page.screenshot(shot('2-mid-animation'));

  await page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: 'Ledger' }).click();
  await expect(page.getByTestId('row-c-5518')).toHaveAttribute('data-state', 'HOLDS');
});

test('3. “What if I read this?” previews; Cancel goes back; Keep it saves', async ({ page }) => {
  await fresh(page);
  const count = page.getByTestId('count-top');
  const star = page.getByTestId('star-c-323');
  await star.click();
  const src = page.getByTestId('card-source-s-psypost');

  await src.getByRole('button', { name: 'What if I read this?' }).click();
  await expect(page.getByTestId('preview-banner')).toContainText('Preview — not saved yet');
  await expect(page.getByTestId('preview-box')).toContainText('Preview — not saved yet');
  await expect(count).toHaveText(`${START} → 1 holds · 10 thin · 2 open`);
  await expect(star).toHaveAttribute('data-state', 'HOLDS');
  await expect(star.locator('.pv-ring')).toBeAttached();
  expect(await levelOf(page, 's-psypost')).toBe('NOT_READ'); // the real record is untouched
  await page.screenshot(shot('3-preview'));

  await page.getByTestId('preview-box').getByRole('button', { name: 'Cancel preview' }).click();
  await expect(page.getByTestId('preview-banner')).toBeHidden();
  await expect(count).toHaveText(START);
  await expect(star).toHaveAttribute('data-state', 'THIN');

  await src.getByRole('button', { name: 'What if I read this?' }).click();
  await page.getByRole('button', { name: 'Keep it — mark as Read' }).click();
  await expect(page.getByTestId('preview-banner')).toBeHidden();
  await expect(count).toHaveText('1 holds · 10 thin · 2 open');
  await expect(star).toHaveAttribute('data-state', 'HOLDS');
  expect(await levelOf(page, 's-psypost')).toBe('READ');

  // The preview is never exported: the stored record holds only real levels.
  expect(JSON.stringify(await stored(page))).not.toContain('preview');
});

test('4. drag a star, reload: it stays where it was put, and its state does not change', async ({ page }) => {
  await fresh(page);
  const star = page.getByTestId('star-c-old');
  const other = page.getByTestId('star-c-third');
  const before = await centre(star);
  const otherBefore = await centre(other);
  const state = await star.getAttribute('data-state');

  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  await page.mouse.move(before.x + 140, before.y + 90, { steps: 12 });
  await page.mouse.up();

  const after = await centre(star);
  expect(after.x).toBeCloseTo(before.x + 140, 0);
  expect(after.y).toBeCloseTo(before.y + 90, 0);
  await expect(page.getByTestId('sheet')).toBeHidden(); // a drag is not a tap
  await expect(star).toHaveAttribute('data-state', state!);
  await expect(page.getByTestId('count-top')).toHaveText(START);
  expect((await stored(page)).starPositions['c-old']).toBeTruthy();

  await page.reload();
  await expect(page.getByTestId('tour')).toBeHidden(); // seen once, not again
  const reloaded = await centre(star);
  expect(Math.abs(reloaded.x - after.x)).toBeLessThan(1.5);
  expect(Math.abs(reloaded.y - after.y)).toBeLessThan(1.5);
  expect(await centre(other)).toEqual(otherBefore);
  await expect(star).toHaveAttribute('data-state', state!);
  await page.screenshot(shot('4-dragged'));
});

test('5. zoom in, pan, Reset view: the sky returns to the default view', async ({ page }) => {
  await fresh(page);
  const svg = page.locator('svg.map-svg');
  const view0 = await svg.getAttribute('data-view');
  const star = page.getByTestId('star-c-fab');
  const p0 = await centre(star);
  const k = async () => Number((await svg.getAttribute('data-view'))!.split(',')[0]);
  const k0 = await k();

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(k).toBeGreaterThan(k0 * 2.4);

  await page.mouse.move(600, 900);
  await page.mouse.wheel(0, -200);
  await expect.poll(k).toBeGreaterThan(k0 * 2.6);

  // Pan by dragging empty sky.
  await page.mouse.move(70, 600);
  await page.mouse.down();
  await page.mouse.move(270, 680, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(700); // let the momentum glide settle
  const moved = await centre(star);
  expect(Math.hypot(moved.x - p0.x, moved.y - p0.y)).toBeGreaterThan(100);
  await page.screenshot(shot('5-zoomed'));

  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect.poll(() => svg.getAttribute('data-view')).toBe(view0);
  const back = await centre(star);
  expect(Math.abs(back.x - p0.x)).toBeLessThan(1);
  expect(Math.abs(back.y - p0.y)).toBeLessThan(1);
});

test('6. the 60-second tour guides a click and a Read, then undoes back to 0 · 11 · 2', async ({ page }) => {
  await fresh(page, { skipTour: false });
  const tour = page.getByTestId('tour');
  const count = page.getByTestId('count-top');

  await expect(tour).toHaveAttribute('data-step', 'thesis');
  await expect(tour).toContainText('This is your thesis. It’s OPEN because claims under it are open.');
  await expect(page.getByTestId('thesis-star').locator('.tour-ring')).toBeAttached();
  await page.screenshot(shot('6-tour-1'));
  await tour.getByRole('button', { name: 'Next' }).click();

  await expect(tour).toHaveAttribute('data-step', 'click');
  await expect(tour).toContainText('Tap the glowing blue star'); // reworded in Step 2.1
  const target = page.locator('[data-tour-target]');
  await expect(target).toHaveAttribute('data-state', 'THIN');
  await page.screenshot(shot('6-tour-2'));
  await target.locator('.hit').click(); // the ring around it keeps pulsing, so aim at the star

  await expect(tour).toHaveAttribute('data-step', 'read');
  await expect(tour).toContainText('Try marking its source as Read — watch it turn gold.');
  const readBtn = page.locator('.levels .tour-target');
  await expect(readBtn).toHaveText('Read');
  await page.screenshot(shot('6-tour-3'));
  await readBtn.click(); // the user really does it

  await expect(tour).toHaveAttribute('data-step', 'done');
  await expect(page.getByTestId('star-c-5518')).toHaveAttribute('data-state', 'HOLDS');
  await expect(count).toHaveText('1 holds · 10 thin · 2 open');
  await page.screenshot(shot('6-tour-done'));
  await tour.getByRole('button', { name: 'Undo tour changes' }).click();
  await expect(tour).toBeHidden();
  await expect(count).toHaveText(START);

  // Never again by itself, but "Take the tour" brings it back, and it can be skipped.
  await page.reload();
  await expect(tour).toBeHidden();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Take the tour' }).click();
  await expect(tour).toHaveAttribute('data-step', 'thesis');
  await tour.getByRole('button', { name: 'Skip tour' }).click();
  await expect(tour).toBeHidden();
});

test('6b. the tour never costs the user their own work', async ({ page }) => {
  await fresh(page);
  const count = page.getByTestId('count-top');
  // The user's own record: two sources read and a star moved.
  await page.getByTestId('star-c-5518').click();
  await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();
  await page.getByTestId('star-c-323').locator('.hit').click();
  await page.getByRole('group', { name: 'Reading level for PsyPost n.d.' }).getByRole('button', { name: 'Part read' }).click();
  await expect(count).toHaveText('2 holds · 9 thin · 2 open');
  const before = await stored(page);

  // Start the tour, then close the tab halfway: the next load brings the work back.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Take the tour' }).click();
  await expect(count).toHaveText(START); // the tour runs on a fresh sample
  await page.reload();
  await expect(count).toHaveText('2 holds · 9 thin · 2 open');
  expect(await stored(page)).toEqual(before);

  // Start it again and skip: same.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Take the tour' }).click();
  await page.getByTestId('tour').getByRole('button', { name: 'Skip tour' }).click();
  await expect(count).toHaveText('2 holds · 9 thin · 2 open');
});

test('Step 2 export: the .json includes star positions, and importing brings them back', async ({ page }) => {
  await fresh(page);
  const star = page.getByTestId('star-c-record');
  const p = await centre(star);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 120, p.y + 60, { steps: 8 });
  await page.mouse.up();
  const moved = await centre(star);

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Save a copy (.json)' }).click();
  const file = await (await dl).path();
  const fs = (await import('node:' + 'fs')) as { readFileSync: (p: string, enc: string) => string };
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(json.starPositions['c-record']).toBeTruthy();
  expect(JSON.stringify(json)).not.toContain('preview');

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Load the sample' }).click();
  await expect.poll(async () => (await centre(star)).x).not.toBeCloseTo(moved.x, 0);
  await page.getByTestId('open-file').setInputFiles(file);
  await expect.poll(async () => Math.round((await centre(star)).x)).toBe(Math.round(moved.x));
});
