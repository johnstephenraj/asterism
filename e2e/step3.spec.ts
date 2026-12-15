/*
 * The Step 3 acceptance test, items 1 to 7, on a desktop screen. Item 8 is
 * the whole suite passing, here and on the live site. The phone checks are
 * in step3-phone.spec.ts.
 */
import { type Locator, type Page, expect, test } from '@playwright/test';
import { START, menu, settled, tab } from './helpers';

const shot = (name: string) => ({ path: `test-results/shots/step3-${name}.png` });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('asterism.project.v1')!));

/** Cleared storage; every confirm() is accepted and counted. */
async function firstVisit(page: Page) {
  const asked: string[] = [];
  page.on('dialog', (d) => {
    asked.push(d.message());
    d.accept();
  });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  return asked;
}
async function sample(page: Page) {
  const asked = await firstVisit(page);
  await page.getByTestId('welcome').getByRole('button', { name: 'Close and look around' }).click();
  return asked;
}
async function startTemplate(page: Page, id: string) {
  const welcome = page.getByTestId('welcome');
  if (await welcome.isVisible()) await welcome.getByRole('button', { name: 'Start my sky' }).click();
  await page.getByTestId(`template-${id}`).click();
}

async function centre(l: Locator) {
  const b = (await l.locator('.hit').boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** A spot on the sky with no star, label or floating control near it. */
async function emptySpot(page: Page) {
  return page.evaluate(() => {
    const avoid = [...document.querySelectorAll('.star .hit, .thesis .hit, .idea-label, .label, .count-pill, .search, .tabs, .menu-btn, .left-stack, .map-centre, .map-controls, .tour, .notices')]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0);
    const W = innerWidth;
    const H = innerHeight;
    for (let y = 0.25; y < 0.8; y += 0.05)
      for (let x = 0.62; x < 0.95; x += 0.03) {
        const p = { x: Math.round(W * x), y: Math.round(H * y) };
        if (avoid.every((r) => p.x < r.left - 60 || p.x > r.right + 60 || p.y < r.top - 60 || p.y > r.bottom + 60)) return p;
      }
    throw new Error('no empty spot');
  });
}

test('1. first visit: pick your sky; each template starts in one tap; sample and tour reachable; not forced again', async ({ page }) => {
  const asked = await firstVisit(page);
  const welcome = page.getByTestId('welcome');
  await expect(welcome).toBeVisible();
  await expect(welcome.getByRole('heading')).toHaveText('What can you actually stand behind?');
  await expect(welcome).toContainText('Asterism does not check if that proof is true or credible');
  for (const t of ['Take the tour', 'Start my sky', 'See sample']) await expect(welcome.getByRole('button', { name: t })).toBeVisible();
  await page.screenshot(shot('1-welcome'));

  // One tap starts a sky.
  await startTemplate(page, 'work');
  await expect(welcome).toBeHidden();
  await expect(page.getByTestId('idea-label')).toContainText('We should launch in March');
  await expect(page.getByTestId('idea-label')).toContainText('DECISION');
  await expect(page.getByTestId('count-plain')).toHaveText('2 of 5 points are solid');
  await page.screenshot(shot('1-work'));

  // Reload: the panel does not come back by itself.
  await page.reload();
  await expect(welcome).toBeHidden();
  await expect(page.getByTestId('idea-label')).toContainText('We should launch in March');

  // "What is this?" and "Start a new sky" bring it back. Fresh skies are swapped without asking.
  await menu(page, 'What is this?');
  await expect(welcome).toBeVisible();
  await welcome.getByRole('button', { name: 'Close and look around' }).click();
  const ideas: Record<string, string> = {
    thesis: 'Short videos are changing how students study',
    business: 'People will pay for this',
    hobby: 'I can learn guitar in 90 days',
    topic: 'The printing press changed Europe fast',
  };
  for (const [t, idea] of Object.entries(ideas)) {
    await menu(page, 'Start a new sky');
    await startTemplate(page, t);
    await expect(page.getByTestId('idea-label')).toContainText(idea);
    await expect(page.locator('[data-testid^="star-"]')).toHaveCount(5);
  }
  expect(asked).toEqual([]);

  // Blank: asks for the big idea.
  await menu(page, 'Start a new sky');
  await startTemplate(page, 'blank');
  await page.getByRole('dialog', { name: 'Your big idea' }).getByRole('textbox').fill('My own big idea');
  await page.getByRole('dialog', { name: 'Your big idea' }).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('idea-label')).toContainText('My own big idea');
  await expect(page.getByTestId('count-plain')).toHaveText('No points yet');

  // Now it is the user's own work: starting another sky asks first.
  await menu(page, 'Start a new sky');
  await startTemplate(page, 'topic');
  const replaceDialog = page.getByRole('dialog', { name: 'Keep a copy of this sky?' });
  await expect(replaceDialog).toBeVisible();
  for (const name of ['Download .json backup', 'Replace', 'Cancel']) await expect(replaceDialog.getByRole('button', { name, exact: true })).toBeVisible();
  await replaceDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('idea-label')).toContainText('My own big idea');
  expect(asked).toHaveLength(0);

  // The sample and the tour are one tap away.
  await menu(page, 'Start a new sky');
  await welcome.getByRole('button', { name: 'See sample' }).click();
  await page.getByRole('dialog', { name: 'Keep a copy of this sky?' }).getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(page.getByTestId('count-top')).toHaveText(START);
  await menu(page, 'Start a new sky');
  await welcome.getByRole('button', { name: 'Take the tour' }).click();
  await expect(page.getByTestId('tour')).toHaveAttribute('data-step', 'idea');
});

