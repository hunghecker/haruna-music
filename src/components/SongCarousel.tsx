import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import type { Song } from '../types/music';

type Release = { distance: number; direction: number };

export function useSongCarousel(song: Song | null, index: number, released?: { current: Release | null }) {
  const previous = useRef({ song, index });
  const timeout = useRef<number | undefined>(undefined);
  const [transition, setTransition] = useState<{ from: Song; to: string; direction: number; start: number } | null>(null);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { song, index };
    if (!song || !last.song || last.song.id === song.id) return;
    window.clearTimeout(timeout.current);
    const release = released?.current;
    if (released) released.current = null;
    setTransition({ from: last.song, to: song.id, direction: release?.direction ?? (index < last.index ? -1 : 1),
      start: release?.distance ?? 0 });
    timeout.current = window.setTimeout(() => setTransition(null), 340);
  }, [song, index, released]);
  useLayoutEffect(() => () => window.clearTimeout(timeout.current), []);
  return song && transition?.to === song.id ? transition : null;
}

export function SongCarousel({ song, transition, renderSong, className = '', drag = 0, neighbor, as: Frame = 'div' }: {
  song: Song;
  transition: ReturnType<typeof useSongCarousel>;
  renderSong: (song: Song) => ReactNode;
  className?: string;
  drag?: number;
  neighbor?: Song;
  as?: 'div' | 'span';
}) {
  const direction = drag ? (drag < 0 ? 1 : -1) : transition?.direction ?? 1;
  const other = drag ? neighbor : transition?.from;
  return (
    <Frame className={`song-carousel ${className}`} style={{
      '--song-direction': direction, '--song-drag': `${drag * 100}%`,
      '--song-start': `${(transition?.start ?? 0) * 100}%`,
    } as CSSProperties}>
      {other && (
        <Frame key={`other-${other.id}`} className={`song-carousel-other ${drag ? 'song-carousel-neighbor' : 'song-carousel-leaving'}`} aria-hidden="true">
          {renderSong(other)}
        </Frame>
      )}
      <Frame key={song.id} className={transition && !drag ? 'song-carousel-current song-carousel-entering' : 'song-carousel-current'}>
        {renderSong(song)}
      </Frame>
    </Frame>
  );
}

export function useSongSwipe(previous: Song | undefined, next: Song | undefined, onSkip: (direction: number) => void) {
  const pointer = useRef<{ id: number; x: number; y: number; horizontal: boolean } | null>(null);
  const released = useRef<Release | null>(null);
  const [drag, setDrag] = useState(0);
  const reset = () => {
    pointer.current = null;
    setDrag(0);
  };
  return {
    drag,
    released,
    neighbor: drag < 0 ? next : previous,
    handlers: {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        if (!event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest('button, input, a')) return;
        pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false };
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const active = pointer.current;
        if (!active || active.id !== event.pointerId) return;
        const dx = event.clientX - active.x;
        const dy = event.clientY - active.y;
        if (!active.horizontal && Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (!active.horizontal && Math.abs(dy) > Math.abs(dx)) {
          reset();
          return;
        }
        if (!active.horizontal) {
          active.horizontal = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        const page = dx / Math.max(event.currentTarget.clientWidth, 1);
        setDrag(Math.max(-0.95, Math.min(0.95, page * ((dx < 0 ? next : previous) ? 1 : 0.18))));
      },
      onPointerUp(event: PointerEvent<HTMLElement>) {
        const active = pointer.current;
        if (!active || active.id !== event.pointerId) return;
        const travel = event.clientX - active.x;
        const threshold = Math.min(72, event.currentTarget.clientWidth * 0.24);
        reset();
        if (!active.horizontal || Math.abs(travel) < threshold) return;
        const direction = travel < 0 ? 1 : -1;
        if (direction === 1 ? !next : !previous) return;
        released.current = { distance: drag, direction };
        onSkip(direction);
      },
      onPointerCancel: reset,
      onLostPointerCapture: reset,
    },
  };
}
