/*
 * Shared by the browser tests. Since Step 3 a first visit opens the
 * "pick your sky" panel over the sample; most tests close it and work on the
 * sample, which is already there underneath.
 */
import { type Page, expect } from '@playwright/test';

export const START = '0 holds · 11 thin · 2 open';

/** Cleared storage, first visit; the welcome panel is closed, leaving the sample. */
export async function freshSample(page: Page, { tap = false } = {}) {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const welcome = page.getByTestId('welcome');
  await expect(welcome).toBeVisible();
  const close = welcome.getByRole('button', { name: 'Close and look around' });
  if (tap) await close.tap();
  else await close.click();
  await expect(welcome).toBeHidden();
}

export const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true });

export async function menu(page: Page, item: string) {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Waits until the sky has stopped moving (no glide or fly-to running). */
export async function settled(page: Page) {
  const view = () => page.locator('svg.map-svg').getAttribute('data-view');
  let last = await view();
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(80);
    const now = await view();
    if (now === last) return now;
    last = now;
  }
  return last;
}