test('2. non-nerd test: tap empty sky to add a point, drag it onto a star, add proof, mark Read: gold burst', async ({ page }) => {
  await firstVisit(page);
  await startTemplate(page, 'work');
  const count = page.getByTestId('count-top');
  await expect(count).toHaveText('2 holds · 2 thin · 1 open');

  // Tap empty sky: a ripple, and "Add a point here?"
  const spot = await emptySpot(page);
  await page.mouse.click(spot.x, spot.y);
  await expect(page.getByTestId('ripple')).toBeAttached();
  const ask = page.getByTestId('add-here');
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('Add a point here?');
  await expect(page.getByTestId('pending-spot')).toBeAttached();
  await page.screenshot(shot('2-add-here'));
  await ask.getByLabel('Your point').fill('We have a launch checklist');
  await ask.getByRole('button', { name: 'Add point' }).click();
  await expect(ask).toBeHidden();

  // Born where it was tapped.
  const all = (await stored(page)).claims;
  const born = all[all.length - 1];
  expect(born.text).toBe('We have a launch checklist');
  const star = page.getByTestId(`star-${born.id}`);
  await expect(star).toHaveAttribute('data-state', 'OPEN');
  const at = await centre(star);
  expect(Math.abs(at.x - spot.x)).toBeLessThan(2);
  expect(Math.abs(at.y - spot.y)).toBeLessThan(2);
  await expect(count).toHaveText('2 holds · 2 thin · 2 open');

  // Drag it onto another star: a glowing line, the target pulses, release connects.
  const target = page.getByTestId('star-wk-cost');
  const to = await centre(target);
  await page.mouse.move(at.x, at.y);
  const handle = (await star.locator('[data-connect-handle]').boundingBox())!;
  const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 14 });
  await expect(page.getByTestId('connect-target')).toBeAttached();
  await expect(page.getByTestId('tether-target')).toBeAttached();
  await expect(page.getByTestId('drag-hint')).toContainText('Let go to connect');
  await page.screenshot(shot('2-connecting'));
  await page.mouse.up();
  await expect(page.getByTestId(`new-link-wk-cost>${born.id}`)).toBeAttached(); // the line draws itself
  await expect(page.getByTestId('connection-notice')).toContainText('backs up');
  const cost = (await stored(page)).claims.find((c: { id: string }) => c.id === 'wk-cost');
  expect(cost.restsOnClaimIds).toContain(born.id);
  // Connecting did not move it.
  const back = await centre(star);
  expect(Math.abs(back.x - at.x)).toBeLessThan(2);

  // Add proof from its card, then mark it Read.
  await star.locator('.hit').click();
  await expect(page.getByTestId('card-lead')).toHaveText('Nothing behind this yet');
  await page.getByTestId('claim-card').getByRole('button', { name: '+ Add your proof' }).click();
  const form = page.getByRole('dialog', { name: 'Add proof' });
  await form.getByLabel('What is the proof?').fill('Launch checklist from ops');
  await expect(form.getByLabel('Which point does it back up?')).toHaveValue(born.id);
  await form.getByRole('button', { name: 'Add proof' }).click();
  await expect(star).toHaveAttribute('data-state', 'THIN');
  await expect(count).toHaveText('2 holds · 3 thin · 1 open');

  await page.getByRole('group', { name: 'Reading level for Launch checklist from ops' }).getByRole('button', { name: 'Read', exact: true }).click();
  await expect(star).toHaveAttribute('data-state', 'HOLDS');
  await expect(page.getByTestId(`burst-${born.id}`)).toBeAttached();
  await expect(page.getByTestId('flash')).toHaveText('That point holds now.');
  await expect(count).toHaveText('3 holds · 2 thin · 1 open');
  await expect(page.getByTestId('count-plain')).toHaveText('3 of 6 points are solid');
  await expect(page.getByTestId('card-lead')).toHaveText('You can stand behind this');
  await page.screenshot(shot('2-gold'));
});

