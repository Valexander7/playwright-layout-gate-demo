const { statSync } = require('node:fs');
const { resolve } = require('node:path');
const { defineConfig } = require('@playwright/test');

const buildDir = resolve(process.env.RESOURCE_DIR || process.env.LAYOUT_BUILD_DIR || 'dist');
if (!statSync(buildDir, { throwIfNoEntry: false })?.isDirectory()) {
  throw new Error(`Build the website first. Layout build directory not found: ${buildDir}`);
}

const port = Number(process.env.LAYOUT_PORT || 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('LAYOUT_PORT must be a valid TCP port.');
}
const baseURL = `http://127.0.0.1:${port}`;

module.exports = defineConfig({
  testDir: './tests',
  testMatch: 'mobile-layout.spec.cjs',
  use: { baseURL, browserName: 'chromium', channel: 'chromium', trace: 'retain-on-failure' },
  webServer: {
    command: `python3 -m http.server ${port} --bind 127.0.0.1`,
    cwd: buildDir,
    url: baseURL,
    reuseExistingServer: false,
  },
});
