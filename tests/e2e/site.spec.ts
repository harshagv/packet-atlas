import { expect, test } from '@playwright/test';
import { noSidewaysScroll, openScene, watchErrors } from './helpers';

const WRITTEN = ['web-request', 'layers', 'layer-2', 'ip-addressing', 'routing', 'tcp', 'udp-quic', 'dns', 'http', 'certificates', 'tls', 'ssh', 'load-balancing', 'nat', 'browser-security', 'firewalls', 'ddos', 'vpn-wan', 'zero-trust', 'email-security', 'linux-networking', 'kubernetes', 'practice'];
const PAGES = ['', 'lessons/', ...WRITTEN.map((slug) => `lessons/${slug}/`), 'cases/', 'glossary/'];

for (const path of PAGES) {
  test(`"/${path}" loads cleanly and fits the screen`, async ({ page }) => {
    const errors = watchErrors(page);
    const outside: string[] = [];
    page.on('request', (r) => {
      if (new URL(r.url()).hostname !== 'localhost') outside.push(r.url());
    });
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1')).toHaveCount(1);
    await noSidewaysScroll(page);
    expect(errors).toEqual([]);
    expect(outside, 'requests to other sites').toEqual([]);
  });
}

test('a reader can go from the home page through the lessons', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: 'See the contents' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contents');
  await page.getByRole('link', { name: 'Journey of a web request' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Journey of a web request');
  await page.getByRole('navigation', { name: 'Lessons' }).getByRole('link', { name: /Models/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Models and encapsulation');
  await page.getByRole('navigation', { name: 'Lessons' }).getByRole('link', { name: /Journey/ }).click();
  await expect(page).toHaveURL(/lessons\/web-request\/$/);
});

test('an unknown address gets the 404 page', async ({ page }) => {
  const response = await page.goto('nothing/here/');
  expect(response?.status()).toBe(404);
  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Networking, one packet at a time');
});

test('scrolling the home page moves the packet, both ways', async ({ page }) => {
  await page.goto('');
  const drawing = page.locator('.journey-stage svg.stage:visible');
  await expect(page.locator('#journey.live')).toBeAttached();
  await expect(drawing).toHaveAccessibleName(/The browser writes a request/);
  const items = page.locator('#journey > li');
  await items.nth(6).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.mouse.wheel(0, 1);
  await expect(page.locator('#journey > li.current')).toBeInViewport();
  await expect(drawing).not.toHaveAccessibleName(/The browser writes a request/);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect(drawing).toHaveAccessibleName(/The browser writes a request/);
});

test('the five maps move, can be stopped, and lead to the lessons of a layer', async ({ page }) => {
  await page.goto('');
  const packet = page.locator('.atlas-svg:visible [data-slab="l7"]');
  const place = (): Promise<string | null> => packet.getAttribute('transform');
  const before = await place();
  await expect.poll(place).not.toBe(before);
  await page.getByRole('button', { name: 'Pause' }).click();
  const stopped = await place();
  await page.waitForTimeout(400);
  expect(await place()).toBe(stopped);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(place).not.toBe(stopped);

  await page.getByRole('link', { name: /L3 Network/ }).click();
  await expect(page).toHaveURL(/lessons\/\?layer=l3$/);
  await expect(page.getByRole('radio', { name: 'L3', exact: true })).toBeChecked();
  await expect(page.locator('#filter-count')).toHaveText('13 of 25 lessons');
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('the five maps stand still and show every stage, until the reader starts them', async ({ page }) => {
    // The test moves the clock itself. Otherwise a busy computer misses the first words.
    await page.clock.install();
    await page.goto('');
    const maps = page.locator('.atlas-svg:visible');
    await expect(maps.locator('.held').first()).toBeVisible();
    await expect(maps.locator('.traveller')).toBeHidden();
    await expect(page.locator('#atlas-says')).toContainText('gains a header on every map');
    await page.clock.pauseAt(Date.now() + 3_600_000);
    await page.getByRole('button', { name: 'Play' }).click();
    await page.clock.runFor(200);
    await expect(maps.locator('.traveller')).toBeVisible();
    await expect(maps.locator('.held').first()).toBeHidden();
    await expect(page.locator('#atlas-says')).toHaveText('The browser writes a request.');
    await page.clock.runFor(4_000);
    await expect(page.locator('#atlas-says')).not.toHaveText('The browser writes a request.');
  });
});

test('choosing a fault shows where the request stops, without moving the page', async ({ page }) => {
  await page.goto('');
  const shown = page.locator('.fault:visible');
  await expect(shown).toHaveCount(1);
  await expect(shown.locator('.fails')).toContainText('TCP');
  const height = await page.locator('.faults').evaluate((e) => e.clientHeight);
  for (const [fault, check, proof] of [
    ['DNS is blocked', 'DNS', 'no servers could be reached'],
    ['The certificate has expired', 'TLS', 'notAfter='],
    ['The application is down', 'HTTP', '502 Bad Gateway'],
  ] as const) {
    await page.getByRole('radio', { name: fault }).check();
    await expect(shown).toHaveCount(1);
    await expect(shown.locator('.fails')).toContainText(check);
    await expect(shown.locator('.terminal-output')).toContainText(proof);
    await expect(page.locator('#fault-status')).toHaveText(`The request stops at ${check}.`);
  }
  await page.getByRole('radio', { name: 'Nothing' }).check();
  await expect(shown.locator('.works')).toHaveCount(4);
  expect(await page.locator('.faults').evaluate((e) => e.clientHeight)).toBe(height);
});

test('a route on the home page opens as a filter, and what the reader changes then stays', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('#route-map li')).toHaveCount(25);
  const rows = await page.locator('#route-map li').evaluateAll((all) => new Set(all.map((li) => Math.round(li.getBoundingClientRect().top))).size);
  expect(rows, 'one line on a wide page, two columns on a phone').toBe((page.viewportSize()?.width ?? 0) >= 1152 ? 1 : 13);
  await page.getByRole('link', { name: 'See this route' }).last().click();
  await expect(page.getByRole('radio', { name: 'Security engineer' })).toBeChecked();
  await expect(page.locator('.lesson-row:visible')).toHaveCount(17);
  await page.getByRole('radio', { name: 'All lessons' }).check();
  await expect(page).toHaveURL(/lessons\/$/);
  await page.reload();
  await expect(page.locator('.lesson-row:visible')).toHaveCount(25);
});

test('lesson filters work and the route is remembered', async ({ page }) => {
  await page.goto('lessons/');
  const rows = page.locator('.lesson-row:visible');
  await expect(rows).toHaveCount(25);
  await page.getByRole('radio', { name: 'Software engineer' }).check();
  await expect(rows).toHaveCount(11);
  await page.getByRole('radio', { name: 'L2', exact: true }).check();
  await expect(page.locator('#filter-count')).toHaveText('3 of 25 lessons');
  await expect(page.getByRole('heading', { name: 'The web and trust' }), 'a part without lessons').toBeHidden();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Software engineer' })).toBeChecked();
  await expect(rows).toHaveCount(11);
});

test('search finds a step and opens it', async ({ page }) => {
  await page.goto('');
  await page.keyboard.press('/');
  const box = page.getByRole('searchbox');
  await expect(box).toBeFocused();
  await box.fill('zzzzqq');
  await expect(page.getByRole('status').filter({ hasText: 'Nothing found' })).toBeVisible();
  await box.fill('switch reads only layer 2');
  await expect(page.locator('#search-results a').first()).toContainText('The switch reads only layer 2');
  await box.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#a1\.packet\.works\.switch$/);
  await expect(page.locator('.caption-title')).toContainText('The switch reads only layer 2');
  await expect(page.locator('.player svg.stage:visible')).toBeInViewport();
});

test('search closes with Escape and gives focus back', async ({ page }) => {
  await page.goto('glossary/');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Search' })).toBeFocused();
});

test('the theme is light first, and the choice is kept', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('');
  const background = (): Promise<string> => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await background()).toBe('rgb(255, 255, 255)');
  await page.getByRole('button', { name: 'Dark theme' }).click();
  expect(await background()).not.toBe('rgb(255, 255, 255)');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true');
  expect(await background()).not.toBe('rgb(255, 255, 255)');
});

