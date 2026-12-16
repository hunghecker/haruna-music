import { useState } from 'react';
import { AudioLines, ArrowUpRight } from 'lucide-react';
import { getRecapYears } from '../services/recap';
import { thumbnailSources } from '../services/artwork';

export function Spark({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <path fill="currentColor" d="M50 0C56 40 60 44 100 50Q57 54 50 100Q44 56 0 50C40 44 44 40 50 0Z" />
    </svg>
  );
}

// The same sleeve art doubles as the offline cover for tracks without artwork.
export function Ribbon() {
  return (
    <svg className="yr-ribbon" aria-hidden="true" viewBox="0 0 400 400">
      {Array.from({ length: 38 }, (_, i) => (
        <ellipse
          key={i}
          cx={200}
          cy={200}
          rx="184"
          ry={70 + i * 1.3}
          transform={'rotate(' + i * 3.9 + ' 200 200)'}
          stroke={'hsl(' + (250 + i * 1.9) + ',95%,' + (63 + i * 0.8) + '%)'}
          strokeWidth="3.5"
          fill="#180f3814"
        />
      ))}
      <path fill="#d4ff65" d="M200 85Q208 188 315 200Q211 206 200 315Q190 208 85 200Q190 190 200 85" />
    </svg>
  );
}

export function Cover({ src, large = false }: { src: string; large?: boolean }) {
  const [failed, setFailed] = useState({ src: '', index: 0 });
  const index = failed.src === src ? failed.index : 0;
  const current = (large ? [src] : thumbnailSources(src, 48))[index];
  return (
    <span className="yr-cover" aria-hidden="true">
      {current ? (
        <img
          src={current}
          referrerPolicy="no-referrer"
          decoding="async"
          alt=""
          draggable={false}
          onError={() => setFailed({ src, index: index + 1 })}
        />
      ) : (
        <Ribbon />
      )}
    </span>
  );
}

export function Disc() {
  return (
    <div className="yr-cd" aria-hidden="true">
      <i />
    </div>
  );
}

export function RecordArt({ src, rank }: { src: string; rank?: number }) {
  return (
    <div className="yr-art" aria-hidden="true">
      <div className="yr-orbit" />
      <Disc />
      <div className="yr-jacket">
        <Cover src={src} large />
        <div className="yr-reflection" />
        <span className="yr-seal">{rank ? '#' + rank : <AudioLines strokeWidth={2.5} />}</span>
      </div>
      <Spark className="yr-star1" />
      <Spark className="yr-star2" />
      <Spark className="yr-star3" />
    </div>
  );
}

export function RecapEntry({ onOpen }: { onOpen: () => void }) {
  const [{ defaultYear }] = useState(getRecapYears);
  return (
    <button type="button" className="recap-entry" onClick={onOpen} aria-haspopup="dialog">
      <div className="yr-mini" aria-hidden="true">
        <Disc />
        <Ribbon />
        <Spark />
      </div>
      <span>
        <strong>
          Recap <em>{defaultYear}</em>
        </strong>
        <small>Nhìn lại năm âm nhạc của bạn</small>
      </span>
      <ArrowUpRight size={23} />
    </button>
  );
}
