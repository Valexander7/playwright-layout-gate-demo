# Mobile Layout Gate

Check a running website for sideways page scrolling at phone and tablet widths. The command reports the size of the overflow and, when it can, points to elements worth inspecting. It can also spot keyboard focus landing on fully transparent controls. A failed check exits with a non-zero status so a CI job can stop before publishing.

## Run it on your site

Use Node.js 22 or newer. Install the package archive in the project that will run the check.

```sh
npm install --save-dev /path/to/mobile-layout-gate-0.1.0.tgz
npx playwright install chromium
npx layout-gate http://127.0.0.1:4173/ http://127.0.0.1:4173/docs/
```

Start your normal build preview server first, and point the command at the pages you want to check. Public HTTPS URLs work the same way. A fresh Chromium context emulates a touch viewport for each check. The defaults are 375 × 812 and 768 × 576 CSS pixels.

```sh
npx layout-gate --viewport 320x640 --viewport 390x844 https://example.com/
```

Use `--wait-for '#docs-content'` when the layout depends on an element that appears after the page loads. That selector must apply to every URL in the command.

Use `--tab-stops 10` to press Tab ten times starting from the loaded page. The optional check reports focus on a fully transparent element or inside a fully transparent container, such as a closed menu.

- **0**: Every page passed.
- **1**: At least one page has an overflow, viewport or keyboard focus failure.
- **2**: At least one check could not run, for example because the browser was missing, a URL returned HTTP 404, or the ready selector timed out.

The command checks the document's full width and allows a one-pixel rounding difference. Deliberate scrolling inside a table, code block or carousel can pass as long as the document itself fits. Inspect suggested elements in the browser to confirm which style caused an overflow. Use site-specific Playwright tests for interactions, keyboard focus and spacing between particular elements.

## Run it in CI

Install Chromium and its system dependencies on the CI runner with `npx playwright install --with-deps chromium`. Build once, serve that build, and run `npx layout-gate` against the preview. Upload or deploy the same build after the command succeeds. See [the demo workflow](.github/workflows/pages.yml) for how the job blocks publishing when the layout check fails.

## Work on this package

```sh
npm ci
npx playwright install chromium
npm run test:cli
npm run build
npm run test:layout
npm pack
```

The static demo needs Python 3 for its local preview and keeps the spacing, touch and keyboard scenarios that motivated this tool.
