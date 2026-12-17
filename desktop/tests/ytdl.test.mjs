import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { build } from 'esbuild';

const bundle = await build({ entryPoints: ['server/music-api.ts'], bundle: true, platform: 'node', format: 'cjs', write: false });
async function fixture(t, { direct = false, broken = false, short = false, contentLength = 10, source, media, mimeType = 'audio/webm' } = {}) {
  const calls = [];
  const mock = async (target, options) => {
    if (!direct) throw Error('offline');
    if (target.includes('visitor_id')) return Response.json({ responseContext: { visitorData: 'test' } });
    if (target.includes('/player')) return Response.json({ playabilityStatus: { status: 'OK' },
      streamingData: { adaptiveFormats: [{ url: 'https://media.invalid', mimeType: 'audio/mp4', contentLength: String(contentLength) }] } });
    if (media) return media(options.headers.Range);
    return new Response(null, { status: 206 });
  };
  const mod = {};
  new Function('module', 'fetch', bundle.outputFiles[0].text)(mod, mock);
  const fallback = async (id, signal) => {
    calls.push(id);
    assert(!signal.aborted);
    if (broken) throw Error('private provider error');
    return { mimeType, contentLength, expiresAt: Date.now() + 5000,
      async *readRange(start, end, signal) {
        calls.push([start, end]);
        assert(!signal.aborted);
        if (source) { yield* source(start, end); return; }
        yield Buffer.from('0123456789').subarray(start, short ? end : end + 1);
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

test('desktop forwards audio past the 192 KiB startup buffer before the next range completes', async t => {
  const initial = 192 * 1024;
  const total = initial + 4096;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; release(); }, 3000);
  t.after(() => { clearTimeout(timeout); release(); });
  const { get } = await fixture(t, {
    contentLength: total,
    async *source(start, end) {
      if (!start) {
        yield Buffer.alloc(end + 1, 1);
        return;
      }
      yield Buffer.alloc(2048, 2);
      await gate;
      yield Buffer.alloc(2048, 3);
    },
  });
  const response = await get('', '0-');
  assert.equal(response.status, 206);
  const chunks = [];
  let received = 0;
  for await (const part of response.body) {
    chunks.push(part);
    received += part.length;
    if (received > initial) release();
  }
  assert.equal(timedOut, false, 'player had to wait for the full second range');
  assert.deepEqual(Buffer.concat(chunks), Buffer.concat([
    Buffer.alloc(initial, 1), Buffer.alloc(2048, 2), Buffer.alloc(2048, 3),
  ]));
});

test('desktop keeps one response across a 403 after the first MiB and resumes at the missing byte', async t => {
  const bytes = Buffer.alloc(2 * 1024 * 1024);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
  let denied;
  const { get, calls } = await fixture(t, {
    direct: true, contentLength: bytes.length, mimeType: 'audio/mp4',
    media(range) {
      const [start, end] = range.match(/\d+/g).map(Number);
      if (start >= 1024 * 1024 && end > start) {
        denied = start;
        return new Response(null, {status: 403});
      }
      return new Response(bytes.subarray(start, end + 1), {status: 206,
        headers: {'content-range': 'bytes ' + start + '-' + end + '/' + bytes.length}});
    },
    async *source(start, end) { yield bytes.subarray(start, end + 1); },
  });
  const response = await get('', '0-');
  assert.equal(response.status, 206);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  assert.ok(denied >= 1024 * 1024);
  assert.equal(calls[1][0], denied);
  assert.equal(calls.filter(x => typeof x === 'string').length, 1);
});

test('desktop never stitches a WebM fallback into an MP4 response', async t => {
  const {get, calls} = await fixture(t, {
    direct: true,
    media(range) {
      const [start, end] = range.match(/\d+/g);
      return new Response(null, {status: start === end ? 206 : 403});
    },
  });
  const response = await get();
  assert.equal(response.status, 502);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], '3KakOqfMKbk');
});
