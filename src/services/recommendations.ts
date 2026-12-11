import type { Song } from '../types/music';

export function relatedSongs(candidates: Song[], excluded: Song[]): Song[] {
  const seen = new Set(excluded.map(song => song.id));
  return candidates.filter(song => {
    if (song.isLocal || !/^[\w-]{11}$/.test(song.id) || seen.has(song.id)) return false;
    seen.add(song.id);
    return true;
  }).slice(0, 25);
}

export function extendRelatedQueue(queue: { songs: Song[]; index: number }, seedId: string,
  candidates: Song[], advance = false) {
  if (queue.index !== queue.songs.length - 1 || queue.songs[queue.index]?.id !== seedId) return queue;
  const extra = relatedSongs(candidates, queue.songs).slice(0, 5);
  if (!extra.length) return queue;
  return { songs: [...queue.songs, ...extra], index: queue.index + (advance ? 1 : 0) };
}
