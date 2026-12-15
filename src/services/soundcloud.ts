import { Capacitor } from '@capacitor/core';
import { anySignal, timeoutSignal, throwIfAborted } from './abort';
import { apiFetch, nativeJson } from './apiUrl';
import { createSoundCloud, validAudioUrl } from './soundcloudCatalog';
import type { Song } from '../types/music';

// On Android the native transport can reach the public catalogue directly.
// This also lets mobile builds work before the hosting API is updated.
const native = Capacitor.isNativePlatform() ? createSoundCloud(async (url, signal) => {
  throwIfAborted(signal);
  const res = await nativeJson({
    url, method: 'GET', responseType: 'text', connectTimeout: 5000, readTimeout: 9000,
    // Android's default user agent redirects to m.soundcloud.com, which lacks apiClient.
    headers: { 'User-Agent': 'Haruna Music' },
  }, signal);
  throwIfAborted(signal);
  return { status: res.status, text: typeof res.data === 'string' ? res.data : JSON.stringify(res.data) };
}) : null;

async function request(params: Record<string, string>, signal: AbortSignal) {
  const res = await apiFetch('/api/soundcloud.php?' + new URLSearchParams(params), { signal });
  if (!res.ok) throw Error('SoundCloud unavailable');
  return res.json();
}

export async function searchSoundCloud(q: string, abort: AbortSignal): Promise<Song[]> {
  const signal = anySignal([abort, timeoutSignal(16000)]);
  if (native) return native.search(q, signal);
  const result = await request({ q }, signal);
  if (!Array.isArray(result.songs)) throw Error('Invalid SoundCloud results');
  return result.songs;
}

export function soundCloudPlayer(audio: HTMLAudioElement, id: string, controls: {
  blocked: () => boolean;
  status: (loading: boolean, message: string | null) => void;
}) {
  let controller: AbortController | undefined;
  let hls: import('hls.js').default | undefined;
  let timer: number | undefined;
  let pending = false;
  let retryUrl: string | undefined;

  function clear() {
    pending = false;
    retryUrl = undefined;
    window.clearTimeout(timer);
    controller?.abort();
    controller = undefined;
    hls?.destroy();
    hls = undefined;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  function fail() {
    if (!controller) return;
    if (retryUrl && pending && !controls.blocked()) {
      const url = retryUrl;
      clear();
      controller = new AbortController();
      pending = true;
      timer = window.setTimeout(fail, 12000);
      audio.src = url;
      void startAudio(controller.signal);
      return;
    }
    clear();
    controls.status(false, 'Không phát được bài này trên SoundCloud. Bấm Phát để thử lại.');
  }
  function playing() {
    retryUrl = undefined;
    pending = false;
    window.clearTimeout(timer);
    controls.status(false, null);
  }
  async function startAudio(signal: AbortSignal) {
    try {
      await audio.play();
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        // Keep the resolved stream so the next tap can start it synchronously.
        pending = false;
        window.clearTimeout(timer);
        controls.status(false, 'Bấm Phát để bắt đầu nghe SoundCloud.');
      } else {
        fail();
      }
    }
  }
  async function load(signal: AbortSignal) {
    const result = native ? await native.stream(id, signal) : await request({ id }, signal);
    throwIfAborted(signal);
    if (!validAudioUrl(result.url)) throw Error('Invalid audio host');
    // Android WebView can report "maybe" for HLS but stall on fragmented AAC.
    const canPlayHls = !!audio.canPlayType('application/vnd.apple.mpegurl');
    const android = Capacitor.getPlatform() === 'android';
    if (result.hls && (android || !canPlayHls)) {
      if (android && canPlayHls) {
        retryUrl = result.url;
        window.clearTimeout(timer);
        timer = window.setTimeout(fail, 10000);
      }
      const { default: Hls } = await import('hls.js/light');
      throwIfAborted(signal);
      if (!Hls.isSupported()) throw Error('HLS unsupported');
      hls = new Hls({ enableWorker: false, maxBufferLength: 30, maxMaxBufferLength: 60, backBufferLength: 20 });
      hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal && !signal.aborted) fail(); });
      hls.attachMedia(audio);
      if (!signal.aborted) hls.loadSource(result.url);
    } else {
      audio.src = result.url;
    }
    if (!signal.aborted && !controls.blocked()) await startAudio(signal);
  }
  function play() {
    if (pending || controls.blocked()) return;
    if (controller) {
      void startAudio(controller.signal);
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    pending = true;
    controls.status(true, null);
    timer = window.setTimeout(fail, 20000);
    void load(signal).catch(() => { if (!signal.aborted) fail(); });
  }
  audio.addEventListener('playing', playing);
  audio.addEventListener('error', fail);
  return {
    start: play, play, get pending() { return pending; },
    pause() {
      if (pending) clear();
      else audio.pause();
      controls.status(false, null);
    },
    dispose() {
      audio.removeEventListener('playing', playing);
      audio.removeEventListener('error', fail);
      clear();
    },
  };
}
