import { useEffect, useState } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import { SpotifyChartRow } from '../components/SpotifyChartRow';
import { usePlayer } from '../context/PlayerContext';
import { fetchSpotifyVietnamChart, matchSpotifyChartTracks, SPOTIFY_VIETNAM_CHART_URL, type CatalogTrack } from '../services/albumImport';
import type { Song } from '../types/music';

export function SpotifyChartScreen({ onBack, onOpenMenu }: { onBack: () => void; onOpenMenu: (song: Song) => void }) {
  const { playSong } = usePlayer();
  const [tracks, setTracks] = useState<CatalogTrack[]>([]);
  const [matches, setMatches] = useState<Array<Song | undefined>>([]);
  const [status, setStatus] = useState('Đang tải bảng xếp hạng…');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const entries = await fetchSpotifyVietnamChart(signal);
        if (signal.aborted) return;
        setTracks(entries);
        setStatus('Đang tìm bản phát trên YouTube Music…');
        const resolved = await matchSpotifyChartTracks(entries, signal);
        if (signal.aborted) return;
        setMatches(resolved);
        const missed = resolved.filter(song => !song).length;
        setStatus(missed ? `${missed} bài chưa có bản phát phù hợp trong Haruna.` : '');
      } catch {
        if (!signal.aborted) setStatus('Chưa tải được bảng xếp hạng. Bạn có thể mở danh sách trên Spotify.');
      }
    })();
    return () => controller.abort();
  }, []);

  const queue = matches.filter((song): song is Song => Boolean(song));
  const first = queue[0];

  return <div className="screen">
    <div className="detail-topbar">
      <button type="button" className="icon-btn" onClick={onBack} aria-label="Về trang chủ"><ArrowLeft size={22} /></button>
      <span className="detail-nav-title">Spotify · Việt Nam</span>
    </div>
    <div className="detail-hero">
      <h1 className="detail-title">Top 50 Spotify Việt Nam</h1>
      <div className="detail-actions">
        {first && <button type="button" className="pill-btn primary" onClick={() => playSong(first, queue)}>
          <Play size={16} fill="currentColor" /> Phát các bài đã tìm được
        </button>}
        <a className="pill-btn" href={SPOTIFY_VIETNAM_CHART_URL} target="_blank" rel="noreferrer">Mở trên Spotify</a>
      </div>
      {status && <p role="status" className="detail-sub">{status}</p>}
    </div>
    <div className="songs-list">
      {tracks.map((track, index) => (
        <SpotifyChartRow key={index} track={track} song={matches[index]} rank={index + 1}
          queue={queue} matchingDone={matches.length > 0} onOpenMenu={onOpenMenu} />
      ))}
    </div>
  </div>;
}