test('3. focus mode: a tapped star stands out, the path to the big idea lights; closing restores. Drag, zoom, search, centre still work', async ({ page }) => {
  await sample(page);
  await page.getByTestId('star-c-5518').locator('.hit').click();
  await expect(page.getByTestId('star-c-5518')).not.toHaveAttribute('data-dim', '1');
  await expect(page.getByTestId('star-c-fab')).not.toHaveAttribute('data-dim', '1'); // what it supports, on the way to the centre
  await expect(page.getByTestId('star-c-detect')).toHaveAttribute('data-dim', '1');
  await expect(page.getByTestId('star-c-record')).toHaveAttribute('data-dim', '1');
  await expect(page.locator('.link.lit')).toHaveCount(2); // big idea → Chatbots invent references → 55% and 18%
  await expect.poll(() => page.getByTestId('star-c-5518').locator('.star-inner').evaluate((e) => getComputedStyle(e).transform)).toContain('matrix(1.4');
  await page.screenshot(shot('3-focus'));

  // Tap empty sky: everything back.
  await page.mouse.click(60, 520);
  await expect(page.getByTestId('sheet')).toBeHidden();
  await expect(page.locator('[data-dim="1"]')).toHaveCount(0);
  await expect(page.getByTestId('add-here')).toBeHidden(); // that tap closed the card; it did not add a point

  // Or close the card. If the sky moved to make room for the card, it moves back.
  const before = await settled(page);
  await page.getByTestId('star-c-bias').locator('.hit').click();
  await expect(page.locator('[data-dim="1"]').first()).toBeAttached();
  await page.getByRole('button', { name: 'Close card' }).click();
  await expect(page.locator('[data-dim="1"]')).toHaveCount(0);
  await expect.poll(() => page.locator('svg.map-svg').getAttribute('data-view'), { timeout: 5000 }).toBe(before);

  // Dragging a star (not onto another) moves it and never changes a state.
  const star = page.getByTestId('star-c-record');
  const p = await centre(star);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 40, p.y - 70, { steps: 8 });
  await expect(page.getByTestId('drag-hint')).toContainText('Moving the star only');
  await page.mouse.up();
  await expect(star).toHaveAttribute('data-state', 'OPEN');
  await expect(page.getByTestId('count-top')).toHaveText(START);
  expect((await stored(page)).starPositions['c-record']).toBeTruthy();

  // Zoom, centre and search.
  const svg = page.locator('svg.map-svg');
  const k = async () => Number((await svg.getAttribute('data-view'))!.split(',')[0]);
  const k0 = await k();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(k).toBeGreaterThan(k0 * 1.4);
  await page.getByRole('button', { name: 'Centre on thesis' }).click();
  await page.getByRole('combobox', { name: 'Search points and proof' }).fill('bias');
  await page.getByRole('option', { name: /Bias against/ }).click();
  await expect(page.getByTestId('claim-card').getByRole('heading', { level: 2 })).toHaveText('Bias against non-native writers');
});

