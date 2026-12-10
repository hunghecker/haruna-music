import { apiFetch } from './apiUrl';
import { fetchBrowseDetail, searchMusic } from './innertube';
import type { Song } from '../types/music';

export interface CatalogTrack {
  title: string;
  artist: string;
  duration: number;
}

export const SPOTIFY_VIETNAM_CHART = 'spotify:playlist:37i9dQZEVXbLdGSmz6xilI';
export const SPOTIFY_VIETNAM_CHART_URL = 'https://open.spotify.com/playlist/37i9dQZEVXbLdGSmz6xilI';

type CollectionType = 'album' | 'playlist';
type ImportProgress = (done: number, total: number) => void;

export interface ImportedAlbum {
  title: string;
  sourceUrl: string;
  songs: Song[];
  missed: string[];
  duplicateCount?: number;
}

const normalize = (text: string) => text.toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replaceAll('đ', 'd').replace(/[’']/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const withoutGuest = (title: string) => title
  .replace(/\s*[(\[]\s*(?:feat\.?|ft\.?|featuring|with|cùng với)\s+[^)\]]+[)\]]/gi, '')
  .replace(/\s+[-–]\s*(?:feat\.?|ft\.?|featuring|with|cùng với)\s+.+$/i, '')
  .trim();

const remaster = /^(.*) (?:remaster|remastered)(?: (\d{4}))?$/;

function sameEdition(left: string, right: string): boolean {
  if (left === right) return true;
  const first = left.match(remaster);
  const second = right.match(remaster);
  return Boolean(first && second && first[1] === second[1] && (!first[2] || !second[2]));
}

const youtubeHosts = new Set(['music.youtube.com', 'www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be']);
const invalidLink = 'Hãy dán liên kết album hoặc playlist từ Spotify, Apple Music hay YouTube.';

async function readYouTubeAlbum(browseId: string, playlistId?: string): Promise<ImportedAlbum> {
  let album = await fetchBrowseDetail(browseId, false, AbortSignal.timeout(30000), true);
  if (playlistId?.startsWith('OLAK5uy_') && album.title === 'Details' && !album.albumPlaylistId) {
    // Album share links can return a playlist with rows but no header.
    const lookups = await Promise.allSettled(album.songs.slice(0, 2).map(async track => {
      const { songs } = await searchMusic(track.title + ' ' + track.artist, 'songs', AbortSignal.timeout(10000));
      return songs.find(song => song.id === track.id && song.albumId)?.albumId;
    }));
    const albumIds = new Set(lookups.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []));
    const versions = await Promise.allSettled([...albumIds].map(id => fetchBrowseDetail(id, false, AbortSignal.timeout(12000))));
    const identified = versions.find(result => result.status === 'fulfilled'
      && result.value.albumPlaylistId === playlistId && result.value.songs.length > 0);
    if (identified?.status === 'fulfilled') album = identified.value;
  }

  const canonicalId = album.albumPlaylistId || playlistId;
  const fallbackTitle = playlistId?.startsWith('PL') ? 'Playlist YouTube' : 'Album YouTube Music';
  const title = album.title === 'Details' ? album.songs[0]?.album || fallbackTitle : album.title;
  return {
    title,
    sourceUrl: canonicalId ? 'https://music.youtube.com/playlist?list=' + canonicalId : 'https://music.youtube.com/browse/' + browseId,
    songs: album.songs,
    missed: [],
  };
}

function bestCatalogMatch(track: CatalogTrack, albumTitle: string, songs: Song[], apple: boolean): Song | undefined {
  const exactTitle = normalize(track.title);
  const mainTitle = normalize(withoutGuest(track.title));
  const primaryArtist = normalize(track.artist.split(',')[0]);
  const album = normalize(albumTitle);
  let best: { song: Song; score: number } | undefined;
  for (const song of songs) {
    const songTitle = normalize(song.title);
    const titleMatches = songTitle === exactTitle;
    const songAlbum = song.album ? normalize(song.album) : '';
    const sameAlbum = Boolean(songAlbum && (apple ? sameEdition(songAlbum, album) : songAlbum === album));
    const remasteredTrack = apple && sameAlbum && songTitle.match(remaster)?.[1] === exactTitle;
    if (!titleMatches && !remasteredTrack && normalize(withoutGuest(song.title)) !== mainTitle) continue;
    const artist = normalize(song.artist);
    if (!primaryArtist || !(' ' + artist + ' ').includes(' ' + primaryArtist + ' ')) continue;
    const durationDelta = song.duration && track.duration ? Math.abs(song.duration - track.duration) : undefined;
    if (durationDelta !== undefined && durationDelta > (titleMatches ? 15 : 7)) continue;
    if (!titleMatches && !sameAlbum && (durationDelta === undefined || song.isMusicVideo)) continue;
    const score = (sameAlbum ? 30 : 0) + (titleMatches ? 12 : 0) + (song.isMusicVideo ? 0 : 8)
      + (artist === normalize(track.artist) ? 4 : 0) + (durationDelta === undefined ? 0 : 15 - durationDelta);
    if (!best || score > best.score) best = { song, score };
  }
  return best?.song;
}