test('progress is kept and shown on the contents page', async ({ page }) => {
  await page.goto('lessons/dns/');
  await page.getByRole('button', { name: 'Mark this lesson as done' }).click();
  await page.goto('lessons/');
  await expect(page.locator('[data-lesson="dns"] .done-flag')).toBeVisible();
  await expect(page.locator('[data-lesson="web-request"] .done-flag')).toBeHidden();
});

test('the site works when storage is blocked', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  const scene = await openScene(page, 'lessons/dns/#a9.lookup.works.os-cache');
  await scene.getByRole('button', { name: 'Next step' }).click();
  await expect(scene.locator('.caption-title')).toContainText('It asks a recursive resolver');
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await page.getByRole('button', { name: 'Mark this lesson as done' }).click();
  await expect(page.getByRole('button', { name: 'Done. Mark as not done' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('commands can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('lessons/dns/');
  await page.getByRole('button', { name: 'Copy', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('dig www.example.com');
});

test('a term shows its definition on keyboard focus', async ({ page }) => {
  await page.goto('lessons/dns/');
  const term = page.locator('.prose .term').first();
  await page.locator('.contents a').last().focus();
  await page.keyboard.press('Tab');
  for (let i = 0; i < 40 && !(await term.evaluate((e) => e === document.activeElement)); i += 1) await page.keyboard.press('Tab');
  await expect(term).toBeFocused();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await expect(term).toHaveAccessibleDescription(/\w+/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toBeHidden();
});

test('lessons and search work offline after one visit', async ({ page, context }) => {
  await page.goto('');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.goto('lessons/dns/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('DNS');
  const scene = page.locator('#a9');
  await scene.scrollIntoViewIfNeeded();
  await scene.getByRole('button', { name: 'Next step' }).click();
  await expect(scene.locator('.caption-title')).toContainText('Then the operating system looks');
  await page.keyboard.press('/');
  await page.getByRole('searchbox').fill('negative caching');
  await expect(page.locator('#search-results a').first()).toBeVisible();
});

test('a case gives hints one at a time, then the answer, and remembers that it is solved', async ({ page }) => {
  await page.goto('cases/#ping-but-no-page');
  const item = page.locator('#ping-but-no-page');
  await expect(page.locator('#solved-count')).toHaveText('0 of 34 solved');
  await expect(item.getByText('Take another hint')).toBeHidden();
  await item.getByText('Take a hint').click();
  await expect(item.getByText('What has ping not tested?')).toBeVisible();
  await expect(item.getByText('What does a machine normally do')).toBeHidden();
  await item.getByText('Take another hint').click();
  await expect(item.getByText('What does a machine normally do')).toBeVisible();
  await expect(item.getByText('A firewall drops the packets')).toBeHidden();
  await item.getByText('Show the answer').click();
  await expect(item.getByText('A firewall drops the packets')).toBeVisible();
  await item.getByRole('button', { name: 'Mark as solved' }).click();
  await expect(page.locator('#solved-count')).toHaveText('1 of 34 solved');
  await page.reload();
  await expect(item.locator('.done-flag')).toBeVisible();
  await expect(page.locator('#solved-count')).toHaveText('1 of 34 solved');
});

test('a random case is one that is not solved', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('pa:solved')) localStorage.setItem('pa:solved', JSON.stringify(['ping-but-no-page']));
  });
  await page.goto('cases/');
  const seen = new Set<string>();
  for (let i = 0; i < 8; i += 1) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.getByRole('button', { name: 'Give me a case' }).click();
    const id = await page.evaluate(() => location.hash.slice(1));
    expect(id).not.toBe('ping-but-no-page');
    await expect(page.locator(`#${id} h3`)).toBeFocused();
    await expect(page.locator(`#${id} h3`)).toBeInViewport();
    seen.add(id);
  }
  expect(seen.size).toBeGreaterThan(1);
});

test('a link to a quick question opens it', async ({ page }) => {
  await page.goto('cases/#quick-anycast');
  await expect(page.locator('#quick-anycast .check-answer')).toBeVisible();
});

test('the table of workshop tools links every tool to its own page', async ({ page }) => {
  await page.goto('lessons/aws-network-defence/#the-tools-of-the-workshop');
  const rows = page.getByRole('table', { name: 'Tools in the workshop' }).locator('tbody tr');
  await expect(rows).toHaveCount(14);
  for (const row of await rows.all()) await expect(row.getByRole('cell').first().getByRole('link')).toHaveAttribute('href', /^https:/);
  await expect(rows.getByRole('link', { name: 'Sliver', exact: true })).toHaveAttribute('href', 'https://sliver.sh/');
  await expect(rows.getByRole('link', { name: 'Suricata', exact: true })).toHaveAttribute('href', 'https://suricata.io/');
});

test('the glossary can be filtered and jumped through', async ({ page }) => {
  await page.goto('glossary/');
  const terms = page.locator('.glossary dl > div:visible');
  const all = await terms.count();
  await page.getByRole('navigation', { name: 'Letters' }).getByRole('link', { name: 'T', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'T', exact: true })).toBeInViewport();
  await page.getByLabel('Show terms that contain').fill('round trip');
  await expect(terms.first()).toContainText(/round trip/i);
  expect(await terms.count()).toBeLessThan(all);
  await page.getByLabel('Show terms that contain').fill('zzzz');
  await expect(page.locator('#glossary-count')).toHaveText('No term contains this');
  await page.getByLabel('Show terms that contain').fill('');
  await expect(terms).toHaveCount(all);
});

test('the CIDR calculator answers, compares and explains bad input', async ({ page }) => {
  await page.goto('lessons/ip-addressing/');
  // The script loads only when the calculator is near the screen.
  await page.locator('.cidr').scrollIntoViewIfNeeded();
  await page.locator('astro-island:not([ssr]) .cidr').waitFor({ state: 'attached' });
  // A number keypad has no slash.
  await expect(page.getByLabel('Address and prefix')).not.toHaveAttribute('inputmode', /decimal|numeric|tel/);
  const facts = page.locator('.cidr-facts');
  await expect(facts).toContainText('192.168.10.64/26');
  await page.getByLabel('Address and prefix').fill('172.16.5.10/23');
  await expect(facts).toContainText('172.16.4.0/23');
  await expect(facts).toContainText('172.16.5.255');
  await expect(page.locator('#cidr-result')).toContainText('No overlap');
  await page.getByLabel('Does it overlap with').fill('172.16.0.0/16');
  await expect(page.locator('#cidr-result')).toContainText('172.16.4.0/23 lies inside 172.16.0.0/16');
  const before = await facts.boundingBox();
  await page.getByLabel('Address and prefix').fill('172.16.5.300/23');
  await expect(facts).toContainText('Network–');
  expect((await facts.boundingBox())?.height, 'a typing error does not move the page').toBeCloseTo(before?.height ?? 0, 0);
  await expect(page.locator('#cidr-one-help')).toHaveClass('cidr-error');
  await expect(page.getByLabel('Address and prefix')).toHaveAttribute('aria-invalid', 'true');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('a lesson is complete', async ({ page }) => {
    await page.goto('lessons/web-request/');
    await expect(page.locator('.player svg.stage:visible')).toBeVisible();
    await expect(page.locator('.transcript-body li').first()).toBeVisible();
    await expect(page.locator('.transcript-body li')).toHaveCount(41);
    await expect(page.locator('.needs-js:visible')).toHaveCount(0);
    await page.locator('details.check summary').first().click();
    await expect(page.locator('.check-answer').first()).toBeVisible();
    await noSidewaysScroll(page);
  });

  test('every finished lesson shows its drawings and their text', async ({ page }) => {
    for (const slug of WRITTEN) {
      await page.goto(`lessons/${slug}/`);
      const figures = await page.locator('figure[id^="a"]').count();
      expect(figures, slug).toBeGreaterThan(0);
      await expect(page.locator('.player svg.stage:visible'), slug).toHaveCount(figures);
      expect(await page.locator('.transcript-body li').count(), slug).toBeGreaterThan(figures);
      await expect(page.locator('.needs-js:visible'), slug).toHaveCount(0);
      await noSidewaysScroll(page);
    }
  });

  test('the casebook can be used', async ({ page }) => {
    await page.goto('cases/');
    await expect(page.locator('.needs-js:visible')).toHaveCount(0);
    const item = page.locator('#who-is-slow');
    await item.getByText('Take a hint').click();
    await expect(item.getByText('Take another hint')).toBeVisible();
    await item.getByText('Show the answer').click();
    await expect(item.getByRole('heading', { name: 'Confirm it' })).toBeVisible();
    await noSidewaysScroll(page);
  });

  test('the home page tells the whole journey', async ({ page }) => {
    await page.goto('');
    await expect(page.locator('#journey > li')).toHaveCount(14);
    await expect(page.locator('.journey-stage svg.stage:visible')).toBeVisible();
    await expect(page.locator('.atlas-svg:visible .held').first()).toBeVisible();
    await expect(page.locator('.fault:visible')).toHaveCount(5);
    await expect(page.locator('.needs-js:visible')).toHaveCount(0);
    await noSidewaysScroll(page);
  });

  test('the contents page lists every lesson', async ({ page }) => {
    await page.goto('lessons/');
    await expect(page.locator('.lesson-row:visible')).toHaveCount(25);
    await expect(page.locator('.needs-js:visible')).toHaveCount(0);
  });
});