test('4. the five-step tour, by doing, with Back on every step; Undo restores 0 · 11 · 2 and the user’s own sky', async ({ page }) => {
  await firstVisit(page);
  await startTemplate(page, 'hobby');
  // Make it the user's own: read one more piece of proof.
  await page.getByTestId('star-hb-chords').locator('.hit').click();
  await page.getByRole('group', { name: /Reading level for Example: a beginner course/ }).getByRole('button', { name: 'Read', exact: true }).click();
  await page.getByRole('button', { name: 'Close card' }).click();
  const own = await stored(page);
  const count = page.getByTestId('count-top');
  await expect(count).toHaveText('3 holds · 1 thin · 1 open');

  const tour = page.getByTestId('tour');
  const back = tour.getByRole('button', { name: 'Back' });
  const skip = tour.getByRole('button', { name: 'Skip tour' });
  await page.getByTestId('tour-pill').click();

  // 1. Big idea in the middle.
  await expect(tour).toHaveAttribute('data-step', 'idea');
  await expect(tour).toContainText('1 of 5');
  await expect(tour).toContainText('Your big idea sits in the middle. Your points sit around it.');
  await expect(count).toHaveText(START); // a fresh copy of the sample
  await expect(back).toBeDisabled();
  await expect(skip).toBeVisible();
  await tour.getByRole('button', { name: 'Next' }).click();

  // 2. Colour is honesty.
  await expect(tour).toHaveAttribute('data-step', 'colour');
  await expect(tour).toContainText('Colour is honesty.');
  await expect(tour).toContainText('Gold');
  await expect(tour).toContainText('Blue');
  await expect(tour).toContainText('Hollow');
  await expect(skip).toBeVisible();
  await back.click();
  await expect(tour).toHaveAttribute('data-step', 'idea');
  await tour.getByRole('button', { name: 'Next' }).click();
  await tour.getByRole('button', { name: 'Next' }).click();

  // 3. Tap the glowing blue star: an arrow, and no dead Next button.
  await expect(tour).toHaveAttribute('data-step', 'click');
  await expect(tour.locator('.tour-text')).toHaveText('Tap the glowing blue star.');
  await expect(tour.getByRole('button', { name: 'Next' })).toHaveCount(0);
  await expect(page.getByTestId('tour-arrow')).toBeVisible();
  await expect(skip).toBeVisible();
  await back.click();
  await expect(tour).toHaveAttribute('data-step', 'colour');
  await tour.getByRole('button', { name: 'Next' }).click();
  const target = page.locator('[data-tour-target]');
  await target.locator('.hit').click();

  // 4. Mark its proof Read.
  await expect(tour).toHaveAttribute('data-step', 'read');
  await expect(tour).toContainText('Mark proof you read — watch it turn gold.');
  await expect(skip).toBeVisible();
  await back.click();
  await expect(tour).toHaveAttribute('data-step', 'click');
  await expect(page.getByTestId('sheet')).toBeHidden();
  await target.locator('.hit').click();
  await page.locator('.levels .tour-target').click();

  // 5. What's missing. The point turned gold, with a burst; 0·11·2 became 1·10·2.
  await expect(tour).toHaveAttribute('data-step', 'missing');
  await expect(page.getByTestId('burst-c-5518')).toBeAttached();
  await expect(count).toHaveText('1 holds · 10 thin · 2 open');
  await expect(tour).toContainText('weakest point first');
  await expect(tour).toContainText('First up: “146,932 in one year” — Add your proof');
  for (const name of ['Undo tour changes', 'Start my own sky', 'Keep exploring']) await expect(tour.getByRole('button', { name })).toBeVisible();
  await page.screenshot(shot('4-tour-5'));
  await back.click(); // back to step 4: the proof is unread again
  await expect(tour).toHaveAttribute('data-step', 'read');
  await expect(count).toHaveText(START);
  await page.locator('.levels .tour-target').click();
  await expect(tour).toHaveAttribute('data-step', 'missing');

  // Undo: the user's own sky, exactly as it was.
  await tour.getByRole('button', { name: 'Undo tour changes' }).click();
  await expect(tour).toBeHidden();
  await expect(count).toHaveText('3 holds · 1 thin · 1 open');
  expect(await stored(page)).toEqual(own);
});

