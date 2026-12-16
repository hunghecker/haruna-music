import { exportRecap, restoreRecap } from './recap';
import type { AppSettings, ListeningStats, Song, UserPlaylist } from '../types/music';

const DB_NAME = 'mochy_music_web_db';
const DB_VERSION = 1;
const STORE_LOCAL_AUDIO = 'local_audio';
const SETTINGS_KEY = 'mochy_settings_v1';
const LIKED_KEY = 'mochy_liked_v1';
const PLAYLISTS_KEY = 'mochy_playlists_v1';
const HISTORY_KEY = 'mochy_history_v1';
const SEARCH_HISTORY_KEY = 'mochy_search_history_v1';
const STATS_KEY = 'mochy_stats_v1';
const LYRIC_OFFSETS_KEY = 'mochy_lyric_offsets_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  username: 'Haruna Listener',
  glassBlur: import.meta.env.MODE === 'desktop' ? 'off' : 'high',
  theme: 'dark',
  pureBlack: true,
  autoQueue: true,
  eqEnabled: false,
  eqGains: [0, 0, 0, 0, 0],
  pipedFallback: '',
  hl: 'vi',
  gl: 'VN',
  playerStyle: 'flagship',
  playbackRate: 1,
  preservePitch: true,
  crossfadeSeconds: 5,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function getSettings(): AppSettings {
  const settings = { ...DEFAULT_SETTINGS, ...readJson<Partial<AppSettings>>(SETTINGS_KEY, {}) };
  const { playbackRate, preservePitch } = settings;
  return {
    ...settings,
    username: settings.username === 'Mochy Listener' ? DEFAULT_SETTINGS.username : settings.username,
    playbackRate: Number.isFinite(playbackRate) ? Math.min(2, Math.max(0.5, playbackRate)) : 1,
    preservePitch: preservePitch !== false,
    crossfadeSeconds: [0, 3, 5, 8, 12].includes(settings.crossfadeSeconds) ? settings.crossfadeSeconds : 5,
  };
}

export function getLyricOffset(songId: string): number {
  const offset = readJson<Record<string, number>>(LYRIC_OFFSETS_KEY, {})?.[songId];
  return Number.isFinite(offset) ? Math.max(-5000, Math.min(5000, offset)) : 0;
}

export function saveLyricOffset(songId: string, milliseconds: number): void {
  const offsets = { ...readJson<Record<string, number>>(LYRIC_OFFSETS_KEY, {}) };
  if (milliseconds === 0) delete offsets[songId];
  else offsets[songId] = milliseconds;
  writeJson(LYRIC_OFFSETS_KEY, offsets);
}

export function saveSettings(settings: AppSettings): void {
  writeJson(SETTINGS_KEY, settings);
}

export function getLikedSongs(): Song[] {
  return readJson<Song[]>(LIKED_KEY, []);
}

export function saveLikedSongs(songs: Song[]): void {
  writeJson(LIKED_KEY, songs);
}

export function getPlaylists(): UserPlaylist[] {
  return readJson<UserPlaylist[]>(PLAYLISTS_KEY, []);
}

export function savePlaylists(playlists: UserPlaylist[]): void {
  writeJson(PLAYLISTS_KEY, playlists);
}

export function getPlayHistory(): Song[] {
  return readJson<Song[]>(HISTORY_KEY, []);
}

export function addToPlayHistory(song: Song): Song[] {
  const prev = getPlayHistory().filter((s) => s.id !== song.id);
  const next = [song, ...prev].slice(0, 40);
  writeJson(HISTORY_KEY, next);
  return next;
}

export function getSearchHistory(): string[] {
  return readJson<string[]>(SEARCH_HISTORY_KEY, []);
}

export function addSearchHistory(query: string): string[] {
  const q = query.trim();
  if (!q) return getSearchHistory();
  const prev = getSearchHistory().filter((x) => x.toLowerCase() !== q.toLowerCase());
  const next = [q, ...prev].slice(0, 15);
  writeJson(SEARCH_HISTORY_KEY, next);
  return next;
}

export function clearSearchHistory(): void {
  writeJson(SEARCH_HISTORY_KEY, []);
}

export function getListeningStats(): ListeningStats {
  const existing = readJson<Partial<ListeningStats> | null>(STATS_KEY, null);
  if (existing && existing.userId) {
    return {
      totalSeconds: existing.totalSeconds ?? 0,
      totalPlays: existing.totalPlays ?? 0,
      joinedAt: existing.joinedAt ?? Date.now(),
      userId: existing.userId,
    };
  }
  const fresh: ListeningStats = {
    totalSeconds: 0,
    totalPlays: 0,
    joinedAt: Date.now(),
    userId: `USR#${Math.floor(1000000000 + Math.random() * 9000000000)}`,
  };
  writeJson(STATS_KEY, fresh);
  return fresh;
}

export function incrementPlayCount(): ListeningStats {
  const stats = getListeningStats();
  stats.totalPlays += 1;
  writeJson(STATS_KEY, stats);
  return stats;
}

export function addListeningSeconds(seconds: number): ListeningStats {
  const stats = getListeningStats();
  stats.totalSeconds += seconds;
  writeJson(STATS_KEY, stats);
  return stats;
}

// IndexedDB for local uploaded audio files
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_LOCAL_AUDIO)) {
        db.createObjectStore(STORE_LOCAL_AUDIO, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface StoredLocalTrack {
  id: string;
  title: string;
  artist: string;
  duration?: number;
  blob: Blob;
  addedAt: number;
}

export async function saveLocalTrack(track: StoredLocalTrack): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LOCAL_AUDIO, 'readwrite');
    tx.objectStore(STORE_LOCAL_AUDIO).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllLocalTracks(): Promise<Song[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LOCAL_AUDIO, 'readonly');
    const req = tx.objectStore(STORE_LOCAL_AUDIO).getAll();
    req.onsuccess = () => {
      const items = (req.result || []) as StoredLocalTrack[];
      items.sort((a, b) => b.addedAt - a.addedAt);
      resolve(
        items.map((item) => ({
          id: item.id,
          title: item.title,
          artist: item.artist || 'Local File',
          thumbnail: '',
          duration: item.duration,
          isLocal: true,
        })),
      );
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getLocalTrackBlobUrl(id: string): Promise<string | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LOCAL_AUDIO, 'readonly');
    const req = tx.objectStore(STORE_LOCAL_AUDIO).get(id);
    req.onsuccess = () => {
      const rec = req.result as StoredLocalTrack | undefined;
      if (!rec?.blob) {
        resolve(null);
        return;
      }
      resolve(URL.createObjectURL(rec.blob));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteLocalTrack(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LOCAL_AUDIO, 'readwrite');
    tx.objectStore(STORE_LOCAL_AUDIO).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function exportLibraryBackup(): string {
  return JSON.stringify(
    {
      app: 'Haruna',
      exportedAt: new Date().toISOString(),
      settings: getSettings(),
      liked: getLikedSongs(),
      playlists: getPlaylists(),
      history: getPlayHistory(),
      recap: exportRecap(),
    },
    null,
    2,
  );
}

export function importLibraryBackup(jsonText: string): boolean {
  try {
    const data = JSON.parse(jsonText);
    restoreRecap(data.recap);
    if (data.settings) saveSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    if (Array.isArray(data.liked)) saveLikedSongs(data.liked);
    if (Array.isArray(data.playlists)) savePlaylists(data.playlists);
    if (Array.isArray(data.history)) writeJson(HISTORY_KEY, data.history);
    return true;
  } catch {
    return false;
  }
}
