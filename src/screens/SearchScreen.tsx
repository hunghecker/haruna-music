import React, { useEffect, useRef, useState } from 'react';
import { Clock, Loader2, Search as SearchIcon, Trash2, X } from 'lucide-react';
import { searchSoundCloud } from '../services/soundcloud';
import { ArtworkThumb } from '../components/MochyIcons';
import { SongRow } from '../components/SongRow';
import { fetchSearchSuggestions, searchMusic, type SearchFilter } from '../services/innertube';
import { addSearchHistory, clearSearchHistory, getSearchHistory } from '../services/storage';
import type { AlbumItem, Song } from '../types/music';

interface SearchScreenProps {
  onOpenBrowse: (browseId: string) => void;
  onOpenMenu: (song: Song) => void;
}

const FILTERS: Array<{ id: SearchFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'songs', label: 'Songs' },
  { id: 'videos', label: 'Videos' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
  { id: 'playlists', label: 'Playlists' },
];

export const SearchScreen: React.FC<SearchScreenProps> = ({ onOpenBrowse, onOpenMenu }) => {
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [history, setHistory] = useState<string[]>(() => getSearchHistory());
  const [songs, setSongs] = useState<Song[]>([]);
  const [cards, setCards] = useState<AlbumItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [soundCloud, setSoundCloud] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (soundCloud || !query.trim() || query === submitted) {
      setSuggestions([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      fetchSearchSuggestions(query)
        .then(items => { if (active) setSuggestions(items); })
        .catch(() => { if (active) setSuggestions([]); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, submitted, soundCloud]);

  const runSearch = async (q: string, f: SearchFilter = filter, sc = soundCloud) => {
    const clean = q.trim();
    if (!clean) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    setQuery(clean);
    setSubmitted(clean);
    setSuggestions([]);
    setHistory(addSearchHistory(clean));
    setLoading(true);
    try {
      const res = sc ? { songs: await searchSoundCloud(clean, controller.signal), cards: [] }
        : await searchMusic(clean, f, controller.signal);
      if (controller.signal.aborted) return;
      setSongs(res.songs);
      setCards(res.cards);
    } catch {
      if (controller.signal.aborted) return;
      setFailed(true);
      setSongs([]);
      setCards([]);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const handleFilterChange = (f: SearchFilter) => {
    setFilter(f);
    if (submitted) runSearch(submitted, f);
  };

  return (
    <div className="screen">
      <header className="screen-header">
        <h1 className="screen-title">Tìm kiếm</h1>
      </header>

      <form
        className="search-bar glass-surface"
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(query);
        }}
      >
        <SearchIcon size={18} className="muted" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm bài hát, nghệ sĩ, album hoặc playlist"
          placeholder={soundCloud ? 'Tìm nhạc trên SoundCloud…' : 'Bài hát, nghệ sĩ, album…'}
          className="search-input"
        />
        {query && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              request.current?.abort();
              setLoading(false);
              setFailed(false);
              setQuery('');
              setSubmitted('');
              setSongs([]);
              setCards([]);
            }}
          >
            <X size={18} />
          </button>
        )}
      </form>

      <div className="chips-row" role="group" aria-label="Nguồn tìm kiếm">
        {['Haruna', 'SoundCloud'].map((name, i) => (
          <button key={name} type="button" aria-pressed={soundCloud === (i === 1)}
            className={soundCloud === (i === 1) ? 'chip-btn active' : 'chip-btn'}
            onClick={() => {
              const sc = i === 1;
              if (sc === soundCloud) return;
              setSoundCloud(sc);
              setFilter('all');
              setSuggestions([]);
              if (query.trim()) void runSearch(query, 'all', sc);
              else {
                request.current?.abort();
                setLoading(false);
                setSubmitted('');
              }
            }}>
            {name}
          </button>
        ))}
      </div>

      {suggestions.length > 0 && (
        <div className="suggestions-list">
          {suggestions.map((s) => (
            <button key={s} type="button" className="suggestion-item" onClick={() => runSearch(s)}>
              <SearchIcon size={16} className="muted" />
              <span>{s}</span>
            </button>
          ))}
        </div>
      )}

      {!submitted && history.length > 0 && (
        <section className="home-section">
          <div className="section-head-row">
            <h2 className="section-title">Recent searches</h2>
            <button
              type="button"
              className="chip-btn"
              onClick={() => {
                clearSearchHistory();
                setHistory([]);
              }}
            >
              <Trash2 size={14} /> Clear
            </button>
          </div>
          <div className="suggestions-list">
            {history.map((h) => (
              <button key={h} type="button" className="suggestion-item" onClick={() => runSearch(h)}>
                <Clock size={16} className="muted" />
                <span>{h}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {submitted && (
        <>
          {!soundCloud && <div className="chips-row">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`chip-btn ${filter === f.id ? 'active' : ''}`}
                onClick={() => handleFilterChange(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>}

          {loading ? (
            <div className="center-state">
              <Loader2 size={28} className="spin" />
              <span>Đang tìm kiếm…</span>
            </div>
          ) : (
            <div className="search-results">
              {cards.length > 0 && (
                <section className="home-section">
                  <h2 className="section-title">Top Results & Collections</h2>
                  <div className="cards-row">
                    {cards.map((c) => (
                      <div key={c.id} className="media-card" onClick={() => onOpenBrowse(c.id)}>
                        <ArtworkThumb
                          src={c.thumbnail}
                          alt={c.title}
                          size={132}
                          rounded={c.type === 'artist' ? '999px' : '14px'}
                        />
                        <div className="card-title">{c.title}</div>
                        <div className="card-sub">{c.subtitle}</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {songs.length > 0 && (
                <section className="home-section">
                  <h2 className="section-title">{soundCloud ? 'Bài hát trên SoundCloud' : 'Tracks'}</h2>
                  <div className="songs-list">
                    {songs.map((song) => (
                      <SongRow key={song.id} song={song} queue={songs} onOpenMenu={onOpenMenu} />
                    ))}
                  </div>
                </section>
              )}

              {songs.length === 0 && cards.length === 0 && (
                <div className="center-state" role="status">
                  {failed ? <>
                    Không kết nối được với {soundCloud ? 'SoundCloud' : 'Haruna'}.
                    <button className="chip-btn" onClick={() => runSearch(submitted)}>Thử lại</button>
                  </> : <>Không tìm thấy bài phù hợp với “{submitted}”.</>}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
