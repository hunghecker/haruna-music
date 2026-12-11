import { RecommendedSongs } from './RecommendedSongs';
import { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, Trash2, X } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { ArtworkThumb } from './MochyIcons';

export function PlayerQueue() {
  const { queue, queueIndex, playAtIndex, removeFromQueue, moveInQueue, clearQueue } = usePlayer();
  const dragIndex = useRef<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const endDrag = () => {
    dragIndex.current = null;
    setDropIndex(null);
  };

  return (
    <div className="fp-queue">
      <div className="queue-head">
        <span>Hàng đợi ({queue.length})</span>
        <button type="button" className="chip-btn" onClick={clearQueue}>
          <Trash2 size={14} /> Xóa hàng đợi
        </button>
      </div>
      <ol className="queue-list">
        {queue.map((item, index) => (
          <li
            key={item.id + '-' + index}
            className={'song-row queue-row' + (index === queueIndex ? ' is-current' : '') + (index === dropIndex ? ' queue-drop-target' : '')}
            onDragOver={(event) => {
              if (dragIndex.current === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDropIndex(index);
            }}
            onDrop={(event) => {
              if (dragIndex.current === null) return;
              event.preventDefault();
              moveInQueue(dragIndex.current, index);
              endDrag();
            }}
          >
            <span
              className="queue-grip"
              title="Kéo để đổi vị trí"
              aria-hidden="true"
              draggable
              onDragStart={(event) => {
                dragIndex.current = index;
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', String(index));
              }}
              onDragEnd={endDrag}
            >
              <GripVertical size={18} />
            </span>
            <button
              type="button"
              className="queue-track"
              aria-current={index === queueIndex ? 'true' : undefined}
              onClick={() => playAtIndex(index)}
            >
              <ArtworkThumb src={item.thumbnail} alt="" size={38} rounded="8px" />
              <span className="song-meta">
                <span className="song-title">{item.title}</span>
                <span className="song-sub">{item.artist}</span>
              </span>
            </button>
            <div className="queue-actions">
              <button type="button" className="icon-btn" disabled={index === 0} onClick={() => moveInQueue(index, index - 1)}
                aria-label={'Đưa lên: ' + item.title}>
                <ChevronUp size={16} />
              </button>
              <button type="button" className="icon-btn" disabled={index === queue.length - 1} onClick={() => moveInQueue(index, index + 1)}
                aria-label={'Đưa xuống: ' + item.title}>
                <ChevronDown size={16} />
              </button>
              <button type="button" className="icon-btn" onClick={() => removeFromQueue(index)}
                aria-label={'Xóa khỏi hàng đợi: ' + item.title}>
                <X size={16} />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <RecommendedSongs />
    </div>
  );
}
