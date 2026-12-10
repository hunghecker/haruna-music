import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

async function load(mode, native, request) {
  const result = await build({ entryPoints: ['src/services/apiUrl.ts'], bundle: true, platform: 'node', format: 'cjs', write: false,
    define: { 'import.meta.env.MODE': JSON.stringify(mode), 'import.meta.env.VITE_MOBILE_API_ORIGIN': 'undefined' },
    plugins: [{ name: 'native-http', setup(b) {
      b.onResolve({ filter: /^@capacitor\/core$/ }, () => ({ path: 'core', namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const Capacitor={isNativePlatform:()=>globalThis.native};export const CapacitorHttp={request:(o)=>globalThis.request(o)};' }));
    } }],
  });
  const context = { exports: {}, URL, Headers, Response, native, request, location: { origin: 'https://localhost' }, fetch: request };
  context.module = { exports: context.exports };
  vm.runInNewContext(result.outputFiles[0].text, context);
  return context.module.exports;
}

test('mobile routes JSON and audio to the selected hosting and rejects foreign stream URLs', async () => {
  let called;
  const api = await load('mobile', true, async options => { called = options; return { status: 200, data: { ok: true } }; });
  assert.equal(api.apiUrl('/api/health.php'), 'https://qhung.id.vn/api/health.php');
  assert.equal(api.isAudioStream('https://qhung.id.vn/api/stream.php?id=x'), true);
  assert.equal(api.isAudioStream('https://other.example/api/stream.php?id=x'), false);
  const result = await api.apiFetch('/api/innertube.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"endpoint":"search"}' });
  assert.equal(called.url, 'https://qhung.id.vn/api/innertube.php');
  assert.equal(called.data.endpoint, 'search');
  assert.deepEqual(await result.json(), { ok: true });
});

test('desktop keeps relative API paths and the browser fetch transport', async () => {
  let called;
  const api = await load('desktop', false, async url => { called = url; return new Response('{}'); });
  await api.apiFetch('/api/health.php');
  assert.equal(called, '/api/health.php');
  assert.equal(api.apiUrl('/api/stream.php?id=x'), '/api/stream.php?id=x');
});

test('aborted mobile requests do not send native HTTP calls', async () => {
  let calls = 0;
  const api = await load('mobile', true, async () => { calls++; });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(api.apiFetch('/api/health.php', { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls, 0);
});
