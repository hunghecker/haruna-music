import { fetchBrowseDetail, searchMusic } from './innertube';
import type { Song } from '../types/music';

interface SpotifyTrack {
  title: string;
  artist: string;
  duration: number;
}

const normalize = (text: string) => text.toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replaceAll('đ', 'd').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export async function importAlbum(link: string): Promise<{ title: string; songs: Song[]; missed: string[] }> {
  const invalid = 'Hãy dán liên kết album Spotify hoặc YouTube Music.';
  let url: URL;
  try {
    url = new URL(link.trim().replace(/^spotify:album:([\da-z]{22})$/i, 'https://open.spotify.com/album/$1'));
  } catch {
    throw new Error(invalid);
  }
  if (url.protocol !== 'https:') throw new Error(invalid);
  if (url.hostname === 'music.youtube.com') {
    const list = url.searchParams.get('list') || '';
    const browse = url.pathname.match(/^\/browse\/(MPRE[a-zA-Z0-9_-]+)\/?$/)?.[1];
    const id = browse || (/^OLAK5uy_[\w-]+$/.test(list) && ['/playlist', '/watch'].includes(url.pathname) ? 'VL' + list : '');
    if (!id) throw new Error(invalid);
    const album = await fetchBrowseDetail(id, false);
    return { title: album.title === 'Details' ? album.songs[0]?.album || 'Album YouTube Music' : album.title, songs: album.songs, missed: [] };
  }
  const spotifyId = url.hostname === 'open.spotify.com'
    && url.pathname.match(/^\/(?:intl-[a-z-]+\/|embed\/)?album\/([a-zA-Z0-9]{22})\/?$/)?.[1];
  if (!spotifyId) throw new Error(invalid);

  const response = await fetch('/api/spotify-album.php?id=' + spotifyId);
  if (!response.ok) throw new Error('Chưa đọc được album Spotify. Hãy kiểm tra liên kết và thử lại.');
  const album: { title: string; tracks: SpotifyTrack[] } = await response.json();
  const matched: Array<Song | undefined> = [];
  for (let start = 0; start < album.tracks.length; start += 3) {
    const results = await Promise.allSettled(album.tracks.slice(start, start + 3).map(async (track) => {
      const { songs } = await searchMusic(track.title + ' ' + track.artist, 'songs');
      const artist = normalize(track.artist.split(',')[0]);
      return songs.find((song) => normalize(song.title) === normalize(track.title)
        && artist && normalize(song.artist).includes(artist)
        && (!song.duration || !track.duration || Math.abs(song.duration - track.duration) <= 15));
    }));
    matched.push(...results.map(result => result.status === 'fulfilled' ? result.value : undefined));
  }
  return {
    title: album.title,
    songs: matched.filter((song): song is Song => Boolean(song)),
    missed: album.tracks.filter((_, index) => !matched[index]).map(track => track.title),
  };
}
