import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

interface LyricsMessage {
  revision: number;
  title: string;
  artist: string;
  duration: number;
  offset: number;
  lines: { time: number; text: string }[];
}

// Adapter for the pinned DynamicRust v1.7.1 disk-cache schema (version 9).
export function createLyricsSync(appData: string, refresh: () => void) {
  let latestRevision = -1;
  let pending = Promise.resolve();
  const written = new Map<string, string>();

  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' }).end();
      return;
    }
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const part of req) {
        const chunk = Buffer.from(part);
        size += chunk.length;
        if (size > 240_000) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const message: LyricsMessage = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const valid = message && Number.isFinite(message.revision)
        && typeof message.title === 'string' && message.title.length <= 500
        && typeof message.artist === 'string' && message.artist.length <= 500
        && Number.isFinite(message.duration) && message.duration >= 0
        && Number.isFinite(message.offset) && Math.abs(message.offset) <= 60_000
        && Array.isArray(message.lines) && message.lines.length <= 2000
        && message.lines.every(line => line && Number.isFinite(line.time) && line.time >= 0
          && typeof line.text === 'string' && line.text.length <= 3000);
      if (!valid) {
        res.writeHead(400).end();
        return;
      }
      if (message.revision <= latestRevision) {
        res.writeHead(204).end();
        return;
      }
      latestRevision = message.revision;
      const write = async () => {
        if (message.revision !== latestRevision || !message.title.trim()) return;
        const duration = Math.round(message.duration);
        const bucket = duration >= 15 ? Math.round(duration / 4) : 0;
        const key = `${message.title.trim()}|${message.artist.trim()}|${bucket}|`;
        const lines = message.lines.map(line => ({
          time_secs: Math.max(0, line.time + message.offset / 1000),
          text: line.text,
        })).sort((a, b) => a.time_secs - b.time_secs);
        const signature = createHash('sha256').update(JSON.stringify({ duration, lines })).digest('hex');
        if (written.get(key) === signature) return;
        let hash = 0xcbf29ce484222325n;
        for (const byte of Buffer.from(key, 'utf8')) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
        const directory = join(appData, 'DynamicRust', 'lyrics_cache');
        const destination = join(directory, hash.toString(16).padStart(16, '0') + '.json');
        const entry = JSON.stringify({
          version: 9, saved_secs: Math.floor(Date.now() / 1000), track_key: key,
          duration_secs: duration > 0 ? duration : null, lines,
        });
        if (Buffer.byteLength(entry) > 256 * 1024) throw new Error('Lyrics exceed native cache limit');
        await mkdir(directory, { recursive: true });
        let existing = '';
        try { existing = await readFile(destination, 'utf8'); } catch {}
        const temporary = destination + '.haruna.tmp';
        await writeFile(temporary, entry, 'utf8');
        await rename(temporary, destination);
        if (written.size >= 32) written.clear();
        written.set(key, signature);
        // Native keeps its own in-memory lyrics. Reload only when its disk entry changes.
        if (lines.length > 0 && existing !== entry && message.revision === latestRevision) refresh();
      };
      pending = pending.catch(() => {}).then(write);
      await pending;
      res.writeHead(204).end();
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  };
}
