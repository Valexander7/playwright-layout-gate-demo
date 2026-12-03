const { cpSync, writeFileSync } = require('node:fs');

cpSync('site', 'dist', { recursive: true });
const release = { commit: process.env.GITHUB_SHA || 'local' };
writeFileSync('dist/release.json', JSON.stringify(release) + '\n');
