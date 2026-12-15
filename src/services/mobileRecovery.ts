import { resolveMobileAudio } from './mobileAudio';
import { anySignal, timeoutSignal } from './abort';

// One recovery cycle belongs to one song, even when the same audio element is reused.
export function watchMobileStream(audio: HTMLAudioElement, id: string, hosted: string, controls: {
  beforeReload: () => void;
  status: (loading: boolean, message: string | null) => void;
  blocked: () => boolean;
}) {
  let attempts = 0;
  let timer: number | undefined;
  let recovery: AbortController | undefined;
  let wanted = !audio.paused;
  let failed = false;
  let buffering = false;

  function clear() {
    buffering = false;
    window.clearTimeout(timer);
    timer = undefined;
    recovery?.abort();
    recovery = undefined;
    window.removeEventListener('online', reconnect);
  }

  function pause() {
    wanted = false;
    clear();
    audio.pause();
    controls.status(false, null);
  }

  function load(src: string) {
    if (!wanted || controls.blocked()) return;
    controls.beforeReload();
    audio.src = src;
    start(true);
  }

  function playAudio() {
    void audio.play().catch(() => {
      if (!audio.error && audio.paused && wanted && !recovery) pause();
    });
  }

  function begin() {
    if (!buffering) return;
    clear();
    if (wanted && !controls.blocked()) playAudio();
  }

  function checkBuffer() {
    if (!buffering) return;
    const ranges = audio.buffered;
    const position = audio.currentTime;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) > position + 0.05) break;
      const end = ranges.end(i);
      if (end - position >= 8 * Math.max(1, audio.playbackRate) || end >= audio.duration - 0.05) {
        begin();
        return;
      }
    }
  }

  // A WebView can signal canplay with just the first few seconds downloaded.
  // Use the existing preload, with a deadline if the device limits preloading.
  function start(reloading = false) {
    if ((!reloading && !audio.paused) || controls.blocked()) return;
    clear();
    wanted = buffering = true;
    // Include time to first byte in a bounded wait, not in the playable lead.
    // The deadline also handles devices that stop downloading while paused.
    audio.preload = 'auto';
    timer = window.setTimeout(begin, 8500);
    if (!reloading) checkBuffer();
  }

  function nativeHost(url: string) {
    return '/_capacitor_http_interceptor_?u=' + encodeURIComponent(url);
  }

  // A truncated hosted transfer can invalidate already buffered WebView audio.
  // Resolve on the device first, then use native HTTP for the configured host.
  let native = false;
  function startNative() {
    native = true;
    if (!audio.paused || controls.blocked()) return;
    clear();
    wanted = true;
    recovery = new AbortController();
    const { signal } = recovery;
    controls.status(true, null);
    void resolveMobileAudio(id, anySignal([signal, timeoutSignal(4500)]))
      .catch(() => null).then(direct => {
        if (signal.aborted || !wanted || controls.blocked()) return;
        clear();
        audio.src = direct || nativeHost(hosted);
        start(true);
      });
  }

  function refreshHost() {
    const url = new URL(hosted, location.origin);
    url.searchParams.set('retry', String(Date.now()));
    load(native ? nativeHost(url.href) : url.href);
  }

  function reconnect() {
    clear();
    if (wanted && !controls.blocked()) refreshHost();
  }

  async function retry(signal: AbortSignal) {
    const direct = attempts === 1
      ? await resolveMobileAudio(id, anySignal([signal, timeoutSignal(7500)])).catch(() => null)
      : null;
    if (signal.aborted) return;
    clear();
    if (navigator.onLine === false) return recover();
    if (direct) load(direct);
    else refreshHost();
  }

  function recover() {
    if (!wanted || recovery || controls.blocked() || audio.ended) return;
    clear();
    recovery = new AbortController();
    if (navigator.onLine === false) {
      controls.status(true, 'Đang chờ kết nối mạng để phát tiếp…');
      window.addEventListener('online', reconnect, { once: true });
      return;
    }
    if (attempts >= 2) {
      pause();
      failed = true;
      controls.status(false, 'Không tải được bài này. Bấm Phát để thử lại từ vị trí đang nghe.');
      return;
    }
    controls.status(true, null);
    const { signal } = recovery;
    timer = window.setTimeout(() => void retry(signal), ++attempts === 1 ? 400 : 2000);
  }

  function watch() {
    if (wanted && timer === undefined && !recovery && audio.readyState < 3) {
      timer = window.setTimeout(recover, 12000);
    }
  }

  function onPlay() {
    if (audio.paused) return;
    if (buffering) clear();
    wanted = true;
    watch();
  }

  function onPlaying() {
    clear();
    controls.status(false, null);
    // Reset only after sustained playback, not a brief burst from a truncated response.
    if (attempts) timer = window.setTimeout(() => { attempts = 0; timer = undefined; }, 10000);
  }

  function onWaiting() {
    if (buffering || recovery || !wanted) return;
    clear();
    watch();
  }

  function onPause() {
    // The previous song's pause can arrive after the deck is reused.
    if (!buffering && audio.paused && !audio.error && !recovery) {
      wanted = false;
      clear();
    }
  }

  function play() {
    if (buffering) return;
    wanted = true;
    if (native && !audio.src) return startNative();
    if (failed || audio.error) {
      clear();
      failed = false;
      attempts = 0;
      refreshHost();
    } else void audio.play().catch(() => {});
  }

  const events = { error: recover, play: onPlay, playing: onPlaying, waiting: onWaiting,
    loadedmetadata: checkBuffer, progress: checkBuffer, canplay: checkBuffer, canplaythrough: checkBuffer, suspend: checkBuffer,
    stalled: watch, pause: onPause, ended: onPause };
  for (const [name, listener] of Object.entries(events)) audio.addEventListener(name, listener);
  watch();
  return {
    start, startNative, play, pause, get pending() { return buffering || Boolean(recovery); },
    dispose() {
      wanted = false;
      clear();
      for (const [name, listener] of Object.entries(events)) audio.removeEventListener(name, listener);
    },
  };
}
