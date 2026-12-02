import React from 'react';
import { Loader2, Pause, Play, SkipForward } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkThumb } from './MochyIcons';

export const MiniPlayer: React.FC = () => {
  const {
    currentSong,
    isPlaying,
    isLoading,
    currentTime,
    accentColor,
    duration,
    togglePlay,
    nextTrack,
    setPlayerOpen,
  } = usePlayer();

  if (!currentSong) return null;

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="mini-player glass-surface" style={{ '--mini-accent': accentColor } as React.CSSProperties}>
      <div className="mini-progress" style={{ transform: `scaleX(${progress / 100})` }} />
      <button
        type="button"
        className="mini-open"
        onClick={() => setPlayerOpen(true)}
        aria-label={`Mở trình phát: ${currentSong.title}, ${currentSong.artist}`}
      >
        <ArtworkThumb src={currentSong.thumbnail} alt="" size={40} rounded="50%" />
        <span className="mini-meta">
          <span className="mini-title">{currentSong.title}</span>
          <span className="mini-artist">{currentSong.artist}</span>
        </span>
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