test('4b. tour endings: Keep exploring keeps the user’s sky safe; Start my own sky; a reload mid-tour gives it back', async ({ page }) => {
  await firstVisit(page);
  await startTemplate(page, 'business');
  await page.getByTestId('star-bz-workaround').locator('.hit').click();
  await page.getByRole('group', { name: /Reading level for Example: prices/ }).getByRole('button', { name: 'Part read' }).click();
  await page.getByRole('button', { name: 'Close card' }).click();
  const own = await stored(page);
  const tour = page.getByTestId('tour');

  const toStep5 = async () => {
    await page.getByTestId('tour-pill').click();
    await tour.getByRole('button', { name: 'Next' }).click();
    await tour.getByRole('button', { name: 'Next' }).click();
    await page.locator('[data-tour-target] .hit').click();
    await page.locator('.levels .tour-target').click();
    await expect(tour).toHaveAttribute('data-step', 'missing');
  };

  await toStep5();
  await tour.getByRole('button', { name: 'Keep exploring' }).click();
  await expect(tour).toBeHidden();
  const banner = page.getByTestId('explore-banner');
  await expect(banner).toContainText('Your own sky is safe');
  await tab(page, 'What’s missing').click(); // exploring the sample, across views
  await expect(page.getByTestId('count-ledger')).toHaveText('1 holds · 10 thin · 2 open');
  await tab(page, 'Sky').click();
  await banner.getByRole('button', { name: 'Back to my sky' }).click();
  expect(await stored(page)).toEqual(own);

  await toStep5();
  await tour.getByRole('button', { name: 'Start my own sky' }).click();
  await expect(page.getByTestId('welcome')).toBeVisible();
  expect(await stored(page)).toEqual(own);
  await page.getByTestId('welcome').getByRole('button', { name: 'Close and look around' }).click();

  await page.getByTestId('tour-pill').click();
  await expect(page.getByTestId('count-top')).toHaveText(START);
  await page.reload();
  expect(await stored(page)).toEqual(own);
});

test('5. legend toggles, the big idea is visible, the progress ring is right, nothing overlaps, and + never covers the card', async ({ page }) => {
  await sample(page);
  const legend = page.getByTestId('legend');
  await expect(legend).toHaveAttribute('aria-expanded', 'true');
  await expect(legend).toHaveText(/Solid.*Needs proof.*Guess/);
  await legend.click();
  await expect(legend).toHaveAttribute('aria-expanded', 'false');
  await expect(legend).toHaveText('Key');
  await page.reload();
  await expect(legend).toHaveAttribute('aria-expanded', 'false'); // remembered
  await legend.click();
  await expect(legend).toHaveAttribute('aria-expanded', 'true');

  const idea = page.getByTestId('idea-label');
  await expect(idea).toBeVisible();
  await expect(idea).toContainText('Chatbots make fluent text cheap and unreliable');
  await expect(idea).toContainText('THESIS · OPEN');
  await expect(idea).toBeInViewport();

  const ring = page.getByTestId('progress-ring');
  await expect(ring).toHaveAttribute('data-pct', '0');
  await expect(page.getByTestId('count-plain')).toHaveText('0 of 13 points are solid');
  await page.getByTestId('star-c-5518').locator('.hit').click();
  await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();
  await expect(ring).toHaveAttribute('data-pct', '8'); // 1 of 13
  await expect(page.getByTestId('count-plain')).toHaveText('1 of 13 points are solid');

  // + is above the card, never on it.
  const plus = (await page.getByTestId('plus').boundingBox())!;
  const sheet = (await page.getByTestId('sheet').boundingBox())!;
  expect(plus.y + plus.height).toBeLessThanOrEqual(sheet.y);
  const buttons = await page.getByTestId('sheet').getByRole('button').all();
  for (const b of buttons) {
    const r = await b.boundingBox();
    if (!r) continue;
    const hit = r.x < plus.x + plus.width && plus.x < r.x + r.width && r.y < plus.y + plus.height && plus.y < r.y + r.height;
    expect(hit, `+ covers "${await b.textContent()}"`).toBe(false);
  }
  await page.screenshot(shot('5-card-plus'));

  // The + menu.
  await page.getByRole('button', { name: 'Close card' }).click();
  await page.getByTestId('plus').click();
  const addMenu = page.getByRole('menu', { name: 'Add' });
  await expect(addMenu.getByRole('menuitem', { name: /Add a point/ })).toBeVisible();
  await expect(addMenu.getByRole('menuitem', { name: /Add proof|Add a note/ })).toHaveCount(0);
  await page.screenshot(shot('5-plus-menu'));
  await addMenu.getByRole('menuitem', { name: /Add a point/ }).click();
  await page.getByRole('dialog', { name: 'Add a point' }).getByLabel('Your point').fill('Drafts now cite more than they read');
  await page.getByRole('dialog', { name: 'Add a point' }).getByRole('button', { name: 'Add point' }).click();
  await expect(page.locator('[data-testid^="star-"]')).toHaveCount(14);
});

