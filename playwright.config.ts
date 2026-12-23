import { defineConfig, devices } from '@playwright/test';

// The same tests run against both addresses the site can live at.
const base = `/${(process.env['BASE_PATH'] ?? '').replace(/^\/|\/$/g, '')}/`.replace('//', '/');
const port = Number(process.env['PORT'] ?? 4331);
const ci = Boolean(process.env['CI']);
const browser = ci ? {} : { channel: 'chrome' as const };

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${port}${base}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...browser, viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], ...browser, viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `node scripts/serve.mjs ${process.env['DIST'] ?? 'dist'} ${port} ${base}`,
    url: `http://localhost:${port}${base}`,
    reuseExistingServer: false,
  },
});
