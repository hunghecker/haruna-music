import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderUp, Heart, History, ListMusic, Plus, Search, Trash2 } from 'lucide-react';
import { SongRow } from '../components/SongRow';
import { AlbumImport } from '../components/AlbumImport';
import { usePlayer } from '../context/PlayerContext';
import type { ImportedAlbum } from '../services/albumImport';
import { deleteLocalTrack, getAllLocalTracks, saveLocalTrack } from '../services/storage';
import type { Song, UserPlaylist } from '../types/music';

interface LibraryScreenProps {
  onOpenMenu: (song: Song) => void;
}

type LibFilter = 'playlists' | 'liked' | 'history' | 'local';

function searchKey(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim();
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({ onOpenMenu }) => {
  const { likedSongs, playlists, history, createPlaylist, deletePlaylist, playSong } = usePlayer();
  const [filter, setFilter] = useState<LibFilter>('playlists');
  const [selectedPlaylist, setSelectedPlaylist] = useState<UserPlaylist | null>(null);
  const [newName, setNewName] = useState('');
  const [query, setQuery] = useState('');
  const [localSongs, setLocalSongs] = useState<Song[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function saveAlbum({ title, songs, sourceUrl }: ImportedAlbum) {
    setSelectedPlaylist(createPlaylist(title, songs, sourceUrl));
    setQuery('');
  }

  const refreshLocal = () => {
    getAllLocalTracks().then(setLocalSongs).catch(() => {});
  };

  useEffect(() => {
    refreshLocal();
  }, []);

  const handleUploadLocal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      await saveLocalTrack({
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: cleanName,
        artist: 'Local Audio',
        blob: file,
        addedAt: Date.now(),
      });
    }
    e.target.value = '';
    refreshLocal();
  };

  const activePl = selectedPlaylist ? playlists.find((p) => p.id === selectedPlaylist.id) || null : null;
  const queryKey = searchKey(query);
  const visiblePlaylists = useMemo(() => playlists.filter((playlist) => searchKey(playlist.name).includes(queryKey)), [playlists, queryKey]);
  const visibleSongs = useMemo(() => {
    let songs = activePl?.songs ?? [];
    if (filter === 'liked') songs = likedSongs;
    else if (filter === 'history') songs = history;
    else if (filter === 'local') songs = localSongs;
    return queryKey ? songs.filter((song) => searchKey([song.title, song.artist, song.album].join(' ')).includes(queryKey)) : songs;
  }, [filter, activePl, likedSongs, history, localSongs, queryKey]);
  const searchPlaylists = filter === 'playlists' && !activePl;

  return (
    <div className="screen">
      <header className="screen-header">
        <h1 className="screen-title">Thư viện</h1>
      </header>

      <div className="chips-row">
        <button
          type="button"
          className={`chip-btn ${filter === 'playlists' ? 'active' : ''}`}
          onClick={() => {
            setFilter('playlists');
            setSelectedPlaylist(null);
            setQuery('');
          }}
        >
          <ListMusic size={14} /> Playlists
        </button>
        <button
          type="button"
          className={`chip-btn ${filter === 'liked' ? 'active' : ''}`}
          onClick={() => { setFilter('liked'); setQuery(''); }}
        >
          <Heart size={14} /> Liked ({likedSongs.length})
        </button>
        <button
          type="button"
          className={`chip-btn ${filter === 'history' ? 'active' : ''}`}
          onClick={() => { setFilter('history'); setQuery(''); }}
        >
          <History size={14} /> History
        </button>
        <button
          type="button"
          className={`chip-btn ${filter === 'local' ? 'active' : ''}`}
          onClick={() => { setFilter('local'); setQuery(''); }}
        >
          <FolderUp size={14} /> Local ({localSongs.length})
        </button>
      </div>

      <div className="search-bar">
        <Search size={18} className="muted" aria-hidden="true" />
        <input
          type="search"
          className="search-input"
          aria-label={searchPlaylists ? 'Tìm playlist trong thư viện' : 'Tìm bài hát trong thư viện'}
          placeholder={searchPlaylists ? 'Tìm tên playlist…' : 'Tìm bài hát, nghệ sĩ, album…'}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {queryKey && (searchPlaylists ? visiblePlaylists.length === 0 : visibleSongs.length === 0) && (
        <div className="center-state" role="status">Không tìm thấy kết quả trong mục này.</div>
      )}

      {filter === 'playlists' && !activePl && (
        <div className="lib-section">
          <AlbumImport onSave={saveAlbum} />
          <div className="new-pl-row">
            <input
              type="text"
              placeholder="Create a new playlist..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mochy-input"
            />
            <button
              type="button"
              className="pill-btn primary"
              onClick={() => {
                if (!newName.trim()) return;
                createPlaylist(newName);
                setNewName('');
              }}
            >
              <Plus size={16} /> Create
            </button>
          </div>

          {playlists.length === 0 ? (
            <div className="center-state">No playlists yet. Create one above!</div>
          ) : (
            <div className="songs-list">
              {visiblePlaylists.map((pl) => (
                <div key={pl.id} className="song-row" onClick={() => {
                  setSelectedPlaylist(pl);
                  setQuery('');
                }}>
                  <div className="art-placeholder" style={{ width: 48, height: 48, borderRadius: 10 }}>
                    <ListMusic size={20} />
                  </div>
                  <div className="song-meta">
                    <div className="song-title">{pl.name}</div>
                    <div className="song-sub">{pl.songs.length} tracks</div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      deletePlaylist(pl.id);
                    }}
                    aria-label="Delete playlist"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {filter === 'playlists' && activePl && (
        <div className="lib-section">
          <div className="section-head-row">
            <button type="button" className="chip-btn" onClick={() => {
              setSelectedPlaylist(null);
              setQuery('');
            }}>
              ← Back
            </button>
            <h2 className="section-title">{activePl.name}</h2>
            {activePl.songs.length > 0 && (
              <button
                type="button"
                className="pill-btn primary"
                onClick={() => playSong(activePl.songs[0], activePl.songs)}
              >
                Play All
              </button>
            )}
          </div>
          {activePl.sourceUrl && <AlbumImport key={activePl.id} sourceUrl={activePl.sourceUrl} onSave={saveAlbum} />}
          <div className="songs-list">
            {visibleSongs.map((s) => (
              <SongRow key={s.id} song={s} queue={activePl.songs} onOpenMenu={onOpenMenu} />
            ))}
            {activePl.songs.length === 0 && <div className="center-state">This playlist is empty.</div>}
          </div>
        </div>
      )}

      {filter === 'liked' && (
        <div className="songs-list">
          {visibleSongs.map((s) => (
            <SongRow key={s.id} song={s} queue={likedSongs} onOpenMenu={onOpenMenu} />
          ))}
          {likedSongs.length === 0 && <div className="center-state">No liked songs yet.</div>}
        </div>
      )}

      {filter === 'history' && (
        <div className="songs-list">
          {visibleSongs.map((s) => (
            <SongRow key={s.id} song={s} queue={history} onOpenMenu={onOpenMenu} />
          ))}
          {history.length === 0 && <div className="center-state">No listening history yet.</div>}
        </div>
      )}

      {filter === 'local' && (
        <div className="lib-section">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            hidden
            onChange={handleUploadLocal}
          />
          <button
            type="button"
            className="pill-btn primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderUp size={16} /> Import Audio Files (MP3, FLAC, M4A, WAV)
          </button>
          <div className="songs-list">
            {visibleSongs.map((s) => (
              <div key={s.id} className="local-row-wrap">
                <SongRow song={s} queue={localSongs} onOpenMenu={onOpenMenu} />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={async () => {
                    await deleteLocalTrack(s.id);
                    refreshLocal();
                  }}
                  aria-label="Delete local track"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {localSongs.length === 0 && (
              <div className="center-state">Import audio files from your device to play offline in browser.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
