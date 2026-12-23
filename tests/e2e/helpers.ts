import { expect, type Locator, type Page } from '@playwright/test';

/** Fails the test when the page logs an error, which includes blocked CSP requests. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

/** Opens a link to a step, waits until that animation answers to clicks, and returns its figure. A page can hold two. */
export async function openScene(page: Page, path: string): Promise<Locator> {
  const id = /#(a\d+)\./.exec(path)?.[1];
  if (!id) throw new Error(`"${path}" does not link to a step`);
  await page.goto(path);
  const scene = page.locator(`figure#${id}`);
  await scene.locator('astro-island:not([ssr]) .player').waitFor({ state: 'attached' });
  return scene;
}

export async function noSidewaysScroll(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}
