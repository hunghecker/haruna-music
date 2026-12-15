// Public SoundCloud catalogue and transcoding selection adapted from MotlySCL (see NOTICE).
import type { Song } from '../types/music.js';

const api = 'https://api-v2.soundcloud.com';
type Read = (url: string, signal: AbortSignal) => Promise<{ status: number; text: string }>;
type Transcoding = {
  url?: string; snipped?: boolean; preset?: string;
  format?: { protocol?: string; mime_type?: string };
};
type Track = {
  id?: number; title?: string; user?: { username?: string; avatar_url?: string };
  duration?: number; artwork_url?: string; permalink_url?: string; policy?: string;
  streamable?: boolean; track_authorization?: string; media?: { transcodings?: Transcoding[] };
};

export function soundCloudId(id: string) {
  return /^sc:(\d{1,16})$/.exec(id)?.[1];
}

export function validAudioUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password
      && (u.hostname.endsWith('.sndcdn.com') || u.hostname.endsWith('.soundcloud.cloud'));
  } catch { return false; }
}

function formats(t: Track) {
  if (t.policy !== 'ALLOW' || t.streamable === false) return [];
  return (t.media?.transcodings ?? []).filter(f => {
    const p = f.format?.protocol;
    return (p === 'progressive' || p === 'http' || p === 'hls') && !f.snipped
      && /^audio\/(mpeg|mp4|ogg)(;|$)/.test(f.format?.mime_type ?? '')
      && f.url?.startsWith(api + '/media/') && !f.url.includes('/preview');
  }).sort((a, b) => Number(a.format?.protocol === 'hls') - Number(b.format?.protocol === 'hls'));
}

export function toSong(t: Track): Song | null {
  if (!Number.isSafeInteger(t.id) || !t.id || t.id < 0 || !t.title || !formats(t).length) return null;
  const seconds = Math.round((t.duration || 0) / 1000);
  const cover = t.artwork_url || t.user?.avatar_url || '';
  return {
    id: 'sc:' + t.id, title: t.title, artist: t.user?.username || 'SoundCloud',
    thumbnail: /^https:\/\/[\w-]+\.sndcdn\.com\//.test(cover) ? cover.replace('-large.', '-t500x500.') : '',
    duration: seconds, durationText: seconds ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '',
    isMusicVideo: false,
    soundCloudUrl: t.permalink_url?.startsWith('https://soundcloud.com/') ? t.permalink_url : undefined,
  };
}

export function createSoundCloud(read: Read) {
  let cached: { id: string; until: number } | undefined;
  async function clientId(signal: AbortSignal) {
    if (cached && cached.until > Date.now()) return cached.id;
    const home = await read('https://soundcloud.com/', signal);
    const id = home.text.match(/"hydratable"\s*:\s*"apiClient"\s*,\s*"data"\s*:\s*\{\s*"id"\s*:\s*"([a-zA-Z0-9]{24,40})"/)?.[1];
    if (!id) throw Error('SoundCloud client unavailable');
    cached = { id, until: Date.now() + 3600000 };
    return id;
  }

  async function request(url: URL, signal: AbortSignal) {
    for (let attempt = 0; attempt < 2; attempt++) {
      url.searchParams.set('client_id', await clientId(signal));
      const result = await read(url.href, signal);
      if (result.status === 200) return JSON.parse(result.text);
      if (result.status !== 401 && result.status !== 403) break;
      cached = undefined;
    }
    throw Error('SoundCloud unavailable');
  }

  return {
    async search(query: string, signal: AbortSignal): Promise<Song[]> {
      const url = new URL(api + '/search/tracks');
      url.search = new URLSearchParams({ q: query.trim(), limit: '30', access: 'playable', linked_partitioning: '1' }).toString();
      const data = await request(url, signal);
      if (!Array.isArray(data.collection)) throw Error('Invalid SoundCloud results');
      const songs = new Map<string, Song>();
      for (const track of data.collection) {
        const song = toSong(track);
        if (song) songs.set(song.id, song);
      }
      return [...songs.values()];
    },
    async stream(id: string, signal: AbortSignal) {
      if (!/^\d{1,16}$/.test(id)) throw Error('Invalid SoundCloud id');
      const t: Track = await request(new URL(api + '/tracks/' + id), signal);
      if (String(t.id) !== id) throw Error('Different SoundCloud track');
      for (const f of formats(t).slice(0, 4)) {
        const url = new URL(f.url!);
        if (t.track_authorization) url.searchParams.set('track_authorization', t.track_authorization);
        const result = await request(url, signal).catch(() => null);
        if (signal.aborted) throw signal.reason;
        if (typeof result?.url === 'string' && validAudioUrl(result.url)) {
          return { url: result.url as string, hls: f.format?.protocol === 'hls' };
        }
      }
      throw Error('No playable SoundCloud audio');
    },
  };
}
