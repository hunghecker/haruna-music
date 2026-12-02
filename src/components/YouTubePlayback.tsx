import { useEffect, useRef } from 'react';

export interface YouTubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setVolume(percent: number): void;
  destroy(): void;
}

type PlayerEvent = { target: YouTubePlayer; data: number };
type PlayerApi = {
  Player: new (element: HTMLIFrameElement, options: {
    events: { onReady: (event: PlayerEvent) => void; onStateChange: (event: PlayerEvent) => void; onError: (event: PlayerEvent) => void };
  }) => YouTubePlayer;
};
type YouTubeWindow = Window & { YT?: PlayerApi; onYouTubeIframeAPIReady?: () => void };
let loadingApi: Promise<PlayerApi> | undefined;

function loadPlayerApi() {
  const host = window as YouTubeWindow;
  if (host.YT?.Player) return Promise.resolve(host.YT);
  loadingApi ??= new Promise<PlayerApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    host.onYouTubeIframeAPIReady = () => {
      if (host.YT?.Player) resolve(host.YT);
    };
    script.onerror = () => {
      script.remove();
      loadingApi = undefined;
      reject(new Error('YouTube IFrame API unavailable'));
    };
    document.head.append(script);
  });
  return loadingApi;
}

export function YouTubePlayback({ id, title, start, autoplay, onReady, onState, onError, onClose }: {
  id: string;
  title: string;
  start: number;
  autoplay: boolean;
  onReady: (player: YouTubePlayer | null) => void;
  onState: (state: number) => void;
  onError: () => void;
  onClose: () => void;
}) {
  const mount = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = mount.current;
    if (!container) return;
    let player: YouTubePlayer | undefined;
    let disposed = false;
    const iframe = document.createElement('iframe');
    const params = new URLSearchParams({ enablejsapi: '1', origin: location.origin, playsinline: '1',
      start: String(Math.floor(start)), autoplay: autoplay ? '1' : '0' });
    iframe.src = `https://www.youtube.com/embed/${id}?${params}`;
    iframe.title = title;
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    container.append(iframe);
    void loadPlayerApi().then(api => {
      if (disposed) return;
      player = new api.Player(iframe, { events: {
        onReady: event => { if (!disposed) onReady(event.target); },
        onStateChange: event => { if (!disposed) onState(event.data); },
        onError: () => { if (!disposed) onError(); },
      } });
    }).catch(() => { if (!disposed) onError(); });
    return () => {
      disposed = true;
      onReady(null);
      player?.destroy();
      iframe.remove();
    };
  }, [id, title, start, autoplay, onReady, onState, onError]);
  return (
    <aside className="youtube-playback" aria-label="Trình phát YouTube">
      <div className="youtube-playback-header">
        <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">Mở trên YouTube</a>
        <button type="button" className="pill-btn" onClick={onClose}>Đóng video</button>
      </div>
      <div ref={mount} />
    </aside>
  );
}
