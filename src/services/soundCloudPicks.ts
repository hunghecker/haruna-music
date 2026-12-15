import type { Song } from '../types/music';
import { searchSoundCloud } from './soundcloud';
import { soundCloudId } from './soundcloudCatalog';

const topics = ['V-pop', 'nhạc chill Việt', 'indie Việt', 'rap Việt', 'lofi Việt Nam'];

export async function soundCloudPicks(history: Song[], liked: Song[], previous: Song[], round: number, signal: AbortSignal) {
  const recent = [...history.slice(0, 16), ...liked.slice(0, 16)];
  const artists = new Map<string, string>();
  // Prefer SoundCloud artists, then use other online artists. Never send local file metadata.
  for (const song of [...recent.filter(s => soundCloudId(s.id)), ...recent]) {
    if (song.isLocal || !(soundCloudId(song.id) || /^[\w-]{11}$/.test(song.id))) continue;
    const artist = song.artist.trim().replace(/\s+- Topic$/i, '');
    if (!artist || artist.length > 120 || /^(soundcloud|unknown artist|không rõ nghệ sĩ)$/i.test(artist)) continue;
    artists.set(artist.toLowerCase(), artist);
  }

  const topic = topics[round % topics.length];
  const artist = artists.size ? [...artists.values()][round % artists.size] : undefined;
  const played = new Set(history.map(song => song.id));
  const shown = new Set(previous.map(song => song.id));
  const songs = new Map<string, Song>();
  for (const query of artist ? [artist, topic] : [topic]) {
    for (const song of await searchSoundCloud(query, signal)) {
      if (soundCloudId(song.id) && !played.has(song.id)) songs.set(song.id, song);
    }
    if (signal.aborted || songs.size >= 8) break;
  }
  return [...songs.values()]
    .sort((a, b) => Number(shown.has(a.id)) - Number(shown.has(b.id)))
    .slice(0, 8);
}
