import { MediaSession as androidSession } from '@capgo/capacitor-media-session';
import { Capacitor } from '@capacitor/core';
import { useRecommendations } from '../hooks/useRecommendations';
import { extendRelatedQueue, relatedSongs } from '../services/recommendations';
import { soundCloudPlayer } from '../services/soundcloud';
import { soundCloudId } from '../services/soundcloudCatalog';
import { watchDesktopPlayback } from '../services/desktopPlayback';
import { watchMobileStream } from '../services/mobileRecovery';
import { isAudioStream } from '../services/apiUrl';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
  recommendations: Song[];
  recommendationsStatus: 'idle' | 'loading' | 'ready' | 'error';
  retryRecommendations: () => void;
  isPlaying: boolean;
  isLoading: boolean;
  streamError: string | null;
  embeddedPlayback: React.ReactNode;
  openYouTubeVideo: () => void;
  playbackClock: ReturnType<typeof createPlayerStore<number>>;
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
  listeningStats: ReturnType<typeof createPlayerStore<ListeningStats>>;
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
  playRecommended: (song: Song) => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (from: number, to: number) => void;
  clearQueue: () => void;
  setSleepTimer: (minutes: number | 'track' | null) => void;
  isLiked: (id: string) => boolean;
  toggleLike: (song: Song) => void;
  createPlaylist: (name: string, songs?: Song[], sourceUrl?: string) => UserPlaylist;
  deletePlaylist: (id: string) => void;
  addSongToPlaylist: (playlistId: string, song: Song) => void;
  removeSongFromPlaylist: (playlistId: string, songId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function createPlayerStore<T>(initial: T) {
  const listeners = new Set<() => void>();
  let value = initial;
  return {
    getSnapshot: () => value,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set: (next: T) => {
      if (Object.is(value, next)) return;
      value = next;
      listeners.forEach(listener => listener());
    },
  };
}

const ignoreUpdates = () => () => {};

type CrossfadeDeck = {
  audio: HTMLAudioElement;
  song: Song;
  index: number;
  blobUrl?: string;
  starting: boolean;
  playing: boolean;
  startAt: number;
  progress: number;
};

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
  const decks = useRef<HTMLAudioElement[]>([]);
  const crossfade = useRef<CrossfadeDeck | null>(null);
  const promoted = useRef<CrossfadeDeck | null>(null);
  const mixGains = useRef(new Map<HTMLAudioElement, GainNode>());
  const volumeRef = useRef(0.9);
  const embeddedPlayer = useRef<YouTubePlayer | null>(null);
  const getPlaybackTime = useCallback(() => embeddedPlayer.current?.getCurrentTime() ?? audioRef.current?.currentTime ?? 0, []);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const localObjectUrlRef = useRef<string | null>(null);
  const sleepTimerRef = useRef<SleepTimer | null>(null);
  const blockAutoplayRef = useRef(false);
  const streamRetryRef = useRef<{ attempted: boolean; resumeAt: number | null }>({ attempted: false, resumeAt: null });
  const managedStream = useRef<Pick<ReturnType<typeof watchMobileStream>, 'play' | 'pause' | 'pending'> | null>(null);
  const lastPlaybackTime = useRef(0);
  const retryPlaybackRef = useRef<(() => void) | null>(null);
  const recapCountedPlay = useRef(false);
  const radioRequestRef = useRef(0);

  const [settings, setSettings] = useState<AppSettings>(() => getSettings());
  const eqSettingsRef = useRef(settings);
  const [likedSongs, setLikedSongs] = useState<Song[]>(() => getLikedSongs());
  const [playlists, setPlaylists] = useState<UserPlaylist[]>(() => getPlaylists());
  const [history, setHistory] = useState<Song[]>(() => getPlayHistory());
  const [listeningStats] = useState(() => createPlayerStore(getListeningStats()));

  const [{ songs: queue, index: queueIndex }, setQueue] = useState<{ songs: Song[]; index: number }>({
    songs: [],
    index: -1,
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [embed, setEmbed] = useState<{ id: string; start: number; autoplay: boolean } | null>(null);
  const [playbackClock] = useState(() => createPlayerStore(0));
  const setCurrentTime = playbackClock.set;
  const setStats = listeningStats.set;
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [shuffle, setShuffle] = useState(false);
  const [sleepTimer, updateSleepTimer] = useState<SleepTimer | null>(null);
  const [isPlayerOpen, setPlayerOpen] = useState(false);
  const [accentColor, setAccentColor] = useState('#2b2b36');

  const currentSong = queueIndex >= 0 && queueIndex < queue.length ? queue[queueIndex] : null;
  const related = useRecommendations(currentSong);
  const recommendations = relatedSongs(related.songs, queue);
  useEffect(() => {
    if (!settings.autoQueue || repeatMode !== 'off' || !currentSong || currentSong.isLocal || !related.songs.length) return;
    const seedId = currentSong.id;
    const advance = Boolean(audioRef.current?.ended && !blockAutoplayRef.current);
    setQueue(previous => extendRelatedQueue(previous, seedId, related.songs, advance));
  }, [currentSong, related.songs, settings.autoQueue, repeatMode, queueIndex, queue.length]);


  const setDeckLevel = useCallback((audio: HTMLAudioElement, level: number) => {
    const gain = mixGains.current.get(audio);
    const amount = volumeRef.current * level;
    if (gain) gain.gain.setTargetAtTime(amount, gain.context.currentTime, 0.012);
    else audio.volume = amount;
  }, []);

  const cancelCrossfade = useCallback(() => {
    const next = crossfade.current;
    if (!next) return;
    crossfade.current = null;
    next.audio.pause();
    next.audio.removeAttribute('src');
    next.audio.load();
    if (next.blobUrl) URL.revokeObjectURL(next.blobUrl);
    if (audioRef.current) setDeckLevel(audioRef.current, 1);
  }, [setDeckLevel]);

  // Initialize audio element once
  useEffect(() => {
    const inactive = new Audio();
    const active = new Audio();
    const elements = [active, inactive];
    decks.current = elements;
    audioRef.current = active;

    const addListeners = (audio: HTMLAudioElement) => {
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';
      audio.volume = volumeRef.current;
      const onlyActive = (callback: () => void) => () => { if (audioRef.current === audio) callback(); };
      const onTime = onlyActive(() => {
        if (streamRetryRef.current.resumeAt !== null) return;
        lastPlaybackTime.current = audio.currentTime || 0;
        setCurrentTime(lastPlaybackTime.current);
      });
      const onMeta = onlyActive(() => {
        if (Number.isFinite(audio.duration)) setDuration(audio.duration);
      });
      const onLoadedMetadata = onlyActive(() => {
        onMeta();
        const { resumeAt } = streamRetryRef.current;
        if (resumeAt === null) return;
        const position = Number.isFinite(audio.duration) ? Math.min(resumeAt, audio.duration) : resumeAt;
        audio.currentTime = position;
        lastPlaybackTime.current = position;
        setCurrentTime(position);
        streamRetryRef.current.resumeAt = null;
      });
      const onPlay = onlyActive(() => {
        setIsPlaying(true);
        setIsLoading(false);
        setStreamError(null);
      });
      const onPause = onlyActive(() => {
        if (!audio.ended) cancelCrossfade();
        setIsPlaying(false);
      });
      const onWaiting = onlyActive(() => setIsLoading(true));
      const onCanPlay = onlyActive(() => {
        if (!managedStream.current?.pending) setIsLoading(false);
      });
      const onError = onlyActive(() => {
        if (!audio.hasAttribute('src')) return;
        cancelCrossfade();
        if (managedStream.current) return;
        const isOnline = isAudioStream(audio.src);
        if (isOnline && !blockAutoplayRef.current && !streamRetryRef.current.attempted) {
          reloadStream();
          return;
        }
        if (isOnline && import.meta.env.MODE === 'desktop') {
          lastPlaybackTime.current = streamRetryRef.current.resumeAt ?? (audio.currentTime || lastPlaybackTime.current);
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
          streamRetryRef.current.resumeAt = null;
          setIsLoading(false);
          setIsPlaying(false);
          setStreamError('Không tải được âm thanh từ cả hai nguồn. Bấm Phát để thử lại.');
          return;
        }
        const id = isOnline ? new URL(audio.src).searchParams.get('id') : null;
        if (import.meta.env.MODE === 'vercel' && id && /^[\w-]{11}$/.test(id)) {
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
      });
      const reloadStream = () => {
        const src = new URL(audio.src);
        src.searchParams.set('retry', String(Date.now()));
        streamRetryRef.current = { attempted: true, resumeAt: audio.currentTime || lastPlaybackTime.current };
        setStreamError(null);
        setIsLoading(true);
        setIsPlaying(false);
        audio.setAttribute('src', src.href);
        audio.play().catch(() => setIsLoading(false));
      };

      audio.addEventListener('timeupdate', onTime);
      audio.addEventListener('loadedmetadata', onLoadedMetadata);
      audio.addEventListener('durationchange', onMeta);
      audio.addEventListener('play', onPlay);
      audio.addEventListener('pause', onPause);
      audio.addEventListener('waiting', onWaiting);
      audio.addEventListener('canplay', onCanPlay);
      audio.addEventListener('error', onError);

      const stopWatch = import.meta.env.MODE === 'desktop'
        ? watchDesktopPlayback(audio, () => audioRef.current === audio && !blockAutoplayRef.current, onError)
        : undefined;
      const remove = () => {
        stopWatch?.();
        audio.removeEventListener('timeupdate', onTime);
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
      };
      return { remove, reloadStream };
    };
    const listeners = elements.map(addListeners);
    retryPlaybackRef.current = () => {
      const index = elements.findIndex(audio => audio === audioRef.current);
      listeners[index]?.reloadStream();
    };

    return () => {
      cancelCrossfade();
      listeners.forEach(listener => listener.remove());
      retryPlaybackRef.current = null;
      promoted.current = null;
      mixGains.current.clear();
      if (localObjectUrlRef.current) URL.revokeObjectURL(localObjectUrlRef.current);
      localObjectUrlRef.current = null;
      if (audioCtxRef.current) void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      filtersRef.current = [];
    };
  }, [cancelCrossfade, setCurrentTime]);

  const ensureWebAudioEq = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || audioCtxRef.current) return;
    const { eqEnabled, eqGains } = eqSettingsRef.current;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const filters = EQ_FREQUENCIES.map((freq, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.0;
        f.gain.value = eqEnabled ? eqGains[idx] : 0;
        return f;
      });

      for (const element of decks.current) {
        const source = ctx.createMediaElementSource(element);
        const gain = ctx.createGain();
        gain.gain.value = element.volume;
        element.volume = 1;
        source.connect(gain).connect(filters[0]);
        mixGains.current.set(element, gain);
      }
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
    for (const audio of decks.current) {
      audio.defaultPlaybackRate = settings.playbackRate;
      audio.playbackRate = settings.playbackRate;
      audio.preservesPitch = settings.preservePitch;
    }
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
    cancelCrossfade();
    embeddedPlayer.current?.pauseVideo();
    if (managedStream.current) managedStream.current.pause();
    else audioRef.current?.pause();
    setIsPlaying(false);
    setIsLoading(false);
    setSleepTimer(null);
  }, [cancelCrossfade, setSleepTimer]);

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
    const previousAudio = audioRef.current;
    if (!previousAudio) return;
    const handoff = promoted.current;
    promoted.current = null;
    const resumed = handoff && handoff.song === currentSong ? handoff : null;
    const audio = resumed?.audio ?? previousAudio;
    audioRef.current = audio;
    cancelCrossfade();
    setEmbed(null);
    if (previousAudio.hasAttribute('src') && (!resumed || previousAudio !== audio)) {
      previousAudio.pause();
      previousAudio.removeAttribute('src');
      previousAudio.load();
    }
    if (localObjectUrlRef.current) {
      URL.revokeObjectURL(localObjectUrlRef.current);
      localObjectUrlRef.current = null;
    }
    if (resumed?.blobUrl) localObjectUrlRef.current = resumed.blobUrl;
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
    setIsLoading(!resumed);
    streamRetryRef.current = { attempted: false, resumeAt: null };
    lastPlaybackTime.current = resumed ? audio.currentTime : 0;
    recapCountedPlay.current = false;
    setCurrentTime(lastPlaybackTime.current);
    setDuration(resumed && Number.isFinite(audio.duration) ? audio.duration : currentSong.duration || 0);

    extractDominantColor(currentSong.thumbnail).then((col) => {
      if (!cancelled) setAccentColor(col);
    });

    setHistory(addToPlayHistory(currentSong));
    setStats(incrementPlayCount());

    if (!nativeMedia && 'mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentSong.title,
        artist: currentSong.artist,
        album: currentSong.album || 'Haruna',
        artwork: currentSong.thumbnail ? [{ src: currentSong.thumbnail, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
    }

    if (resumed) {
      setDeckLevel(audio, 1);
      setIsPlaying(!audio.paused);
    } else void (async () => {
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
      } else if (!nativeMedia && !soundCloudId(currentSong.id)) {
        src = getStreamUrl(currentSong.id);
      }

      if (cancelled) return;
      setDeckLevel(audio, 1);
      if (src) audio.src = src;
      const timer = sleepTimerRef.current;
      if (timer?.mode === 'time' && Date.now() >= timer.deadline) expireSleepTimer();
      if (blockAutoplayRef.current) {
        setIsLoading(false);
        return;
      }
      if (eqSettingsRef.current.eqEnabled) ensureWebAudioEq();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      if (soundCloudId(currentSong.id)) return;
      // Online Android playback starts in the stream controller below.
      if (import.meta.env.MODE === 'mobile' && !currentSong.isLocal) return;
      audio.play().catch(() => {
        if (!cancelled) setIsLoading(false);
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [currentSong, cancelCrossfade, ensureWebAudioEq, expireSleepTimer, setDeckLevel, setSleepTimer, setCurrentTime, setStats]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong || currentSong.isLocal || embed) return;
    const sc = soundCloudId(currentSong.id);
    if (!sc && import.meta.env.MODE !== 'mobile') return;
    const controls = {
      blocked: () => blockAutoplayRef.current,
      beforeReload: () => {
        cancelCrossfade();
        streamRetryRef.current.resumeAt ??= audio.currentTime || lastPlaybackTime.current;
        setStreamError(null);
        setIsLoading(true);
      },
      status: (loading: boolean, message: string | null) => {
        setIsLoading(loading);
        setStreamError(message);
        if (!loading && audio.paused) setIsPlaying(false);
      },
    };
    const recovery = sc ? soundCloudPlayer(audio, sc, controls)
      : watchMobileStream(audio, currentSong.id, getStreamUrl(currentSong.id), controls);
    managedStream.current = recovery;
    if (nativeMedia && "startNative" in recovery) recovery.startNative();
    else recovery.start();
    return () => {
      recovery.dispose();
      managedStream.current = null;
    };
  }, [currentSong, embed, cancelCrossfade]);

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
    cancelCrossfade();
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
  }, [queue.length, queueIndex, repeatMode, getPlaybackTime, cancelCrossfade]);

  useEffect(() => {
    const audio = audioRef.current;
    const spare = decks.current.find(element => element !== audio);
    const seconds = settings.crossfadeSeconds;
    if (!audio || !spare || !currentSong || embed || !seconds || queue.length < 2
      || repeatMode === 'one' || sleepTimer?.mode === 'track') return;
    const sequential = queueIndex + 1 < queue.length ? queueIndex + 1 : repeatMode === 'all' ? 0 : -1;
    const targetIndex = shuffle ? (queueIndex + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length : sequential;
    const target = queue[targetIndex];
    if (!target || target.id === currentSong.id || soundCloudId(target.id) || soundCloudId(currentSong.id)) return;

    let frame = 0;
    let attempted = false;
    const update = () => {
      if (audioRef.current !== audio || audio.seeking || !Number.isFinite(audio.duration) || audio.paused || audio.ended) return;
      const remaining = (audio.duration - audio.currentTime) / audio.playbackRate;
      const fadeLength = Math.min(seconds, audio.duration / audio.playbackRate / 2);
      if (remaining > fadeLength + 10) {
        attempted = false;
        cancelCrossfade();
        return;
      }
      if (!crossfade.current && !attempted && remaining > 0.35) {
        attempted = true;
        const next: CrossfadeDeck = { audio: spare, song: target, index: targetIndex,
          starting: false, playing: false, startAt: 0, progress: 0 };
        crossfade.current = next;
        setDeckLevel(spare, 0);
        if (target.isLocal) {
          void getLocalTrackBlobUrl(target.id).then(url => {
            if (!url) return;
            if (crossfade.current !== next) URL.revokeObjectURL(url);
            else {
              next.blobUrl = url;
              spare.src = url;
            }
          }).catch(() => {});
        } else {
          spare.src = getStreamUrl(target.id);
        }
      }
      const next = crossfade.current;
      if (!next) return;
      if (next.playing) {
        if (spare.paused || spare.readyState < 2) {
          cancelCrossfade();
          return;
        }
        next.progress = Math.min(1, Math.max(0, (audio.currentTime - next.startAt) / (audio.duration - next.startAt)));
        const angle = next.progress * Math.PI / 2;
        setDeckLevel(audio, Math.cos(angle));
        setDeckLevel(spare, Math.sin(angle));
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); });
      } else if (!next.starting && remaining <= fadeLength && remaining > 0.35 && spare.readyState >= 3) {
        next.starting = true;
        void spare.play().then(() => {
          if (crossfade.current !== next) return;
          next.playing = true;
          next.startAt = audio.currentTime;
          update();
        }).catch(() => { if (crossfade.current === next) cancelCrossfade(); });
      }
    };
    const reset = () => {
      attempted = false;
      cancelCrossfade();
    };
    audio.addEventListener('timeupdate', update);
    audio.addEventListener('seeking', reset);
    audio.addEventListener('play', reset);
    spare.addEventListener('error', cancelCrossfade);
    spare.addEventListener('canplay', update);
    return () => {
      cancelAnimationFrame(frame);
      audio.removeEventListener('timeupdate', update);
      audio.removeEventListener('seeking', reset);
      audio.removeEventListener('play', reset);
      spare.removeEventListener('error', cancelCrossfade);
      spare.removeEventListener('canplay', update);
      cancelCrossfade();
    };
  }, [currentSong, queue, queueIndex, repeatMode, shuffle, settings.crossfadeSeconds,
    sleepTimer?.mode, embed, setDeckLevel, cancelCrossfade]);

  // Track listening time while playing
  useEffect(() => {
    const audio = audioRef.current;
    if (!isPlaying || !currentSong || !audio) return;
    let previousTime = getPlaybackTime();
    let previousTick = performance.now();
    let listeningSeconds = 0;
    let recapSeconds = 0;
    const flush = () => {
      if (listeningSeconds) setStats(addListeningSeconds(listeningSeconds));
      if (recapSeconds) {
        recordRecapListening(currentSong, recapSeconds, !recapCountedPlay.current);
        recapCountedPlay.current = true;
      }
      listeningSeconds = 0;
      recapSeconds = 0;
    };
    const timer = window.setInterval(() => {
      listeningSeconds += 1;
      const mediaTime = getPlaybackTime();
      const elapsed = mediaTime - previousTime;
      const tick = performance.now();
      const wallSeconds = (tick - previousTick) / 1000;
      previousTime = mediaTime;
      previousTick = tick;
      const player = embeddedPlayer.current;
      const heardSeconds = elapsed / (player ? 1 : audio.playbackRate);
      if (!(player ? player.getPlayerState() !== 1 : audio.paused || audio.seeking)
        && heardSeconds > 0 && heardSeconds <= wallSeconds + 0.5) {
        recapSeconds += Math.round(Math.min(heardSeconds, wallSeconds));
      }
      if (listeningSeconds >= 5) flush();
    }, 1000);
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [isPlaying, currentSong, getPlaybackTime, setStats]);

  // Handle track end & MediaSession handlers
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = (event: Event) => {
      const audio = audioRef.current;
      if (!audio || event.currentTarget !== audio) return;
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
        const next = crossfade.current;
        if (next?.playing && !next.audio.paused && next.audio.currentTime > 0 && queue[next.index] === next.song) {
          crossfade.current = null;
          promoted.current = next;
          setDeckLevel(next.audio, 1);
          setQueue(previous => ({ ...previous, index: next.index }));
          return;
        }
        setIsPlaying(false);
        nextTrack();
      }
    };
    const elements = decks.current;
    elements.forEach(element => element.addEventListener('ended', onEnded));

    if (!nativeMedia && 'mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => {
        blockAutoplayRef.current = false;
        if (embeddedPlayer.current) {
          embeddedPlayer.current.playVideo();
          return;
        }
        if (audioCtxRef.current?.state === 'suspended') void audioCtxRef.current.resume().catch(() => {});
        if (managedStream.current) managedStream.current.play();
        else void audioRef.current?.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (embeddedPlayer.current) embeddedPlayer.current.pauseVideo();
        else if (managedStream.current) managedStream.current.pause();
        else audioRef.current?.pause();
      });
      navigator.mediaSession.setActionHandler('nexttrack', nextTrack);
      navigator.mediaSession.setActionHandler('previoustrack', prevTrack);
    }

    return () => {
      elements.forEach(element => element.removeEventListener('ended', onEnded));
    };
  }, [nextTrack, prevTrack, queue, repeatMode, expireSleepTimer, setDeckLevel]);

  const playSong = useCallback(
    (song: Song, newQueue?: Song[]) => {
      blockAutoplayRef.current = false;
      radioRequestRef.current += 1;
      if (currentSong === song) {
        if (embeddedPlayer.current) embeddedPlayer.current.playVideo();
        else if (audioRef.current?.paused && (managedStream.current || audioRef.current.hasAttribute('src'))) {
          void audioCtxRef.current?.resume().catch(() => {});
          if (managedStream.current) managedStream.current.play();
          else void audioRef.current.play().catch(() => {});
        }
      }
      if (newQueue && newQueue.length > 0) {
        const idx = newQueue.findIndex((s) => s.id === song.id);
        setQueue({ songs: newQueue, index: Math.max(0, idx) });
      } else {
        setQueue({ songs: [song], index: 0 });
      }
    },
    [currentSong],
  );

  const playAtIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= queue.length) return;
      blockAutoplayRef.current = false;
      if (queue[index] === currentSong) {
        if (embeddedPlayer.current) embeddedPlayer.current.playVideo();
        else {
          if (audioCtxRef.current?.state === 'suspended') void audioCtxRef.current.resume().catch(() => {});
          if (managedStream.current) managedStream.current.play();
          else void audioRef.current?.play().catch(() => {});
        }
      }
      setQueue((prev) => ({ ...prev, index }));
    },
    [queue, currentSong],
  );

  const startRadio = useCallback(async (song: Song) => {
    if (song.isLocal || soundCloudId(song.id)) return 'empty';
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
    if (!managedStream.current && !audio.hasAttribute('src') && !currentSong.isLocal) {
      blockAutoplayRef.current = false;
      streamRetryRef.current = { attempted: false, resumeAt: lastPlaybackTime.current || null };
      audio.src = getStreamUrl(currentSong.id);
      void audioCtxRef.current?.resume().catch(() => {});
      void audio.play().catch(() => setIsLoading(false));
      return;
    }
    if (managedStream.current) {
      if (!audio.paused || managedStream.current.pending) managedStream.current.pause();
      else {
        blockAutoplayRef.current = false;
        void audioCtxRef.current?.resume().catch(() => {});
        managedStream.current.play();
      }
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
    cancelCrossfade();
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
  }, [cancelCrossfade, setCurrentTime]);

  // Android WebView metadata alone does not publish a system media notification.
  useEffect(() => {
    if (!nativeMedia) return;
    void androidSession.setMetadata({
      title: currentSong?.title || '',
      artist: currentSong?.artist || '',
      album: currentSong?.album || 'Haruna Music',
    }).catch(console.warn);
  }, [currentSong]);

  // The native plugin treats even "paused" as a request to start a foreground
  // service. Never start it while loading or rebind it when duration changes.
  const sessionStarted = useRef(false);
  const hasSong = Boolean(currentSong);
  useEffect(() => {
    if (!nativeMedia || (!sessionStarted.current && (!hasSong || !isPlaying))) return;
    sessionStarted.current = hasSong;
    void androidSession.setPlaybackState({
      playbackState: !hasSong ? 'none' : isPlaying ? 'playing' : 'paused',
    }).catch(console.warn);
  }, [hasSong, isPlaying]);

  useEffect(() => {
    if (!nativeMedia || !currentSong || !Number.isFinite(duration) || duration <= 0) return;
    const sync = () => {
      void androidSession.setPositionState({
        duration, position: Math.min(duration, Math.max(0, getPlaybackTime())),
        playbackRate: audioRef.current?.playbackRate || 1,
      }).catch(console.warn);
    };
    sync();
    const audio = audioRef.current;
    audio?.addEventListener('seeked', sync);
    audio?.addEventListener('ratechange', sync);
    return () => {
      audio?.removeEventListener('seeked', sync);
      audio?.removeEventListener('ratechange', sync);
    };
  }, [currentSong, duration, isPlaying, getPlaybackTime]);

  const nativeNavigation = useRef({ nextTrack, prevTrack, seekTo });
  useEffect(() => {
    nativeNavigation.current = { nextTrack, prevTrack, seekTo };
  }, [nextTrack, prevTrack, seekTo]);

  useEffect(() => {
    if (!nativeMedia) return;
    const handlers = {
      play: () => {
        blockAutoplayRef.current = false;
        void audioCtxRef.current?.resume().catch(() => {});
        if (managedStream.current) managedStream.current.play();
        else void audioRef.current?.play().catch(() => {});
      },
      pause: () => {
        if (managedStream.current) managedStream.current.pause();
        else audioRef.current?.pause();
      },
      nexttrack: () => nativeNavigation.current.nextTrack(),
      previoustrack: () => nativeNavigation.current.prevTrack(),
      seekto: ({ seekTime }: { seekTime?: number | null }) => {
        if (seekTime != null) nativeNavigation.current.seekTo(seekTime);
      },
    };
    const keys = Object.keys(handlers) as (keyof typeof handlers)[];
    for (const action of keys) void androidSession.setActionHandler({ action }, handlers[action]);
    return () => {
      for (const action of keys) void androidSession.setActionHandler({ action }, null);
    };
  }, []);

  useEffect(() => {
    if (import.meta.env.MODE !== 'desktop' || !('mediaSession' in navigator)) return;
    const media = navigator.mediaSession;
    media.playbackState = currentSong ? (isPlaying ? 'playing' : 'paused') : 'none';

    const syncPosition = () => {
      if (!currentSong || !Number.isFinite(duration) || duration <= 0) {
        media.setPositionState();
        return;
      }
      const time = getPlaybackTime();
      if (!Number.isFinite(time)) return;
      media.setPositionState({
        duration,
        position: Math.max(0, Math.min(time, duration)),
        playbackRate: embeddedPlayer.current ? 1 : audioRef.current?.playbackRate || 1,
      });
    };
    const seekBackward = (event: MediaSessionActionDetails) => seekTo(getPlaybackTime() - (event.seekOffset ?? 10));
    const seekForward = (event: MediaSessionActionDetails) => seekTo(getPlaybackTime() + (event.seekOffset ?? 10));
    media.setActionHandler('seekto', event => {
      if (event.seekTime !== undefined) seekTo(event.seekTime);
    });
    media.setActionHandler('seekbackward', seekBackward);
    media.setActionHandler('seekforward', seekForward);
    syncPosition();
    const unsubscribe = playbackClock.subscribe(syncPosition);
    return () => {
      unsubscribe();
      media.setActionHandler('seekto', null);
      media.setActionHandler('seekbackward', null);
      media.setActionHandler('seekforward', null);
    };
  }, [currentSong, duration, isPlaying, getPlaybackTime, playbackClock, seekTo]);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    embeddedPlayer.current?.setVolume(clamped * 100);
    const next = crossfade.current;
    const angle = (next?.progress ?? 0) * Math.PI / 2;
    if (audioRef.current) setDeckLevel(audioRef.current, Math.cos(angle));
    if (next) setDeckLevel(next.audio, Math.sin(angle));
  }, [setDeckLevel]);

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

  const playRecommended = useCallback((song: Song) => {
    blockAutoplayRef.current = false;
    radioRequestRef.current += 1;
    setQueue(previous => {
      const songs = [...previous.songs];
      const index = previous.index + 1;
      songs.splice(index, 0, song);
      return { songs, index };
    });
  }, []);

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
    cancelCrossfade();
    embeddedPlayer.current?.pauseVideo();
    audioRef.current?.pause();
    setQueue({ songs: [], index: -1 });
    setPlayerOpen(false);
    setSleepTimer(null);
  }, [setSleepTimer, cancelCrossfade]);

  const isLiked = useCallback((id: string) => likedSongs.some((s) => s.id === id), [likedSongs]);

  const toggleLike = useCallback((song: Song) => {
    setLikedSongs((prev) => {
      const exists = prev.some((s) => s.id === song.id);
      const next = exists ? prev.filter((s) => s.id !== song.id) : [song, ...prev];
      saveLikedSongs(next);
      return next;
    });
  }, []);

  const createPlaylist = useCallback((name: string, songs: Song[] = [], sourceUrl?: string) => {
    const pl: UserPlaylist = {
      id: sourceUrl ? `album_${encodeURIComponent(sourceUrl)}` : `pl_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      name: name.trim() || 'New Playlist',
      createdAt: Date.now(),
      songs: sourceUrl ? [...new Map(songs.map(song => [song.id, song])).values()] : songs,
      sourceUrl,
    };
    setPlaylists((prev) => {
      const existing = sourceUrl ? prev.find(item => item.id === pl.id) : undefined;
      const importedIds = new Set(pl.songs.map(song => song.id));
      // A partial match must not erase previously imported or manually added songs.
      const next = existing ? prev.map(item => item.id === pl.id ? {
        ...item,
        songs: [...pl.songs, ...item.songs.filter(song => !importedIds.has(song.id))],
      } : item) : [pl, ...prev];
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
    if (patch.eqEnabled && audioRef.current?.hasAttribute('src') && !embeddedPlayer.current) {
      ensureWebAudioEq();
      if (audioCtxRef.current?.state === 'suspended') void audioCtxRef.current.resume().catch(() => {});
    }
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, [ensureWebAudioEq]);

  const onEmbedReady = useCallback((player: YouTubePlayer | null) => {
    embeddedPlayer.current = player;
    if (player) player.setVolume(volumeRef.current * 100);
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
  const openYouTubeVideo = useCallback(() => {
    const audio = audioRef.current;
    if (!currentSong || currentSong.isLocal || !/^[\w-]{11}$/.test(currentSong.id) || !audio || embed) return;
    const start = audio.currentTime || lastPlaybackTime.current;
    blockAutoplayRef.current = false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setStreamError(null);
    setIsLoading(false);
    setEmbed({ id: currentSong.id, start, autoplay: true });
  }, [currentSong, embed]);
  const closeEmbed = useCallback(() => {
    const position = embeddedPlayer.current?.getCurrentTime();
    if (position !== undefined && Number.isFinite(position)) lastPlaybackTime.current = position;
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
    sync();
    if (!isPlaying && !isLoading) return;
    const timer = window.setInterval(sync, 250);
    return () => window.clearInterval(timer);
  }, [embed, isPlaying, isLoading, setCurrentTime]);

  return (
    <PlayerContext.Provider
      value={{
        currentSong,
        queue,
        queueIndex,
        recommendations,
        recommendationsStatus: related.status,
        retryRecommendations: related.retry,
        isPlaying,
        isLoading,
        streamError,
        openYouTubeVideo,
        embeddedPlayback: embed && embed.id === currentSong?.id && (
          <YouTubePlayback id={embed.id} title={currentSong.title} start={embed.start} autoplay={embed.autoplay}
            onReady={onEmbedReady} onState={onEmbedState} onError={onEmbedError} onClose={closeEmbed} />
        ),
        playbackClock,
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
        listeningStats,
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
        playRecommended,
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

export function usePlaybackTime(enabled = true): number {
  const { playbackClock } = usePlayer();
  return useSyncExternalStore(enabled ? playbackClock.subscribe : ignoreUpdates, playbackClock.getSnapshot);
}

export function useListeningStats(): ListeningStats {
  const { listeningStats } = usePlayer();
  return useSyncExternalStore(listeningStats.subscribe, listeningStats.getSnapshot);
}

const nativeMedia = import.meta.env.MODE === 'mobile' && Capacitor.getPlatform() === 'android';
