import { apiFetch } from './apiUrl';
import type { LyricLine, LyricsResult, Song } from '../types/music';

type TimedPiece = { text: string; start: number; end?: number };

export function makeTimedLine(time: number, pieces: TimedPiece[], end?: number, separator = ''): LyricLine {
  let text = '';
  const words: NonNullable<LyricLine['words']> = [];
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (i > 0) text += separator;
    const leading = piece.text.length - piece.text.trimStart().length;
    const from = text.length + leading;
    const to = from + piece.text.trim().length;
    text += piece.text;
    const stop = piece.end ?? pieces[i + 1]?.start ?? end;
    if (to > from && stop !== undefined && Number.isFinite(piece.start) && stop > piece.start) {
      words.push({ from, to, start: piece.start, end: stop });
    }
  }
  return { time, text: text.trimEnd(), words: words.length ? words : undefined };
}

export function parseLyricTime(value: string | null) {
  if (!value) return NaN;
  if (/^\d+(?:\.\d+)?ms$/.test(value)) return Number(value.slice(0, -2)) / 1000;
  if (/^\d+(?:\.\d+)?s$/.test(value)) return Number(value.slice(0, -1));
  if (!/^\d+(?::\d{1,2})+(?:\.\d+)?$/.test(value)) return NaN;
  return value.split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

export function parseTtml(value: string) {
  const document = new DOMParser().parseFromString(value, 'application/xml');
  const lines: LyricLine[] = [];
  for (const line of Array.from(document.getElementsByTagNameNS('*', 'p'))) {
    const time = parseLyricTime(line.getAttribute('begin'));
    if (!Number.isFinite(time)) continue;
    const pieces: TimedPiece[] = [];
    const walk = (element: Element) => {
      for (const node of Array.from(element.childNodes)) {
        if (node.nodeType === 3 || node.nodeType === 4) {
          const text = node.textContent?.replace(/\s+/g, ' ') || '';
          if (text) pieces.push({ text, start: NaN });
        } else if (node.nodeType === 1) {
          const span = node as Element;
          const start = parseLyricTime(span.getAttribute('begin'));
          const end = parseLyricTime(span.getAttribute('end'));
          const length = parseLyricTime(span.getAttribute('dur'));
          const role = span.getAttributeNS('http://www.w3.org/ns/ttml#metadata', 'role');
          if (role === 'x-bg' || role === 'x-translation') continue;
          if (Number.isFinite(start)) {
            pieces.push({ text: span.textContent || '', start,
              end: Number.isFinite(end) ? end : Number.isFinite(length) ? start + length : undefined });
          } else {
            walk(span);
          }
        }
      }
    };
    walk(line);
    lines.push(makeTimedLine(time, pieces, parseLyricTime(line.getAttribute('end'))));
  }
  return lines.sort((a, b) => a.time - b.time);
}

interface LyricsPlusLine {
  text?: string;
  time?: number;
  duration?: number;
  syllabus?: { text?: string; time?: number; duration?: number }[];
}

export function parseLyricsPlus(lines: LyricsPlusLine[]) {
  return lines.flatMap(line => {
    if (typeof line.time !== 'number' || !Number.isFinite(line.time)) return [];
    const time = line.time / 1000;
    const pieces = (Array.isArray(line.syllabus) ? line.syllabus : []).flatMap(piece => {
      if (typeof piece.time !== 'number' || typeof piece.text !== 'string') return [];
      const start = piece.time / 1000;
      return [{ text: piece.text, start, end: piece.duration && piece.duration > 0 ? start + piece.duration / 1000 : undefined }];
    });
    const hasSpaces = pieces.slice(0, -1).some(piece => /\s$/.test(piece.text))
      || pieces.slice(1).some(piece => /^\s/.test(piece.text));
    const joined = pieces.map(piece => piece.text).join('');
    const sharesWord = line.text && line.text.replace(/\s/g, '') === joined && line.text !== joined
      && line.text.trim().split(/\s+/).length < pieces.length;
    // Recover word boundaries from the provider's full line when some pieces are syllables.
    if (!hasSpaces && sharesWord && line.text) {
      let cursor = 0;
      for (const piece of pieces) {
        const index = line.text.indexOf(piece.text, cursor);
        if (index < 0) continue;
        const preceding = line.text.slice(cursor, index);
        cursor = index + piece.text.length;
        piece.text = preceding + piece.text;
      }
    }
    const end = typeof line.duration === 'number' ? time + line.duration / 1000 : undefined;
    return [pieces.length ? makeTimedLine(time, pieces, end, hasSpaces || sharesWord ? '' : ' ')
      : { time, text: line.text?.trim() || '' }];
  }).sort((a, b) => a.time - b.time);
}

export async function fetchKaraokeLyrics(song: Song, signal: AbortSignal, parseLrc: (lrc: string) => LyricLine[]): Promise<LyricsResult | null> {
  if (song.isLocal || !/^[\w-]{11}$/.test(song.id)) return null;
  const query = new URLSearchParams({ timing: 'words', id: song.id, title: song.title, artist: song.artist });
  if (song.duration) query.set('duration', String(Math.round(song.duration)));
  if (song.album) query.set('album', song.album);
  const response = await apiFetch(`/api/lyrics.php?${query}`, { signal });
  if (!response.ok) return null;
  const data = await response.json();
  for (const candidate of Array.isArray(data?.results) ? data.results : []) {
    if (candidate.videoId && candidate.videoId !== song.id) continue;
    if (song.duration && candidate.duration && Math.abs(candidate.duration - song.duration) > 3) continue;
    const versions: LyricLine[][] = [];
    if (Array.isArray(candidate.lines)) versions.push(parseLyricsPlus(candidate.lines));
    if (typeof candidate.text === 'string') {
      versions.push(candidate.format === 'ttml' || /^\s*(?:<\?xml|<tt[\s>])/.test(candidate.text)
        ? parseTtml(candidate.text) : parseLrc(candidate.text));
    }
    const synced = versions.find(lines => lines.some(line => (line.words?.length ?? 0) >= 2));
    if (synced) return { source: candidate.source, synced, plain: '' };
  }
  return null;
}
