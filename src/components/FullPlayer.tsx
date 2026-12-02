import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  FastForward,
  Rewind,
  Heart,
  ListMusic,
  Music2,
  Loader2,
  Mic2,
  Minus,
  MoreHorizontal,
  Moon,
  Palette,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react';
import { EQ_FREQUENCIES, EQ_PRESETS, usePlayer } from '../context/PlayerContext';
import { fetchLyrics } from '../services/innertube';
import { getLyricOffset, saveLyricOffset } from '../services/storage';
import type { LyricLine, LyricsResult, PlayerStyle } from '../types/music';
import { ArtworkThumb } from './MochyIcons';
import { PlaybackTools } from './PlaybackTools';
import { PlayerStudio } from './PlayerStudio';
import { PlayerQueue } from './PlayerQueue';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

type PlayerTab = 'player' | 'lyrics' | 'queue';

function TimedWords({ line, time, offset }: { line: LyricLine; time: number; offset: number }) {
  const { isPlaying, getPlaybackTime } = usePlayer();
  const container = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const spans = container.current?.querySelectorAll<HTMLElement>('.timed-word');
    if (!spans || !line.words) return;
    const words = line.words;
    let frame = 0;
    function paint() {
      const position = getPlaybackTime() - offset / 1000;
      words.forEach((word, i) => {
        const progress = Math.max(0, Math.min(1, (position - word.start) / (word.end - word.start)));
        spans![i].style.setProperty('--lyric-progress', progress * 100 + '%');
      });
      if (isPlaying) frame = requestAnimationFrame(paint);
    }
    paint();
    return () => cancelAnimationFrame(frame);
  }, [line, offset, isPlaying, getPlaybackTime, time]);
  let cursor = 0;
  return <span ref={container}>{line.words?.map(word => {
    const gap = line.text.slice(cursor, word.from);
    cursor = word.to;
    return <React.Fragment key={word.from}>{gap}<span className="timed-word lyric-sweep">{line.text.slice(word.from, word.to)}</span></React.Fragment>;
  })}{line.text.slice(cursor)}</span>;
}

