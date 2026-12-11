import { apiFetch, apiUrl } from './apiUrl';
import type { AlbumItem, HomeSection, LyricLine, LyricsResult, MoodChip, Song } from '../types/music';
import { getSettings } from './storage';
import { makeTimedLine, parseLyricTime } from './karaoke';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyObj = Record<string, any>;

export const VIETNAM_TOP_SONGS_BROWSE_ID = 'VLPL4fGSI1pDJn4bRKr6tjRWaGlqRg_zY_is';

async function callInnerTube(endpoint: string, body: AnyObj, signal?: AbortSignal): Promise<AnyObj> {
  const settings = getSettings();
  const res = await apiFetch('/api/innertube.php', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint,
      body,
      hl: settings.hl || 'en',
      gl: settings.gl || 'VN',
    }),
  });
  if (!res.ok) {
    throw new Error(`InnerTube error: ${res.status}`);
  }
  return res.json();
}

function getRunsText(runs?: AnyObj[]): string {
  if (!Array.isArray(runs)) return '';
  return runs.map((r) => r?.text || '').join('');
}

function pickThumbnail(thumbnails?: AnyObj[]): string {
  if (!Array.isArray(thumbnails) || thumbnails.length === 0) return '';
  const sorted = [...thumbnails].sort((a, b) => (b.width || 0) - (a.width || 0));
  return sorted[0]?.url || thumbnails[thumbnails.length - 1]?.url || '';
}

function isMusicVideo(endpoint: AnyObj | undefined): boolean | undefined {
  const type = endpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType;
  return typeof type === 'string' ? /_OMV$|_UGC$/.test(type) : undefined;
}

function parseDurationSeconds(text?: string): number | undefined {
  if (!text) return undefined;
  const parts = text.trim().split(':').map(Number);
  if (parts.some(Number.isNaN)) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

function parseResponsiveItem(renderer: AnyObj): { kind: 'song'; song: Song } | { kind: 'card'; card: AlbumItem } | null {
  const flexCols: AnyObj[] = renderer?.flexColumns || [];
  const titleCol = flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text;
  const subCol = flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text;
  const title = getRunsText(titleCol?.runs);
  const subtitleRuns: AnyObj[] = subCol?.runs || [];
  const subtitle = getRunsText(subtitleRuns);

  const navEndpoint =
    renderer?.navigationEndpoint ||
    titleCol?.runs?.[0]?.navigationEndpoint ||
    renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint;

  const videoId =
    navEndpoint?.watchEndpoint?.videoId ||
    renderer?.playlistItemData?.videoId;

  const browseId = navEndpoint?.browseEndpoint?.browseId;
  const pageType =
    navEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;

  const thumb = pickThumbnail(
    renderer?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
  );

  if (videoId) {
    // Extract artist, album, duration from subtitle runs
    const cleanRuns = subtitleRuns.filter((r) => r.text && r.text !== ' • ' && r.text !== ' & ');
    let artist = '';
    let artistId: string | undefined;
    let album: string | undefined;
    let albumId: string | undefined;
    let durationText: string | undefined;

    for (const r of cleanRuns) {
      const rBrowse = r?.navigationEndpoint?.browseEndpoint?.browseId;
      const rPage =
        r?.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;
      if (rPage === 'MUSIC_PAGE_TYPE_ARTIST' || (!artist && rBrowse?.startsWith('UC'))) {
        artist = artist ? `${artist}, ${r.text}` : r.text;
        if (!artistId) artistId = rBrowse;
      } else if (rPage === 'MUSIC_PAGE_TYPE_ALBUM' || rBrowse?.startsWith('MPREb')) {
        album = r.text;
        albumId = rBrowse;
      } else if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(r.text.trim())) {
        durationText = r.text.trim();
      }
    }

    if (!artist) {
      // Fallback: first segment before bullet
      const parts = subtitle.split('•').map((s) => s.trim()).filter(Boolean);
      const filtered = parts.filter((p) => !['Song', 'Video', 'Bài hát'].includes(p) && !/^\d+:\d+$/.test(p));
      artist = filtered[0] || subtitle || 'Unknown Artist';
      const durPart = parts.find((p) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(p));
      if (durPart && !durationText) durationText = durPart;
    }

    const fixedCol = renderer?.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text;
    const fixedDur = getRunsText(fixedCol?.runs);
    if (!durationText && /^\d{1,2}:\d{2}/.test(fixedDur)) {
      durationText = fixedDur;
    }

    return {
      kind: 'song',
      song: {
        id: videoId,
        title: title || 'Unknown Title',
        artist,
        artistId,
        album,
        albumId,
        thumbnail: thumb,
        durationText,
        duration: parseDurationSeconds(durationText),
        isMusicVideo: isMusicVideo(navEndpoint),
      },
    };
  }

  if (browseId) {
    let type: AlbumItem['type'] = 'playlist';
    if (pageType === 'MUSIC_PAGE_TYPE_ALBUM' || browseId.startsWith('MPREb')) type = 'album';
    else if (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || browseId.startsWith('UC')) type = 'artist';

    return {
      kind: 'card',
      card: {
        id: browseId,
        title: title || 'Unknown',
        subtitle,
        thumbnail: thumb,
        type,
      },
    };
  }

  return null;
}

