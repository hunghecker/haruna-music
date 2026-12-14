import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { build } from 'esbuild';

const bundle = await build({ entryPoints: ['server/music-api.ts'], bundle: true, platform: 'node', format: 'cjs', write: false });
async function fixture(t, { direct = false, broken = false, short = false } = {}) {
  const calls = [];
  const mock = async target => {
    if (!direct) throw Error('offline');
    if (target.includes('visitor_id')) return Response.json({ responseContext: { visitorData: 'test' } });
    if (target.includes('/player')) return Response.json({ playabilityStatus: { status: 'OK' },
      streamingData: { adaptiveFormats: [{ url: 'https://media.invalid', mimeType: 'audio/mp4', contentLength: '10' }] } });
    return new Response(null, { status: 206 });
  };
  const mod = {};
  new Function('module', 'fetch', bundle.outputFiles[0].text)(mod, mock);
  const fallback = async (id, signal) => {
    calls.push(id);
    assert(!signal.aborted);
    if (broken) throw Error('private provider error');
    return { mimeType: 'audio/webm', contentLength: 10, expiresAt: Date.now() + 5000,
      async readRange(start, end, signal) {
        calls.push([start, end]);
        assert(!signal.aborted);
        return Buffer.from('0123456789').subarray(start, short ? end : end + 1);
      } };
  };
  const server = createServer((req, res) => mod.exports.handleMusicApi(req, res, undefined, false, fallback));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/api/stream.php?id=3KakOqfMKbk';
  return { calls, get: (suffix = '', range = '0-3', method = 'GET') =>
    fetch(base + suffix, { method, headers: { Range: 'bytes=' + range } }) };
}

test('desktop uses ytdl only after a failed lookup or playback retry', async t => {
  const { calls, get } = await fixture(t, { direct: true });
  assert.equal((await (await get('&info=1')).json()).mimeType, 'audio/mp4');
  assert.deepEqual(calls, []);
  assert.equal(await (await get('&retry=1')).text(), '0123');
  assert.deepEqual(calls, ['3KakOqfMKbk', [0, 3]]);
});

test('secondary audio supports seeks, suffix ranges, HEAD and cache reuse', async t => {
  const { calls, get } = await fixture(t);
  const response = await get('', '4-7');
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-range'), 'bytes 4-7/10');
  assert.equal(await response.text(), '4567');
  assert.equal(await (await get('', '-2')).text(), '89');
  assert.equal((await get('', '0-', 'HEAD')).headers.get('content-length'), '10');
  assert.equal((await get('', '10-')).status, 416);
  assert.deepEqual(calls, ['3KakOqfMKbk', [4, 7], [8, 9]]);
});

test('failed secondary provider leaves the direct retry available', async t => {
  const { get } = await fixture(t, { direct: true, broken: true });
  assert.equal((await (await get('&retry=1&info=1')).json()).mimeType, 'audio/mp4');
});

test('truncated secondary audio fails without leaking data or reusing the entry', async t => {
  const { calls, get } = await fixture(t, { short: true });
  const response = await get();
  assert.equal(response.status, 502);
  assert.equal(await response.text(), 'Audio stream unavailable');
  await get('&info=1');
  assert.equal(calls.length, 3);
});
