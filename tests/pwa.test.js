'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
function workerHarness(scope = 'https://example.test/blueprinter/') {
  const handlers = {};
  const cached = new Map();
  const removed = [];
  const fetched = [];
  const cache = {
    async addAll(requests) {
      for (const request of requests) {
        assert.equal(request.cache, 'reload');
        cached.set(request.url, new Response('cached ' + request.url));
      }
    },
    async match(request) { return cached.get(request.url); }
  };
  const prefix = 'aisbp-shell-' + scope + '::';
  const context = vm.createContext({
    URL, Request, Response,
    self: { registration: { scope }, clients: { async claim() {} }, addEventListener: (name, handler) => { handlers[name] = handler; } },
    caches: {
      async open() { return cache; },
      async keys() { return [prefix + 'v0', prefix + 'v1', 'unrelated-cache', 'aisbp-shell-' + scope + 'nested/::v1']; },
      async delete(key) { removed.push(key); }
    },
    fetch: async (request) => { fetched.push(request.url); return new Response('network'); }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8'), context);
  const run = async (type) => {
    let pending;
    handlers[type]({ waitUntil: (promise) => { pending = promise; } });
    await pending;
  };
  const request = async (url, options) => {
    let response;
    handlers.fetch({ request: new Request(new URL(url, scope), options), respondWith: (promise) => { response = promise; } });
    return response === undefined ? undefined : (await response).text();
  };
  return { run, request, cached, removed, fetched, prefix, scope };
}

test('PWA precaches every local app script and serves it offline under a subpath', async () => {
  const worker = workerHarness();
  await worker.run('install');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g), (match) => match[1]);
  for (const script of scripts) assert.ok(worker.cached.has(new URL(script, worker.scope).href), script);
  for (const url of worker.cached.keys()) {
    const file = new URL(url).pathname.slice('/blueprinter/'.length) || 'index.html';
    assert.ok(fs.existsSync(path.join(root, file)), file);
  }
  assert.match(await worker.request('./'), /^cached /);
  assert.match(await worker.request('index.html'), /^cached /);
  assert.match(await worker.request('js/export/mermaid.js'), /^cached /);
  assert.deepEqual(worker.fetched, []);
  await worker.run('activate');
  assert.deepEqual(worker.removed, [worker.prefix + 'v0']);
});

test('PWA leaves database, authentication, query strings and user URLs untouched', async () => {
  const worker = workerHarness();
  await worker.run('install');
  for (const url of ['server/php/api.php', 'server/php/api.php?action=load&id=test',
    'azure-callback.html?code=secret', 'js/config.js?changed=1', 'https://management.azure.com/resources',
    'https://msicons.com/icon.svg', 'icons/custom.svg', '../index.html']) {
    assert.equal(await worker.request(url), undefined, url);
  }
  assert.equal(await worker.request('index.html', { method: 'POST', body: 'blueprint' }), undefined);
  assert.equal(await worker.request('index.html', { headers: { Authorization: 'Bearer token' } }), undefined);
  assert.equal(await worker.request('index.html', { headers: { 'X-API-Key': 'key' } }), undefined);
  assert.deepEqual(worker.fetched, []);
});

test('PWA registration is skipped for file URLs and unsupported browsers', () => {
  for (const [protocol, secure, navigator] of [['file:', true, { serviceWorker: {} }], ['http:', false, { serviceWorker: {} }], ['https:', true, {}]]) {
    const context = vm.createContext({ location: { protocol }, isSecureContext: secure, navigator });
    assert.doesNotThrow(() => vm.runInContext(fs.readFileSync(path.join(root, 'js/ui/pwa.js'), 'utf8'), context));
  }
});

test('PWA reports install-cache failures and waiting updates without forcing a reload', async () => {
  const messages = [];
  const workerEvents = {};
  const registrationEvents = {};
  const worker = { state: 'installing', addEventListener: (type, handler) => { workerEvents[type] = handler; } };
  const context = vm.createContext({
    isSecureContext: true, location: { protocol: 'https:' },
    AISBP: { Dom: { toast: (message, kind) => messages.push({ message, kind }) } },
    document: { getElementById: () => ({ addEventListener() {} }) },
    addEventListener() {},
    navigator: { serviceWorker: {
      controller: {},
      register: async (url, options) => {
        assert.equal(url, 'service-worker.js');
        assert.equal(options.updateViaCache, 'none');
        return { waiting: {}, installing: worker, addEventListener: (type, handler) => { registrationEvents[type] = handler; } };
      }
    } }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/ui/pwa.js'), 'utf8'), context);
  await new Promise(setImmediate);
  assert.ok(messages.some((entry) => entry.message.includes('Close all AIS BluePrinter tabs')));
  registrationEvents.updatefound();
  worker.state = 'redundant';
  workerEvents.statechange();
  assert.ok(messages.some((entry) => entry.kind === 'error' && entry.message.includes('all app files are deployed')));
});