function parseTwoRowItem(renderer: AnyObj): { kind: 'song'; song: Song } | { kind: 'card'; card: AlbumItem } | null {
  const title = getRunsText(renderer?.title?.runs);
  const subtitle = getRunsText(renderer?.subtitle?.runs);
  const thumb = pickThumbnail(renderer?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails);
  const nav = renderer?.navigationEndpoint;
  const videoId = nav?.watchEndpoint?.videoId;
  const browseId = nav?.browseEndpoint?.browseId;
  const pageType =
    nav?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;

  if (videoId) {
    return {
      kind: 'song',
      song: {
        id: videoId,
        title: title || 'Unknown',
        artist: subtitle || 'Unknown Artist',
        thumbnail: thumb,
        isMusicVideo: isMusicVideo(nav),
      },
    };
  }

  if (browseId) {
    let type: AlbumItem['type'] = 'playlist';
    if (pageType === 'MUSIC_PAGE_TYPE_ALBUM' || browseId.startsWith('MPREb')) type = 'album';
    else if (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || browseId.startsWith('UC')) type = 'artist';

    return {
      kind: 'card',
      card: {
        id: browseId,
        title: title || 'Unknown',
        subtitle,
        thumbnail: thumb,
        type,
      },
    };
  }

  return null;
}

export async function fetchHome(params?: string, signal?: AbortSignal): Promise<{ chips: MoodChip[]; sections: HomeSection[] }> {
  const body: AnyObj = { browseId: 'FEmusic_home' };
  if (params) body.params = params;

  const data = await callInnerTube('browse', body, signal);
  const tab = data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer;

  const chips: MoodChip[] = [];
  const chipItems = tab?.header?.chipCloudRenderer?.chips || [];
  for (const c of chipItems) {
    const r = c?.chipCloudChipRenderer;
    const text = getRunsText(r?.text?.runs);
    const p = r?.navigationEndpoint?.browseEndpoint?.params;
    if (text && p) chips.push({ title: text, params: p });
  }

  const sections: HomeSection[] = [];
  const contents: AnyObj[] = tab?.contents || [];
  for (const sec of contents) {
    const carousel = sec?.musicCarouselShelfRenderer;
    if (carousel) {
      const title = getRunsText(carousel?.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs);
      const items: HomeSection['items'] = [];
      for (const c of carousel.contents || []) {
        if (c.musicResponsiveListItemRenderer) {
          const parsed = parseResponsiveItem(c.musicResponsiveListItemRenderer);
          if (parsed) items.push(parsed);
        } else if (c.musicTwoRowItemRenderer) {
          const parsed = parseTwoRowItem(c.musicTwoRowItemRenderer);
          if (parsed) items.push(parsed);
        }
      }
      if (title && items.length > 0) sections.push({ title, items });
    }
  }

  return { chips, sections };
}

export type SearchFilter = 'all' | 'songs' | 'videos' | 'albums' | 'artists' | 'playlists';

const SEARCH_PARAMS: Record<SearchFilter, string | undefined> = {
  all: undefined,
  songs: 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D',
  videos: 'EgWKAQIQAWoKEAkQChAFEAMQBA%3D%3D',
  albums: 'EgWKAQIYAWoKEAkQChAFEAMQBA%3D%3D',
  artists: 'EgWKAQIgAWoKEAkQChAFEAMQBA%3D%3D',
  playlists: 'EgeKAQQoADgBagwQDhAKEAMQBRAJEAQ%3D',
};

