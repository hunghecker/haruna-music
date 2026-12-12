import { Capacitor } from '@capacitor/core';
import { nativeJson } from './apiUrl';
import { VISIONOS_CLIENT, VISIONOS_UA } from './audioClient';

let visitor: { id: string; expires: number } | undefined;

export async function resolveMobileAudio(id: string, signal: AbortSignal): Promise<string | null> {
  if (!Capacitor.isNativePlatform() || !/^[\w-]{11}$/.test(id)) return null;
  const headers = {
    'Content-Type': 'application/json', 'User-Agent': VISIONOS_UA,
    'X-Goog-Api-Format-Version': '2', 'X-YouTube-Client-Name': '101',
    'X-YouTube-Client-Version': VISIONOS_CLIENT.clientVersion,
  };
  if (!visitor || visitor.expires <= Date.now()) {
    const result = await nativeJson({
      url: 'https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false',
      method: 'POST', headers, data: { context: { client: VISIONOS_CLIENT } },
    }, signal);
    const value = result.data?.responseContext?.visitorData;
    if (result.status !== 200 || typeof value !== 'string' || !value) return null;
    visitor = { id: value, expires: Date.now() + 30 * 60_000 };
  }
  const visitorData = visitor.id;
  const result = await nativeJson({
    url: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    method: 'POST', headers: { ...headers, 'X-Goog-Visitor-Id': visitorData },
    data: { videoId: id, context: { client: { ...VISIONOS_CLIENT, visitorData } } },
  }, signal);
  if (result.status !== 200 || result.data?.playabilityStatus?.status !== 'OK') return null;
  const formats = result.data.streamingData?.adaptiveFormats;
  if (!Array.isArray(formats)) return null;
  const tracks = formats.filter(f => typeof f?.url === 'string' && /^audio\/(mp4|webm)\b/.test(f.mimeType));
  tracks.sort((a, b) => Number(b.mimeType.startsWith('audio/mp4')) - Number(a.mimeType.startsWith('audio/mp4'))
    || b.bitrate - a.bitrate);
  for (const track of tracks) {
    let url: URL;
    try { url = new URL(track.url); } catch { continue; }
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.googlevideo.com') || url.port
      || url.username || url.password || url.pathname !== '/videoplayback') continue;
    // Capacitor Android 8.6 streams Range responses natively, keeping the bytes out of the JS bridge.
    return `/_capacitor_http_interceptor_?u=${encodeURIComponent(url.href)}`;
  }
  return null;
}
