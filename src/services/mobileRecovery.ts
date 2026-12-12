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

  function clear() {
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
    void audio.play().catch(() => {
      if (!audio.error && audio.paused && wanted && !recovery) pause();
    });
  }

  function refreshHost() {
    const url = new URL(hosted, location.origin);
    url.searchParams.set('retry', String(Date.now()));
    load(url.href);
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
    if (recovery || !wanted) return;
    clear();
    watch();
  }

  function onPause() {
    if (audio.paused && !audio.error && !recovery) {
      wanted = false;
      clear();
    }
  }

  function play() {
    wanted = true;
    if (failed || audio.error) {
      clear();
      failed = false;
      attempts = 0;
      refreshHost();
    } else void audio.play().catch(() => {});
  }

  const events = { error: recover, play: onPlay, playing: onPlaying, waiting: onWaiting,
    stalled: watch, pause: onPause, ended: onPause };
  for (const [name, listener] of Object.entries(events)) audio.addEventListener(name, listener);
  watch();
  return {
    play, pause, get pending() { return Boolean(recovery); },
    dispose() {
      wanted = false;
      clear();
      for (const [name, listener] of Object.entries(events)) audio.removeEventListener(name, listener);
    },
  };
}
