import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PlayerStyle } from '../types/music';

const names: Record<PlayerStyle, string> = {
  flagship: 'Flagship', turntable: 'Turntable', video: 'Full video', ipod: 'iPod', poster: 'Poster',
  timeline: 'Timeline', lyrics: 'Lyrics stage', bedside: 'Big clock', bedsideTiles: 'Bedside', classic: 'Classic',
};
const styles = Object.keys(names) as PlayerStyle[];

interface Props {
  initial: PlayerStyle;
  accent: string;
  tone: number;
  renderStyle: (style: PlayerStyle) => ReactNode;
  onClose: () => void;
  onApply: (style: PlayerStyle, tone: number) => void;
}

export function PlayerStudio({ initial, accent, tone, renderStyle, onClose, onApply }: Props) {
  const [index, setIndex] = useState(Math.max(0, styles.indexOf(initial)));
  const [editing, setEditing] = useState(false);
  const [brightness, setBrightness] = useState(tone);
  const rail = useRef<HTMLDivElement>(null);
  const initialIndex = useRef(index);
  const select = (next: number, animate = true) => {
    const card = rail.current?.children[next] as HTMLElement | undefined;
    const smooth = animate && Math.abs(next - index) === 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: smooth ? 'smooth' : 'auto' });
    setIndex(next);
  };
  useEffect(() => { select(initialIndex.current, false); }, []);
  return (
    <section className="studio" aria-label="Kiểu giao diện" style={{ '--player-accent': accent, '--cover-tone': brightness / 100 } as CSSProperties}
      onKeyDown={e => {
        if (e.key === 'Escape') onClose();
      }}>
      <header><button autoFocus className="icon-btn" aria-label="Quay lại" onClick={onClose}><ChevronLeft /></button>
        <div><strong>{editing ? 'Sửa trình phát' : 'Kiểu giao diện'}</strong><small>{names[styles[index]]}</small></div>
      </header>
      <div className="studio-rail" ref={rail} onScroll={e => {
        const el = e.currentTarget;
        const center = el.getBoundingClientRect().left + el.clientWidth / 2;
        let nearest = 0, distance = Infinity;
        Array.from(el.children).forEach((child, i) => {
          const rect = child.getBoundingClientRect();
          const delta = Math.abs(rect.left + rect.width / 2 - center);
          if (delta < distance) { nearest = i; distance = delta; }
        });
        setIndex(nearest);
      }}>
        {styles.map((style, i) => <article key={style} data-selected={i === index} className={'studio-card studio-' + style} onClick={() => select(i)}>
          <div inert className="studio-preview">{renderStyle(style)}</div>
        </article>)}
      </div>
      <nav className="studio-pages" aria-label="Chọn kiểu">
        <button aria-label="Kiểu trước" disabled={!index} onClick={() => select(index - 1)}><ChevronLeft /></button>
        {styles.map((s,i) => <button key={s} className="studio-dot" aria-label={names[s]} aria-pressed={index === i} onClick={() => select(i)} />)}
        <button aria-label="Kiểu sau" disabled={index === styles.length - 1} onClick={() => select(index + 1)}><ChevronRight /></button>
      </nav>
      {editing && <label className="studio-adjust">Độ sáng ảnh bìa <input type="range" min="50" max="140" value={brightness} onChange={e => setBrightness(Number(e.target.value))} /> {brightness}%</label>}
      <footer><button onClick={() => setEditing(!editing)}>{editing ? 'Xong' : 'Sửa'}</button><button onClick={() => onApply(styles[index], brightness)}>Đặt</button></footer>
    </section>
  );
}