function parseCardShelf(card: AnyObj): { kind: 'song'; song: Song } | { kind: 'card'; card: AlbumItem } | null {
  const title = getRunsText(card?.title?.runs);
  const subtitle = getRunsText(card?.subtitle?.runs);
  const thumb = pickThumbnail(card?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails);
  const nav = card?.onTap || card?.title?.runs?.[0]?.navigationEndpoint;
  const videoId = nav?.watchEndpoint?.videoId;
  const browseId = nav?.browseEndpoint?.browseId;
  const pageType =
    nav?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;

  if (videoId) {
    const parts = subtitle.split('•').map((s) => s.trim()).filter(Boolean);
    const filtered = parts.filter((p) => !['Song', 'Video', 'Bài hát'].includes(p) && !/^\d+:\d+$/.test(p));
    const artist = filtered[0] || subtitle || 'Unknown Artist';
    const durPart = parts.find((p) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(p));
    return {
      kind: 'song',
      song: {
        id: videoId,
        title: title || 'Unknown Title',
        artist,
        thumbnail: thumb,
        durationText: durPart,
        duration: parseDurationSeconds(durPart),
      },
    };
  }

  if (browseId) {
    let type: AlbumItem['type'] = 'playlist';
    if (pageType === 'MUSIC_PAGE_TYPE_ALBUM' || browseId.startsWith('MPREb')) type = 'album';
    else if (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || browseId.startsWith('UC')) type = 'artist';
    return {
      kind: 'card',
      card: {
        id: browseId,
        title: title || 'Unknown',
        subtitle,
        thumbnail: thumb,
        type,
      },
    };
  }

  return null;
}

export async function searchMusic(
  query: string,
  filter: SearchFilter = 'all',
  signal?: AbortSignal,
): Promise<{ songs: Song[]; cards: AlbumItem[] }> {
  const body: AnyObj = { query };
  if (SEARCH_PARAMS[filter]) body.params = SEARCH_PARAMS[filter];

  const data = await callInnerTube('search', body, signal);
  const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs || [];
  const sectionList = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];

  const songs: Song[] = [];
  const cards: AlbumItem[] = [];
  const seenIds = new Set<string>();

  const pushParsed = (parsed: { kind: 'song'; song: Song } | { kind: 'card'; card: AlbumItem } | null) => {
    if (!parsed) return;
    const id = parsed.kind === 'song' ? parsed.song.id : parsed.card.id;
    if (seenIds.has(id)) return;
    seenIds.add(id);
    if (parsed.kind === 'song') songs.push(filter === 'videos' ? { ...parsed.song, isMusicVideo: true } : parsed.song);
    else cards.push(parsed.card);
  };

  for (const sec of sectionList) {
    if (sec?.musicCardShelfRenderer) {
      pushParsed(parseCardShelf(sec.musicCardShelfRenderer));
      for (const item of sec.musicCardShelfRenderer.contents || []) {
        if (item?.musicResponsiveListItemRenderer) {
          pushParsed(parseResponsiveItem(item.musicResponsiveListItemRenderer));
        }
      }
    }

    const items =
      sec?.musicShelfRenderer?.contents ||
      sec?.itemSectionRenderer?.contents ||
      [];
    for (const item of items) {
      const r = item?.musicResponsiveListItemRenderer;
      if (r) pushParsed(parseResponsiveItem(r));
    }
  }

  return { songs, cards };
}

export async function fetchSearchSuggestions(input: string): Promise<string[]> {
  if (!input.trim()) return [];
  const data = await callInnerTube('music/get_search_suggestions', { input });
  const contents = data?.contents || [];
  const out: string[] = [];
  for (const sec of contents) {
    const items = sec?.searchSuggestionsSectionRenderer?.contents || [];
    for (const it of items) {
      const runs = it?.searchSuggestionRenderer?.suggestion?.runs;
      const txt = getRunsText(runs);
      if (txt) out.push(txt);
    }
  }
  return out.slice(0, 8);
}

