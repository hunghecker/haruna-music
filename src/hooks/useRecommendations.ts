import { useCallback, useEffect, useState } from 'react';
import type { Song } from '../types/music';
import { fetchRadioQueue } from '../services/innertube';
import { anySignal, timeoutSignal } from '../services/abort';
import { relatedSongs } from '../services/recommendations';

type Status = 'idle' | 'loading' | 'ready' | 'error';
export function useRecommendations(song: Song | null) {
  const seedId = song && !song.isLocal && /^[\w-]{11}$/.test(song.id) ? song.id : null;
  const [retry, setRetry] = useState(0);
  const [entry, setEntry] = useState<{ seedId: string | null; songs: Song[]; status: Status }>({ seedId: null, songs: [], status: 'idle' });
  useEffect(() => {
    if (!seedId) return;
    const controller = new AbortController();
    const signal = anySignal([controller.signal, timeoutSignal(15000)]);
    setEntry({ seedId, songs: [], status: 'loading' });
    void fetchRadioQueue(seedId, signal).then(songs => {
      if (!controller.signal.aborted) setEntry({ seedId, songs: relatedSongs(songs, []), status: 'ready' });
    }).catch(() => {
      if (!controller.signal.aborted) setEntry({ seedId, songs: [], status: 'error' });
    });
    return () => controller.abort();
  }, [seedId, retry]);
  return {
    songs: seedId && entry.seedId === seedId ? entry.songs : [],
    status: !seedId ? 'idle' as const : entry.seedId === seedId ? entry.status : 'loading' as const,
    retry: useCallback(() => setRetry(value => value + 1), []),
  };
}
