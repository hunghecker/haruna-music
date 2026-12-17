import { VISIONOS_CLIENT, VISIONOS_UA } from '../src/services/audioClient.js';
import { createSoundCloud } from '../src/services/soundcloudCatalog.js';
import type { IncomingMessage, ServerResponse } from 'node:http';

const soundcloud = createSoundCloud(async (url, signal) => {
  const res = await fetch(url, { signal, redirect: 'error' });
  return { status: res.status, text: await res.text() };
});

interface StreamMeta {
  mimeType: string;
  contentLength: number;
  bitrate?: number;
  expiresAt: number;
}

export interface FallbackStream extends StreamMeta {
  readRange: (start: number, end: number, signal: AbortSignal) => AsyncIterable<Uint8Array>;
}
type DirectStream = StreamMeta & { url: string; ua: string };
type CachedStream = DirectStream | FallbackStream;
type Resolver = (id: string, signal: AbortSignal) => Promise<FallbackStream | null>;

type StreamDiagnostic = Record<string, string | number>;

const streamCache = new Map<string, CachedStream>();
const MAX_STREAM_CACHE = 40;
const CHUNK_SIZE = 1024 * 1024; // 1MB bounded range chunks
const DESKTOP_START = 192 * 1024; // ~10 seconds at 160 kbps to cover slow range requests
const DESKTOP_RANGE = 256 * 1024;

async function* readBody(response: Response) {
  if (!response.body) throw new Error('Empty audio response');
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

let cachedVisionOsVisitor: { id: string; expiresAt: number } | null = null;

function setStreamCache(videoId: string, entry: CachedStream) {
  const now = Date.now();
  for (const [key, value] of streamCache) {
    if (value.expiresAt <= now) streamCache.delete(key);
  }
  streamCache.delete(videoId);
  // A ytdl session holds full player metadata. Keep only the two active decks.
  if ('readRange' in entry) {
    const sessions = [...streamCache].filter(([, item]) => 'readRange' in item);
    if (sessions.length >= 2) streamCache.delete(sessions[0][0]);
  }
  streamCache.set(videoId, entry);
  while (streamCache.size > MAX_STREAM_CACHE) {
    const oldest = streamCache.keys().next().value;
    if (!oldest) break;
    streamCache.delete(oldest);
  }
}

async function getVisionOsVisitorId(forceRefresh: boolean, signal?: AbortSignal): Promise<string | null> {
  if (!forceRefresh && cachedVisionOsVisitor && cachedVisionOsVisitor.expiresAt > Date.now()) {
    return cachedVisionOsVisitor.id;
  }
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false', {
      method: 'POST', signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': VISIONOS_UA,
        'X-Goog-Api-Format-Version': '2',
        'X-YouTube-Client-Name': '101',
        'X-YouTube-Client-Version': '1.04',
      },
      body: JSON.stringify({ context: { client: VISIONOS_CLIENT } }),
    });
    if (!res.ok) return null;
    const j = await res.json();
    const id = j?.responseContext?.visitorData;
    if (typeof id === 'string' && id.length > 0) {
      cachedVisionOsVisitor = { id, expiresAt: Date.now() + 30 * 60 * 1000 };
      return id;
    }
  } catch {
    // ignore
  }
  return null;
}

async function validateAndBuildEntry(
  videoId: string,
  candidate: { url: string; mimeType: string; bitrate?: number; contentLength?: string },
  ua: string,
  verifyEndByte: boolean,
  diagnostics: StreamDiagnostic[],
  signal?: AbortSignal,
): Promise<DirectStream | null> {
  try {
    const probe = await fetch(candidate.url, {
      signal,
      headers: { 'User-Agent': ua, Range: 'bytes=0-0' },
    });
    await probe.body?.cancel();
    if (probe.status !== 206) {
      diagnostics.push({ step: 'first-byte', status: probe.status });
      return null;
    }

    let total = Number(candidate.contentLength || 0);
    if (!total) {
      const cr = probe.headers.get('content-range') || '';
      const m = cr.match(/\/(\d+)/);
      if (m) total = Number(m[1]);
    }
    if (total <= 0) {
      diagnostics.push({ step: 'audio-length', status: probe.status });
      return null;
    }

    if (verifyEndByte && total > 1) {
      const endProbe = await fetch(candidate.url, {
        signal,
        headers: { 'User-Agent': ua, Range: `bytes=${total - 1}-${total - 1}` },
      });
      await endProbe.body?.cancel();
      if (endProbe.status !== 206) {
        diagnostics.push({ step: 'last-byte', status: endProbe.status });
        return null;
      }
    }

    const entry: DirectStream = {
      url: candidate.url,
      ua,
      mimeType: candidate.mimeType.split(';')[0].trim() || 'audio/mp4',
      contentLength: total,
      bitrate: candidate.bitrate,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };
    setStreamCache(videoId, entry);
    return entry;
  } catch {
    diagnostics.push({ step: 'audio-probe-error' });
    return null;
  }
}