export const FullPlayer: React.FC = () => {
  const {
    currentSong,
    queue,
    isPlaying,
    isLoading,
    streamError,
    currentTime,
    duration,
    volume,
    repeatMode,
    shuffle,
    isPlayerOpen,
    accentColor,
    settings,
    setPlayerOpen,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    sleepTimer,
    isLiked,
    toggleLike,
    updateSettings,
  } = usePlayer();

  const [tab, setTab] = useState<PlayerTab>('player');
  const [showEq, setShowEq] = useState(false);
  const [showStylePicker, setShowStylePicker] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [readingSong, setReadingSong] = useState<string>();
  const [lyricsEntry, setLyricsEntry] = useState<{ song: typeof currentSong; result: LyricsResult } | null>(null);
  const [offsetEntry, setOffsetEntry] = useState<{ songId: string; milliseconds: number } | null>(null);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const songId = currentSong?.id;
  const storedOffset = useMemo(() => songId ? getLyricOffset(songId) : 0, [songId]);
  const offset = offsetEntry && offsetEntry.songId === songId ? offsetEntry.milliseconds : storedOffset;
  const lyrics = lyricsEntry?.song === currentSong ? lyricsEntry.result : null;
  const recordingDuration = Math.round(duration || currentSong?.duration || 0);

  useEffect(() => {
    if (!currentSong) return;
    let cancelled = false;
    fetchLyrics({ ...currentSong, duration: recordingDuration })
      .then((res) => {
        if (!cancelled) setLyricsEntry({ song: currentSong, result: res });
      })
      .catch(() => {
        if (!cancelled) setLyricsEntry({ song: currentSong, result: { source: 'none', synced: [], plain: '' } });
      });
    return () => {
      cancelled = true;
    };
  }, [currentSong, recordingDuration]);

  const activeLyricIdx = useMemo(() => {
    if (!lyrics?.synced.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (currentTime >= lyrics.synced[i].time + offset / 1000) idx = i;
      else break;
    }
    return idx;
  }, [lyrics, currentTime, offset]);

  const followsLyrics = !readingSong || readingSong !== songId;

  useEffect(() => {
    if (tab === 'lyrics' && isPlayerOpen && !showStylePicker && followsLyrics && activeLyricRef.current) {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      activeLyricRef.current.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, tab, isPlayerOpen, showStylePicker, followsLyrics, songId]);

  if (!isPlayerOpen || !currentSong) return null;

  const changeOffset = (milliseconds: number) => {
    const value = Math.max(-5000, Math.min(5000, milliseconds));
    saveLyricOffset(currentSong.id, value);
    setOffsetEntry({ songId: currentSong.id, milliseconds: value });
  };

  const flagship = settings.playerStyle === 'flagship';
  const pages = (
    <div className="fp-tabs glass-pill" role="group" aria-label="Chế độ xem trình phát">
      <button type="button" aria-pressed={tab === 'player'} onClick={() => setTab('player')} aria-label="Đang phát">
        <Music2 size={16} />
      </button>
      <button type="button" aria-pressed={tab === 'lyrics'} onClick={() => setTab('lyrics')} aria-label="Lời bài hát">
        <Mic2 size={16} />
      </button>
      <button type="button" aria-pressed={tab === 'queue'} onClick={() => setTab('queue')} aria-label={`Hàng đợi (${queue.length})`}>
        <ListMusic size={17} />
      </button>
    </div>
  );

  const liked = isLiked(currentSong.id);
  const playbackError = streamError && (
    <div className="fp-error">
      <div>{streamError}</div>
      {!currentSong.isLocal && /^[\w-]{11}$/.test(currentSong.id) && (
        <a href={`https://www.youtube.com/watch?v=${currentSong.id}`} target="_blank" rel="noopener noreferrer">
          Mở bài trên YouTube
        </a>
      )}
    </div>
  );
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const currentLine = lyrics?.synced[activeLyricIdx];
  const nextLine = lyrics?.synced[activeLyricIdx + 1];
  const lyricTime = currentTime - offset / 1000;
  const lineEnd = nextLine?.time ?? duration - offset / 1000;
  const lineProgress = currentLine && lineEnd > currentLine.time
    ? Math.max(0, Math.min(100, 100 * (lyricTime - currentLine.time) / (lineEnd - currentLine.time)))
    : 100;

  const liveLyric = currentLine?.words?.length ? <TimedWords line={currentLine} time={currentTime} offset={offset} /> : currentLine?.text && (
    <span className="lyric-ink lyric-sweep" style={{ '--lyric-progress': lineProgress + '%' } as React.CSSProperties}>
      {currentLine.text}
    </span>
  );

  const renderStyle = (style: PlayerStyle) => <>
        {style === 'ipod' && (
          <div className="fp-main fp-ipod-shell">
            <div className="ipod-screen">
              <div className="ipod-statusbar">
                <span>Đang phát</span>
                <span>{isPlaying ? '▶' : '❚❚'} <span className="ipod-battery" aria-hidden="true" /></span>
              </div>
              <div className="ipod-nowplaying">
                <ArtworkThumb src={currentSong.thumbnail} alt={currentSong.title} size={88} rounded="6px" />
                <div className="ipod-meta">
                  <div className="ipod-title">{currentSong.title}</div>
                  <div className="ipod-artist">{currentSong.artist}</div>
                  <div className="ipod-album">{currentSong.album || 'Haruna'}</div>
                </div>
              </div>
              <div className="ipod-progress-wrap">
                <span>{formatTime(currentTime)}</span>
                <input type="range" className="ipod-bar" aria-label="Vị trí phát" min={0} max={duration || 1}
                  step={0.5} value={Math.min(currentTime, duration || 1)} onChange={(e) => seekTo(Number(e.target.value))} />
                <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
              </div>
            </div>
            {liveLyric && (
              <button type="button" className="ipod-live-lyric" onClick={() => setTab('lyrics')}>
                {liveLyric}
              </button>
            )}
            <div className="ipod-wheel">
              <button type="button" className="ipod-wheel-btn ipod-menu" onClick={() => setTab('queue')}>MENU</button>
              <button type="button" className="ipod-wheel-btn ipod-prev" onClick={prevTrack} aria-label="Previous">
                <SkipBack size={20} fill="currentColor" />
              </button>
              <button type="button" className="ipod-wheel-btn ipod-next" onClick={nextTrack} aria-label="Next">
                <SkipForward size={20} fill="currentColor" />
              </button>
              <button type="button" className="ipod-wheel-btn ipod-play" onClick={togglePlay} aria-label="Play/Pause">
                {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
              </button>
              <button type="button" className="ipod-center-btn" onClick={togglePlay} aria-label="Select" />
            </div>
            {playbackError}
          </div>
        )}

        {style === 'turntable' && (
          <div className="fp-main fp-turntable-wrap">
            <div className="turntable-stage">
              <div className={`vinyl-disc ${isPlaying ? 'spinning' : ''}`}>
                <div className="vinyl-grooves" />
                <ArtworkThumb src={currentSong.thumbnail} alt={currentSong.title} size={132} rounded="999px" className="vinyl-label" />
                <div className="vinyl-spindle" />
              </div>
              <div className={`tonearm ${isPlaying ? 'engaged' : ''}`} />
              <div className="vertical-controls">
                <button type="button" className={`vc-btn ${liked ? 'liked' : ''}`} onClick={() => toggleLike(currentSong)}>
                  <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
                </button>
                <button type="button" className="vc-btn" onClick={prevTrack}><Rewind size={21} fill="currentColor" /></button>
                <button type="button" className="vc-btn vc-play" onClick={togglePlay}>
                  {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                </button>
                <button type="button" className="vc-btn" onClick={nextTrack}><FastForward size={21} fill="currentColor" /></button>
              </div>
            </div>
            <div className="fp-song-row">
              <div className="fp-song-text">
                <h2 className="fp-title">{currentSong.title}</h2>
                <p className="fp-artist">{currentSong.artist}</p>
              </div>
              <span className="format-badge">{currentSong.isLocal ? 'Tệp trên máy' : 'Trực tuyến'}</span>
            </div>
            {liveLyric && (
              <button type="button" className="turntable-lyric-pill" onClick={() => setTab('lyrics')}>
                {liveLyric}
              </button>
            )}
            {playbackError}
            <div className="fp-progress-wrap">
              <input
                type="range"
                className="mochy-slider"
                min={0}
                max={duration || 1}
                step={0.5}
                value={Math.min(currentTime, duration || 1)}
                style={{ '--pct': `${progressPct}%` } as React.CSSProperties}
                onChange={(e) => seekTo(Number(e.target.value))}
              />
              <div className="fp-times">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>
          </div>
        )}

        {style === 'poster' && (
          <div className="fp-main fp-poster-wrap">
            <div className="poster-art-card">
              <ArtworkThumb src={currentSong.thumbnail} alt={currentSong.title} size={320} rounded="24px" className="poster-art-img" />
              <div className="poster-fade" />
            </div>
            <div className="poster-body">
              <button type="button" className="poster-lyric-big" onClick={() => setTab('lyrics')}>
                {liveLyric || currentSong.title}
              </button>
              <div className="vertical-controls">
                <button type="button" className={`vc-btn ${liked ? 'liked' : ''}`} onClick={() => toggleLike(currentSong)}>
                  <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
                </button>
                <button type="button" className="vc-btn" onClick={prevTrack}><Rewind size={21} fill="currentColor" /></button>
                <button type="button" className="vc-btn vc-play" onClick={togglePlay}>
                  {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                </button>
                <button type="button" className="vc-btn" onClick={nextTrack}><FastForward size={21} fill="currentColor" /></button>
              </div>
            </div>
            <div className="poster-meta">
              <div className="fp-artist">{currentSong.artist}</div>
              <div className="fp-title" style={{ fontSize: 15 }}>{currentSong.title}</div>
            </div>
            {playbackError}
          </div>
        )}

        {(style === 'classic' || style === 'flagship' || !style) && (
          <div className={`fp-main ${style === 'flagship' ? 'fp-flagship' : ''}`}>
            <div className={`fp-art-wrap ${isPlaying ? 'playing' : 'paused'}`}>
              <ArtworkThumb src={currentSong.thumbnail} alt={currentSong.title} size={300} rounded="20px" className="fp-art" />
            </div>

            <div className="fp-song-row">
              <div className="fp-song-text">
                <h2 className="fp-title">{currentSong.title}</h2>
                <p className="fp-artist">{currentSong.artist}</p>
              </div>
              <button
                type="button"
                className={`icon-btn like-btn ${liked ? 'liked' : ''}`}
                onClick={() => toggleLike(currentSong)}
                aria-label="Like song"
              >
                <Heart size={22} fill={liked ? 'currentColor' : 'none'} />
              </button>
            </div>

            {playbackError}

            <div className="fp-progress-wrap">
              <input
                type="range"
                className="mochy-slider"
                min={0}
                max={duration || 1}
                step={0.5}
                value={Math.min(currentTime, duration || 1)}
                style={{ '--pct': `${progressPct}%` } as React.CSSProperties}
                onChange={(e) => seekTo(Number(e.target.value))}
              />
              <div className="fp-times">
                <span>{formatTime(currentTime)}</span>
                <span className="format-badge">{currentSong.isLocal ? 'Tệp trên máy' : 'Trực tuyến'}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            <div className="fp-controls">
              <button
                type="button"
                className={`icon-btn fp-playmode ${shuffle ? 'active-accent' : ''}`}
                onClick={toggleShuffle}
                aria-label="Shuffle"
              >
                <Shuffle size={20} />
              </button>
              <button type="button" className="icon-btn" onClick={prevTrack} aria-label="Previous">
                {style === 'flagship' ? <Rewind size={34} fill="currentColor" /> : <SkipBack size={28} fill="currentColor" />}
              </button>
              <button type="button" className="fp-play-btn" onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
                {isLoading ? (
                  <Loader2 size={28} className="spin" />
                ) : isPlaying ? (
                  <Pause size={28} fill="currentColor" />
                ) : (
                  <Play size={28} fill="currentColor" style={{ marginLeft: 3 }} />
                )}
              </button>
              <button type="button" className="icon-btn" onClick={nextTrack} aria-label="Next">
                {style === 'flagship' ? <FastForward size={34} fill="currentColor" /> : <SkipForward size={28} fill="currentColor" />}
              </button>
              <button
                type="button"
                className={`icon-btn fp-playmode ${repeatMode !== 'off' ? 'active-accent' : ''}`}
                onClick={cycleRepeat}
                aria-label="Repeat"
              >
                {repeatMode === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
              </button>
            </div>

            <div className="fp-volume">
              <Volume2 size={18} />
              <input
                type="range"
                className="mochy-slider"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                style={{ '--pct': `${volume * 100}%` } as React.CSSProperties}
                onChange={(e) => setVolume(Number(e.target.value))}
              />
            </div>

            {lyrics?.synced && lyrics.synced.length > 0 && (
              <button type="button" className="fp-inline-lyrics" onClick={() => setTab('lyrics')}>
                <div className="fp-inline-lyric-curr">
                  {liveLyric || lyrics.synced[0].text}
                </div>
                {activeLyricIdx >= 0 && lyrics.synced[activeLyricIdx + 1] && (
                  <div className="fp-inline-lyric-next">
                    {lyrics.synced[activeLyricIdx + 1].text}
                  </div>
                )}
              </button>
            )}
          </div>
        )}

  </>;
  if (showStylePicker) return (
    <PlayerStudio initial={settings.playerStyle} accent={accentColor} renderStyle={renderStyle}
      tone={settings.playerTone ?? 100} onClose={() => setShowStylePicker(false)}
      onApply={(playerStyle, playerTone) => {
        updateSettings({ playerStyle, playerTone });
        setTab('player');
        setShowStylePicker(false);
      }} />
  );

  return (
    <div
      className={`full-player${flagship ? ' full-player-flagship' : ''}`}
      style={{ '--player-accent': accentColor, '--cover-tone': (settings.playerTone ?? 100) / 100 } as React.CSSProperties}
    >
      <div className="fp-inner">
        <div className="fp-topbar">
          <button type="button" className="icon-btn" onClick={() => setPlayerOpen(false)} aria-label="Minimize player">
            <ChevronDown size={24} />
          </button>

          {flagship ? <span className="fp-handle" aria-hidden="true" /> : pages}

          <div className="fp-top-actions">
            <button
              type="button"
              className={`icon-btn ${showStylePicker ? 'active-accent' : ''}`}
              onClick={() => {
                setShowStylePicker((v) => !v);
                setShowEq(false);
                setShowTools(false);
              }}
              aria-label="Kiểu giao diện"
              title="Kiểu giao diện"
            >
              <Palette size={20} />
            </button>
            <button
              type="button"
              className={`icon-btn ${showEq ? 'active-accent' : ''}`}
              onClick={() => {
                setShowEq((v) => !v);
                setShowStylePicker(false);
                setShowTools(false);
              }}
              aria-label="Equalizer"
            >
              <SlidersHorizontal size={20} />
            </button>
            <button
              type="button"
              className={'icon-btn' + (showTools || sleepTimer ? ' active-accent' : '')}
              aria-label="Tùy chọn phát"
              aria-expanded={showTools}
              aria-controls={showTools ? 'playback-tools' : undefined}
              onClick={() => {
                setShowTools((open) => !open);
                setShowEq(false);
                setShowStylePicker(false);
              }}
            >
              {sleepTimer ? <Moon size={20} /> : <MoreHorizontal size={20} />}
            </button>
          </div>
        </div>

        {showTools && <PlaybackTools onClose={() => setShowTools(false)} />}

        {showEq && (
          <div className="eq-drawer glass-surface">
            <div className="eq-drawer-head">
              <span>5-Band Equalizer</span>
              <label className="switch-label">
                <input
                  type="checkbox"
                  checked={settings.eqEnabled}
                  onChange={(e) => updateSettings({ eqEnabled: e.target.checked })}
                />
                <span>{settings.eqEnabled ? 'On' : 'Off'}</span>
              </label>
            </div>
            <div className="eq-presets">
              {EQ_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  className="chip-btn"
                  onClick={() => updateSettings({ eqEnabled: true, eqGains: p.gains })}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="eq-sliders">
              {EQ_FREQUENCIES.map((freq, idx) => (
                <div key={freq} className="eq-band">
                  <span className="eq-val">{settings.eqGains[idx] > 0 ? `+${settings.eqGains[idx]}` : settings.eqGains[idx]}dB</span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={settings.eqGains[idx]}
                    onChange={(e) => {
                      const next = [...settings.eqGains] as [number, number, number, number, number];
                      next[idx] = Number(e.target.value);
                      updateSettings({ eqEnabled: true, eqGains: next });
                    }}
                  />
                  <span className="eq-freq">{freq >= 1000 ? `${freq / 1000}k` : freq}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'player' && renderStyle(settings.playerStyle)}

        {tab === 'lyrics' && (
          <div className="fp-lyrics">
            {!lyrics ? (
              <div className="center-state">
                <Loader2 size={26} className="spin" />
                <span>Đang tải lời bài hát…</span>
              </div>
            ) : lyrics?.synced.length ? (
              <>
                <div className="lyrics-offset" role="group" aria-label="Căn thời gian lời bài hát">
                  <span>Căn thời gian</span>
                  <button type="button" className="icon-btn" aria-label="Hiện lời sớm hơn 100 mili giây"
                    disabled={offset <= -5000} onClick={() => changeOffset(offset - 100)}>
                    <Minus size={16} />
                  </button>
                  <output>{offset > 0 ? '+' : ''}{offset} ms</output>
                  <button type="button" className="icon-btn" aria-label="Hiện lời muộn hơn 100 mili giây"
                    disabled={offset >= 5000} onClick={() => changeOffset(offset + 100)}>
                    <Plus size={16} />
                  </button>
                  <button type="button" className="chip-btn" disabled={offset === 0} onClick={() => changeOffset(0)}>
                    Đặt lại
                  </button>
                </div>
                <div className="lyrics-scroll lyrics-timed"
                  onWheel={() => setReadingSong(songId)}
                  onTouchMove={() => setReadingSong(songId)}>
                  {!followsLyrics && (
                    <button className="pill-btn lyrics-follow" type="button" onClick={() => setReadingSong(undefined)}>
                      Về dòng đang hát
                    </button>
                  )}
                {lyrics.synced.map((line, i) => {
                  if (!line.text) return null;
                  const isActive = i === activeLyricIdx;
                  return (
                    <button
                      key={`${line.time}-${i}`}
                      ref={isActive ? activeLyricRef : undefined}
                      type="button"
                      className={`lyric-line ${isActive ? 'active' : i < activeLyricIdx ? 'past' : ''}`}
                      aria-current={isActive ? 'true' : undefined}
                      style={isActive ? { '--lyric-progress': lineProgress + '%' } as React.CSSProperties : undefined}
                      onClick={() => {
                        seekTo(line.time + offset / 1000);
                        setReadingSong(undefined);
                      }}
                    >
                      {isActive ? liveLyric : <span className="lyric-ink">{line.text}</span>}
                    </button>
                  );
                })}
                  <div className="lyrics-footer">Lời bài hát từ LRCLIB</div>
                </div>
              </>
            ) : lyrics?.plain ? (
              <div className="lyrics-scroll plain">
                <pre>{lyrics.plain}</pre>
                <div className="lyrics-footer">Lyrics provided by LrcLib</div>
              </div>
            ) : (
              <div className="center-state">
                <Mic2 size={32} />
                <span>No lyrics found for this track</span>
              </div>
            )}
          </div>
        )}

        {tab === 'queue' && <PlayerQueue />}
        {flagship && <div className="fp-bottom-bar">{pages}</div>}
      </div>
    </div>
  );
};
