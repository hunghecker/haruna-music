import type { Ytdl } from '@distube/ytdl-core';
import type { FallbackStream } from '../server/music-api';

let client: Ytdl | undefined;

export async function resolveYtdl(id: string, signal: AbortSignal): Promise<FallbackStream | null> {
  if (!/^[\w-]{11}$/.test(id) || signal.aborted) return null;
  if (!client) {
    const { Ytdl } = await import('@distube/ytdl-core');
    client ??= new Ytdl({ timeoutMs: 5000 });
  }
  const info = await client.getInfo(id, { signal });
  const format = info.formats
    .filter(f => f.hasAudio && !f.hasVideo && !f.isLive && !f.isDrm && !f.isHLS && !f.isOtf
      && /^audio\/(mp4|webm)\b/.test(f.mimeType) && Number.isSafeInteger(f.contentLength)
      && (f.contentLength ?? 0) > 0 && (!f.audioTrack || f.audioTrack.audioIsDefault))
    .sort((a, b) => Number(b.container === 'mp4') - Number(a.container === 'mp4')
      || (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];
  if (!format?.contentLength) return null;
  const media = client.open(info, format);
  return {
    mimeType: format.mimeType.split(';')[0],
    contentLength: format.contentLength,
    bitrate: format.bitrate,
    expiresAt: Date.now() + 5 * 60_000,
    readRange(start, end, readSignal) {
      return media.read({ range: { start, end }, signal: readSignal });
    },
  };
}
