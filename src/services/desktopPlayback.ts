import { isAudioStream } from './apiUrl';

// Chromium can keep a media request pending indefinitely without firing error.
// Only monitor a requested start or a buffer underrun, never normal playback.
export function watchDesktopPlayback(audio: HTMLAudioElement, active: () => boolean, stalled: () => void) {
  let timer: number | undefined;
  let from = 0;

  function clear() {
    window.clearTimeout(timer);
    timer = undefined;
  }

  function watch() {
    if (timer !== undefined || audio.paused || !active() || !isAudioStream(audio.src)) return;
    const source = audio.src;
    from = audio.currentTime;
    timer = window.setTimeout(() => {
      timer = undefined;
      if (!active() || source !== audio.src || audio.paused || audio.ended || audio.error) return;
      if (audio.currentTime <= from + 0.05 || audio.readyState < 3) stalled();
    }, new URL(source).searchParams.has('retry') ? 12000 : 6000);
  }

  function progress() {
    if (timer !== undefined && audio.readyState >= 3 && audio.currentTime > from + 0.05) clear();
  }

  const events = { play: watch, waiting: watch, timeupdate: progress, pause: clear, ended: clear,
    emptied: clear, error: clear, seeking: watch, seeked: watch };
  for (const [name, fn] of Object.entries(events)) audio.addEventListener(name, fn);
  return () => {
    clear();
    for (const [name, fn] of Object.entries(events)) audio.removeEventListener(name, fn);
  };
}
