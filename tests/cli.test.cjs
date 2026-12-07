const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { resolve } = require('node:path');
const { after, before, test } = require('node:test');
const { promisify } = require('node:util');

const run = promisify(execFile);
const cli = resolve(__dirname, '../bin/layout-gate.cjs');
let server;
let origin;

before(async () => {
  server = createServer((request, response) => {
    const fixtures = {
      '/scrollbox': '<pre style="overflow:auto"><span style="display:block;width:640px">Code</span></pre>',
      '/overflow': '<div id="too-wide" style="width:640px">Wide content</div>',
      '/no-viewport': '<p>Missing viewport metadata</p>',
      '/ready': "<script>setTimeout(() => document.body.innerHTML = '<main>Ready</main>', 300)</script>",
      '/focus': '<button>Menu</button><div style="opacity:0"><a href="/ready">Docs</a></div>',
    };
    if (!Object.hasOwn(fixtures, request.url)) {
      response.writeHead(404, { 'Content-Type': 'text/html' }).end('<h1>Not found</h1>');
      return;
    }
    const meta = request.url === '/no-viewport' ? '' : '<meta name="viewport" content="width=device-width">';
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end(`<!doctype html>${meta}<style>body{margin:0}</style>${fixtures[request.url]}`);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server?.listening) {
    server.close();
    await once(server, 'close');
  }
});

test('allows a locally scrollable element at the default phone and tablet sizes', async () => {
  const { stdout } = await run(process.execPath, [cli, origin + '/scrollbox']);
  assert.match(stdout, /PASS 375x812/);
  assert.match(stdout, /PASS 768x576/);
});

test('identifies the element widening a page and a missing mobile viewport', async () => {
  await assert.rejects(run(process.execPath, [
    cli, '--viewport', '375x812', origin + '/overflow', origin + '/no-viewport',
  ]), error => {
    assert.equal(error.code, 1);
    assert.match(error.stdout, /page overflows by 265px/);
    assert.match(error.stdout, /Elements to inspect: #too-wide/);
    assert.match(error.stdout, /layout viewport is 980px/);
    return true;
  });
});

test('waits for rendered content and distinguishes HTTP errors from layout failures', async () => {
  const args = [cli, '--viewport', '390x844', '--wait-for', 'main'];
  const { stdout } = await run(process.execPath, [...args, origin + '/ready']);
  assert.match(stdout, /PASS 390x844/);
  await assert.rejects(run(process.execPath, [...args, origin + '/missing']), error => {
    assert.equal(error.code, 2);
    assert.match(error.stderr, /HTTP 404/);
    return true;
  });
});

test('reports keyboard focus inside a fully transparent menu when enabled', async () => {
  await assert.rejects(run(process.execPath, [
    cli, '--viewport', '375x812', '--tab-stops', '2', origin + '/focus',
  ]), error => {
    assert.equal(error.code, 1);
    assert.match(error.stdout, /Tab 2 focuses fully transparent a "Docs"/);
    return true;
  });
});
