import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { FastForward, Heart, Pause, Play, Rewind, Video } from 'lucide-react';
import type { PlayerStyle, Song } from '../types/music';
import { ArtworkThumb } from './MochyIcons';

const clockFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });

function BedsideClock({ preview }: { preview: boolean }) {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    if (preview) return;
    const timer = window.setInterval(() => setTime(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [preview]);
  return <time className="bedside-clock" dateTime={time.toISOString()}>{clockFormat.format(time)}</time>;
}

export function ExtraPlayerStyle({ style, track, playing, liked, time, duration, progress, lyric, upNext,
  preview, videoActive, openVideo, onPlay, onPrev, onNext, onLike, onSeek, onLyrics, formatTime }: {
  style: PlayerStyle;
  track: Song;
  playing: boolean;
  liked: boolean;
  time: number;
  duration: number;
  progress: number;
  lyric: ReactNode;
  upNext?: string;
  preview: boolean;
  videoActive: boolean;
  openVideo: () => void;
  onPlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLike: () => void;
  onSeek: (position: number) => void;
  onLyrics: () => void;
  formatTime: (position: number) => string;
}) {
  const smallTrack = (
    <div className="extra-track">
      <ArtworkThumb src={track.thumbnail} alt="" size={58} rounded="12px" />
      <div><h2 className="fp-title">{track.title}</h2><p className="fp-artist">{track.artist}</p></div>
    </div>
  );
  const controls = (
    <div className="extra-controls">
      <button type="button" className="vc-btn" onClick={onLike} aria-label="Yêu thích" aria-pressed={liked}>
        <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
      </button>
      <button type="button" className="vc-btn" onClick={onPrev} aria-label="Bài trước"><Rewind size={24} fill="currentColor" /></button>
      <button type="button" className="vc-btn" onClick={onPlay} aria-label={playing ? 'Tạm dừng' : 'Phát'}>
        {playing ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}
      </button>
      <button type="button" className="vc-btn" onClick={onNext} aria-label="Bài tiếp theo"><FastForward size={24} fill="currentColor" /></button>
    </div>
  );
  const seek = (
    <div className="extra-seek">
      <input type="range" className="mochy-slider" aria-label="Vị trí phát" min={0} max={duration || 1}
        step={0.1} value={Math.min(time, duration || 1)} onChange={event => onSeek(Number(event.target.value))}
        style={{ '--pct': `${progress}%` } as CSSProperties} />
      <div className="fp-times"><span>{formatTime(time)}</span><span>{formatTime(duration)}</span></div>
    </div>
  );
  const lyricStage = (
    <button type="button" className="extra-live-lyric" onClick={onLyrics}>
      {lyric || track.title}
      {upNext && <small>{upNext}</small>}
    </button>
  );

  if (style === 'video') return (
    <div className="fp-main extra-player fp-video">
      <div className="extra-video-stage">
        {!videoActive && <>
          <ArtworkThumb highResolution src={track.thumbnail} alt="" size={360} rounded="20px" />
          {!track.isLocal && <button type="button" className="pill-btn primary" onClick={openVideo}><Video size={19} /> Phát video</button>}
        </>}
      </div>
      {lyricStage}{smallTrack}{seek}{controls}
    </div>
  );

  if (style === 'bedside' || style === 'bedsideTiles') return (
    <div className={`fp-main extra-player fp-${style}`}>
      <section className="extra-clock-tile">
        <BedsideClock preview={preview} />
        {style === 'bedsideTiles' && lyricStage}
      </section>
      <section className="extra-music-tile">
        {style === 'bedsideTiles' && <ArtworkThumb highResolution src={track.thumbnail} alt="" size={184} rounded="18px" />}
        {smallTrack}{seek}{controls}
      </section>
    </div>
  );

  return (
    <div className={`fp-main extra-player ${style === 'lyrics' ? 'fp-lyrics-stage' : 'fp-timeline'}`}>
      {style === 'timeline' ? smallTrack : lyricStage}
      <div className="timeline-numerals" aria-hidden="true" style={{ '--pct': `${progress}%` } as CSSProperties}>
        <span>{formatTime(time)}</span><span>{formatTime(Math.max(0, duration - time))}</span>
      </div>
      {style === 'lyrics' && smallTrack}
      {seek}{controls}
    </div>
  );
}
