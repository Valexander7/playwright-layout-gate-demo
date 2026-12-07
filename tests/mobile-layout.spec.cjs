const { test, expect } = require('@playwright/test');
const { measureLayout, pixelTolerance } = require('../lib/layout.cjs');

// Replace these example routes, selectors and spacing values with the site's own.
const scenario = {
  path: '/',
  snugPanel: {
    card: '[data-layout-card="first"]',
    content: '[data-layout-card="first"] > [data-layout-content]',
    bottomInset: 17, // Padding plus border, in CSS pixels.
  },
  control: '[data-layout-dock]',
  footerLink: '[data-layout-footer-link]',
  previousLink: '[data-layout-previous-link]',
  destination: '/contact/',
};
const feature = '[data-layout-card="feature"]';
const first = '[data-layout-card="first"]';
const second = '[data-layout-card="second"]';

const profiles = [
  {
    name: 'phone',
    viewport: { width: 375, height: 812 },
    gaps: [
      { before: feature, after: first, axis: 'y', pixels: 16 },
      { before: first, after: second, axis: 'y', pixels: 16 },
    ],
  },
  {
    name: 'short tablet',
    viewport: { width: 768, height: 576 },
    gaps: [
      { before: feature, after: first, axis: 'y', pixels: 16 },
      { before: feature, after: second, axis: 'y', pixels: 16 },
      { before: first, after: second, axis: 'x', pixels: 16 },
    ],
  },
];

async function bounds(page, selector) {
  const element = page.locator(selector);
  await expect(element, selector).toBeVisible();
  const rect = await element.boundingBox();
  expect(rect, `Rendered bounds for ${selector}`).not.toBeNull();
  return rect;
}

async function checkGap(page, { before, after, axis, pixels }) {
  const a = await bounds(page, before);
  const b = await bounds(page, after);
  const horizontal = axis === 'x';
  const gap = horizontal ? b.x - a.x - a.width : b.y - a.y - a.height;
  const crossOverlap = horizontal
    ? Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
    : Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const label = `${before} → ${after} (${axis} gap)`;
  expect(crossOverlap, `${label}: cards share the intended row or column`).toBeGreaterThan(0);
  expect(gap, `${label}: cards have clearance`).toBeGreaterThan(0);
  expect(Math.abs(gap - pixels), `${label}: expected ${pixels}px, got ${gap}px`).toBeLessThanOrEqual(1);
}

async function visibleLinkPoint(link) {
  await expect(link).toBeVisible();
  const { points, covered } = await link.evaluate(element => {
    const rects = [...element.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
    const points = rects.flatMap(rect => [0.2, 0.5, 0.8].map(fraction => ({
      x: rect.left + rect.width * fraction,
      y: rect.top + rect.height / 2,
    })));
    return {
      points,
      covered: points.filter(({ x, y }) => !element.contains(document.elementFromPoint(x, y))),
    };
  });
  expect(points.length, 'Link has rendered touch targets').toBeGreaterThan(0);
  expect(covered, 'Link is covered or outside the viewport').toEqual([]);
  return points[1];
}

for (const { name, viewport, gaps } of profiles) {
  test.describe(`${name} ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });

    test.beforeEach(async ({ page, baseURL }) => {
      const { origin, hostname } = new URL(baseURL);
      expect(['127.0.0.1', 'localhost', '[::1]'], 'Serve the release build locally').toContain(hostname);
      await page.routeWebSocket('**/*', websocket => websocket.close());
      await page.route('**/*', route => {
        const request = route.request();
        return new URL(request.url()).origin === origin && ['GET', 'HEAD'].includes(request.method())
          ? route.continue()
          : route.abort();
      });
      const response = await page.goto(scenario.path);
      expect(response?.ok(), `Load ${scenario.path} from the release build`).toBe(true);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const { width, scrollWidth } = await measureLayout(page);
      expect(width, 'Mobile viewport uses the configured CSS width').toBe(viewport.width);
      expect(scrollWidth, 'Page has no sideways scroll').toBeLessThanOrEqual(width + pixelTolerance);
    });

    test('cards have even gaps and fit their content', async ({ page }) => {
      for (const gap of gaps) await checkGap(page, gap);
      const { card, content, bottomInset } = scenario.snugPanel;
      const panel = await bounds(page, card);
      const last = await bounds(page, content);
      const space = panel.y + panel.height - last.y - last.height;
      expect(Math.abs(space - bottomInset), `Space after panel content: expected ${bottomInset}px, got ${space}px`)
        .toBeLessThanOrEqual(1);
    });

    test('footer link accepts a tap with floating controls visible', async ({ page, baseURL }) => {
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await expect(page.locator(scenario.control)).toBeInViewport();
      // Hit-test at the resting scroll position before performing the tap.
      const { x, y } = await visibleLinkPoint(page.locator(scenario.footerLink));
      await page.touchscreen.tap(x, y);
      await expect(page).toHaveURL(new URL(scenario.destination, baseURL).href);
    });

    test('footer link shows keyboard focus and opens with Enter', async ({ page, baseURL }) => {
      await page.locator(scenario.previousLink).focus();
      await page.keyboard.press('Tab');
      const link = page.locator(scenario.footerLink);
      await expect(link).toBeFocused();
      await expect(page.locator(scenario.control)).toBeInViewport();
      await visibleLinkPoint(link);
      const focus = await link.evaluate(element => {
        const style = getComputedStyle(element);
        const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
        return element.matches(':focus-visible') && (outline || style.boxShadow !== 'none');
      });
      expect(focus, 'Focused link has an outline or focus ring').toBe(true);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new URL(scenario.destination, baseURL).href);
    });
  });
}
