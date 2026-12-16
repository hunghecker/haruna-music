import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';

async function load(mode, native, request, service = 'apiUrl', globals = {}) {
  const result = await build({ entryPoints: [`src/services/${service}.ts`], bundle: true, platform: 'node', format: 'cjs', write: false,
    define: { 'import.meta.env.MODE': JSON.stringify(mode), 'import.meta.env.VITE_MOBILE_API_ORIGIN': 'undefined' },
    plugins: [{ name: 'native-http', setup(b) {
      b.onResolve({ filter: /^@capacitor\/core$/ }, () => ({ path: 'core', namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const Capacitor={isNativePlatform:()=>globalThis.native};export const CapacitorHttp={request:(o)=>globalThis.request(o)};' }));
    } }],
  });
  const context = { exports: {}, URL, Headers, Response, native, request, location: { origin: 'https://localhost' }, fetch: request,
    navigator: { onLine: true }, AbortSignal, AbortController, DOMException, ...globals };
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

const catalog = { method: 'POST', body: JSON.stringify({ endpoint: 'search', body: { query: 'test' }, hl: 'vi', gl: 'VN' }) };

test('Android catalog fails over once on transport, server or invalid JSON errors, not on a valid empty result', async () => {
  for (const first of [new Error('offline host'), { status: 502 }, { status: 200, data: '<html>' }, { status: 200, data: { contents: [] } }, { status: 403 }]) {
    const calls = [];
    const api = await load('mobile', true, async options => {
      calls.push(options);
      if (calls.length > 1) return { status: 200, data: { contents: [1] } };
      if (first instanceof Error) throw first;
      return first;
    });
    const res = await api.apiFetch('/api/innertube.php', catalog);
    if (first.data?.contents || first.status === 403) { assert.equal(calls.length, 1); continue; }
    assert.equal(calls.length, 2);
    assert.equal(calls[1].url, 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false');
    assert.equal(calls[1].data.context.client.gl, 'VN');
    assert.equal(calls[1].data.query, 'test');
    assert.deepEqual(await res.json(), { contents: [1] });
  }
});

test('aborting an in-flight native request does not wait for the socket or start a fallback', async () => {
  let calls = 0;
  const api = await load('mobile', true, () => { calls++; return new Promise(() => {}); });
  const c = new AbortController();
  const response = api.apiFetch('/api/innertube.php', { ...catalog, signal: c.signal });
  c.abort();
  await assert.rejects(response, { name: 'AbortError' });
  assert.equal(calls, 1);
});

const media = 'https://a.googlevideo.com/videoplayback?x=a%2Bb&y=2';
const visitor = { status: 200, data: { responseContext: { visitorData: 'test' } } };
const player = (status, ...urls) => ({ status: 200, data: {
  playabilityStatus: { status }, streamingData: { adaptiveFormats: urls.map(url => ({ url, mimeType: 'audio/mp4' })) },
} });

test('on-device playback accepts only available HTTPS audio on trusted media hosts', async () => {
  const answers = [visitor, player('LOGIN_REQUIRED', media), player('OK', 'https://a.googlevideo.com.evil/videoplayback',
    'http://a.googlevideo.com/videoplayback', 'https://bad@a.googlevideo.com/videoplayback'), player('OK', media)];
  const { resolveMobileAudio } = await load('mobile', true, async () => answers.shift(), 'mobileAudio');
  const signal = new AbortController().signal;
  for (const id of ['invalid', 'nlsvcTYXUAE', 'nlsvcTYXUAE']) assert.equal(await resolveMobileAudio(id, signal), null);
  assert.equal(await resolveMobileAudio('nlsvcTYXUAE', signal), '/_capacitor_http_interceptor_?u=' + encodeURIComponent(media));
  assert.equal(answers.length, 0);
});

test('desktop limits hanging starts and retries, and cancels on progress or pause', async () => {
  const timers = new Map();
  const window = {
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  };
  const { watchDesktopPlayback } = await load('desktop', false, null, 'desktopPlayback', { window });
  const audio = Object.assign(new EventTarget(), {
    src: 'https://localhost/api/stream.php?id=nlsvcTYXUAE', currentTime: 0, readyState: 0, paused: false,
  });
  let stalls = 0;
  const dispose = watchDesktopPlayback(audio, () => true, () => stalls++);
  const emit = name => audio.dispatchEvent(new Event(name));
  for (const delay of [6000, 12000]) {
    emit('play');
    emit('waiting');
    assert.deepEqual([...timers.values()], [delay]);
    const [fn] = timers.keys();
    timers.delete(fn);
    fn();
    audio.src += '&retry=1';
  }
  assert.equal(stalls, 2);
  emit('play');
  audio.readyState = 4;
  emit('timeupdate');
  assert.equal(timers.size, 1);
  audio.currentTime = 1;
  emit('timeupdate');
  assert.equal(timers.size, 0);
  emit('waiting');
  emit('pause');
  assert.equal(timers.size, 0);
  emit('play');
  dispose();
  assert.equal(timers.size, 0);
});

async function fixture(request = async () => visitor) {
  const window = new EventTarget(), navigator = { onLine: true }, timers = new Map();
  window.setTimeout = (fn, delay) => { timers.set(fn, delay); return fn; };
  window.clearTimeout = fn => timers.delete(fn);
  const fire = async delay => {
    const [fn, ms] = [...timers][0] ?? [];
    assert.equal(ms, delay);
    timers.delete(fn);
    fn();
    await new Promise(resolve => setImmediate(resolve));
  };
  const { watchMobileStream } = await load('mobile', true, request, 'mobileRecovery', { window, navigator });
  const audio = Object.assign(new EventTarget(), { paused: false, readyState: 0, buffered: { length: 0 }, src: 'https://qhung.id.vn/api/stream.php?id=nlsvcTYXUAE',
    pause() { this.paused = true; }, async play() { this.paused = false; this.dispatchEvent(new Event('play')); } });
  const states = [], loads = [];
  const recovery = watchMobileStream(audio, 'nlsvcTYXUAE', audio.src, {
    beforeReload: () => loads.push(audio.src), status: (...args) => states.push(args), blocked: () => false,
  });
  return { audio, recovery, states, loads, timers, fire, navigator, window, error: () => audio.dispatchEvent(new Event('error')) };
}

test('Android waits for contiguous audio through the first burst, then plays once', async () => {
  const f = await fixture();
  let end = 3.2;
  Object.assign(f.audio, { paused: true, currentTime: 0, playbackRate: 1, duration: 90,
    buffered: { length: 2, start: i => i ? 40 : 0, end: i => i ? 90 : end } });
  let plays = 0;
  f.audio.addEventListener('play', () => plays++);
  f.recovery.start();
  for (const event of ['pause', 'canplay', 'waiting', 'progress']) f.audio.dispatchEvent(new Event(event));
  assert.equal(f.recovery.pending, true);
  assert.equal(plays, 0);
  end = 6;
  f.audio.dispatchEvent(new Event('canplaythrough'));
  assert.equal(plays, 0);
  end = 8;
  for (const event of ['progress', 'canplay', 'playing']) f.audio.dispatchEvent(new Event(event));
  assert.equal(f.recovery.pending, false);
  assert.equal(plays, 1);
  assert.equal(f.timers.size, 0);
  assert.equal(f.loads.length, 0);
  f.recovery.dispose();
});

test('Android starts short tracks immediately and bounds the wait for restricted preload', async () => {
  for (const duration of [3, 180]) {
    const f = await fixture();
    Object.assign(f.audio, { paused: true, currentTime: 0, playbackRate: 1, duration,
      buffered: { length: 1, start: () => 0, end: () => 3 } });
    f.recovery.start();
    if (duration > 3) await f.fire(8500);
    assert.equal(f.audio.paused, false);
    f.recovery.dispose();
  }
});

test('pause, track change and stream errors cancel Android startup', async () => {
  for (const action of ['pause', 'dispose', 'error']) {
    const f = await fixture();
    Object.assign(f.audio, { paused: true, buffered: { length: 0 } });
    f.recovery.start();
    if (action === 'error') f.error();
    else f.recovery[action]();
    f.audio.dispatchEvent(new Event('progress'));
    assert.equal(f.audio.paused, true);
    assert.deepEqual([...f.timers.values()], action === 'error' ? [400] : []);
    f.recovery.dispose();
  }
});

test('stalled playback switches to audio, refreshes the host once, then stops without skipping', async () => {
  const f = await fixture(async o => o.url.includes('visitor_id') ? visitor : player('OK', media));
  await f.fire(12000);
  f.error();
  await f.fire(400);
  assert.match(f.audio.src, /^\/_capacitor_http_interceptor_/);
  f.error();
  await f.fire(2000);
  assert.match(f.audio.src, /id=nlsvcTYXUAE&retry=/);
  f.error();
  assert.equal(f.loads.length, 2);
  assert.equal(f.audio.paused, true);
  assert.equal(f.timers.size, 0);
  assert.match(f.states.at(-1)[1], /Bấm Phát/);
  f.recovery.play();
  assert.equal(f.loads.length, 3);
  assert.equal(f.recovery.pending, true);
  await f.fire(8500);
  assert.equal(f.audio.paused, false);
  f.recovery.dispose();
});

test('offline waits for connectivity, user pause cancels automatic resume', async () => {
  for (const pause of [false, true]) {
    const f = await fixture();
    f.navigator.onLine = false;
    f.error();
    assert.equal(f.timers.size, 0);
    if (pause) f.recovery.pause();
    f.navigator.onLine = true;
    f.window.dispatchEvent(new Event('online'));
    assert.equal(f.loads.length, pause ? 0 : 1);
    f.recovery.dispose();
  }
});

test('switching songs during native resolution discards the old result', async () => {
  let finish;
  const f = await fixture(() => new Promise(resolve => { finish = resolve; }));
  f.error();
  await f.fire(400);
  f.recovery.dispose();
  finish(visitor);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.loads.length, 0);
  assert.equal(f.timers.size, 0);
});

test('Android selects device stream before starting and uses native host fallback', async () => {
  for (const direct of [true, false]) {
    const f = await fixture(async o => o.url.includes('visitor_id') ? visitor : player(direct ? 'OK' : 'ERROR', media));
    Object.assign(f.audio, {paused:true, currentTime:0, duration:120, playbackRate:1});
    f.recovery.startNative();
    await new Promise(resolve => setImmediate(resolve));
    const url = new URL(f.audio.src, 'https://localhost');
    assert.equal(url.pathname, '/_capacitor_http_interceptor_');
    assert.equal(url.searchParams.get('u'), direct ? media : 'https://qhung.id.vn/api/stream.php?id=nlsvcTYXUAE');
    assert.equal(f.audio.paused, true);
    f.audio.buffered = {length:1,start:()=>0,end:()=>10};
    f.audio.dispatchEvent(new Event('progress'));
    assert.equal(f.audio.paused, false);
    f.recovery.dispose();
  }
});
