import React from 'react';
import { MoreVertical } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import type { Song } from '../types/music';
import { ArtworkThumb } from './MochyIcons';

interface SongRowProps {
  song: Song;
  queue?: Song[];
  indexLabel?: number;
  onOpenMenu?: (song: Song) => void;
  display?: Pick<Song, 'title' | 'artist' | 'durationText'>;
}

export const SongRow: React.FC<SongRowProps> = ({ song, queue, indexLabel, onOpenMenu, display = song }) => {
  const { currentSong, isPlaying, playSong, togglePlay } = usePlayer();
  const isCurrent = currentSong?.id === song.id;

  const handleClick = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      playSong(song, queue);
    }
  };

  return (
    <div className={`song-row ${isCurrent ? 'is-current' : ''}`} onClick={handleClick}>
      {typeof indexLabel === 'number' && (
        <span className="song-index">{isCurrent && isPlaying ? '▶' : indexLabel}</span>
      )}
      <div className="song-thumb-wrap">
        <ArtworkThumb src={song.thumbnail} alt={song.title} size={48} rounded="10px" />
        {isCurrent && (
          <div className={`eq-bars ${isPlaying ? 'playing' : ''}`}>
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
      <div className="song-meta">
        <div className="song-title">{display.title}</div>
        <div className="song-sub">
          {song.id.startsWith('sc:') && 'SoundCloud • '}{display.artist}
          {display.durationText ? ` • ${display.durationText}` : ''}
        </div>
      </div>
      {onOpenMenu && (
        <button
          type="button"
          className="icon-btn"
          aria-label="More options"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(song);
          }}
        >
          <MoreVertical size={18} />
        </button>
      )}
    </div>
  );
};