export async function fetchBrowseDetail(browseId: string, includeRelated = true, signal?: AbortSignal, allTracks = false): Promise<{
  title: string;
  subtitle: string;
  thumbnail: string;
  songs: Song[];
  cards: AlbumItem[];
  albumPlaylistId?: string;
}> {
  const data = await callInnerTube('browse', { browseId }, signal);

  // Extract header
  const header =
    data?.header?.musicDetailHeaderRenderer ||
    data?.header?.musicImmersiveHeaderRenderer ||
    data?.header?.musicResponsiveHeaderRenderer;

  let title = getRunsText(header?.title?.runs);
  let albumArtist = '';
  let subtitle = getRunsText(header?.subtitle?.runs) || getRunsText(header?.description?.runs);
  let thumbnail = pickThumbnail(
    header?.thumbnail?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails ||
      header?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
  );

  // Two-column layout (new YT Music web)
  const twoCol = data?.contents?.twoColumnBrowseResultsRenderer;
  if (twoCol) {
    const primary = twoCol?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0];
    const respHeader = primary?.musicResponsiveHeaderRenderer;
    if (respHeader) {
      title = title || getRunsText(respHeader?.title?.runs);
      albumArtist = getRunsText(respHeader?.straplineTextOne?.runs);
      subtitle = subtitle || getRunsText(respHeader?.subtitle?.runs);
      thumbnail =
        thumbnail ||
        pickThumbnail(respHeader?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails);
    }
  }

  const songs: Song[] = [];
  const cards: AlbumItem[] = [];

  const sectionList =
    twoCol?.secondaryContents?.sectionListRenderer?.contents ||
    data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ||
    [];

  for (const sec of sectionList) {
    const shelf = sec?.musicShelfRenderer || sec?.musicPlaylistShelfRenderer;
    if (shelf) {
      const items: AnyObj[] = [...(shelf.contents || [])];
      if (allTracks) {
        const seenTokens = new Set<string>();
        let page: AnyObj[] = items.slice();
        let token = shelf.continuations?.[0]?.nextContinuationData?.continuation;
        while (page.length || token) {
          token ??= page[page.length - 1]?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
          if (!token || seenTokens.has(token)) break;
          seenTokens.add(token);
          const result = await callInnerTube('browse', { continuation: token }, signal);
          const continuation = result.continuationContents?.musicPlaylistShelfContinuation;
          page = continuation?.contents || result.onResponseReceivedActions?.flatMap((action: AnyObj) =>
            action.appendContinuationItemsAction?.continuationItems || []) || [];
          items.push(...page);
          token = continuation?.continuations?.[0]?.nextContinuationData?.continuation;
        }
      }
      for (const item of items) {
        const r = item?.musicResponsiveListItemRenderer;
        if (!r || (allTracks && r.musicItemRendererDisplayPolicy === 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT')) continue;
        const parsed = parseResponsiveItem(r);
        if (!parsed) continue;
        if (parsed.kind === 'song') {
          if (!parsed.song.thumbnail && thumbnail) parsed.song.thumbnail = thumbnail;
          if (!parsed.song.album && title) parsed.song.album = title;
          if (browseId.startsWith('MPRE')) {
            parsed.song.albumId ??= browseId;
            if (parsed.song.artist === 'Unknown Artist' && albumArtist) parsed.song.artist = albumArtist;
          }
          songs.push(parsed.song);
        } else {
          cards.push(parsed.card);
        }
      }
    }
    const carousel = sec?.musicCarouselShelfRenderer;
    if (carousel && includeRelated) {
      for (const c of carousel.contents || []) {
        const parsed = c.musicTwoRowItemRenderer
          ? parseTwoRowItem(c.musicTwoRowItemRenderer)
          : c.musicResponsiveListItemRenderer
            ? parseResponsiveItem(c.musicResponsiveListItemRenderer)
            : null;
        if (!parsed) continue;
        if (parsed.kind === 'song') songs.push(parsed.song);
        else cards.push(parsed.card);
      }
    }
  }

  const canonicalUrl = data?.microformat?.microformatDataRenderer?.urlCanonical;
  const albumPlaylistId = typeof canonicalUrl === 'string'
    ? canonicalUrl.match(/[?&]list=(OLAK5uy_[\w-]+)(?:&|$)/)?.[1]
    : undefined;
  return { title: title || 'Details', subtitle, thumbnail, songs, cards, albumPlaylistId };
}

export async function fetchRadioQueue(videoId: string, signal?: AbortSignal): Promise<Song[]> {
  const data = await callInnerTube('next', {
    videoId,
    playlistId: `RDAMVM${videoId}`,
    isAudioOnly: true,
  }, signal);

  const tabs = data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs || [];
  const queueItems =
    tabs[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];

  const songs: Song[] = [];
  for (const item of queueItems) {
    const r = item?.playlistPanelVideoRenderer;
    if (!r?.videoId) continue;
    const title = getRunsText(r?.title?.runs);
    const artist = getRunsText(r?.shortBylineText?.runs) || getRunsText(r?.longBylineText?.runs);
    const dur = getRunsText(r?.lengthText?.runs);
    const thumb = pickThumbnail(r?.thumbnail?.thumbnails);
    songs.push({
      id: r.videoId,
      title: title || 'Unknown',
      artist: artist || 'Unknown Artist',
      thumbnail: thumb,
      durationText: dur,
      duration: parseDurationSeconds(dur),
      isMusicVideo: isMusicVideo(r.navigationEndpoint),
    });
  }
  return songs;
}

export function getStreamUrl(videoId: string): string {
  const settings = getSettings();
  const params = new URLSearchParams({ id: videoId });
  if (settings.pipedFallback) params.set('piped', settings.pipedFallback);
  return apiUrl(`/api/stream.php?${params.toString()}`);
}

// Some providers append a separate <word:start:end|...> block to each verse.
function cleanLyricText(value: string): string {
  return value.replace(/<[^<>\r\n]*?:\d+(?:\.\d+)?:\d+(?:\.\d+)?(?:\|[^<>\r\n]*)?>/g, '')
    .replace(/<\d+:\d{2}(?:\.\d+)?>/g, '')
    .replace(/^\s*(?:\{bg\}|\{agent:[^}]+\})\s*/i, '').trim();
}