test('5b. no overlaps at desktop and tablet widths', async ({ page }) => {
  await sample(page);
  for (const w of [1440, 1360, 1280, 1200, 1100, 1024, 900, 768, 721]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(150);
    const sels = ['[data-testid="count-pill"]', '.search input', 'nav.tabs', '.menu-btn', '[data-testid="legend"]', '[data-testid="tour-pill"]', '[data-testid="plus"]', '.map-controls'];
    const boxes = await Promise.all(sels.map(async (s) => (await page.locator(s).boundingBox())!));
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].x + boxes[i].width, `${sels[i]} at ${w}`).toBeLessThanOrEqual(w);
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const o = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(o, `${sels[i]} overlaps ${sels[j]} at ${w}px`).toBe(false);
      }
    }
  }
});

test('6. notes: add, edit, delete; they persist, never change a state, and travel in the .json with positions and template', async ({ page }) => {
  await firstVisit(page);
  await startTemplate(page, 'hobby');
  const star = page.getByTestId('star-hb-songs');
  await expect(star).toHaveAttribute('data-state', 'OPEN');
  await star.locator('.hit').click();
  const card = page.getByTestId('claim-card');
  await expect(card).toContainText('Notes don’t make a point solid. Proof does.');
  await card.getByRole('button', { name: '+ Add a note' }).click();
  let form = page.getByRole('dialog', { name: 'Add a note' });
  await form.getByLabel('Note title').fill('Wonderwall first');
  await form.getByLabel('Note', { exact: true }).fill('Then Blackbird, then something by Joni.');
  await form.getByRole('button', { name: 'Save note' }).click();
  const notes = page.getByTestId('card-notes');
  await expect(notes).toContainText('Wonderwall first');
  await expect(notes).toContainText('Then Blackbird');
  await expect(star).toHaveAttribute('data-state', 'OPEN'); // a note is not proof
  await expect(page.getByTestId('count-top')).toHaveText('2 holds · 2 thin · 1 open');

  await notes.getByRole('button', { name: /Edit note/ }).click();
  form = page.getByRole('dialog', { name: 'Edit note' });
  await form.getByLabel('Note title').fill('Wonderwall first, slowly');
  await form.getByRole('button', { name: 'Save note' }).click();
  await expect(notes).toContainText('Wonderwall first, slowly');

  // Reload: still there.
  await page.reload();
  await page.getByTestId('star-hb-songs').locator('.hit').click();
  await expect(page.getByTestId('card-notes')).toContainText('Wonderwall first, slowly');

  // Move a star, then save a copy.
  await page.getByRole('button', { name: 'Close card' }).click();
  await settled(page);
  const moved = page.getByTestId('star-hb-teacher');
  await moved.locator('.hit').click({ trial: true });
  const p = await centre(moved);
  const destination = { x: p.x + 60, y: p.y + 50 };
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(destination.x, destination.y, { steps: 8 });
  await expect.poll(async () => {
    const at = await centre(moved);
    return Math.hypot(at.x - destination.x, at.y - destination.y);
  }, { message: 'the star follows the mouse to the drag destination' }).toBeLessThan(2);
  await page.mouse.up();
  await expect.poll(async () => (await stored(page)).starPositions['hb-teacher'], {
    message: 'the moved star is persisted before exporting the sky',
  }).toBeTruthy();
  const movedAt = await centre(moved);
  const dl = page.waitForEvent('download');
  await menu(page, 'Save a copy (.json)');
  const file = await (await dl).path();
  const fs = (await import('node:' + 'fs')) as { readFileSync: (p: string, enc: string) => string };
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(json.template).toBe('hobby');
  expect(json.notes).toHaveLength(1);
  expect(json.notes[0]).toMatchObject({ claimId: 'hb-songs', title: 'Wonderwall first, slowly' });
  expect(json.starPositions['hb-teacher']).toBeTruthy();

  // Something else, then open the file: notes, positions and template come back.
  await menu(page, 'Load the sample');
  await page.getByRole('dialog', { name: 'Keep a copy of this sky?' }).getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(page.getByTestId('count-top')).toHaveText(START);
  await page.getByTestId('open-file').setInputFiles(file);
  await expect(page.getByTestId('idea-label')).toContainText('GOAL');
  await expect(page.getByTestId('idea-label')).toContainText('I can learn guitar in 90 days');
  await expect.poll(async () => Math.round((await centre(moved)).x)).toBe(Math.round(movedAt.x));
  await page.getByTestId('star-hb-songs').locator('.hit').click();
  await expect(page.getByTestId('card-notes')).toContainText('Wonderwall first, slowly');

  // Delete.
  await page.getByTestId('card-notes').getByRole('button', { name: /Delete note/ }).click();
  await expect(page.getByTestId('card-notes').locator('li')).toHaveCount(0);
  expect((await stored(page)).notes).toEqual([]);
  await expect(page.getByTestId('star-hb-songs')).toHaveAttribute('data-state', 'OPEN');
});

