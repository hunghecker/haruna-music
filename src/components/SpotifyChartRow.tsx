import { ArtworkThumb } from './MochyIcons';
import { SongRow } from './SongRow';
import type { CatalogTrack } from '../services/albumImport';
import type { Song } from '../types/music';

interface SpotifyChartRowProps {
  track: CatalogTrack;
  song?: Song;
  rank: number;
  queue: Song[];
  matchingDone: boolean;
  onOpenMenu: (song: Song) => void;
}

export function SpotifyChartRow({ track, song, rank, queue, matchingDone, onOpenMenu }: SpotifyChartRowProps) {
  const seconds = Math.floor(track.duration);
  const durationText = seconds > 0
    ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    : undefined;
  if (song) return <SongRow song={song} display={{ ...track, durationText }} queue={queue}
    indexLabel={rank} onOpenMenu={onOpenMenu} />;

  return <div className="song-row chart-unavailable">
    <span className="song-index">{rank}</span>
    <div className="song-thumb-wrap"><ArtworkThumb alt="" /></div>
    <div className="song-meta">
      <div className="song-title">{track.title}</div>
      <div className="song-sub">
        {track.artist}{durationText && ` • ${durationText}`}{matchingDone && ' · Chưa có bản phát'}
      </div>
    </div>
  </div>;
}
