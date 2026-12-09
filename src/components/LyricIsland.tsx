import { useEffect, useRef } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
import { usePlaybackTime, usePlayer } from '../context/PlayerContext';
import type { LyricLine } from '../types/music';
import { ArtworkThumb } from './MochyIcons';
import { TimedWords } from './TimedWords';

export function LyricIsland({ line, nextLine, offset }: {
  line?: LyricLine;
  nextLine?: LyricLine;
  offset: number;
}) {
  const { currentSong, isPlaying, isLoading, accentColor, duration, togglePlay, setPlayerOpen } = usePlayer();
  const time = usePlaybackTime(!line?.words?.length || !isPlaying);
  const viewport = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (viewport.current) viewport.current.scrollLeft = 0;
  }, [currentSong?.id, line]);
  if (!currentSong) return null;
  const position = time - offset / 1000;
  const end = nextLine?.time ?? duration;
  const progress = line && end > line.time
    ? Math.max(0, Math.min(100, (position - line.time) / (end - line.time) * 100)) : 0;

  return <aside className="lyric-island glass-pill"
    style={{ '--island-accent': accentColor } as React.CSSProperties} aria-label="Dynamic Island lời bài hát">
    <button type="button" className="island-open" onClick={() => setPlayerOpen(true)}
      aria-label={`Mở lời bài hát · ${currentSong.title}, ${currentSong.artist}`}>
      <ArtworkThumb src={currentSong.thumbnail} alt="" size={38} rounded="50%" />
      <span className="island-content">
        <span className="island-caption">{currentSong.title} · {currentSong.artist}</span>
        <span className="island-lyric" ref={viewport}>
          <span className="island-line" key={`${currentSong.id}:${line?.time ?? 'intro'}`}>
            {line?.text ? line.words?.length
              ? <TimedWords line={line} time={time} offset={offset} followActiveWord />
              : <span className="lyric-sweep" style={{ '--lyric-progress': progress + '%' } as React.CSSProperties}>{line.text}</span>
              : <span className="island-fallback">{isLoading ? 'Đang tải bài hát…' : currentSong.artist}</span>}
          </span>
        </span>
      </span>
    </button>
    <button type="button" className="icon-btn island-play" onClick={togglePlay}
      aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}>
      {isLoading ? <Loader2 size={18} className="spin" /> : isPlaying
        ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
    </button>
  </aside>;
}
