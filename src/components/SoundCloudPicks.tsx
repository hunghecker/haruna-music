import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { soundCloudPicks } from '../services/soundCloudPicks';
import { getLikedSongs, getPlayHistory } from '../services/storage';
import type { Song } from '../types/music';
import { SongRow } from './SongRow';

export function SoundCloudPicks({ refresh, onOpenMenu }: { refresh: number; onOpenMenu: (song: Song) => void }) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const previous = useRef<Song[]>([]);
  const round = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    void soundCloudPicks(getPlayHistory(), getLikedSongs(), previous.current, round.current, signal)
      .then(next => {
        if (signal.aborted) return;
        round.current++;
        if (next.length) {
          previous.current = next;
          setSongs(next);
        }
        setStatus('ready');
      })
      .catch(() => { if (!signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [refresh, retry]);

  return (
    <section className="home-section" aria-label="SoundCloud dành cho bạn">
      <div className="section-head-row">
        <h2 className="section-title">SoundCloud dành cho bạn</h2>
        <button type="button" className="icon-btn" disabled={status === 'loading'}
          aria-label="Làm mới gợi ý SoundCloud" title="Làm mới gợi ý SoundCloud" onClick={() => setRetry(n => n + 1)}>
          <RefreshCw size={18} className={status === 'loading' ? 'spin' : ''} />
        </button>
      </div>
      {status === 'error' && <p className="detail-sub" role="status">Chưa tải được gợi ý mới từ SoundCloud.</p>}
      {songs.length ? (
        <div className="quick-picks-grid">
          {songs.map(song => (
            <div key={song.id} className="quick-pick-cell">
              <SongRow song={song} queue={songs} onOpenMenu={onOpenMenu} />
            </div>
          ))}
        </div>
      ) : status !== 'error' && (
        <p className="detail-sub" role="status">
          {status === 'loading' ? 'Đang tìm bài trên SoundCloud…' : 'Chưa có bài mới. Hãy thử làm mới gợi ý.'}
        </p>
      )}
    </section>
  );
}