async function findCatalogAlbumTracks(title: string, artist: string, apple: boolean): Promise<Song[]> {
  const edition = normalize(title);
  const query = (apple ? edition.match(remaster)?.[1] : undefined) || title;
  const { cards } = await searchMusic(query + ' ' + artist, 'albums', AbortSignal.timeout(10000));
  const album = cards.find(card => card.type === 'album' && (apple ? sameEdition(normalize(card.title), edition) : normalize(card.title) === edition)
    && (' ' + normalize(card.subtitle) + ' ').includes(' ' + normalize(artist) + ' '));
  if (!album) return [];
  return (await fetchBrowseDetail(album.id, false, AbortSignal.timeout(12000))).songs;
}

async function findCatalogTrack(track: CatalogTrack, title: string, albumTracks: Song[], apple: boolean, signal?: AbortSignal) {
  const albumMatch = bestCatalogMatch(track, title, albumTracks, apple);
  if (albumMatch && !albumMatch.isMusicVideo) return albumMatch;
  const searchSignal = () => signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000);
  const { songs } = await searchMusic(track.title + ' ' + track.artist, 'songs', searchSignal());
  const match = bestCatalogMatch(track, title, songs, apple) || albumMatch;
  if (match) return match;

  const cleanTitle = withoutGuest(track.title);
  const artist = track.artist.split(',')[0].trim();
  if (cleanTitle === track.title && artist === track.artist) return undefined;
  const fallback = await searchMusic(cleanTitle + ' ' + artist, 'songs', searchSignal());
  return bestCatalogMatch(track, title, fallback.songs, apple);
}