async function resolveDirect(videoId: string, piped: string, signal?: AbortSignal): Promise<DirectStream | null> {
  type AudioFmt = { url: string; mimeType: string; bitrate?: number; contentLength?: string };

  const diagnostics: StreamDiagnostic[] = [];

  async function readPlayer(response: Response, client: string) {
    if (!response.ok) {
      diagnostics.push({ step: 'player', client, status: response.status });
      return null;
    }
    const body = await response.json();
    const rawStatus = body?.playabilityStatus?.status;
    const playability = typeof rawStatus === 'string' && /^[A-Z_]{1,40}$/.test(rawStatus) ? rawStatus : 'UNKNOWN';
    const formats: AudioFmt[] = (body?.streamingData?.adaptiveFormats || []).filter(
      (format: AudioFmt) => format.url && format.mimeType?.startsWith('audio/'),
    );
    diagnostics.push({ step: 'player', client, status: response.status, playability, audioUrls: formats.length });
    return { playability, formats };
  }

  const sortAudioFormats = (formats: AudioFmt[]) =>
    formats.sort((a, b) => {
      const aMp4 = a.mimeType.startsWith('audio/mp4') ? 1 : 0;
      const bMp4 = b.mimeType.startsWith('audio/mp4') ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      return (b.bitrate || 0) - (a.bitrate || 0);
    });

  // 1. Primary: VISIONOS with minted visitorData (serves full file without PoToken)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const visitorData = await getVisionOsVisitorId(attempt > 0, signal);
      if (!visitorData) {
        diagnostics.push({ step: 'visitor-id', client: 'VISIONOS' });
        break;
      }
      const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST', signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': VISIONOS_UA,
          'X-Goog-Api-Format-Version': '2',
          'X-YouTube-Client-Name': '101',
          'X-YouTube-Client-Version': '1.04',
          'X-Goog-Visitor-Id': visitorData,
        },
        body: JSON.stringify({
          context: { client: { ...VISIONOS_CLIENT, visitorData } },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      const result = await readPlayer(r, 'VISIONOS');
      if (!result || result.playability === 'LOGIN_REQUIRED') continue;
      const { formats } = result;
      sortAudioFormats(formats);
      for (const cand of formats) {
        const entry = await validateAndBuildEntry(videoId, cand, VISIONOS_UA, true, diagnostics, signal);
        if (entry) return entry;
      }
      break;
    } catch {
      diagnostics.push({ step: 'player-error', client: 'VISIONOS' });
      break;
    }
  }

  // 2. Fallback clients: IOS & ANDROID_VR
  const clients = [
    {
      client: {
        clientName: 'IOS',
        clientVersion: '21.03.1',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        osName: 'iPhone',
        osVersion: '18.2.22C152',
        hl: 'en',
        gl: 'US',
      },
      ua: 'com.google.ios.youtube/21.03.1 (iPhone16,2; U; CPU iOS 18_2 like Mac OS X;)',
    },
    {
      client: {
        clientName: 'ANDROID_VR',
        clientVersion: '1.61.48',
        deviceMake: 'Oculus',
        deviceModel: 'Quest 3',
        osName: 'Android',
        osVersion: '12',
        hl: 'en',
        gl: 'US',
      },
      ua: 'com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12; en_US; Oculus Quest 3; Build/SQ3A.220605.009.A1; Cronet/132.0.6808.3)',
    },
  ];

  for (const c of clients) {
    try {
      const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST', signal,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': c.ua,
        },
        body: JSON.stringify({
          context: { client: c.client },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      const result = await readPlayer(r, c.client.clientName);
      if (!result?.formats.length) continue;
      const { formats } = result;
      sortAudioFormats(formats);

      for (const candidate of formats) {
        const entry = await validateAndBuildEntry(videoId, candidate, c.ua, false, diagnostics, signal);
        if (entry) return entry;
      }
    } catch {
      diagnostics.push({ step: 'player-error', client: c.client.clientName });
    }
  }

  if (piped) {
    try {
      const pr = await fetch(`${piped}/streams/${encodeURIComponent(videoId)}`);
      if (pr.ok) {
        const pj = await pr.json();
        const list = (pj?.audioStreams || []) as AudioFmt[];
        if (list.length > 0) {
          list.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
          const top = list[0];
          const probe = await fetch(top.url, { headers: { Range: 'bytes=0-0' } });
          const cr = probe.headers.get('content-range') || '';
          const m = cr.match(/\/(\d+)/);
          const total = Number(top.contentLength || m?.[1] || 0);
          if (total > 0) {
            const entry: DirectStream = {
              url: top.url,
              ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              mimeType: (top.mimeType || 'audio/mp4').split(';')[0].trim(),
              contentLength: total,
              bitrate: top.bitrate,
              expiresAt: Date.now() + 5 * 60 * 1000,
            };
            setStreamCache(videoId, entry);
            return entry;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  console.warn('[haruna-stream] ' + JSON.stringify({ videoId, diagnostics }));
  return null;
}

async function resolveStream(videoId: string, piped: string, retry: boolean, signal: AbortSignal, fallback?: Resolver) {
  const cached = streamCache.get(videoId);
  if (!retry && cached && cached.expiresAt > Date.now()) return cached;
  streamCache.delete(videoId);

  const direct = () => resolveDirect(videoId, piped,
    fallback ? AbortSignal.any([signal, AbortSignal.timeout(6000)]) : undefined);
  async function alternate() {
    if (!fallback || signal.aborted) return null;
    try {
      const entry = await fallback(videoId, AbortSignal.any([signal, AbortSignal.timeout(8000)]));
      if (entry && !signal.aborted) {
        setStreamCache(videoId, entry);
        return entry;
      }
    } catch {
      if (!signal.aborted) console.warn('[haruna-stream] secondary lookup failed', videoId);
    }
    return null;
  }
  // A renderer retry can mean the URL passed probing but failed during playback.
  if (retry && fallback) return (await alternate()) ?? (signal.aborted ? null : direct());
  return (await direct()) ?? alternate();
}

export async function handleMusicApi(req: IncomingMessage, res: ServerResponse, route?: string, allowClientPiped = false, fallback?: Resolver) {
  const urlObj = new URL(req.url || '/', 'http://localhost');
  const path = route || urlObj.pathname;

  res.setHeader('Access-Control-Allow-Origin', '*');

  if (path === '/api/soundcloud.php') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const q = urlObj.searchParams.get('q')?.trim();
    const id = urlObj.searchParams.get('id');
    if (req.method !== 'GET' || (q ? q.length > 180 || id !== null : !id || !/^\d{1,16}$/.test(id))) {
      res.writeHead(400).end(JSON.stringify({ error: 'Invalid SoundCloud request' }));
      return;
    }
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    try {
      const result = q ? { songs: await soundcloud.search(q, signal) } : await soundcloud.stream(id!, signal);
      res.end(JSON.stringify(result));
    } catch {
      if (!res.destroyed) res.writeHead(502).end(JSON.stringify({ error: 'SoundCloud unavailable' }));
    }
    return;
  }

  if (path === '/api/apple-music.php') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const storefront = urlObj.searchParams.get('storefront') || '';
    const id = urlObj.searchParams.get('id') || '';
    const type = urlObj.searchParams.get('type');
    if (!/^[a-z]{2}$/.test(storefront) || (type === 'album' ? !/^\d{1,20}$/.test(id)
      : type !== 'playlist' || !/^pl\.[\w.-]{1,100}$/.test(id))) {
      res.writeHead(400).end(JSON.stringify({ error: 'Invalid Apple Music collection' }));
      return;
    }

    try {
      const origin = 'https://music.apple.com';
      let pageUrl = `${origin}/${storefront}/${type}/${id}`;
      const signal = AbortSignal.timeout(12000);
      let upstream = await fetch(pageUrl, { signal, redirect: 'manual' });
      for (let redirects = 0; upstream.status >= 300 && upstream.status < 400 && redirects < 3; redirects++) {
        const location = upstream.headers.get('location');
        if (!location) throw new Error('Missing location');
        const target = new URL(location, pageUrl);
        if (target.origin !== origin || target.username || target.password) throw new Error('Unexpected location');
        await upstream.body?.cancel();
        pageUrl = target.href;
        upstream = await fetch(pageUrl, { signal, redirect: 'manual' });
      }
      if (!upstream.ok) throw new Error('Collection unavailable');

      const html = await upstream.text();
      const serialized = html.match(/<script\b[^>]*\bid="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
      const page = serialized && JSON.parse(serialized)?.data?.[0];
      const descriptor = page?.intent?.contentDescriptor;
      if (descriptor?.kind !== type || descriptor.identifiers?.storeAdamID !== id) throw new Error('Unexpected collection');
      const sections = page?.data?.sections;
      const title = sections?.find((section: { itemKind: string }) => section.itemKind === 'containerDetailHeaderLockup')?.items?.[0]?.title;
      const tracks = sections?.filter((section: { itemKind: string }) => section.itemKind === 'trackLockup')
        .flatMap((section: { items?: Array<{ title?: string; artistName?: string; duration?: number }> }) => (section.items || [])
          .filter(track => track.title && track.artistName)
          .map(track => ({ title: track.title, artist: track.artistName, duration: (track.duration || 0) / 1000 })));
      if (!title || !tracks?.length) throw new Error('Collection unavailable');
      res.end(JSON.stringify({ title, tracks }));
    } catch {
      res.writeHead(502).end(JSON.stringify({ error: 'Apple Music collection unavailable' }));
    }
    return;
  }

  if (path === '/api/spotify-album.php') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const id = urlObj.searchParams.get('id') || '';
    const type = urlObj.searchParams.get('type') ?? 'album';
    try {
      if (!/^[a-zA-Z0-9]{22}$/.test(id) || (type !== 'album' && type !== 'playlist')) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Invalid Spotify collection' }));
        return;
      }
      const upstream = await fetch(`https://open.spotify.com/embed/${type}/${id}`, { signal: AbortSignal.timeout(12000), redirect: 'error' });
      const match = (await upstream.text()).match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
      const album = match && JSON.parse(match[1])?.props?.pageProps?.state?.data?.entity;
      if (!upstream.ok || album?.type !== type || !album.trackList?.length) throw new Error('Spotify collection unavailable');
      const tracks = album.trackList.map((track: { title: string; subtitle: string; duration: number }) => ({
        title: track.title, artist: track.subtitle, duration: track.duration / 1000,
      }));
      res.end(JSON.stringify({ title: album.title || album.name, tracks }));
    } catch {
      res.statusCode = 502;
      res.end(JSON.stringify({ error: 'Spotify collection unavailable' }));
    }
    return;
  }

  if (path === '/api/health.php') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: true, service: 'haruna-music-api', node: process.version }));
    return;
  }

  if (path === '/api/lyrics.php') {
    const title = (urlObj.searchParams.get('title') || '').trim();
    const artist = (urlObj.searchParams.get('artist') || '').trim();
    const album = (urlObj.searchParams.get('album') || '').trim();
    const duration = urlObj.searchParams.get('duration') || '';

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (urlObj.searchParams.get('timing') === 'words') {
      const id = urlObj.searchParams.get('id') || '';
      if (!/^[\w-]{11}$/.test(id) || !title || !artist) {
        res.statusCode = 400;
        res.end(JSON.stringify({ results: [] }));
        return;
      }
      const query = new URLSearchParams({ title, artist, id, duration });
      if (album) query.set('album', album);
      const endpoints = [
        ['unison', `https://unison.betterlyrics.org/lyrics?v=${id}`],
        ['youlyplus', `https://lyricsplus.prjktla.my.id/v2/lyrics/get?${query}`],
        ['youlyplus', `https://lyricsplus.binimum.org/v2/lyrics/get?${query}`],
      ];
      const results = await Promise.allSettled(endpoints.map(async ([source, url]) => {
        const request = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000),
          headers: { Accept: 'application/json', 'User-Agent': 'HarunaMusic (+https://github.com/hunghecker/haruna-music)' } });
        if (!request.ok) return null;
        const payload = await request.json();
        if (source === 'unison') {
          const data = payload?.data;
          return payload.success && data?.lyrics && (!data.videoId || data.videoId === id)
            ? { source, text: data.lyrics, format: data.format, videoId: id } : null;
        }
        return { source, lines: payload.lyrics, text: payload.syncedLyrics, duration: payload.duration };
      }));
      res.end(JSON.stringify({ results: results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []) }));
      return;
    }
    let plainResult;
    try {
      const params = new URLSearchParams({ track_name: title, artist_name: artist });
      if (album) params.set('album_name', album);
      if (duration) params.set('duration', duration);

      const r1 = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
        headers: { 'User-Agent': 'MochyMusicWeb/1.0' },
      });
      if (r1.ok) {
        const data = await r1.json();
        if (data?.syncedLyrics) {
          res.end(JSON.stringify({ source: 'lrclib', data }));
          return;
        }
        if (data?.plainLyrics) plainResult = data;
      }

      const r2 = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(title)}`, {
        headers: { 'User-Agent': 'MochyMusicWeb/1.0' },
      });
      if (r2.ok) {
        const list = await r2.json();
        if (Array.isArray(list) && list.length > 0) {
          res.end(JSON.stringify({ source: 'lrclib-search', data: plainResult, candidates: list }));
          return;
        }
      }
      res.end(JSON.stringify({ source: plainResult ? 'lrclib' : 'none', data: plainResult ?? null }));
    } catch (err) {
      if (plainResult) {
        res.end(JSON.stringify({ source: 'lrclib', data: plainResult }));
        return;
      }
      res.statusCode = 502;
      res.end(JSON.stringify({ error: String(err) }));
    }
    return;
  }

  if (path === '/api/innertube.php' && req.method === 'POST') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of req) {
      if (bytes <= 128 * 1024) chunks.push(chunk);
      bytes += chunk.length;
    }
    if (bytes > 128 * 1024) {
      res.statusCode = 413;
      res.end(JSON.stringify({ error: 'Request too large' }));
      return;
    }
    const raw = Buffer.concat(chunks).toString('utf-8');
    try {
      const input = JSON.parse(raw);
      const endpoint = input.endpoint || '';
      const allowed = ['browse', 'search', 'next', 'player', 'music/get_search_suggestions'];
      if (!allowed.includes(endpoint)) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Unsupported endpoint' }));
        return;
      }
      const body = input.body || {};
      if (!body.context) {
        body.context = {
          client: {
            clientName: 'WEB_REMIX',
            clientVersion: '1.20250101.01.00',
            hl: input.hl || 'en',
            gl: input.gl || 'US',
          },
        };
      }
      const upstream = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://music.youtube.com',
          Referer: 'https://music.youtube.com/',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        body: JSON.stringify(body),
      });
      res.statusCode = upstream.status;
      if (upstream.body && fallback) {
        // Desktop catalogue responses can be several MB. Avoid duplicating the JSON as a JS string.
        const { pipeline } = await import('node:stream/promises');
        await pipeline(upstream.body, res);
      } else {
        res.end(await upstream.text());
      }
    } catch (err) {
      if (res.headersSent || res.destroyed) { res.destroy(); return; }
      res.statusCode = 502;
      res.end(JSON.stringify({ error: String(err) }));
    }
    return;
  }

  if (path === '/api/stream.php') {
    const videoId = (urlObj.searchParams.get('id') || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const piped = (allowClientPiped ? urlObj.searchParams.get('piped') || '' : '').replace(/\/+$/, '');
    const infoOnly = urlObj.searchParams.get('info') === '1';

    if (!videoId) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Missing video id' }));
      return;
    }

    const abortCtrl = new AbortController();
    res.once('close', () => abortCtrl.abort());
    let chosen = await resolveStream(videoId, piped, urlObj.searchParams.has('retry'), abortCtrl.signal, fallback);
    if (abortCtrl.signal.aborted) return;
    if (!chosen) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'No playable audio stream found' }));
      return;
    }

    if (infoOnly) {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          mimeType: chosen.mimeType,
          bitrate: chosen.bitrate,
          contentLength: chosen.contentLength,
        }),
      );
      return;
    }

    const total = chosen.contentLength;
    let start = 0;
    let end = total - 1;
    let isPartial = false;

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!match) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${total}`);
        res.end();
        return;
      }
      const [, sStr, eStr] = match;
      if (sStr === '' && eStr !== '') {
        const suffix = Number(eStr);
        start = Math.max(0, total - suffix);
        end = total - 1;
      } else if (sStr !== '') {
        start = Number(sStr);
        end = eStr !== '' ? Math.min(Number(eStr), total - 1) : total - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= total || start > end) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${total}`);
        res.end();
        return;
      }
      isPartial = true;
    }

    res.statusCode = isPartial ? 206 : 200;
    res.setHeader('Content-Type', chosen.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(end - start + 1));
    if (isPartial) {
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    }

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const { signal } = abortCtrl;

    try {
      let offset = start;
      while (offset <= end && !signal.aborted && !res.destroyed) {
        // Deliver enough data for playback before buffering the larger ranges.
        const chunkSize = !fallback ? CHUNK_SIZE : offset === start ? DESKTOP_START : DESKTOP_RANGE;
        const chunkEnd = Math.min(offset + chunkSize - 1, end);
        const chunkSignal = fallback ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : signal;
        let parts: AsyncIterable<Uint8Array>;
        if ('readRange' in chosen) {
          parts = chosen.readRange(offset, chunkEnd, chunkSignal);
        } else {
          const fetchChunk = (stream: DirectStream) => fetch(stream.url, {
            headers: {
              'User-Agent': stream.ua,
              Range: `bytes=${offset}-${chunkEnd}`,
            },
            signal: chunkSignal,
          });
          let upstream = await fetchChunk(chosen);

          // A direct URL may accept probes but reject ranges after the first MiB.
          if (upstream.status === 403 || upstream.status === 410) {
            await upstream.body?.cancel();
            streamCache.delete(videoId);
            // Keep the renderer response open. Resume at the first missing byte
            // only for a matching representation, never splice different encodings.
            if (fallback && !chunkSignal.aborted) {
              const alternate = await fallback(videoId, chunkSignal).catch(() => null);
              if (signal.aborted || res.destroyed) return;
              if (alternate && alternate.contentLength === total && alternate.mimeType === chosen.mimeType) {
                chosen = alternate;
                setStreamCache(videoId, alternate);
                continue;
              }
            }
            const refreshed = await resolveDirect(videoId, piped, chunkSignal);
            if (!refreshed || refreshed.contentLength !== total || refreshed.mimeType !== chosen.mimeType) {
              throw new Error('Stream changed; reopen audio');
            }
            chosen = refreshed;
            upstream = await fetchChunk(chosen);
          }

          const expectedRange = `bytes ${offset}-${chunkEnd}/${total}`;
          if (upstream.status !== 206 || upstream.headers.get('content-range') !== expectedRange) {
            await upstream.body?.cancel();
            throw new Error(`Upstream HTTP ${upstream.status}`);
          }
          parts = readBody(upstream);
        }

        // Validate the first response before sending headers. Once playing, forward
        // desktop audio as it arrives instead of draining the initial buffer.
        const expected = chunkEnd - offset + 1;
        const pending = !fallback || offset === start ? Buffer.allocUnsafe(expected) : null;
        let received = 0;
        const write = (part: Uint8Array) => new Promise<void>((resolve, reject) =>
          res.write(part, error => error ? reject(error) : resolve()));
        for await (const part of parts) {
          if (signal.aborted || res.destroyed) return;
          if (received + part.length > expected) throw new Error('Oversized upstream range');
          if (pending) pending.set(part, received);
          else if (part.length) await write(part);
          received += part.length;
        }
        if (received !== expected) throw new Error('Incomplete upstream range');
        if (signal.aborted || res.destroyed) return;
        if (pending) await write(pending);
        offset = chunkEnd + 1;
      }
      if (!res.destroyed) res.end();
    } catch {
      if (!signal.aborted && streamCache.get(videoId) === chosen) streamCache.delete(videoId);
      if (!signal.aborted && !res.headersSent) {
        res.statusCode = 502;
        res.removeHeader('Content-Length');
        res.removeHeader('Content-Range');
        res.setHeader('Content-Type', 'text/plain');
        res.end('Audio stream unavailable');
      } else if (!res.destroyed) {
        res.destroy();
      }
    }
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'API route not found' }));
}
