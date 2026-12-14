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
    async readRange(start, end, readSignal) {
      const bytes = Buffer.allocUnsafe(end - start + 1);
      let offset = 0;
      for await (const chunk of media.read({ range: { start, end }, signal: readSignal })) {
        if (offset + chunk.length > bytes.length) throw new Error('Oversized fallback range');
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      if (offset !== bytes.length) throw new Error('Incomplete fallback range');
      return bytes;
    },
  };
}
