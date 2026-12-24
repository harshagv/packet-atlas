import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openScene } from './helpers';

async function audit(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary ?? ''}`).slice(0, 3).join(' | ')}`);
  expect(bad).toEqual([]);
}

for (const theme of ['light', 'dark']) {
  test.describe(`${theme} theme`, () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('pa:theme', t), theme);
    });

    for (const path of ['', 'lessons/', ...['web-request', 'layers', 'layer-2', 'ip-addressing', 'routing', 'tcp', 'udp-quic', 'dns', 'http', 'certificates', 'tls', 'ssh', 'load-balancing', 'nat', 'browser-security', 'firewalls', 'ddos', 'vpn-wan', 'zero-trust', 'email-security', 'linux-networking', 'kubernetes', 'practice'].map((slug) => `lessons/${slug}/`), 'cases/', 'glossary/', 'nothing/']) {
      test(`"/${path}" has no serious problems`, async ({ page }) => {
        await page.goto(path);
        await audit(page);
      });
    }

    test('a broken case with everything open has no serious problems', async ({ page }) => {
      await openScene(page, 'lessons/web-request/#a1.timeline.bad-certificate.confirm');
      await page.getByRole('button', { name: 'Read this animation as text' }).click();
      const toggle = page.getByRole('button', { name: 'Inspect the headers' });
      if (await toggle.isVisible()) await toggle.click();
      for (const q of await page.locator('details.check summary').all()) await q.click();
      await audit(page);
    });

    test('cases with everything open have no serious problems', async ({ page }) => {
      await page.goto('cases/');
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      await audit(page);
    });

    test('search results have no serious problems', async ({ page }) => {
      await page.goto('');
      await page.keyboard.press('/');
      await page.getByRole('searchbox').fill('dns');
      await expect(page.locator('#search-results a').first()).toBeVisible();
      await audit(page);
    });
  });
}
