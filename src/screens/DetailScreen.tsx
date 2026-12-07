import React, { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, Play, Shuffle } from 'lucide-react';
import { ArtworkThumb } from '../components/MochyIcons';
import { SongRow } from '../components/SongRow';
import { usePlayer } from '../context/PlayerContext';
import { fetchBrowseDetail, VIETNAM_TOP_SONGS_BROWSE_ID } from '../services/innertube';
import type { AlbumItem, Song } from '../types/music';

interface DetailScreenProps {
  browseId: string;
  onBack: () => void;
  onOpenBrowse: (browseId: string) => void;
  onOpenMenu: (song: Song) => void;
}

export const DetailScreen: React.FC<DetailScreenProps> = ({
  browseId,
  onBack,
  onOpenBrowse,
  onOpenMenu,
}) => {
  const { playSong } = usePlayer();
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [thumbnail, setThumbnail] = useState('');
  const [songs, setSongs] = useState<Song[]>([]);
  const [cards, setCards] = useState<AlbumItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    fetchBrowseDetail(browseId, true, controller.signal, browseId === VIETNAM_TOP_SONGS_BROWSE_ID)
      .then((res) => {
        if (cancelled) return;
        setTitle(res.title);
        setSubtitle(res.subtitle);
        setThumbnail(res.thumbnail);
        setSongs(res.songs);
        setCards(res.cards);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [browseId]);

  const handleShuffle = () => {
    if (songs.length === 0) return;
    const copy = [...songs].sort(() => Math.random() - 0.5);
    playSong(copy[0], copy);
  };

  return (
    <div className="screen">
      <div className="detail-topbar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
          <ArrowLeft size={22} />
        </button>
        <span className="detail-nav-title">{title}</span>
      </div>

      {loading ? (
        <div className="center-state">
          <Loader2 size={28} className="spin" />
          <span>Loading collection...</span>
        </div>
      ) : (
        <>
          <div className="detail-hero">
            <ArtworkThumb src={thumbnail} alt={title} size={180} rounded="16px" />
            <h1 className="detail-title">{title}</h1>
            {subtitle && <p className="detail-sub">{subtitle}</p>}
            {songs.length > 0 && (
              <div className="detail-actions">
                <button
                  type="button"
                  className="pill-btn primary"
                  onClick={() => playSong(songs[0], songs)}
                >
                  <Play size={16} fill="currentColor" /> Play All
                </button>
                <button type="button" className="pill-btn" onClick={handleShuffle}>
                  <Shuffle size={16} /> Shuffle
                </button>
              </div>
            )}
          </div>

          {songs.length > 0 && (
            <div className="songs-list">
              {songs.map((s, idx) => (
                <SongRow
                  key={`${s.id}-${idx}`}
                  song={s}
                  queue={songs}
                  indexLabel={idx + 1}
                  onOpenMenu={onOpenMenu}
                />
              ))}
            </div>
          )}

          {cards.length > 0 && (
            <section className="home-section">
              <h2 className="section-title">Discography & Related</h2>
              <div className="cards-row">
                {cards.map((c) => (
                  <div key={c.id} className="media-card" onClick={() => onOpenBrowse(c.id)}>
                    <ArtworkThumb
                      src={c.thumbnail}
                      alt={c.title}
                      size={136}
                      rounded={c.type === 'artist' ? '999px' : '14px'}
                    />
                    <div className="card-title">{c.title}</div>
                    <div className="card-sub">{c.subtitle}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