test('7. take it with you: Markdown with wikilinks, a summary for an AI agent (weakest first), and a Sky picture', async ({ page, context, browserName }) => {
  await sample(page);
  const fs = (await import('node:' + 'fs')) as { readFileSync: (p: string, enc?: string) => string | Uint8Array };

  // Markdown
  let dl = page.waitForEvent('download');
  await menu(page, 'Download as Markdown (.md)');
  const md = fs.readFileSync(await (await dl).path(), 'utf8') as string;
  expect((await dl).suggestedFilename()).toMatch(/^asterism-.*\.md$/);
  expect(md).toMatch(/^# Chatbots make fluent text cheap and unreliable/);
  expect(md).toContain('[[55% and 18% fabricated]]');
  expect(md).toContain('- State: Needs proof (THIN)');
  expect(md).toContain('(Not read)');

  // Copy summary
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await menu(page, 'Copy local summary (for notes or an AI agent)');
  await expect(page.getByTestId('flash')).toContainText('Copied');
  await expect(page.getByTestId('flash')).toContainText('Nothing was sent anywhere.');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('ASTERISM SUMMARY');
  expect(text.split('\n').find((l) => /^1\. /.test(l))).toBe('1. [OPEN] 146,932 in one year');
  expect(text.indexOf('[OPEN]')).toBeLessThan(text.indexOf('[THIN]'));

  // Sky picture
  dl = page.waitForEvent('download');
  await menu(page, 'Download Sky picture (.png)');
  const path = await (await dl).path();
  expect((await dl).suggestedFilename()).toMatch(/^asterism-.*\.png$/);
  const bytes = fs.readFileSync(path) as Uint8Array;
  expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]); // a real PNG
  const b64 = fs.readFileSync(path, 'base64') as string;
  const look = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let blue = 0;
    let coral = 0;
    let bright = 0;
    for (let i = 0; i < px.length; i += 4) {
      const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
      if (b > 200 && g > 170 && r < 190) blue++;
      if (r > 220 && g > 140 && g < 190 && b > 120 && b < 170) coral++;
      if (r > 230 && g > 225 && b > 190) bright++;
    }
    return { w: img.naturalWidth, h: img.naturalHeight, blue, coral, bright };
  }, b64);
  expect(look).toMatchObject({ w: 1600, h: 1000 });
  expect(look.blue).toBeGreaterThan(100); // the thin stars
  expect(look.coral).toBeGreaterThan(20); // the open ones
  expect(look.bright).toBeGreaterThan(500); // the big idea and the words
  // Kept for a look.
  const out = (await import('node:' + 'fs')) as { copyFileSync: (a: string, b: string) => void; mkdirSync: (p: string, o: object) => void };
  out.mkdirSync('test-results/shots', { recursive: true });
  out.copyFileSync(path, 'test-results/shots/step3-7-sky-picture.png');
});

test('reduced motion: no particles and no breathing, but the words still say it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await sample(page);
  await page.getByTestId('star-c-5518').locator('.hit').click();
  await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.getByTestId('star-c-5518')).toHaveAttribute('data-state', 'HOLDS');
  await expect(page.getByTestId('flash')).toHaveText('That point holds now.');
  await expect(page.locator('[data-testid^="burst-"]')).toHaveCount(0);
  const anim = await page.getByTestId('star-c-5518').locator('.glow').evaluate((e) => getComputedStyle(e).animationName);
  expect(anim).toBe('none');
});
