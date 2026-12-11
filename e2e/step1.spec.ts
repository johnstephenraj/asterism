/*
 * The Step 1 acceptance test from the spec, driven through the real app.
 * Kept passing through Step 2 (file actions now live in the menu).
 * Screenshots go to test-results/shots/ for a look at each view.
 */
import { expect, test } from '@playwright/test';
import { freshSample } from './helpers';

const shot = (name: string) => ({ path: `test-results/shots/step1-${name}.png`, fullPage: true });

test('Step 1 acceptance (still passing in Step 2)', async ({ page }) => {
  // A first visit opens the "pick your sky" panel over the sample; close it.
  await freshSample(page);

  const count = page.getByTestId('count-top');
  const menu = async (item: string) => {
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };
  const tab = (name: string) => page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true });

  await test.step('1. the sample thesis loads with 0 holds · 11 thin · 2 open', async () => {
    await expect(count).toHaveText('0 holds · 11 thin · 2 open');
    await expect(page.getByTestId('count')).toHaveText('0 holds · 11 thin · 2 open');
    await expect(page.locator('[data-testid^="star-"]')).toHaveCount(13);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Chatbots make fluent text cheap and unreliable');
    await page.screenshot(shot('1-sky'));
    await tab('What’s missing').click(); // the Ledger, renamed in Step 3
    // Gaps first: the two OPEN rows come before every THIN row.
    const states = await page.locator('tbody tr').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-state')));
    expect(states).toEqual(['OPEN', 'OPEN', ...Array(11).fill('THIN')]);
    await page.screenshot(shot('1-ledger'));
  });

  await test.step('2. mark one source READ: its claims update immediately, the count changes', async () => {
    await tab('Proof').click(); // Sources, renamed in Step 3
    await page.screenshot(shot('2-sources-before'));
    await page.getByRole('group', { name: 'Reading level for GovTech n.d.' }).getByRole('button', { name: 'Read', exact: true }).click();
    await expect(count).toHaveText('1 holds · 10 thin · 2 open');
    await tab('Sky').click();
    await expect(page.getByTestId('star-c-5518')).toHaveAttribute('data-state', 'HOLDS');
    await expect(page.getByTestId('star-c-fab')).toHaveAttribute('data-state', 'THIN');
    await page.screenshot(shot('2-sky-after'));
  });

  await test.step('3. add a new claim with no source: it shows as OPEN', async () => {
    await tab('What’s missing').click();
    await page.getByRole('button', { name: '+ Add a point' }).click();
    await page.getByRole('dialog').getByLabel('Point', { exact: true }).fill('Acceptance test claim with nothing behind it.');
    await page.getByRole('dialog').getByLabel('Short name for the sky (optional)').fill('Acceptance claim');
    await expect(page.getByRole('dialog').locator('.preview')).toContainText('OPEN');
    await page.screenshot(shot('3-claim-form'));
    await page.getByRole('button', { name: 'Add point' }).click();
    const row = page.locator('tbody tr', { hasText: 'Acceptance claim' });
    await expect(row).toHaveAttribute('data-state', 'OPEN');
    await expect(count).toHaveText('1 holds · 10 thin · 3 open');
  });

  await test.step('4. add a source behind it and mark it READ: it HOLDS', async () => {
    await tab('Proof').click();
    await page.getByRole('button', { name: '+ Add proof' }).click();
    const d = page.getByRole('dialog');
    await d.getByLabel('Title', { exact: true }).fill('A source for the acceptance test');
    await d.getByLabel('Authors (separate with ;)').fill('Tester, Ada');
    await d.getByLabel('Year', { exact: true }).fill('2025');
    await d.getByRole('checkbox', { name: 'Acceptance claim' }).check();
    await page.screenshot(shot('4-source-form'));
    await d.getByRole('button', { name: 'Add proof' }).click();
    // Behind it but not read: THIN.
    await expect(count).toHaveText('1 holds · 11 thin · 2 open');
    await page.getByRole('group', { name: 'Reading level for Tester 2025' }).getByRole('button', { name: 'Read', exact: true }).click();
    await expect(count).toHaveText('2 holds · 10 thin · 2 open');
    await tab('What’s missing').click();
    await expect(page.locator('tbody tr', { hasText: 'Acceptance claim' })).toHaveAttribute('data-state', 'HOLDS');
    await page.screenshot(shot('4-ledger-after'));
  });

  await test.step('5. export as .json, clear, import: everything comes back', async () => {
    const before = await page.evaluate(() => localStorage.getItem('asterism.project.v1'));
    const dl = page.waitForEvent('download');
    await menu('Save a copy (.json)');
    const file = await (await dl).path();
    expect((await dl).suggestedFilename()).toMatch(/^asterism-.*\.json$/);

    await menu('Start a new sky'); // was "New thesis" before Step 3
    await page.getByTestId('welcome').getByRole('button', { name: 'Start my sky' }).click();
    await page.getByTestId('template-blank').click();
    await page.getByRole('dialog', { name: 'Keep a copy of this sky?' }).getByRole('button', { name: 'Replace', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click(); // leave the title empty
    await expect(count).toHaveText('0 holds · 0 thin · 0 open');

    await page.getByTestId('open-file').setInputFiles(file);
    await expect(count).toHaveText('2 holds · 10 thin · 2 open');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Chatbots make fluent text cheap and unreliable');
    const after = await page.evaluate(() => localStorage.getItem('asterism.project.v1'));
    expect(JSON.parse(after!)).toEqual(JSON.parse(before!));
    // And it survives a reload, from localStorage.
    await page.reload();
    await expect(count).toHaveText('2 holds · 10 thin · 2 open');
  });

  await test.step('6. Draft Check flags a citation to a work not in Sources', async () => {
    await tab('Writing').click(); // Draft check, renamed in Step 3
    await page.getByTestId('draft-input').fill('Nearly 40% of doctoral candidates now draft with a chatbot (Okafor & Lindqvist, 2024).');
    await expect(page.getByTestId('finding-not-in-record')).toContainText('Cited, but not in your sources');
    await page.getByRole('button', { name: 'Use the example draft' }).click();
    await expect(page.getByTestId('finding-not-in-record')).toHaveCount(1);
    await expect(page.getByTestId('finding-copied')).toHaveCount(2); // the GovTech and PsyPost passages
    await page.screenshot(shot('6-draft'));
  });
});
