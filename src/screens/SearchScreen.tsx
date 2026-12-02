import React, { useEffect, useState } from 'react';
import { Clock, Loader2, Search as SearchIcon, Trash2, X } from 'lucide-react';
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

  useEffect(() => {
    if (!query.trim() || query === submitted) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      fetchSearchSuggestions(query)
        .then(setSuggestions)
        .catch(() => setSuggestions([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [query, submitted]);

  const runSearch = async (q: string, f: SearchFilter = filter) => {
    const clean = q.trim();
    if (!clean) return;
    setQuery(clean);
    setSubmitted(clean);
    setSuggestions([]);
    setHistory(addSearchHistory(clean));
    setLoading(true);
    try {
      const res = await searchMusic(clean, f);
      setSongs(res.songs);
      setCards(res.cards);
    } catch {
      setSongs([]);
      setCards([]);
    } finally {
      setLoading(false);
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
          placeholder="Bài hát, nghệ sĩ, album…"
          className="search-input"
        />
        {query && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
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
          <div className="chips-row">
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
          </div>

          {loading ? (
            <div className="center-state">
              <Loader2 size={28} className="spin" />
              <span>Searching...</span>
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
                  <h2 className="section-title">Tracks</h2>
                  <div className="songs-list">
                    {songs.map((song) => (
                      <SongRow key={song.id} song={song} queue={songs} onOpenMenu={onOpenMenu} />
                    ))}
                  </div>
                </section>
              )}

              {songs.length === 0 && cards.length === 0 && (
                <div className="center-state">No results found for &ldquo;{submitted}&rdquo;</div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
