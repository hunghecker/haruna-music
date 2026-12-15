import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Dices, Loader2, Play, RefreshCw } from 'lucide-react';
import { ArtworkThumb, HarunaLogo } from '../components/MochyIcons';
import { SongRow } from '../components/SongRow';
import { SoundCloudPicks } from '../components/SoundCloudPicks';
import { SpotifyChartRow } from '../components/SpotifyChartRow';
import { usePlayer } from '../context/PlayerContext';
import { loadHomeRecommendations } from '../services/homeRecommendations';
import { fetchSpotifyVietnamChart, matchSpotifyChartTracks, SPOTIFY_VIETNAM_CHART, type CatalogTrack } from '../services/albumImport';
import { fetchBrowseDetail, VIETNAM_TOP_SONGS_BROWSE_ID } from '../services/innertube';
import { getLikedSongs, getPlayHistory } from '../services/storage';
import type { HomeSection, MoodChip, Song } from '../types/music';

interface HomeScreenProps {
  onOpenBrowse: (browseId: string) => void;
  onOpenMenu: (song: Song) => void;
}

const SPOTIFY_REFRESH_INTERVAL = 15 * 60_000;

export const HomeScreen: React.FC<HomeScreenProps> = ({ onOpenBrowse, onOpenMenu }) => {
  const { settings, history, likedSongs, playSong } = usePlayer();
  const [chips, setChips] = useState<MoodChip[]>([]);
  const [selectedChip, setSelectedChip] = useState<string | null>(null);
  const [sections, setSections] = useState<HomeSection[]>([]);
  const [topSongs, setTopSongs] = useState<Song[]>([]);
  const [spotifyTracks, setSpotifyTracks] = useState<CatalogTrack[]>([]);
  const [spotifyMatches, setSpotifyMatches] = useState<{ tracks: CatalogTrack[]; songs: Array<Song | undefined> }>();
  const [spotifyStatus, setSpotifyStatus] = useState('Đang tải bảng xếp hạng Spotify…');
  const [homeRefresh, setHomeRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updateMessage, setUpdateMessage] = useState('');
  const activeRequest = useRef<AbortController | null>(null);
  const feed = useRef<{ mood?: string; sections: HomeSection[] }>({ sections: [] });
  const updatedAt = useRef(0);

  const [gachaRolling, setGachaRolling] = useState(false);
  const [gachaLanded, setGachaLanded] = useState(false);
  const gachaTrackRef = useRef<HTMLDivElement>(null);
  const gachaOffset = useRef(0);
  const gachaFrame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(gachaFrame.current), []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchBrowseDetail(VIETNAM_TOP_SONGS_BROWSE_ID, false, controller.signal)
      .then(({ songs }) => { if (!controller.signal.aborted) setTopSongs(songs); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let request: AbortController | undefined;
    let lastChecked = 0;
    const refresh = async () => {
      if (request) return;
      request = new AbortController();
      const { signal } = request;
      lastChecked = Date.now();
      try {
        const preview = (await fetchSpotifyVietnamChart(signal)).slice(0, 8);
        if (signal.aborted) return;
        setSpotifyTracks(previous => JSON.stringify(previous) === JSON.stringify(preview) ? previous : preview);
        setSpotifyStatus('');
      } catch {
        if (!signal.aborted) setSpotifyStatus('Chưa thể tải bản cập nhật Spotify.');
      } finally {
        request = undefined;
      }
    };
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastChecked >= SPOTIFY_REFRESH_INTERVAL) void refresh();
    };
    void refresh();
    const timer = window.setInterval(refreshIfVisible, SPOTIFY_REFRESH_INTERVAL);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      request?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [homeRefresh]);

  useEffect(() => {
    if (!spotifyTracks.length) return;
    const controller = new AbortController();
    void matchSpotifyChartTracks(spotifyTracks, controller.signal)
      .then(songs => {
        if (!controller.signal.aborted) setSpotifyMatches({ tracks: spotifyTracks, songs });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [spotifyTracks]);

  const spotifySongs = spotifyMatches?.tracks === spotifyTracks ? spotifyMatches.songs : [];
  const spotifyQueue = spotifySongs.filter((song): song is Song => Boolean(song));
  const [pointerKick, setPointerKick] = useState(false);

  const gachaPool = useMemo(() => {
    const map = new Map<string, Song>();
    for (const s of [...history, ...likedSongs]) map.set(s.id, s);
    for (const sec of sections) {
      for (const it of sec.items) {
        if (it.kind === 'song') map.set(it.song.id, it.song);
      }
    }
    return Array.from(map.values());
  }, [history, likedSongs, sections]);

  const gachaReelItems = useMemo(() => {
    if (gachaPool.length === 0) return [];
    const base = gachaPool.slice(0, 12);
    // Repeat items to form a long vertical reel
    return [...base, ...base, ...base, ...base];
  }, [gachaPool]);

  const playGachaSound = (type: 'tick' | 'win') => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (type === 'tick') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(680, ctx.currentTime);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
        osc.start();
        osc.stop(ctx.currentTime + 0.04);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08);
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.16);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
        osc.start();
        osc.stop(ctx.currentTime + 0.46);
      }
      setTimeout(() => ctx.close().catch(() => {}), 600);
    } catch {
      // AudioContext optional
    }
  };

  const handleGacha = () => {
    if (gachaRolling) return;
    if (gachaPool.length === 0) {
      const firstCard = sections.flatMap((s) => s.items).find((it) => it.kind === 'card');
      if (firstCard && firstCard.kind === 'card') onOpenBrowse(firstCard.card.id);
      return;
    }

    const baseCount = Math.min(gachaPool.length, 12);
    const winnerIdx = Math.floor(Math.random() * baseCount);
    const won = gachaPool[winnerIdx];
    const itemHeight = 128; // 116px art + 12px gap
    const targetIndex = baseCount * 2 + winnerIdx;
    const targetOffset = targetIndex * itemHeight;
    const startOffset = gachaOffset.current % (baseCount * itemHeight);
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 3800;
    const startTime = performance.now();
    let lastTickStep = -1;

    setGachaRolling(true);
    setGachaLanded(false);

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      // Ease-out cubic/quartic deceleration like Mochy's GachaRollEasing
      const eased = 1 - Math.pow(1 - t, 3.6);
      const current = startOffset + (targetOffset - startOffset) * eased;
      gachaOffset.current = current;
      if (gachaTrackRef.current) gachaTrackRef.current.style.transform = `translateY(-${current}px)`;

      const currentStep = Math.floor(current / itemHeight);
      if (currentStep !== lastTickStep && t < 0.98) {
        lastTickStep = currentStep;
        playGachaSound('tick');
        setPointerKick(true);
        setTimeout(() => setPointerKick(false), 75);
      }

      if (t < 1) {
        gachaFrame.current = requestAnimationFrame(step);
      } else {
        setGachaRolling(false);
        setGachaLanded(true);
        playGachaSound('win');
        playSong(won, gachaPool);
        setTimeout(() => setGachaLanded(false), 900);
      }
    };

    gachaFrame.current = requestAnimationFrame(step);
  };

  const load = useCallback(async (mood?: string, append = false) => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    if (feed.current.mood !== mood) {
      feed.current = { mood, sections: [] };
      setSections([]);
    }
    setLoading(true);
    setError(null);
    setUpdateMessage('');
    try {
      const res = await loadHomeRecommendations({
        mood, append, previous: feed.current.sections, signal: controller.signal,
        history: getPlayHistory(), liked: getLikedSongs(),
      });
      if (controller.signal.aborted) return;
      if (!mood && res.chips.length) setChips(res.chips);
      if (res.sections.length) {
        feed.current = { mood, sections: res.sections };
        setSections(res.sections);
      }
      if (append) setUpdateMessage(res.added ? '' : 'Chưa tìm thấy thêm bài mới. Bạn có thể thử lại sau.');
      updatedAt.current = Date.now();
    } catch {
      if (!controller.signal.aborted) setError('Chưa tải được đề xuất mới. Hãy thử lại.');
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
    const refreshIfStale = () => {
      if (!activeRequest.current && feed.current.mood === undefined && document.visibilityState === 'visible'
        && window.scrollY < 160 && Date.now() - updatedAt.current >= 8 * 60_000) void load();
    };
    const timer = window.setInterval(refreshIfStale, 60_000);
    document.addEventListener('visibilitychange', refreshIfStale);
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfStale);
    };
  }, [load]);

  const handleChip = (chip: MoodChip) => {
    if (selectedChip === chip.params) {
      setSelectedChip(null);
      load();
    } else {
      setSelectedChip(chip.params);
      load(chip.params);
    }
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';

  return (
    <div className="screen home-screen">
      <header className="screen-header">
        <div className="brand-row">
          <HarunaLogo size={42} />
          <div>
            <div className="header-kicker">{settings.username ? `${greeting}, ${settings.username}` : greeting}</div>
            <h1 className="screen-title">Haruna Music</h1>
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={() => {
          void load(selectedChip || undefined);
          if (!selectedChip) setHomeRefresh(refresh => refresh + 1);
        }} disabled={loading}
          aria-label="Làm mới đề xuất, Spotify và SoundCloud" title="Làm mới đề xuất, Spotify và SoundCloud">
          <RefreshCw size={18} className={loading ? 'spin' : ''} />
        </button>
      </header>

      {chips.length > 0 && (
        <div className="chips-row">
          {chips.map((c) => (
            <button
              key={c.params}
              type="button"
              className={`chip-btn ${selectedChip === c.params ? 'active' : ''}`}
              onClick={() => handleChip(c)}
            >
              {c.title}
            </button>
          ))}
        </div>
      )}

      {!selectedChip && (
        <section className={`gacha-hero ${gachaLanded ? 'landed' : ''}`} onClick={handleGacha}>
          <div className="gacha-left">
            <div className={`gacha-play-triangle ${pointerKick ? 'kick' : ''}`}>
              <Play size={44} fill="#f29393" color="#f29393" />
            </div>
            <h2 className="gacha-title">Gacha</h2>
            <button
              type="button"
              className="gacha-btn"
              disabled={gachaRolling}
              onClick={(e) => {
                e.stopPropagation();
                handleGacha();
              }}
            >
              <Dices size={16} className={gachaRolling ? 'spin' : ''} />
              <span>{gachaRolling ? 'Đang quay…' : 'Phát ngẫu nhiên'}</span>
            </button>
          </div>
          <div className="gacha-reel-window" aria-hidden="true">
            <div
              className="gacha-reel-track"
              ref={gachaTrackRef}
            >
              {gachaReelItems.map((song, idx) => (
                <div key={`${song.id}-${idx}`} className="gacha-reel-item">
                  {song.thumbnail ? (
                    <img src={song.thumbnail} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="gacha-reel-art" />
                  ) : (
                    <ArtworkThumb alt="" size={116} rounded="14px" className="gacha-reel-art" />
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {!selectedChip && (
        <section className="home-section">
          <div className="section-head-row">
            <h2 className="section-title">Top 100 bài hát Việt Nam</h2>
            <button type="button" className="chip-btn section-title-arrow" onClick={() => onOpenBrowse(VIETNAM_TOP_SONGS_BROWSE_ID)}>
              Xem bảng xếp hạng <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          {topSongs.length > 0 && (
            <div className="quick-picks-grid">
              {topSongs.slice(0, 8).map((song, index) => (
                <div key={`${song.id}-${index}`} className="quick-pick-cell">
                  <SongRow song={song} queue={topSongs} indexLabel={index + 1} onOpenMenu={onOpenMenu} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {!selectedChip && (
        <section className="home-section">
          <div className="section-head-row">
            <h2 className="section-title">Top 50 Spotify Việt Nam</h2>
            <button type="button" className="chip-btn section-title-arrow" onClick={() => onOpenBrowse(SPOTIFY_VIETNAM_CHART)}>
              Xem bảng xếp hạng Spotify <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          {spotifyStatus && <p className="detail-sub" role="status">{spotifyStatus}</p>}
          {spotifyTracks.length > 0 && <div className="quick-picks-grid">
            {spotifyTracks.map((track, index) => (
              <div key={index} className="quick-pick-cell">
                <SpotifyChartRow track={track} song={spotifySongs[index]} rank={index + 1} queue={spotifyQueue}
                  matchingDone={spotifySongs.length > 0} onOpenMenu={onOpenMenu} />
              </div>
            ))}
          </div>}
        </section>
      )}

      {!selectedChip && <SoundCloudPicks refresh={homeRefresh} onOpenMenu={onOpenMenu} />}

      {history.length > 0 && !selectedChip && (
        <section className="home-section">
          <h2 className="section-title section-title-arrow">
            <span>Phát gần đây</span>
            <ChevronRight size={18} />
          </h2>
          <div className="cards-row">
            {history.slice(0, 12).map((song) => (
              <div key={song.id} className="media-card" onClick={() => playSong(song, history)}>
                <ArtworkThumb src={song.thumbnail} alt={song.title} size={136} rounded="14px" />
                <div className="card-title">{song.title}</div>
                <div className="card-sub">{song.artist}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {loading && sections.length === 0 ? (
        <div className="center-state">
          <Loader2 size={28} className="spin" />
          <span>Đang tải nhạc…</span>
        </div>
      ) : error && sections.length === 0 ? (
        <div className="center-state">
          <p>{error}</p>
          <button type="button" className="pill-btn primary" onClick={() => load(selectedChip || undefined)}>
            Thử lại
          </button>
        </div>
      ) : (
        sections.map((sec) => {
          const songItems = sec.items.filter((i) => i.kind === 'song').map((i) => i.song);
          const cardItems = sec.items.filter((i) => i.kind === 'card').map((i) => i.card);

          return (
            <section key={sec.title} className="home-section">
              <h2 className="section-title">{sec.title}</h2>
              {songItems.length > 0 && (
                <div className="quick-picks-grid">
                  {songItems.map((song) => (
                    <div key={song.id} className="quick-pick-cell">
                      <SongRow song={song} queue={songItems} onOpenMenu={onOpenMenu} />
                    </div>
                  ))}
                </div>
              )}
              {cardItems.length > 0 && (
                <div className="cards-row">
                  {cardItems.map((card) => (
                    <div key={card.id} className="media-card" onClick={() => onOpenBrowse(card.id)}>
                      <ArtworkThumb
                        src={card.thumbnail}
                        alt={card.title}
                        size={144}
                        rounded={card.type === 'artist' ? '999px' : '14px'}
                      />
                      <div className="card-title">{card.title}</div>
                      <div className="card-sub">{card.subtitle}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}
      {sections.length > 0 && !selectedChip && (
        <div className="setting-actions" aria-live="polite">
          <button type="button" className="pill-btn" disabled={loading} onClick={() => load(undefined, true)}>
            {loading ? 'Đang tải đề xuất…' : 'Xem thêm gợi ý'}
          </button>
          {(error || updateMessage) && <span className="status-text">{error || updateMessage}</span>}
        </div>
      )}
    </div>
  );
};