export async function fetchSpotifyVietnamChart(signal: AbortSignal): Promise<CatalogTrack[]> {
  const id = SPOTIFY_VIETNAM_CHART.split(':').at(-1);
  const response = await apiFetch(`/api/spotify-album.php?id=${id}&type=playlist`, {
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok) throw new Error('Chưa tải được bảng xếp hạng Spotify.');
  const { tracks }: { tracks?: CatalogTrack[] } = await response.json();
  if (!Array.isArray(tracks) || !tracks.length) throw new Error('Spotify chưa trả về danh sách bài hát.');
  return tracks.slice(0, 50);
}

export async function matchSpotifyChartTracks(tracks: CatalogTrack[], signal: AbortSignal) {
  const matches: Array<Song | undefined> = [];
  for (let start = 0; start < tracks.length; start += 5) {
    signal.throwIfAborted();
    const batch = await Promise.allSettled(tracks.slice(start, start + 5)
      .map(track => findCatalogTrack(track, '', [], false, signal)));
    matches.push(...batch.map(result => result.status === 'fulfilled' ? result.value : undefined));
  }
  return matches;
}

async function readCatalogCollection(endpoint: string, sourceUrl: string, provider: 'Spotify' | 'Apple Music',
  type: CollectionType, onProgress?: ImportProgress): Promise<ImportedAlbum> {
  const apple = provider === 'Apple Music';
  const response = await apiFetch(endpoint, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Chưa đọc được danh sách ${provider}. Hãy kiểm tra liên kết và quyền chia sẻ.`);

  const album: { title: string; tracks: CatalogTrack[] } = await response.json();
  if (!Array.isArray(album.tracks) || !album.tracks.length) throw new Error(`${provider} chưa trả về danh sách bài từ liên kết này.`);
  const primaryArtist = album.tracks[0].artist.split(',')[0].trim();
  const albumTracks = type === 'album' && album.title && primaryArtist
    ? await findCatalogAlbumTracks(album.title, primaryArtist, apple).catch(() => []) : [];
  const matched: Array<Song | undefined> = [];

  onProgress?.(0, album.tracks.length);
  for (let start = 0; start < album.tracks.length; start += 5) {
    const results = await Promise.allSettled(album.tracks.slice(start, start + 5)
      .map(track => findCatalogTrack(track, album.title, albumTracks, apple)));
    matched.push(...results.map(result => result.status === 'fulfilled' ? result.value : undefined));
    onProgress?.(matched.length, album.tracks.length);
  }

  // Track search can reveal the exact edition even when album search did not return it.
  if (type === 'album' && !albumTracks.length && matched.includes(undefined)) {
    const matchesEdition = (title: string) => apple
      ? sameEdition(normalize(title), normalize(album.title)) : normalize(title) === normalize(album.title);
    const albumId = matched.find(song => song?.albumId && song.album
      && matchesEdition(song.album))?.albumId;
    if (albumId) {
      const detail = await fetchBrowseDetail(albumId, false, AbortSignal.timeout(12000)).catch(() => null);
      if (detail && matchesEdition(detail.title)) {
        album.tracks.forEach((track, index) => {
          matched[index] ??= bestCatalogMatch(track, album.title, detail.songs, apple);
        });
      }
    }
  }

  return {
    title: album.title || `${type === 'playlist' ? 'Playlist' : 'Album'} ${provider}`,
    sourceUrl,
    songs: matched.filter((song): song is Song => Boolean(song)),
    missed: album.tracks.filter((_, index) => !matched[index]).map(track => track.title),
  };
}

async function readImportSource(link: string, onProgress?: ImportProgress): Promise<ImportedAlbum> {
  let url: URL;
  try {
    const value = link.trim()
      .replace(/^spotify:(album|playlist):([\da-z]{22})$/i, 'https://open.spotify.com/$1/$2')
      .replace(/^(?=(?:open\.spotify\.com|(?:embed\.)?music\.apple\.com|(?:(?:music|www|m)\.)?youtube\.com|youtu\.be)\/)/i, 'https://');
    url = new URL(value);
  } catch {
    throw new Error(invalidLink);
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error(invalidLink);
  if (youtubeHosts.has(url.hostname)) {
    const list = url.searchParams.get('list') || '';
    const browse = url.pathname.match(/^\/browse\/(MPRE[\w-]+)\/?$/)?.[1];
    if (browse) return readYouTubeAlbum(browse);
    if (/^(?:OLAK5uy_|PL)[\w-]+$/.test(list)) return readYouTubeAlbum('VL' + list, list);
    throw new Error(invalidLink);
  }
  if (url.hostname === 'music.apple.com' || url.hostname === 'embed.music.apple.com') {
    const apple = url.pathname.match(/^\/([a-z]{2})\/(album|playlist)\/(?:[^/]+\/)?(\d{1,20}|pl\.[\w.-]{1,100})\/?$/i);
    if (!apple) throw new Error(invalidLink);
    const [, country, collectionType, id] = apple;
    const storefront = country.toLowerCase();
    const type = collectionType.toLowerCase() === 'playlist' ? 'playlist' : 'album';
    if ((type === 'playlist') !== id.startsWith('pl.')) throw new Error(invalidLink);
    const params = new URLSearchParams({ storefront, type, id });
    return readCatalogCollection(`/api/apple-music.php?${params}`, `https://music.apple.com/${storefront}/${type}/${id}`,
      'Apple Music', type, onProgress);
  }
  const spotify = url.hostname === 'open.spotify.com'
    && url.pathname.match(/^\/(?:intl-[a-z-]+\/|embed\/)?(album|playlist)\/([a-zA-Z0-9]{22})\/?$/);
  if (!spotify) throw new Error(invalidLink);
  const [, collectionType, id] = spotify;
  const type = collectionType === 'playlist' ? 'playlist' : 'album';
  return readCatalogCollection(`/api/spotify-album.php?id=${id}&type=${type}`, `https://open.spotify.com/${type}/${id}`,
    'Spotify', type, onProgress);
}

export async function importAlbum(link: string, onProgress?: ImportProgress): Promise<ImportedAlbum> {
  const result = await readImportSource(link, onProgress);
  const songs = [...new Map(result.songs.map(song => [song.id, song])).values()];
  return { ...result, songs, duplicateCount: result.songs.length - songs.length };
}
