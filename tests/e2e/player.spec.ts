import { expect, test } from '@playwright/test';
import { LESSONS } from '../../src/data/lessons';
import { stepHash } from '../../src/engine/links';
import { SCENES } from '../../src/scenes';
import { openScene } from './helpers';

const home = (id: string): string => `lessons/${LESSONS.find((l) => l.scenes.includes(id))?.slug ?? ''}/`;
const title = '.caption-title';

test('buttons, scrubber and keys move through the steps', async ({ page }) => {
  const scene = await openScene(page, 'lessons/dns/#a9.lookup.works.browser-cache');
  const scrub = scene.getByRole('slider', { name: 'Step' });
  await expect(scene.getByRole('button', { name: 'Previous step' })).toBeDisabled();
  await scene.getByRole('button', { name: 'Next step' }).click();
  await expect(scene.locator(title)).toContainText('Then the operating system looks');
  await scene.getByRole('button', { name: 'Previous step' }).click();
  await expect(scene.locator(title)).toContainText('The browser checks its own cache');
  await scrub.fill('9');
  await expect(scene.locator(title)).toContainText('The real answer');
  await scrub.press('ArrowRight');
  await expect(scene.locator(title)).toContainText('The laptop gets its answer');
  await scene.getByRole('button', { name: 'Restart' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(scene.locator(title)).toContainText('A minute later');
  await page.keyboard.press('End');
  await expect(scene.getByRole('button', { name: 'Next step' })).toBeDisabled();
  await page.keyboard.press('Home');
  await expect(scene.locator(title)).toContainText('The browser checks its own cache');
});

test('nothing plays until asked, and playing moves on by itself', async ({ page }) => {
  await page.clock.install();
  const scene = await openScene(page, 'lessons/dns/#a9.lookup.works.browser-cache');
  await page.clock.runFor(60_000);
  await expect(scene.locator(title)).toContainText('The browser checks its own cache');
  await scene.getByRole('button', { name: 'Play' }).click();
  await page.clock.runFor(15_000);
  await expect(scene.locator(title)).not.toContainText('The browser checks its own cache');
  await scene.getByRole('button', { name: 'Pause' }).click();
  const now = await scene.locator(title).textContent();
  await page.clock.runFor(60_000);
  await expect(scene.locator(title)).toHaveText(now ?? '');
});

test('playing stops when the drawing leaves the screen', async ({ page }) => {
  const scene = await openScene(page, 'lessons/dns/#a9.lookup.works.browser-cache');
  await scene.getByRole('button', { name: 'Play' }).click();
  await expect(scene.getByRole('button', { name: 'Pause' })).toBeAttached();
  await page.locator('#further-reading').evaluate((e) => e.scrollIntoView({ behavior: 'instant' }));
  await expect(scene.locator('.tool.main')).toHaveAccessibleName('Play');
});

test('"Break it" changes the story and the view', async ({ page }) => {
  const scene = await openScene(page, 'lessons/web-request/#a1.packet.works.request');
  await scene.getByRole('radio', { name: 'Block port 443' }).check();
  await expect(scene.getByRole('radio', { name: 'Full timeline' })).toBeChecked();
  await scene.getByRole('button', { name: 'Restart' }).focus();
  await page.keyboard.press('End');
  await expect(scene.locator('.caption-text')).toContainText('nc -vz');
  await expect(scene.locator('svg.stage:visible')).toContainText('Connection timed out');
  await scene.getByRole('radio', { name: 'All working' }).check();
  await expect(scene.locator(title)).toContainText('Read the URL first');
});

test('clicking a packet opens its headers, with what changed', async ({ page }) => {
  const scene = await openScene(page, 'lessons/web-request/#a1.packet.works.router');
  await scene.locator('svg.stage:visible .packet').first().click();
  const inspector = scene.getByRole('region', { name: 'Packet inspector' });
  await expect(inspector.getByText('203.0.113.10')).toBeVisible();
  await expect(inspector.locator('.field.changed')).toContainText('63');
  await expect(inspector.locator('.field.changed .was')).toContainText('64');
});

test('the inspector shows what a tunnel has put around a packet', async ({ page }) => {
  const scene = await openScene(page, 'lessons/linux-networking/#a23.vxlan.works.wrap');
  await scene.locator('svg.stage:visible .packet').first().click();
  const inspector = scene.getByRole('region', { name: 'Packet inspector' });
  await expect(inspector).toContainText('Wrapped in');
  await expect(inspector).toContainText('VXLAN');
  await expect(inspector).toContainText('192.168.2.10');
  await expect(inspector).toContainText('10.0.0.12');
});

test('ESP is not called TLS', async ({ page }) => {
  const scene = await openScene(page, 'lessons/vpn-wan/#a20.ipsec.works.wrap');
  await scene.locator('svg.stage:visible .packet').first().click();
  const block = scene.getByRole('region', { name: 'Packet inspector' }).locator('.header-name', { hasText: 'ESP' });
  await expect(block).toHaveText('ENC ESP');
});

test('a step can be linked and the link opens it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const scene = await openScene(page, 'lessons/dns/#a9.lookup.nxdomain.no-such-name');
  await expect(scene.locator(title)).toContainText('no such name');
  await scene.getByRole('button', { name: 'Next step' }).click();
  await scene.getByRole('button', { name: 'Copy link to this step' }).click();
  await expect(scene.getByText('Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#a9\.lookup\.nxdomain\.record-added$/);
  await page.goto('about:blank');
  const again = await openScene(page, link);
  await expect(again.locator(title)).toContainText('The owner creates the name');
});

test('the text version opens', async ({ page }) => {
  const scene = await openScene(page, 'lessons/dns/#a9.lookup.works.browser-cache');
  await expect(scene.locator('.transcript-body')).toBeHidden();
  await scene.getByRole('button', { name: 'Read this animation as text' }).click();
  await expect(scene.locator('.transcript-body li').first()).toBeVisible();
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('steps change at once and every step is still there', async ({ page }) => {
    const scene = await openScene(page, 'lessons/dns/#a9.lookup.works.ask-resolver');
    // Every drawing that appears is recorded. A glide would add many in between.
    await page.evaluate(() => {
      const w = window as unknown as { seen: Set<string> };
      w.seen = new Set();
      const token = (): string => [...document.querySelectorAll('#a9 svg.stage .token')].map((t) => t.getAttribute('transform')).join();
      new MutationObserver(() => w.seen.add(token())).observe(document.querySelector('#a9 .player') ?? document, { subtree: true, attributes: true, childList: true });
    });
    await scene.getByRole('button', { name: 'Next step' }).click();
    await scene.getByRole('button', { name: 'Next step' }).click();
    await expect(scene.locator(title)).toContainText('It asks a root server');
    await page.waitForTimeout(1300);
    expect(await page.evaluate(() => (window as unknown as { seen: Set<string> }).seen.size)).toBeLessThanOrEqual(4);
  });
});

test('the reader can move the prefix, and the next step takes it back', async ({ page }) => {
  const scene = await openScene(page, 'lessons/ip-addressing/#a4.block.works.count');
  const slider = scene.getByRole('slider', { name: 'Move the prefix yourself' });
  const drawing = scene.locator('svg.stage:visible');
  await expect(drawing).toContainText('/26');
  await slider.fill('31');
  await expect(drawing).toContainText('/31');
  await expect(drawing).toContainText('192.168.10.76');
  await slider.press('ArrowLeft');
  await expect(drawing).toContainText('/30');
  await scene.getByRole('button', { name: 'Next step' }).click();
  await expect(drawing).toContainText('/27');
});

test('dragging the line in the drawing moves the prefix', async ({ page }) => {
  const scene = await openScene(page, 'lessons/ip-addressing/#a4.block.works.count');
  const drawing = scene.locator('svg.stage:visible');
  await drawing.scrollIntoViewIfNeeded();
  const handle = await drawing.locator('.edge-handle').boundingBox();
  const frame = await drawing.boundingBox();
  if (!handle || !frame) throw new Error('no handle');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(frame.x + frame.width * 0.3, handle.y + handle.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(drawing.locator('.edge-handle')).not.toContainText('/26');
});

/** Text without enough contrast against what is painted behind it. Axe does not look inside drawings. */
function findPaleText(id: string): string[] {
  const svg = [...document.querySelectorAll<SVGSVGElement>(`#${id} svg.stage`)].find((s) => s.getBoundingClientRect().width > 0);
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!svg || !pen) return ['no drawing'];
  type Colour = [number, number, number, number];
  const read = (css: string): Colour => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = css;
    pen.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = pen.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top: Colour, under: Colour): Colour => {
    const mix = (i: 0 | 1 | 2): number => top[i] * top[3] + under[i] * (1 - top[3]);
    return [mix(0), mix(1), mix(2), 1];
  };
  const light = ([r, g, b]: Colour): number => {
    const part = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
  };
  const paper = read(getComputedStyle(document.body).backgroundColor);
  const problems: string[] = [];
  for (const text of svg.querySelectorAll('text')) {
    const box = text.getBoundingClientRect();
    if (box.width === 0 || text.textContent.trim() === '') continue;
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    if (y < 0 || y > innerHeight) {
      problems.push(`"${text.textContent}" was off the screen and not checked`);
      continue;
    }
    // Shapes that hold the middle of the text and were painted before it, from the back to the front.
    let behind = paper;
    for (const shape of svg.querySelectorAll<SVGGeometryElement>('rect, circle')) {
      if (!(shape.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING) || shape.closest('defs')) continue;
      const r = shape.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const style = getComputedStyle(shape);
      if (style.fill === 'none' || style.fill.startsWith('url')) continue;
      const colour = read(style.fill);
      colour[3] *= Number(style.fillOpacity) * Number(style.opacity);
      behind = over(colour, behind);
    }
    const front = over(read(getComputedStyle(text).fill), behind);
    const [a, b] = [light(front), light(behind)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) problems.push(`"${text.textContent}" has a contrast of ${ratio.toFixed(2)} in the ${document.documentElement.dataset['theme'] ?? 'light'} theme`);
  }
  return problems;
}

/** Text that overlaps, leaves the drawing or is too small to read. */
function findLayoutProblems(id: string): string[] {
  const svg = [...document.querySelectorAll<SVGSVGElement>(`#${id} svg.stage`)].find((s) => s.getBoundingClientRect().width > 0);
  if (!svg) return ['no drawing'];
  const frame = svg.getBoundingClientRect();
  const scale = svg.getScreenCTM()?.a ?? 1;
  const problems: string[] = [];
  const texts = [...svg.querySelectorAll('text')]
    .filter((t) => t.textContent.trim() !== '' && Number(getComputedStyle(t).opacity) > 0.05)
    .map((t) => ({ text: t.textContent, box: t.getBoundingClientRect(), size: parseFloat(getComputedStyle(t).fontSize) * scale }))
    .filter((t) => t.box.width > 0);
  for (const { text, box, size } of texts) {
    if (size < 10.95) problems.push(`"${text}" is ${size.toFixed(1)}px`);
    if (box.left < frame.left - 1 || box.right > frame.right + 1 || box.top < frame.top - 1 || box.bottom > frame.bottom + 1) problems.push(`"${text}" leaves the drawing`);
  }
  const covers = (r: DOMRect, box: DOMRect): boolean => Math.min(r.right, box.right) - Math.max(r.left, box.left) > 2 && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 5;
  const tokens = [...svg.querySelectorAll('.token')].map((e) => ({ tag: e.textContent, box: (e.querySelector('.token-ring') ?? e).getBoundingClientRect() }));
  for (const token of tokens) {
    for (const t of svg.querySelectorAll('text')) {
      if (!t.closest('.token') && covers(token.box, t.getBoundingClientRect())) problems.push(`packet "${token.tag}" covers "${t.textContent}"`);
    }
  }
  for (const actor of svg.querySelectorAll('.actor')) {
    const box = actor.querySelector('.actor-box')?.getBoundingClientRect();
    if (!box) continue;
    for (const t of actor.querySelectorAll('text')) if (t.getBoundingClientRect().right > box.right - 2) problems.push(`"${t.textContent}" leaves its box`);
  }
  texts.forEach((a, i) => {
    for (const b of texts.slice(i + 1)) {
      const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      // Line boxes are taller than letters, so allow some vertical overlap.
      const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (x > 1 && y > 5) problems.push(`"${a.text}" overlaps "${b.text}"`);
    }
  });
  return problems;
}

test.describe('drawings', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  for (const [name, scene] of Object.entries(SCENES)) {
    for (const view of scene.views) {
      for (const track of view.tracks) {
        test(`${name} ${view.id}/${track.id}: every step is readable`, async ({ page }) => {
          // Tall enough to hold a whole drawing, which the contrast check needs.
          await page.setViewportSize({ width: page.viewportSize()?.width ?? 1440, height: 1300 });
          const figure = await openScene(page, `${home(name)}#${stepHash(scene, { view: view.id, track: track.id, index: 0 })}`);
          await page.evaluate(() => document.fonts.ready);
          const id = name.toLowerCase();
          const problems: string[] = [];
          for (const [index, step] of track.steps.entries()) {
            const hash = stepHash(scene, { view: view.id, track: track.id, index });
            await page.evaluate((h) => (location.hash = h), hash);
            await expect(figure.locator(title)).toContainText(step.title);
            for (const p of await page.evaluate(findLayoutProblems, id)) problems.push(`${step.id}: ${p}`);
            for (const theme of ['light', 'dark']) {
              await page.evaluate((t) => (document.documentElement.dataset['theme'] = t), theme);
              for (const p of await page.evaluate(findPaleText, id)) problems.push(`${step.id}: ${p}`);
            }
          }
          expect(problems).toEqual([]);
        });
      }
    }
  }
});
