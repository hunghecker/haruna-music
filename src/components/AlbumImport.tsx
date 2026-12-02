import { useState } from 'react';
import { importAlbum } from '../services/albumImport';
import type { Song } from '../types/music';

export function AlbumImport({ onSave }: { onSave: (title: string, songs: Song[]) => void }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [album, setAlbum] = useState<Awaited<ReturnType<typeof importAlbum>> | null>(null);

  return <details className="settings-card glass-surface">
    <summary>Nhập album từ Spotify hoặc YouTube Music</summary>
    <form className="album-import-form" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setError('');
      setAlbum(null);
      setBusy(true);
      try {
        const result = await importAlbum(link);
        if (!result.songs.length) setError('Không tìm được bài có thể phát cho album này.');
        setAlbum(result);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Không thể đọc album.');
      } finally {
        setBusy(false);
      }
    }}>
      <input className="mochy-input" aria-label="Liên kết album" placeholder="Dán liên kết album…" value={link} disabled={busy}
        required onChange={event => { setLink(event.target.value); setAlbum(null); setError(''); }} />
      <button className="pill-btn" disabled={busy}>{busy ? 'Đang tìm bài…' : 'Xem trước'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {album && <>
      <p role="status">{album.title} · {album.songs.length} bài tìm được</p>
      {album.missed.length > 0 && <details><summary>{album.missed.length} bài chưa tìm được</summary>
        <ul>{album.missed.map((title, index) => <li key={index}>{title}</li>)}</ul>
      </details>}
      {album.songs.length > 0 && <button className="pill-btn primary" onClick={() => onSave(album.title, album.songs)}>Lưu vào thư viện</button>}
    </>}
  </details>;
}
