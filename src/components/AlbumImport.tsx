import { useState } from 'react';
import { importAlbum, type ImportedAlbum } from '../services/albumImport';

export function AlbumImport({ onSave, sourceUrl }: { onSave: (album: ImportedAlbum) => void; sourceUrl?: string }) {
  const [link, setLink] = useState(sourceUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState(false);
  const [progress, setProgress] = useState('');
  const [album, setAlbum] = useState<ImportedAlbum | null>(null);

  return <details className="settings-card glass-surface">
    <summary>{sourceUrl ? 'Đồng bộ lại danh sách' : 'Nhập album hoặc playlist từ Spotify, Apple Music hoặc YouTube'}</summary>
    <form className="album-import-form" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setError('');
      setAlbum(null);
      setUpdated(false);
      setProgress('');
      setBusy(true);
      try {
        const result = await importAlbum(link, (done, total) => setProgress(`Đã đối chiếu ${done}/${total} bài`));
        if (!result.songs.length) setError('Không tìm được bài có thể phát từ liên kết này.');
        setAlbum(result);
      } catch (cause) {
        setError(cause instanceof Error && cause.name === 'Error' && !cause.message.startsWith('InnerTube error:')
          ? cause.message : 'Không thể đọc album lúc này. Hãy thử lại.');
      } finally {
        setBusy(false);
      }
    }}>
      <input className="mochy-input" aria-label="Liên kết album hoặc playlist" placeholder="Dán link album hoặc playlist…" value={link} disabled={busy} readOnly={Boolean(sourceUrl)}
        required onChange={event => { setLink(event.target.value); setAlbum(null); setError(''); }} />
      <button className="pill-btn" disabled={busy}>{busy ? 'Đang tìm bài…' : 'Xem trước'}</button>
    </form>
    {busy && progress && <p role="status">{progress}</p>}
    {error && <p role="alert">{error}</p>}
    {updated && <p role="status">Đã cập nhật danh sách trong thư viện.</p>}
    {album && <>
      <p role="status">{album.title} · {album.songs.length} bài tìm được</p>
      {Boolean(album.duplicateCount) && <p>{album.duplicateCount} mục trùng bản phát đã được gộp</p>}
      {album.missed.length > 0 && <details><summary>{album.missed.length} bài chưa tìm được</summary>
        <ul>{album.missed.map((title, index) => <li key={index}>{title}</li>)}</ul>
      </details>}
      {album.songs.length > 0 && <button type="button" className="pill-btn primary" onClick={() => {
        onSave(album);
        setAlbum(null);
        setUpdated(true);
      }}>{sourceUrl ? 'Cập nhật danh sách' : 'Lưu vào thư viện'}</button>}
    </>}
  </details>;
}
