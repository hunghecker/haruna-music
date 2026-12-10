import type { LyricsResult, Song } from '../types/music';
import { fetchLyrics, getStreamUrl, parseLrc, searchMusic } from './innertube';
import { fetchKaraokeLyrics } from './karaoke';
import { alignRecordings, findAlbumVersion, moveLyrics } from './lyricAlignment';

export async function fetchVideoAlignedLyrics(video: Song, signal: AbortSignal): Promise<LyricsResult | null> {
  const { songs } = await searchMusic(`${video.title} ${video.artist}`, 'songs', signal);
  const album = findAlbumVersion(video, songs);
  if (!album?.duration || !video.duration || album.duration > 480 || video.duration > 480
    || Math.abs(album.duration - video.duration) < 2) return null;

  const recording = alignRecordings(getStreamUrl(album.id), getStreamUrl(video.id), signal).catch(() => null);
  const base = fetchLyrics(album, signal).catch(() => null);
  const rich = fetchKaraokeLyrics(album, signal, parseLrc).catch(() => null);
  const [offset, lineLyrics, wordLyrics] = await Promise.all([recording, base, rich]);
  const source = wordLyrics ?? lineLyrics;
  if (signal.aborted || offset === null || !source?.synced.length) return null;
  return { ...source, synced: moveLyrics(source.synced, offset) };
}
