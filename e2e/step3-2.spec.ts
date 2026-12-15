/*
 * Step 3.2: polish. A visible way back to the templates, solid dialogs,
 * the card's next step first, the tour's layout, first-panel focus, and
 * the + among the star names. Desktop (Chromium).
 */
import { type Page, expect, test } from '@playwright/test';
import { START, freshSample, settled } from './helpers';

const shot = (name: string) => ({ path: `test-results/shots/step3-2-${name}.png` });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('asterism.project.v1')!));
const pill = (page: Page) => page.getByTestId('new-sky');
const welcome = (page: Page) => page.getByTestId('welcome');
const focusedText = (page: Page) => page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

/** The alpha of an element's background colour (1 = opaque). */
const bgAlpha = (page: Page, sel: string) =>
  page.locator(sel).first().evaluate((e) => {
    const c = getComputedStyle(e).backgroundColor;
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return 0;
    const parts = m[1].split(',').map((x) => parseFloat(x));
    return parts.length === 4 ? parts[3] : 1;
  });

async function workSky(page: Page) {
  await freshSample(page);
  await pill(page).click();
  await page.getByTestId('template-work').click();
  await expect(welcome(page)).toBeHidden();
  await settled(page);
}

test('1. from any template sky, the New sky pill reaches the templates in one tap; an edited sky still asks backup / replace / cancel', async ({ page }) => {
  await workSky(page); // the pill itself got us here, from the sample
  await expect(page.getByTestId('count-top')).toHaveText('2 holds · 2 thin · 1 open');

  // One visible tap: the templates, with their previews, and focus on the first one.
  await expect(pill(page)).toBeVisible();
  await expect(pill(page)).toHaveText('New sky');
  await pill(page).click();
  await expect(welcome(page).locator('.tpl-card')).toHaveCount(6);
  for (const card of await welcome(page).locator('.tpl-card').all()) await expect(card).toBeVisible();
  await expect(welcome(page).getByTestId('template-hobby')).toContainText('Practice time, beginner skills and songs to learn.');
  await expect(welcome(page).locator('.tpl-card').first()).toBeFocused();
  await page.screenshot(shot('1-templates'));

  // Unedited template sky: a new template replaces it with no questions.
  await welcome(page).getByTestId('template-hobby').click();
  await expect(page.getByRole('dialog', { name: 'Keep a copy of this sky?' })).toHaveCount(0);
  await expect(page.getByTestId('idea-label')).toContainText('I can learn guitar in 90 days');

  // Edit it, then try again: backup / replace / cancel, and Cancel keeps the work.
  await page.getByTestId('star-hb-chords').locator('.hit').click();
  await page.getByRole('group', { name: /Reading level for Example: a beginner course/ }).getByRole('button', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Close card' }).click();
  const edited = await stored(page);
  await pill(page).click();
  await welcome(page).getByTestId('template-thesis').click();
  const dialog = page.getByRole('dialog', { name: 'Keep a copy of this sky?' });
  await expect(dialog).toBeVisible();
  for (const name of ['Download .json backup', 'Replace', 'Cancel']) await expect(dialog.getByRole('button', { name, exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(await stored(page)).toEqual(edited);
  await expect(pill(page)).toBeFocused(); // back where the user started

  // And Replace does replace.
  await pill(page).click();
  await welcome(page).getByTestId('template-thesis').click();
  await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(page.getByTestId('idea-label')).toContainText('Short videos are changing how students study');

  // The menu's way still works too.
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('menuitem', { name: 'Start a new sky' })).toBeVisible();
  await page.keyboard.press('Escape');
});

test('1b. New sky stays visible in the tour and a preview; it ends the tour or drops the preview into the templates, never overlapping the top', async ({ page }) => {
  const sels = ['[data-testid="count-pill"]', '[data-testid="new-sky"]', '.search input', 'nav.tabs', '.menu-btn', '[data-testid="tour"]', '[data-testid="preview-banner"]'];
  const noOverlaps = async (label: string) => {
    for (const w of [721, 760, 800, 1024, 1199, 1280, 1440]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(150);
      await expect(pill(page), `${label} at ${w}px`).toBeInViewport({ ratio: 1 });
      const boxes: { s: string; b: Box }[] = [];
      for (const s of sels) if (await page.locator(s).count()) boxes.push({ s, b: (await page.locator(s).first().boundingBox())! });
      for (let i = 0; i < boxes.length; i++) {
        expect(boxes[i].b.x, `${label}: ${boxes[i].s} left at ${w}px`).toBeGreaterThanOrEqual(0);
        expect(boxes[i].b.x + boxes[i].b.width, `${label}: ${boxes[i].s} right at ${w}px`).toBeLessThanOrEqual(w);
        for (let j = i + 1; j < boxes.length; j++)
          expect(overlaps(boxes[i].b, boxes[j].b), `${label}: ${boxes[i].s} overlaps ${boxes[j].s} at ${w}px`).toBe(false);
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
  };

  // Tour: the pill stays, and tapping it ends the tour (the sky from before comes back) and opens the templates.
  await freshSample(page);
  await page.getByTestId('tour-pill').click();
  await expect(page.getByTestId('tour')).toBeVisible();
  await noOverlaps('tour step 1');
  await page.getByTestId('tour').getByRole('button', { name: 'Next' }).click();
  await noOverlaps('tour step 2');
  await pill(page).click();
  await expect(page.getByTestId('tour')).toBeHidden();
  await expect(welcome(page).locator('.tpl-card')).toHaveCount(6);
  await page.keyboard.press('Escape');
  await expect(welcome(page)).toBeHidden();
  await expect(page.getByTestId('count-top')).toHaveText(START);
  await expect(pill(page)).toBeFocused();

  // Mid-tour, after the tour has changed the sky: the sky from before still comes back.
  await page.getByTestId('tour-pill').click();
  await page.getByTestId('tour').getByRole('button', { name: 'Next' }).click();
  await page.getByTestId('tour').getByRole('button', { name: 'Next' }).click();
  await page.locator('[data-tour-target] .hit').click();
  await page.getByTestId('claim-card').locator('.levels .tour-target').click();
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', 'missing');
  await expect(page.getByTestId('count-top')).not.toHaveText(START);
  await pill(page).click();
  await expect(page.getByTestId('tour')).toBeHidden();
  await expect(welcome(page).locator('.tpl-card')).toHaveCount(6);
  await expect(page.getByTestId('count-top')).toHaveText(START);
  await page.keyboard.press('Escape');

  // Preview: the pill stays (no overlap with the longer count or the banner); tapping it drops the unsaved preview.
  await page.getByTestId('star-c-5518').locator('.hit').click();
  await page.getByRole('button', { name: 'What if I read this?' }).click();
  await expect(page.getByTestId('preview-banner')).toBeVisible();
  await noOverlaps('preview');
  await page.screenshot(shot('1b-preview-pill'));
  await pill(page).click();
  await expect(welcome(page).locator('.tpl-card')).toHaveCount(6);
  await expect(page.getByTestId('preview-banner')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('count-top')).toHaveText(START);
  expect((await stored(page)).sources.every((x: { level: string }) => x.level !== 'READ')).toBe(true);
});

test('2. dialogs are solid: welcome, templates, Add menu, card and tour; the welcome footer sits inside the panel', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(welcome(page)).toBeVisible();
  expect(await bgAlpha(page, '.welcome')).toBeGreaterThanOrEqual(0.95);
  await welcome(page).getByRole('button', { name: 'Start my sky' }).click();
  expect(await bgAlpha(page, '.tpl-card')).toBeGreaterThanOrEqual(0.9);
  const footerInset = await welcome(page).evaluate(async (panel) => {
    // Measure both elements together after the welcome animation settles.
    await Promise.all(panel.getAnimations().map((animation) => animation.finished));
    const border = panel.getBoundingClientRect();
    const footer = panel.querySelector('.welcome-fine')!.getBoundingClientRect();
    return { top: footer.top - border.top, bottom: border.bottom - footer.bottom };
  });
  expect(footerInset.top).toBeGreaterThanOrEqual(0);
  expect(footerInset.bottom, 'footer inside the panel border').toBeGreaterThanOrEqual(8);
  await page.screenshot(shot('2-templates'));
  // A template's "Example points…" notice is showing; opening the Add menu puts it away.
  await welcome(page).getByTestId('template-work').click();
  await expect(page.getByTestId('flash')).toBeVisible();
  await page.getByTestId('plus').click();
  expect(await bgAlpha(page, '.plus-menu')).toBeGreaterThanOrEqual(0.95);
  await expect(page.getByTestId('flash')).toHaveCSS('opacity', '0');
  await page.screenshot(shot('2-add-menu'));
  await page.getByTestId('plus').click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Load the sample' }).click();

  await page.getByTestId('star-c-5518').locator('.hit').click();
  expect(await bgAlpha(page, '.sheet')).toBeGreaterThanOrEqual(0.95);
  await page.getByRole('button', { name: 'Close card' }).click();

  await page.getByTestId('tour-pill').click();
  expect(await bgAlpha(page, '.tour')).toBeGreaterThanOrEqual(0.95);
  await page.screenshot(shot('2-tour'));
});

test('4. a blue point card leads with the next step and its button; the state is still shown, after it', async ({ page }) => {
  await freshSample(page);
  await page.getByTestId('star-c-5518').locator('.hit').click();
  const card = page.getByTestId('claim-card');
  const next = page.getByTestId('card-next');
  // First thing in the card, with its one big button.
  expect(await card.evaluate((c) => c.firstElementChild?.getAttribute('data-testid'))).toBe('card-next');
  await expect(next).toContainText('Next step');
  await expect(next).toContainText('Read GovTech n.d., at least the part you rely on.');
  await expect(next.getByRole('button', { name: 'Mark proof you read' })).toBeVisible();
  // The state stays: plain words, then the THIN tag and the type.
  await expect(page.getByTestId('card-lead')).toHaveText('Needs proof');
  await expect(page.getByTestId('card-state')).toContainText('THIN');
  await expect(page.getByTestId('card-type')).toHaveText('MEASURED');
  // Read all three in one frame: the card may still be sliding up.
  const [yNext, yLead, yState] = await page.evaluate(() =>
    ['card-next', 'card-lead', 'card-state'].map((id) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top),
  );
  expect(yNext).toBeLessThan(yLead);
  expect(yLead).toBeLessThan(yState);
  await page.screenshot(shot('4-card'));

  // Mark the proof read in the card: the point turns gold.
  await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.getByTestId('star-c-5518')).toHaveAttribute('data-state', 'HOLDS');
  // A gold point has nothing to do: it opens with its state, and the honest gold words.
  await expect(page.getByTestId('card-lead')).toHaveText('You can stand behind this');
  expect(await card.evaluate((c) => c.firstElementChild?.getAttribute('data-testid'))).toBe('card-lead');
  await expect(card.locator('.card-gloss')).toContainText('Asterism does not check whether it is true or credible');
});

test('5. tour: step 2 reads in order, step 4 has one glowing Read, step 5 has no notice over Back/Skip; Undo gives 0 · 11 · 2', async ({ page }) => {
  await freshSample(page);
  const tour = page.getByTestId('tour');
  await page.getByTestId('tour-pill').click();
  await tour.getByRole('button', { name: 'Next' }).click();

  // Step 2: each colour is a dot, then one run of words that wraps under itself.
  await expect(tour).toHaveAttribute('data-step', 'colour');
  const rows = tour.locator('.tour-legend li');
  await expect(rows).toHaveCount(3);
  for (const [i, word] of ['Gold', 'Blue', 'Hollow'].entries()) {
    const row = rows.nth(i);
    expect(await row.evaluate((li) => li.children.length)).toBe(2);
    await expect(row.locator('span')).toHaveText(new RegExp(`^${word} `));
    const dot = (await row.locator('.lg').boundingBox())!;
    const words = (await row.locator('span').boundingBox())!;
    expect(dot.x + dot.width, `${word} dot left of its words`).toBeLessThanOrEqual(words.x);
    expect(dot.y, `${word} dot on the first line`).toBeLessThan(words.y + 20);
  }
  await expect(rows.first()).toContainText('Asterism does not check whether the proof is true or credible');
  await page.screenshot(shot('5-tour-2'));
  await tour.getByRole('button', { name: 'Next' }).click();
  await page.locator('[data-tour-target] .hit').click();

  // Step 4: only the Read button it points at glows.
  await expect(tour).toHaveAttribute('data-step', 'read');
  const card = page.getByTestId('claim-card');
  await expect(card.locator('.tour-target')).toHaveCount(1);
  await expect(card.locator('.tour-target')).toHaveText('Read');
  await expect(card.locator('.btn.pri')).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Mark proof you read' })).toBeVisible(); // still there, just quiet
  await expect(card.locator('.tour-target')).toBeInViewport();
  await page.screenshot(shot('5-tour-4'));
  await card.locator('.tour-target').click();

  // Step 5: the bubble says it; no second notice, no first-time hint, the card steps aside.
  await expect(tour).toHaveAttribute('data-step', 'missing');
  await expect(tour).toContainText('That point holds now.');
  await expect(page.getByTestId('star-c-5518')).toHaveAttribute('data-state', 'HOLDS');
  await expect(page.getByTestId('sheet')).toBeHidden();
  await page.waitForTimeout(400);
  await expect(page.getByTestId('flash')).toHaveCount(0);
  await expect(page.locator('.connect-tip')).toHaveCount(0);
  const nav = (await tour.locator('.tour-nav').boundingBox())!;
  for (const other of await page.locator('.toast, .drag-hint').all()) {
    if (await other.isVisible()) expect(overlaps(nav, (await other.boundingBox())!)).toBe(false);
  }
  await page.screenshot(shot('5-tour-5'));

  // Back reopens the card on step 4; Undo still restores the sample.
  await tour.getByRole('button', { name: 'Back' }).click();
  await expect(tour).toHaveAttribute('data-step', 'read');
  await expect(page.getByTestId('claim-card')).toBeVisible();
  await page.locator('.levels .tour-target').click();
  await expect(tour).toHaveAttribute('data-step', 'missing');
  await tour.getByRole('button', { name: 'Undo tour changes' }).click();
  await expect(tour).toBeHidden();
  await expect(page.getByTestId('count-top')).toHaveText(START);
});

test('6. first panel: keyboard focus lands on a visible choice, Tab moves through the choices and stays in the panel', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(welcome(page)).toBeVisible();
  const tourBtn = welcome(page).getByRole('button', { name: 'Take the tour' });
  await expect(tourBtn).toBeFocused();
  await expect(tourBtn).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(welcome(page).getByRole('button', { name: 'Start my sky' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(welcome(page).getByRole('button', { name: 'See sample' })).toBeFocused();
  // Round the panel: focus never leaves it for the sky behind.
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    expect(await welcome(page).evaluate((w) => w.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await welcome(page).evaluate((w) => w.contains(document.activeElement))).toBe(true);

  // Into the templates by keyboard: focus on the first template; Back lands on "Start my sky".
  await welcome(page).getByRole('button', { name: 'Start my sky' }).focus();
  await page.keyboard.press('Enter');
  await expect(welcome(page).locator('.tpl-card').first()).toBeFocused();
  expect(await focusedText(page)).toContain('Thesis');
  await welcome(page).getByRole('button', { name: '← Back' }).click();
  await expect(welcome(page).getByRole('button', { name: 'Start my sky' })).toBeFocused();
});

test('7. the + never covers a star name mid-word: a name next to it fades, at rest and with a card open', async ({ page }) => {
  await freshSample(page);
  const check = async (label: string) => {
    const plus = (await page.getByTestId('plus').boundingBox())!;
    const names = await page.locator('text.label').evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { t: e.textContent, faded: e.classList.contains('near-plus'), sel: !!e.closest('.is-sel'), b: { x: r.left, y: r.top, width: r.width, height: r.height } };
      }),
    );
    for (const n of names) {
      if (n.faded) continue;
      expect(overlaps(n.b, plus), `“${n.t}” is under the + ${label}`).toBe(false);
    }
    return names;
  };
  await check('at rest');
  // Pan the sky (no glide) so a star's name sits right on the +; it fades rather than being cut.
  const label = page.getByTestId('star-c-half').locator('text.label');
  const lb = (await label.boundingBox())!;
  const pb = (await page.getByTestId('plus').boundingBox())!;
  const [dx, dy] = [pb.x + pb.width / 2 - (lb.x + lb.width / 2), pb.y + pb.height / 2 - (lb.y + lb.height / 2)];
  const start = { x: 120, y: 300 }; // empty sky
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(start.x + (dx * i) / 12, start.y + (dy * i) / 12);
  await page.waitForTimeout(300);
  await page.mouse.up();
  await settled(page);
  const lb2 = (await label.boundingBox())!;
  expect(overlaps(lb2, pb), 'the name was panned onto the +').toBe(true);
  await expect(label).toHaveClass(/near-plus/);
  const faded = (await check('after panning a name onto the +')).filter((n) => n.faded).length;
  expect(faded, 'some name came near the + and faded').toBeGreaterThan(0);

  // With a card open the + sits above it; a tapped star is brought clear of the +.
  await page.getByRole('button', { name: 'Reset view' }).click();
  await settled(page);
  await page.getByTestId('star-c-fab').locator('.hit').click();
  await expect(page.getByTestId('sheet')).toBeVisible();
  await page.waitForTimeout(600);
  await settled(page);
  const names = await check('with a card open');
  const sel = names.find((n) => n.sel)!;
  expect(sel.faded).toBe(false);
  expect(overlaps((await page.getByTestId('star-c-fab').locator('.body').boundingBox())!, (await page.getByTestId('plus').boundingBox())!)).toBe(false);
  await page.screenshot(shot('7-card'));
});

test('fix 3: removing a connection, then opening Add, leaves Undo visible and working; it restores the connection', async ({ page }) => {
  await freshSample(page);
  await page.getByTestId('star-c-fab').locator('.hit').click();
  const row = page.getByTestId('claim-card').locator('.rests li').filter({ hasText: '55% and 18% fabricated' });
  const links = async () => (await stored(page)).claims.find((c: { id: string }) => c.id === 'c-fab').restsOnClaimIds;
  const before = await links();
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect.poll(links).not.toContain('c-5518');
  const notice = page.getByTestId('connection-notice');
  await expect(notice).toContainText('Connection removed.');
  await page.getByTestId('plus').click();
  await expect(page.locator('.plus-menu')).toBeVisible();
  await expect(notice).toBeVisible();
  await expect(notice).toHaveCSS('opacity', '1');
  const menuBox = (await page.locator('.plus-menu').boundingBox())!;
  const noticeBox = (await notice.boundingBox())!;
  expect(overlaps(menuBox, noticeBox), 'the notice clears the Add menu').toBe(false);
  await expect(notice.getByRole('button', { name: 'Undo' })).toBeInViewport({ ratio: 1 });
  await page.screenshot(shot('fix3-undo-with-add'));
  // A real click: Playwright fails it if anything covers the button.
  await notice.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(links).toEqual(before);
  await expect(notice).toHaveText('Connection restored.');
});
