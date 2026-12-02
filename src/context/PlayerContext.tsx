import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchRadioQueue, getStreamUrl } from '../services/innertube';
import {
  addListeningSeconds,
  addToPlayHistory,
  getLikedSongs,
  getListeningStats,
  getLocalTrackBlobUrl,
  getPlayHistory,
  getPlaylists,
  getSettings,
  incrementPlayCount,
  saveLikedSongs,
  savePlaylists,
  saveSettings,
} from '../services/storage';
import type { AppSettings, ListeningStats, RepeatMode, Song, UserPlaylist } from '../types/music';
import { YouTubePlayback, type YouTubePlayer } from '../components/YouTubePlayback';
import { recordRecapListening } from '../services/recap';

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQ_PRESETS: Array<{ name: string; gains: [number, number, number, number, number] }> = [
  { name: 'Flat', gains: [0, 0, 0, 0, 0] },
  { name: 'Bass Boost', gains: [6, 4, 0, -1, 1] },
  { name: 'Vocal', gains: [-2, 0, 4, 4, 1] },
  { name: 'Electronic', gains: [5, 2, -1, 3, 5] },
  { name: 'Late Night', gains: [3, 1, 0, 2, -2] },
];

type SleepTimer = { mode: 'track' } | { mode: 'time'; deadline: number };

