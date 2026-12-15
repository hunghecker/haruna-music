import { usePanelPresence } from '../hooks/usePanelPresence';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { Disc3, Heart, ListPlus, ListVideo, Play, Plus, Radio, User, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import type { Song } from '../types/music';
import { ArtworkThumb } from './MochyIcons';

interface ContextMenuProps {
  song: Song | null;
  onClose: () => void;
  onNavigateBrowse?: (browseId: string) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ song: selected, onClose, onNavigateBrowse }) => {
  const song = usePanelPresence(selected);
  const {
    playSong,
    startRadio,
    playNextInQueue,
    addToQueue,
    isLiked,
    toggleLike,
    playlists,
    createPlaylist,
    addSongToPlaylist,
  } = usePlayer();
  const [pickingPlaylist, setPickingPlaylist] = useState(false);
  const [newPlName, setNewPlName] = useState('');
  const [radioStatus, setRadioStatus] = useState<'loading' | 'empty' | null>(null);
  const radioUiRequest = useRef(0);

  useLayoutEffect(() => {
    if (!selected) return;
    setRadioStatus(null);
    setPickingPlaylist(false);
    setNewPlName('');
  }, [selected]);

  if (!song) return null;
  const liked = isLiked(song.id);

  const handleClose = () => {
    radioUiRequest.current += 1;
    onClose();
  };

  return (
    <div className="sheet-backdrop" inert={!selected} data-closing={!selected || undefined} onClick={handleClose}>
      <div className="context-sheet glass-surface" onClick={(e) => e.stopPropagation()}>
        <div className="context-header">
          <ArtworkThumb src={song.thumbnail} alt={song.title} size={48} rounded="10px" />
          <div className="context-title-wrap">
            <div className="song-title">{song.title}</div>
            <div className="song-sub">{song.artist}</div>
          </div>
          <button type="button" className="icon-btn" aria-label="Đóng menu" onClick={handleClose}>
            <X size={20} />
          </button>
        </div>

        {!pickingPlaylist ? (
          <div className="context-actions">
            <button
              type="button"
              className="context-btn"
              onClick={() => {
                playSong(song);
                handleClose();
              }}
            >
              <Play size={18} />
              <span>Play now</span>
            </button>
            {song.soundCloudUrl?.startsWith('https://soundcloud.com/') && (
              <a className="context-btn" href={song.soundCloudUrl} target="_blank" rel="noopener noreferrer">
                <Radio size={18} /> Mở trên SoundCloud
              </a>
            )}
            {!song.isLocal && !song.id.startsWith('sc:') && (
              <>
                <button
                  type="button"
                  className="context-btn"
                  disabled={radioStatus === 'loading'}
                  onClick={async () => {
                    const request = ++radioUiRequest.current;
                    setRadioStatus('loading');
                    const result = await startRadio(song);
                    if (request !== radioUiRequest.current) return;
                    if (result === 'started') handleClose();
                    else setRadioStatus(result === 'empty' ? 'empty' : null);
                  }}
                >
                  <Radio size={18} />
                  <span>{radioStatus === 'loading' ? 'Đang tìm nhạc tương tự…' : 'Phát Radio từ bài này'}</span>
                </button>
                {radioStatus === 'empty' && <p className="context-status" role="status">Chưa tìm được bài tương tự.</p>}
              </>
            )}
            <button
              type="button"
              className="context-btn"
              onClick={() => {
                playNextInQueue(song);
                handleClose();
              }}
            >
              <ListVideo size={18} />
              <span>Play next</span>
            </button>
            <button
              type="button"
              className="context-btn"
              onClick={() => {
                addToQueue(song);
                handleClose();
              }}
            >
              <ListPlus size={18} />
              <span>Add to queue</span>
            </button>
            <button
              type="button"
              className="context-btn"
              onClick={() => {
                toggleLike(song);
                handleClose();
              }}
            >
              <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
              <span>{liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}</span>
            </button>
            <button type="button" className="context-btn" onClick={() => setPickingPlaylist(true)}>
              <Plus size={18} />
              <span>Add to playlist</span>
            </button>
            {song.albumId && onNavigateBrowse && (
              <button
                type="button"
                className="context-btn"
                onClick={() => {
                  onNavigateBrowse(song.albumId!);
                  handleClose();
                }}
              >
                <Disc3 size={18} />
                <span>Go to album</span>
              </button>
            )}
            {song.artistId && onNavigateBrowse && (
              <button
                type="button"
                className="context-btn"
                onClick={() => {
                  onNavigateBrowse(song.artistId!);
                  handleClose();
                }}
              >
                <User size={18} />
                <span>Go to artist</span>
              </button>
            )}
          </div>
        ) : (
          <div className="context-actions" key="pick-playlist">
            <div className="new-pl-row">
              <input
                type="text"
                placeholder="New playlist name..."
                value={newPlName}
                onChange={(e) => setNewPlName(e.target.value)}
                className="mochy-input"
              />
              <button
                type="button"
                className="pill-btn primary"
                onClick={() => {
                  if (!newPlName.trim()) return;
                  const pl = createPlaylist(newPlName);
                  addSongToPlaylist(pl.id, song);
                  handleClose();
                }}
              >
                Create
              </button>
            </div>
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                className="context-btn"
                onClick={() => {
                  addSongToPlaylist(pl.id, song);
                  handleClose();
                }}
              >
                <ListPlus size={18} />
                <span>
                  {pl.name} ({pl.songs.length})
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
