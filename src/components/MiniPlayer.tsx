import React from 'react';
import { Loader2, Pause, Play, SkipForward } from 'lucide-react';
import { usePlaybackTime, usePlayer } from '../context/PlayerContext';
import { ArtworkThumb } from './MochyIcons';
import { SongCarousel, useSongCarousel } from './SongCarousel';

function MiniProgress({ duration }: { duration: number }) {
  const currentTime = usePlaybackTime();
  const fraction = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  return <div className="mini-progress" style={{ transform: `scaleX(${fraction})` }} />;
}

export const MiniPlayer: React.FC = () => {
  const {
    currentSong,
    queueIndex,
    isPlaying,
    isLoading,
    streamError,
    accentColor,
    duration,
    togglePlay,
    nextTrack,
    setPlayerOpen,
  } = usePlayer();
  const carousel = useSongCarousel(currentSong, queueIndex);

  if (!currentSong) return null;

  return (
    <div className="mini-player glass-surface" style={{ '--mini-accent': accentColor } as React.CSSProperties}>
      <MiniProgress duration={duration} />
      <button
        type="button"
        className="mini-open"
        onClick={() => setPlayerOpen(true)}
        aria-label={`Mở trình phát: ${currentSong.title}, ${currentSong.artist}`}
      >
        <SongCarousel as="span" song={currentSong} transition={carousel} className="mini-track-carousel" renderSong={song => (
          <span className="mini-track">
            <ArtworkThumb src={song.thumbnail} alt="" size={40} rounded="50%" />
            <span className="mini-meta">
              <span className="mini-title">{song.title}</span>
              <span className="mini-artist">{['mobile', 'desktop'].includes(import.meta.env.MODE) && streamError
                ? isLoading ? 'Đang chờ mạng…' : 'Bấm Phát để thử lại' : song.artist}</span>
            </span>
          </span>
        )} />
      </button>
      <div className="mini-controls">
        <button type="button" className="icon-btn" onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
          {isLoading ? (
            <Loader2 size={20} className="spin" />
          ) : isPlaying ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={20} fill="currentColor" />
          )}
        </button>
        <button type="button" className="icon-btn" onClick={nextTrack} aria-label="Next">
          <SkipForward size={20} />
        </button>
      </div>
    </div>
  );
};
