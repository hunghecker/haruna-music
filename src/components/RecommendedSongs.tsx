import { ListPlus, Loader2, Play, RefreshCw } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkThumb } from './MochyIcons';

export function RecommendedSongs() {
  const { currentSong, recommendations, recommendationsStatus, retryRecommendations,
    playRecommended, addToQueue, settings, updateSettings } = usePlayer();
  if (!currentSong || currentSong.isLocal) return null;
  return <section className="related-songs" aria-label="Đề xuất bài hát" aria-busy={recommendationsStatus === 'loading'}>
    <div className="related-heading">
      <div><h2>Đề xuất cho bạn</h2><p>Dựa trên “{currentSong.title}”</p></div>
      <label className="related-autoplay"><input type="checkbox" checked={settings.autoQueue}
        onChange={event => updateSettings({ autoQueue: event.target.checked })} /> Tự phát tiếp</label>
    </div>
    {recommendationsStatus === 'loading' && <p className="related-status" role="status"><Loader2 size={18} className="spin" /> Đang tìm bài liên quan…</p>}
    {recommendationsStatus === 'error' && <div className="related-status" role="status">
      <span>Chưa tải được đề xuất.</span><button type="button" className="chip-btn" onClick={retryRecommendations}><RefreshCw size={16} /> Thử lại</button>
    </div>}
    {recommendationsStatus === 'ready' && !recommendations.length && <p className="related-status" role="status">Các bài liên quan đã có trong hàng đợi hoặc chưa có đề xuất mới.</p>}
    <ul className="related-list">
      {recommendations.slice(0, 12).map(song => <li key={song.id} className="related-row">
        <button type="button" className="related-track" onClick={() => playRecommended(song)} aria-label={`Phát đề xuất: ${song.title}, ${song.artist}`}>
          <span className="related-art"><ArtworkThumb src={song.thumbnail} alt="" size={48} rounded="10px" /><Play size={18} className="related-play" fill="currentColor" /></span>
          <span className="song-meta"><span className="song-title">{song.title}</span><span className="song-sub">{song.artist}{song.durationText && ` · ${song.durationText}`}</span></span>
        </button>
        <button type="button" className="icon-btn" onClick={() => addToQueue(song)} aria-label={`Thêm vào hàng đợi: ${song.title}`}><ListPlus size={20} /></button>
      </li>)}
    </ul>
  </section>;
}