interface PlayerContextValue {
  currentSong: Song | null;
  queue: Song[];
  queueIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  streamError: string | null;
  embeddedPlayback: React.ReactNode;
  currentTime: number;
  getPlaybackTime: () => number;
  duration: number;
  volume: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  sleepTimer: SleepTimer | null;
  isPlayerOpen: boolean;
  accentColor: string;
  settings: AppSettings;
  likedSongs: Song[];
  playlists: UserPlaylist[];
  history: Song[];
  stats: ListeningStats;
  setPlayerOpen: (open: boolean) => void;
  playSong: (song: Song, newQueue?: Song[]) => void;
  startRadio: (song: Song) => Promise<'started' | 'empty' | 'cancelled'>;
  playAtIndex: (index: number) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (time: number) => void;
  setVolume: (vol: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (song: Song) => void;
  playNextInQueue: (song: Song) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (from: number, to: number) => void;
  clearQueue: () => void;
  setSleepTimer: (minutes: number | 'track' | null) => void;
  isLiked: (id: string) => boolean;
  toggleLike: (song: Song) => void;
  createPlaylist: (name: string, songs?: Song[]) => UserPlaylist;
  deletePlaylist: (id: string) => void;
  addSongToPlaylist: (playlistId: string, song: Song) => void;
  removeSongFromPlaylist: (playlistId: string, songId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

async function extractDominantColor(url: string): Promise<string> {
  if (!url) return '#3a3a4a';
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve('#3a3a4a');
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (lum > 25 && lum < 230) {
            r += data[i];
            g += data[i + 1];
            b += data[i + 2];
            count++;
          }
        }
        if (count === 0) return resolve('#3a3a4a');
        r = Math.round(r / count);
        g = Math.round(g / count);
        b = Math.round(b / count);
        resolve(`rgb(${r}, ${g}, ${b})`);
      } catch {
        resolve('#3a3a4a');
      }
    };
    img.onerror = () => resolve('#3a3a4a');
    // Append query param so CORS check doesn't poison cache for non-CORS <img> tags
    const sep = url.includes('?') ? '&' : '?';
    img.src = `${url}${sep}mochy_cors=1`;
  });
}

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const embeddedPlayer = useRef<YouTubePlayer | null>(null);
  const getPlaybackTime = useCallback(() => embeddedPlayer.current?.getCurrentTime() ?? audioRef.current?.currentTime ?? 0, []);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const localObjectUrlRef = useRef<string | null>(null);
  const sleepTimerRef = useRef<SleepTimer | null>(null);
  const blockAutoplayRef = useRef(false);
  const streamRetryRef = useRef<{ attempted: boolean; resumeAt: number | null }>({ attempted: false, resumeAt: null });
  const lastPlaybackTime = useRef(0);
  const retryPlaybackRef = useRef<(() => void) | null>(null);
  const recapCountedPlay = useRef(false);
  const radioRequestRef = useRef(0);

  const [settings, setSettings] = useState<AppSettings>(() => getSettings());
  const eqSettingsRef = useRef(settings);
  const [likedSongs, setLikedSongs] = useState<Song[]>(() => getLikedSongs());
  const [playlists, setPlaylists] = useState<UserPlaylist[]>(() => getPlaylists());
  const [history, setHistory] = useState<Song[]>(() => getPlayHistory());
  const [stats, setStats] = useState<ListeningStats>(() => getListeningStats());

  const [{ songs: queue, index: queueIndex }, setQueue] = useState<{ songs: Song[]; index: number }>({
    songs: [],
    index: -1,
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [embed, setEmbed] = useState<{ id: string; start: number; autoplay: boolean } | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [shuffle, setShuffle] = useState(false);
  const [sleepTimer, updateSleepTimer] = useState<SleepTimer | null>(null);
  const [isPlayerOpen, setPlayerOpen] = useState(false);
  const [accentColor, setAccentColor] = useState('#2b2b36');

  const currentSong = queueIndex >= 0 && queueIndex < queue.length ? queue[queueIndex] : null;

  // Initialize audio element once
  useEffect(() => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    audio.volume = volume;
    audioRef.current = audio;

    const onTime = () => {
      if (streamRetryRef.current.resumeAt !== null) return;
      lastPlaybackTime.current = audio.currentTime || 0;
      setCurrentTime(lastPlaybackTime.current);
    };
    const onMeta = () => {
      if (Number.isFinite(audio.duration)) setDuration(audio.duration);
    };
    const onLoadedMetadata = () => {
      onMeta();
      const { resumeAt } = streamRetryRef.current;
      if (resumeAt === null) return;
      const position = Number.isFinite(audio.duration) ? Math.min(resumeAt, audio.duration) : resumeAt;
      audio.currentTime = position;
      lastPlaybackTime.current = position;
      setCurrentTime(position);
      streamRetryRef.current.resumeAt = null;
    };
    const onPlay = () => {
      setIsPlaying(true);
      setIsLoading(false);
      setStreamError(null);
    };
    const onPause = () => setIsPlaying(false);
    const onWaiting = () => setIsLoading(true);
    const onCanPlay = () => setIsLoading(false);
    const onError = () => {
      if (!audio.hasAttribute('src')) return;
      const isOnline = audio.getAttribute('src')?.startsWith('/api/stream.php?');
      if (isOnline && !blockAutoplayRef.current && !streamRetryRef.current.attempted) {
        reloadStream();
        return;
      }
      const id = isOnline ? new URL(audio.src).searchParams.get('id') : null;
      if (import.meta.env?.MODE === 'vercel' && id && /^[\w-]{11}$/.test(id)) {
        const start = streamRetryRef.current.resumeAt ?? lastPlaybackTime.current;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        streamRetryRef.current.resumeAt = null;
        setIsPlaying(false);
        setIsLoading(false);
        setStreamError(null);
        setEmbed({ id, start, autoplay: !blockAutoplayRef.current });
        return;
      }
      streamRetryRef.current.resumeAt = null;
      setIsLoading(false);
      setIsPlaying(false);
      setStreamError('Luồng âm thanh bị ngắt. Bấm Phát để thử lại từ vị trí đang nghe.');
    };
    const reloadStream = () => {
      const src = new URL(audio.src);
      src.searchParams.set('retry', String(Date.now()));
      streamRetryRef.current = { attempted: true, resumeAt: audio.currentTime || lastPlaybackTime.current };
      setStreamError(null);
      setIsLoading(true);
      setIsPlaying(false);
      audio.setAttribute('src', src.pathname + src.search);
      audio.play().catch(() => setIsLoading(false));
    };
    retryPlaybackRef.current = reloadStream;

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('durationchange', onMeta);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('timeupdate', onTime);
      retryPlaybackRef.current = null;
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('durationchange', onMeta);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('error', onError);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (localObjectUrlRef.current) URL.revokeObjectURL(localObjectUrlRef.current);
      localObjectUrlRef.current = null;
      if (audioCtxRef.current) void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      filtersRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureWebAudioEq = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || audioCtxRef.current) return;
    const { eqEnabled, eqGains } = eqSettingsRef.current;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(audio);
      const filters = EQ_FREQUENCIES.map((freq, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.0;
        f.gain.value = eqEnabled ? eqGains[idx] : 0;
        return f;
      });

      source.connect(filters[0]);
      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }
      filters[filters.length - 1].connect(ctx.destination);

      audioCtxRef.current = ctx;
      filtersRef.current = filters;
    } catch {
      // Web Audio EQ optional
    }
  }, []);

  // Sync EQ gains when settings change
  useEffect(() => {
    eqSettingsRef.current = settings;
    filtersRef.current.forEach((f, idx) => {
      f.gain.value = settings.eqEnabled ? settings.eqGains[idx] : 0;
    });
  }, [settings]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.defaultPlaybackRate = settings.playbackRate;
    audio.playbackRate = settings.playbackRate;
    audio.preservesPitch = settings.preservePitch;
  }, [settings.playbackRate, settings.preservePitch]);

  const setSleepTimer = useCallback((minutes: number | 'track' | null) => {
    let timer: SleepTimer | null = null;
    if (minutes === 'track') timer = { mode: 'track' };
    else if (minutes !== null && Number.isFinite(minutes) && minutes > 0) {
      timer = { mode: 'time', deadline: Date.now() + Math.min(minutes, 180) * 60_000 };
    }
    sleepTimerRef.current = timer;
    updateSleepTimer(timer);
  }, []);

  const expireSleepTimer = useCallback(() => {
    blockAutoplayRef.current = true;
    embeddedPlayer.current?.pauseVideo();
    audioRef.current?.pause();
    setIsPlaying(false);
    setIsLoading(false);
    setSleepTimer(null);
  }, [setSleepTimer]);

  useEffect(() => {
    if (sleepTimer?.mode !== 'time') return;
    const checkDeadline = () => {
      if (sleepTimerRef.current === sleepTimer && Date.now() >= sleepTimer.deadline) expireSleepTimer();
    };
    const timer = window.setTimeout(checkDeadline, Math.max(0, sleepTimer.deadline - Date.now()));
    document.addEventListener('visibilitychange', checkDeadline);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', checkDeadline);
    };
  }, [sleepTimer, expireSleepTimer]);

  // Load currentSong into audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setEmbed(null);
    if (audio.hasAttribute('src')) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (localObjectUrlRef.current) {
      URL.revokeObjectURL(localObjectUrlRef.current);
      localObjectUrlRef.current = null;
    }
    if (!currentSong) {
      setIsLoading(false);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setStreamError(null);
      setPlayerOpen(false);
      if (sleepTimerRef.current?.mode === 'track') setSleepTimer(null);
      if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
      return;
    }

    let cancelled = false;
    setStreamError(null);
    setIsLoading(true);
    streamRetryRef.current = { attempted: false, resumeAt: null };
    lastPlaybackTime.current = 0;
    recapCountedPlay.current = false;
    setCurrentTime(0);
    setDuration(currentSong.duration || 0);

    extractDominantColor(currentSong.thumbnail).then((col) => {
      if (!cancelled) setAccentColor(col);
    });

    setHistory(addToPlayHistory(currentSong));
    setStats(incrementPlayCount());

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentSong.title,
        artist: currentSong.artist,
        album: currentSong.album || 'Haruna',
        artwork: currentSong.thumbnail ? [{ src: currentSong.thumbnail, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
    }

    (async () => {
      let src = '';
      if (currentSong.isLocal) {
        const blobUrl = await getLocalTrackBlobUrl(currentSong.id).catch(() => null);
        if (cancelled) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          return;
        }
        if (!blobUrl) {
          if (!cancelled) {
            setIsLoading(false);
            setStreamError('Local audio file missing from storage.');
          }
          return;
        }
        localObjectUrlRef.current = blobUrl;
        src = blobUrl;
      } else {
        src = getStreamUrl(currentSong.id);
      }

      if (cancelled) return;
      audio.src = src;
      const timer = sleepTimerRef.current;
      if (timer?.mode === 'time' && Date.now() >= timer.deadline) expireSleepTimer();
      if (blockAutoplayRef.current) {
        setIsLoading(false);
        return;
      }
      ensureWebAudioEq();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      audio.play().catch(() => {
        if (!cancelled) setIsLoading(false);
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [currentSong, ensureWebAudioEq, expireSleepTimer, setSleepTimer]);

  const nextTrack = useCallback(() => {
    if (queue.length === 0) return;
    blockAutoplayRef.current = false;
    if (shuffle && queue.length > 1) {
      let nextIdx = Math.floor(Math.random() * queue.length);
      if (nextIdx === queueIndex) nextIdx = (queueIndex + 1) % queue.length;
      setQueue((prev) => ({ ...prev, index: nextIdx }));
      return;
    }
    if (queueIndex + 1 < queue.length) {
      setQueue((prev) => ({ ...prev, index: queueIndex + 1 }));
    } else if (repeatMode === 'all') {
      setQueue((prev) => ({ ...prev, index: 0 }));
    }
  }, [queue.length, queueIndex, repeatMode, shuffle]);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    blockAutoplayRef.current = false;
    if (getPlaybackTime() > 3) {
      if (embeddedPlayer.current) embeddedPlayer.current.seekTo(0, true);
      else if (audio) audio.currentTime = 0;
      return;
    }
    if (queueIndex > 0) {
      setQueue((prev) => ({ ...prev, index: queueIndex - 1 }));
    } else if (repeatMode === 'all' && queue.length > 0) {
      setQueue((prev) => ({ ...prev, index: queue.length - 1 }));
    } else if (audio) {
      audio.currentTime = 0;
    }
  }, [queue.length, queueIndex, repeatMode, getPlaybackTime]);

  // Track listening time while playing
  useEffect(() => {
    const audio = audioRef.current;
    if (!isPlaying || !currentSong || !audio) return;
    let previousTime = getPlaybackTime();
    let previousTick = performance.now();
    const timer = window.setInterval(() => {
      setStats(addListeningSeconds(1));
      const mediaTime = getPlaybackTime();
      const elapsed = mediaTime - previousTime;
      const tick = performance.now();
      const wallSeconds = (tick - previousTick) / 1000;
      previousTime = mediaTime;
      previousTick = tick;
      const player = embeddedPlayer.current;
      const heardSeconds = elapsed / (player ? 1 : audio.playbackRate);
      if ((player ? player.getPlayerState() !== 1 : audio.paused || audio.seeking)
        || heardSeconds <= 0 || heardSeconds > wallSeconds + 0.5) return;
      const seconds = Math.round(Math.min(heardSeconds, wallSeconds));
      if (!seconds) return;
      recordRecapListening(currentSong, seconds, !recapCountedPlay.current);
      recapCountedPlay.current = true;
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, currentSong, getPlaybackTime]);

  // Handle track end & MediaSession handlers
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => {
      recapCountedPlay.current = false;
      const timer = sleepTimerRef.current;
      if (timer?.mode === 'track' || (timer?.mode === 'time' && Date.now() >= timer.deadline)) {
        expireSleepTimer();
      } else if (repeatMode === 'one' || (repeatMode === 'all' && queue.length === 1)) {
        const player = embeddedPlayer.current;
        if (player) {
          player.seekTo(0, true);
          player.playVideo();
        } else {
          audio.currentTime = 0;
          void audio.play().catch(() => setIsPlaying(false));
        }
      } else {
        setIsPlaying(false);
        nextTrack();
      }
    };
    audio.addEventListener('ended', onEnded);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => {
        blockAutoplayRef.current = false;
        if (embeddedPlayer.current) {
          embeddedPlayer.current.playVideo();
          return;
        }
        if (audioCtxRef.current?.state === 'suspended') void audioCtxRef.current.resume().catch(() => {});
        void audio.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (embeddedPlayer.current) embeddedPlayer.current.pauseVideo();
        else audio.pause();
      });
      navigator.mediaSession.setActionHandler('nexttrack', nextTrack);
      navigator.mediaSession.setActionHandler('previoustrack', prevTrack);
    }

    return () => {
      audio.removeEventListener('ended', onEnded);
    };
  }, [nextTrack, prevTrack, queue.length, repeatMode, expireSleepTimer]);

  const playSong = useCallback(
    (song: Song, newQueue?: Song[]) => {
      blockAutoplayRef.current = false;
      const radioRequest = ++radioRequestRef.current;
      if (currentSong === song) {
        if (embeddedPlayer.current) embeddedPlayer.current.playVideo();
        else if (audioRef.current?.paused && audioRef.current.hasAttribute('src')) {
          void audioCtxRef.current?.resume().catch(() => {});
          void audioRef.current.play().catch(() => {});
        }
      }
      if (newQueue && newQueue.length > 0) {
        const idx = newQueue.findIndex((s) => s.id === song.id);
        setQueue({ songs: newQueue, index: Math.max(0, idx) });
      } else {
        setQueue({ songs: [song], index: 0 });
        if (!song.isLocal && settings.autoQueue) {
          fetchRadioQueue(song.id)
            .then((radio) => {
              if (radioRequest !== radioRequestRef.current || !radio.length) return;
              setQueue((prev) => {
                if (!prev.songs.includes(song)) return prev;
                const seen = new Set(prev.songs.map((track) => track.id));
                const recommendations = [];
                for (const track of radio) {
                  if (seen.has(track.id)) continue;
                  seen.add(track.id);
                  recommendations.push(track);
                }
                return { ...prev, songs: [...prev.songs, ...recommendations] };
              });
            })
            .catch(() => {});
        }
      }
    },
    [currentSong, settings.autoQueue],
  );

  const playAtIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= queue.length) return;
      blockAutoplayRef.current = false;
      if (queue[index] === currentSong) {
        if (embeddedPlayer.current) embeddedPlayer.current.playVideo();
        else {
          if (audioCtxRef.current?.state === 'suspended') void audioCtxRef.current.resume().catch(() => {});
          void audioRef.current?.play().catch(() => {});
        }
      }
      setQueue((prev) => ({ ...prev, index }));
    },
    [queue, currentSong],
  );

  const startRadio = useCallback(async (song: Song) => {
    if (song.isLocal) return 'empty';
    const request = ++radioRequestRef.current;
    const radio = await fetchRadioQueue(song.id).catch(() => []);
    if (request !== radioRequestRef.current) return 'cancelled';
    const tracks = new Map([[song.id, song]]);
    for (const track of radio) {
      if (!tracks.has(track.id)) tracks.set(track.id, track);
    }
    if (tracks.size === 1) return 'empty';
    playSong(song, [...tracks.values()]);
    return 'started';
  }, [playSong]);

  const togglePlay = useCallback(() => {
    if (embed) {
      const player = embeddedPlayer.current;
      if (player?.getPlayerState() === 1) player.pauseVideo();
      else player?.playVideo();
      return;
    }
    const audio = audioRef.current;
    if (!audio || !currentSong) return;
    if (!audio.hasAttribute('src') && !currentSong.isLocal) {
      blockAutoplayRef.current = false;
      audio.src = getStreamUrl(currentSong.id);
      void audio.play().catch(() => setIsLoading(false));
      return;
    }
    if (audio.paused) {
      blockAutoplayRef.current = false;
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      if (audio.error && !currentSong.isLocal && retryPlaybackRef.current) {
        retryPlaybackRef.current();
        return;
      }
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [currentSong, embed]);

  const seekTo = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(time)) return;
    if (embeddedPlayer.current) {
      embeddedPlayer.current.seekTo(Math.max(0, time), true);
      setCurrentTime(Math.max(0, time));
      return;
    }
    const position = Math.max(0, Math.min(time, Number.isFinite(audio.duration) ? audio.duration : time));
    lastPlaybackTime.current = position;
    if (streamRetryRef.current.resumeAt !== null) streamRetryRef.current.resumeAt = position;
    audio.currentTime = position;
    setCurrentTime(position);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    embeddedPlayer.current?.setVolume(clamped * 100);
    if (audioRef.current) audioRef.current.volume = clamped;
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const cycleRepeat = useCallback(() => {
    setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'));
  }, []);

  const addToQueue = useCallback((song: Song) => {
    if (queue.length === 0) blockAutoplayRef.current = false;
    setQueue((prev) => ({ songs: [...prev.songs, song], index: Math.max(0, prev.index) }));
  }, [queue.length]);

  const playNextInQueue = useCallback((song: Song) => {
    if (queue.length === 0) blockAutoplayRef.current = false;
    setQueue((prev) => {
      const songs = [...prev.songs];
      songs.splice(prev.index + 1, 0, song);
      return { songs, index: Math.max(0, prev.index) };
    });
  }, [queue.length]);

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index < 0 || index >= prev.songs.length) return prev;
      const songs = prev.songs.filter((_, i) => i !== index);
      const currentIndex = index < prev.index ? prev.index - 1 : prev.index;
      return { songs, index: Math.min(currentIndex, songs.length - 1) };
    });
  }, []);

  const moveInQueue = useCallback((from: number, to: number) => {
    setQueue((prev) => {
      if (from === to || from < 0 || to < 0 || from >= prev.songs.length || to >= prev.songs.length) return prev;
      const songs = [...prev.songs];
      const [song] = songs.splice(from, 1);
      songs.splice(to, 0, song);
      let index = prev.index;
      if (from === index) index = to;
      else if (from < index && to >= index) index -= 1;
      else if (from > index && to <= index) index += 1;
      return { songs, index };
    });
  }, []);

  const clearQueue = useCallback(() => {
    radioRequestRef.current += 1;
    embeddedPlayer.current?.pauseVideo();
    audioRef.current?.pause();
    setQueue({ songs: [], index: -1 });
    setPlayerOpen(false);
    setSleepTimer(null);
  }, [setSleepTimer]);

  const isLiked = useCallback((id: string) => likedSongs.some((s) => s.id === id), [likedSongs]);

  const toggleLike = useCallback((song: Song) => {
    setLikedSongs((prev) => {
      const exists = prev.some((s) => s.id === song.id);
      const next = exists ? prev.filter((s) => s.id !== song.id) : [song, ...prev];
      saveLikedSongs(next);
      return next;
    });
  }, []);

  const createPlaylist = useCallback((name: string, songs: Song[] = []) => {
    const pl: UserPlaylist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      name: name.trim() || 'New Playlist',
      createdAt: Date.now(),
      songs,
    };
    setPlaylists((prev) => {
      const next = [pl, ...prev];
      savePlaylists(next);
      return next;
    });
    return pl;
  }, []);

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => {
      const next = prev.filter((p) => p.id !== id);
      savePlaylists(next);
      return next;
    });
  }, []);

  const addSongToPlaylist = useCallback((playlistId: string, song: Song) => {
    setPlaylists((prev) => {
      const next = prev.map((p) => {
        if (p.id !== playlistId) return p;
        if (p.songs.some((s) => s.id === song.id)) return p;
        return { ...p, songs: [...p.songs, song] };
      });
      savePlaylists(next);
      return next;
    });
  }, []);

  const removeSongFromPlaylist = useCallback((playlistId: string, songId: string) => {
    setPlaylists((prev) => {
      const next = prev.map((p) => {
        if (p.id !== playlistId) return p;
        return { ...p, songs: p.songs.filter((s) => s.id !== songId) };
      });
      savePlaylists(next);
      return next;
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const onEmbedReady = useCallback((player: YouTubePlayer | null) => {
    embeddedPlayer.current = player;
    if (player) player.setVolume((audioRef.current?.volume ?? 0.9) * 100);
  }, []);
  const onEmbedState = useCallback((state: number) => {
    setIsPlaying(state === 1);
    setIsLoading(state === 3);
    if (state === 1) setStreamError(null);
    if (state === 0) audioRef.current?.dispatchEvent(new Event('ended'));
  }, []);
  const onEmbedError = useCallback(() => {
    setIsPlaying(false);
    setIsLoading(false);
    setStreamError('YouTube không phát được video này trong Haruna.');
  }, []);
  const closeEmbed = useCallback(() => {
    setEmbed(null);
    setIsPlaying(false);
    setIsLoading(false);
    setStreamError('Đã đóng trình phát YouTube. Bấm Phát để thử lại.');
  }, []);
  useEffect(() => {
    if (!embed) return;
    const sync = () => {
      const player = embeddedPlayer.current;
      if (!player) return;
      const time = player.getCurrentTime();
      const length = player.getDuration();
      if (Number.isFinite(time)) setCurrentTime(time);
      if (Number.isFinite(length) && length > 0) setDuration(length);
    };
    const timer = window.setInterval(sync, 160);
    return () => window.clearInterval(timer);
  }, [embed]);

  return (
    <PlayerContext.Provider
      value={{
        currentSong,
        queue,
        queueIndex,
        isPlaying,
        isLoading,
        streamError,
        embeddedPlayback: embed && embed.id === currentSong?.id && (
          <YouTubePlayback id={embed.id} title={currentSong.title} start={embed.start} autoplay={embed.autoplay}
            onReady={onEmbedReady} onState={onEmbedState} onError={onEmbedError} onClose={closeEmbed} />
        ),
        currentTime,
        getPlaybackTime,
        duration,
        volume,
        repeatMode,
        shuffle,
        sleepTimer,
        isPlayerOpen,
        accentColor,
        settings,
        likedSongs,
        playlists,
        history,
        stats,
        setPlayerOpen,
        playSong,
        startRadio,
        playAtIndex,
        togglePlay,
        nextTrack,
        prevTrack,
        seekTo,
        setVolume,
        toggleShuffle,
        cycleRepeat,
        addToQueue,
        playNextInQueue,
        removeFromQueue,
        moveInQueue,
        clearQueue,
        setSleepTimer,
        isLiked,
        toggleLike,
        createPlaylist,
        deletePlaylist,
        addSongToPlaylist,
        removeSongFromPlaylist,
        updateSettings,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
