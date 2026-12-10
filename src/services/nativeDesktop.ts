import { useEffect } from 'react';
import type { Song } from '../types/music';

declare global { interface Window { __HARUNA_RUST__?: boolean } }
export const isRustDesktop = () => window.__HARUNA_RUST__ === true;

// Rust owns Windows SMTC so WebView2 doesn't create a second, drifting session.
export function useNativeMedia(song: Song | null, playing: boolean, duration: number,
  getTime: () => number, toggle: () => void, next: () => void, previous: () => void,
  seek: (seconds: number) => void) {
  useEffect(() => {
    if (!isRustDesktop()) return;
    const control = (event: Event) => {
      const { action, time } = (event as CustomEvent<{ action: string; time?: number }>).detail;
      switch (action) {
        case 'play': if (!playing) toggle(); break;
        case 'pause': if (playing) toggle(); break;
        case 'toggle': toggle(); break;
        case 'next': next(); break;
        case 'previous': previous(); break;
        case 'seek': if (Number.isFinite(time)) seek(time!); break;
        case 'seekBy': if (Number.isFinite(time)) seek(getTime() + time!); break;
      }
    };
    let pending = false;
    const sync = () => {
      if (pending) return;
      pending = true;
      void fetch('/desktop/media', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: song?.title ?? '', artist: song?.artist ?? '',
          artwork: song?.thumbnail ?? '', duration: duration || song?.duration || 0,
          position: getTime(), playing: Boolean(song && playing) }),
      }).catch(() => {}).finally(() => { pending = false; });
    };
    window.addEventListener('haruna-media', control);
    sync();
    // Timeline interpolation happens in Windows, no per-animation-frame IPC.
    const timer = playing ? window.setInterval(sync, 1000) : undefined;
    return () => { clearInterval(timer); window.removeEventListener('haruna-media', control); };
  }, [song, playing, duration, getTime, toggle, next, previous, seek]);
}
