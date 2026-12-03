# Playwright layout gate demo

A synthetic site for exercising a predeploy check on GitHub Pages. The workflow builds `dist/`, runs the phone and tablet layout checks, then uploads that same directory for publishing. The deployed `release.json` reports its source commit.

Run these commands from the repo root with Node and Python 3 installed.

```sh
npm ci
npx playwright install chromium
npm run build
npm run test:layout
```