function parseWordTimedLines(value: string): LyricLine[] {
  const lines: LyricLine[] = [];
  let previous = '';
  const offset = Number(value.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im)?.[1] ?? 0) / 1000;
  for (const line of value.split(/\r?\n/)) {
    const raw = line.replace(/^\s*(?:\[\d+:\d{2}(?:\.\d+)?\])+/, '');
    const timing = raw.match(/<([^<>|]+?):(\d+(?:\.\d+)?):\d+(?:\.\d+)?(?:\||>)/);
    const text = cleanLyricText(raw);
    if (timing) {
      const tokens = [...raw.matchAll(/(?:<|\|)([^<>|]+?):(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)(?=\||>)/g)];
      const phrase = text || previous || tokens.map(token => token[1]).join(' ');
      const words: NonNullable<LyricLine['words']> = [];
      let cursor = 0;
      for (const [, token, start, end] of tokens) {
        const from = phrase.indexOf(token.trim(), cursor);
        if (from < 0 || Number(end) <= Number(start) || !token.trim()) break;
        cursor = from + token.trim().length;
        words.push({ from, to: cursor, start: Number(start) - offset, end: Number(end) - offset });
      }
      lines.push({ time: Math.max(0, Number(timing[2]) - offset), text: phrase,
        words: words.length === tokens.length ? words : undefined });
    }
    previous = text;
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const offset = Number(lrc.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im)?.[1] ?? 0) / 1000;
  for (const raw of lrc.split(/\r?\n/)) {
    const prefix = raw.match(/^\s*((?:\[\d+:\d{2}(?:\.\d{1,3})?\])+)(.*)$/);
    if (!prefix) continue;
    const rawText = prefix[2].replace(/^\s*(?:\{bg\}|\{agent:[^}]+\})\s*/i, '');
    const text = cleanLyricText(rawText);
    if (!text && prefix[2].trim()) continue;
    const fragments = [...rawText.matchAll(/<(\d+:\d{2}(?:\.\d+)?)>([^<]*)/g)];
    const fragmentsStart = fragments[0]?.index ?? 0;
    for (const tag of prefix[1].matchAll(/\[(\d+):(\d{2})(?:\.(\d{1,3}))?\]/g)) {
      const seconds = Number(tag[1]) * 60 + Number(tag[2]) + Number('0.' + (tag[3] ?? '0'));
      const time = Math.max(0, seconds - offset);
      if (fragments.length) {
        const firstTime = parseLyricTime(fragments[0][1]) - offset;
        const shift = time - Math.max(0, parseLyricTime(prefix[1].slice(1, prefix[1].indexOf(']'))) - offset);
        const pieces = fragments.map(([, stamp, fragment]) => ({
          text: fragment, start: parseLyricTime(stamp) - offset + shift,
        }));
        if (fragmentsStart) pieces.unshift({ text: rawText.slice(0, fragmentsStart), start: time });
        lines.push(makeTimedLine(Math.min(time, Math.max(0, firstTime + shift)), pieces, pieces[pieces.length - 1].start + 0.45));
      } else {
        lines.push({ time, text });
      }
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export async function fetchLyrics(song: Song, signal?: AbortSignal): Promise<LyricsResult> {
  const params = new URLSearchParams({
    title: song.title,
    artist: song.artist,
  });
  if (song.album) params.set('album', song.album);
  if (song.duration) params.set('duration', String(Math.round(song.duration)));

  const res = await apiFetch(`/api/lyrics.php?${params.toString()}`, { signal });
  if (!res.ok) return { source: 'none', synced: [], plain: '' };
  const json = await res.json();
  const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const title = normalize(song.title);
  const artist = normalize(song.artist);
  const album = normalize(song.album || '');
  const artistNames = (value: string) => value.split(/\s+(?:feat\.?|ft\.?|with|x)\s+|[,;&]/i)
    .map(name => normalize(name).replace(/\s/g, '')).filter(Boolean);
  const songArtists = artistNames(song.artist);
  const artistScore = (name: string) => {
    if (normalize(name) === artist) return 2;
    const names = artistNames(name);
    const shared = names.filter(value => value.length >= 3 && songArtists.includes(value));
    return shared.length > 0 && (names.every(value => songArtists.includes(value))
      || songArtists.every(value => names.includes(value))) ? 1 : 0;
  };
  const candidates = [json?.data, ...(Array.isArray(json?.candidates) ? json.candidates : [])]
    .filter(candidate => candidate && typeof candidate.trackName === 'string' && typeof candidate.artistName === 'string'
      && normalize(candidate.trackName) === title && artistScore(candidate.artistName) > 0
      && (typeof candidate.syncedLyrics === 'string' || typeof candidate.plainLyrics === 'string'));
  const hasDuration = Boolean(song.duration && song.duration > 0);
  const difference = (candidate: AnyObj) => Math.abs(Number(candidate.duration) - (song.duration ?? 0));
  const withTiming = candidates.filter(candidate => {
    const score = artistScore(candidate.artistName);
    const matchesRecording = hasDuration ? difference(candidate) <= (score === 2 ? 5 : 2)
      : candidate === json?.data && score === 2;
    return matchesRecording && (candidate.syncedLyrics || parseWordTimedLines(candidate.plainLyrics || '').length);
  });
  withTiming.sort((a, b) => Number(difference(b) <= 2) - Number(difference(a) <= 2)
    || artistScore(b.artistName) - artistScore(a.artistName)
    || difference(a) - difference(b)
    || Number(normalize(b.albumName || '') === album) - Number(normalize(a.albumName || '') === album));
  const match = withTiming[0];
  const plainMatch = candidates.find(candidate => candidate.plainLyrics);
  const plain = match?.plainLyrics || plainMatch?.plainLyrics || '';
  const synced = match ? parseLrc(match.syncedLyrics || '') : [];
  let timed = parseWordTimedLines(match?.syncedLyrics || '');
  if (!timed.length) timed = parseWordTimedLines(match?.plainLyrics || '');
  const remaining = new Set(timed);
  for (const line of synced) {
    const same = Array.from(remaining).filter(entry => entry.text === line.text);
    const nearest = same.sort((a, b) => Math.abs(a.time - line.time) - Math.abs(b.time - line.time))[0];
    if (nearest?.words && Math.abs(nearest.time - line.time) <= 2) {
      Object.assign(line, nearest);
      remaining.delete(nearest);
    }
  }
  return {
    source: match || plainMatch ? json.source || 'lrclib' : 'none',
    synced: synced.length ? synced.sort((a, b) => a.time - b.time) : timed,
    plain: plain.split(/\r?\n/).map(cleanLyricText).filter(Boolean).join('\n'),
  };
}
