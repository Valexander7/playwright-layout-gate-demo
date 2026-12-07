#!/usr/bin/env node
const { parseArgs } = require('node:util');
const { chromium } = require('playwright');
const { measureLayout, pixelTolerance } = require('../lib/layout.cjs');

const usage = `Usage: layout-gate [--viewport WIDTHxHEIGHT]... [--wait-for SELECTOR] [--tab-stops COUNT] URL [URL...]

Check page-wide horizontal overflow in mobile Chromium. Default sizes are
375x812 and 768x576 CSS pixels. Repeat --viewport to choose your own sizes.
Use --wait-for to wait for a visible element after a page loads.
Use --tab-stops to check the first 1 to 30 keyboard stops for transparent controls.

Exit codes: 0 = passed, 1 = layout failure, 2 = check could not run.`;

function parseViewport(value) {
  const match = /^(\d{1,4})x(\d{1,4})$/.exec(value);
  if (!match || Number(match[1]) === 0 || Number(match[2]) === 0) {
    throw new Error(`Invalid viewport "${value}". Use dimensions like 375x812.`);
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

function parseUrl(value) {
  if (!URL.canParse(value)) throw new Error('Provide an absolute HTTP or HTTPS URL.');
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Provide an HTTP or HTTPS URL without embedded credentials.');
  }
  return url;
}

async function checkKeyboardFocus(page, count) {
  const hiddenStops = [];
  for (let stop = 1; stop <= count; stop++) {
    await page.keyboard.press('Tab');
    const hidden = await page.evaluate(async () => {
      // Allow focus styles to take effect before inspecting the active element.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const target = document.activeElement;
      if (!target || target === document.body || target === document.documentElement) return null;

      for (let element = target; element; element = element.parentElement) {
        if (getComputedStyle(element).opacity !== '0') continue;
        const label = (target.innerText?.trim() || target.getAttribute('aria-label')?.trim() || target.title || '')
          .replace(/\s+/g, ' ').slice(0, 80);
        return label ? `${target.localName} ${JSON.stringify(label)}` : target.localName;
      }
      return null;
    });
    if (hidden) hiddenStops.push(`Tab ${stop} focuses fully transparent ${hidden}`);
  }
  return hiddenStops;
}

async function checkPage(browser, url, viewport, readySelector, tabStops) {
  const label = `${viewport.width}x${viewport.height} ${url.href}`;
  const page = await browser.newPage({
    viewport,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  try {
    const response = await page.goto(url.href, { timeout: 20_000 });
    if (!response?.ok()) throw new Error(`Page returned HTTP ${response?.status() ?? 'no response'}.`);
    if (readySelector) await page.locator(readySelector).first().waitFor({ timeout: 10_000 });
    await page.waitForFunction(() => document.fonts.status === 'loaded', undefined, { timeout: 10_000 });

    const { width, scrollWidth, suspects } = await measureLayout(page);
    const problems = [];
    if (Math.abs(width - viewport.width) > pixelTolerance) {
      problems.push(`layout viewport is ${width}px (expected ${viewport.width}px). Check the viewport meta tag`);
    }
    if (scrollWidth > width + pixelTolerance) {
      problems.push(`page overflows by ${scrollWidth - width}px (${scrollWidth}px page / ${width}px viewport)`);
    }
    if (tabStops) problems.push(...await checkKeyboardFocus(page, tabStops));
    if (problems.length === 0) {
      console.log(`PASS ${label}`);
      return 0;
    }
    console.log(`FAIL ${label}`);
    for (const problem of problems) console.log(`  ${problem}`);
    if (suspects.length) console.log(`  Elements to inspect: ${suspects.join(', ')}`);
    return 1;
  } catch (error) {
    console.error(`ERROR ${label}: ${error.message}`);
    return 2;
  } finally {
    await page.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      viewport: { type: 'string', multiple: true },
      'wait-for': { type: 'string' },
      'tab-stops': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  if (!positionals.length) throw new Error('Provide at least one URL. Run layout-gate --help for usage.');
  const urls = positionals.map(parseUrl);
  const viewports = (values.viewport ?? ['375x812', '768x576']).map(parseViewport);
  const tabStops = Number(values['tab-stops']);
  if (values['tab-stops'] !== undefined && (!Number.isInteger(tabStops) || tabStops < 1 || tabStops > 30)) {
    throw new Error('--tab-stops must be an integer from 1 to 30.');
  }
  const browser = await chromium.launch({ channel: 'chromium' });
  let status = 0;
  try {
    for (const url of urls) {
      for (const viewport of viewports) {
        const result = await checkPage(browser, url, viewport, values['wait-for'], tabStops);
        status = Math.max(status, result);
      }
    }
    return status;
  } finally {
    await browser.close();
  }
}

main().then(status => {
  process.exitCode = status;
}).catch(error => {
  console.error(error.message);
  process.exitCode = 2;
});
