import { useLayoutEffect, useRef, type PointerEvent } from 'react';

// This arc shares the artwork's 90% horizontal and 38% vertical corner radii.
const posterEdge = 'M 0 100 H 10 A 90 38 0 0 0 100 62';

export function PosterSeek({ time, duration, onSeek, formatTime }: {
  time: number;
  duration: number;
  onSeek: (position: number) => void;
  formatTime: (position: number) => string;
}) {
  const path = useRef<SVGPathElement>(null);
  const filledPath = useRef<SVGPathElement>(null);
  const pointer = useRef<number | null>(null);
  const progress = duration > 0 ? Math.max(0, Math.min(time / duration, 1)) : 0;

  useLayoutEffect(() => {
    const curve = path.current;
    const fill = filledPath.current;
    if (!curve?.getTotalLength || !fill) return;
    const point = curve.getPointAtLength(curve.getTotalLength() * progress);
    const segment = progress === 1 ? posterEdge : point.x <= 10.001 ? `M 0 100 H ${point.x}`
      : `M 0 100 H 10 A 90 38 0 0 0 ${point.x} ${point.y}`;
    fill.setAttribute('d', segment);
  }, [progress]);

  function seekToPointer(event: PointerEvent<SVGSVGElement>) {
    const curve = path.current;
    const matrix = curve?.getScreenCTM();
    if (!curve || !matrix || !duration) return;
    const length = curve.getTotalLength();
    const distance = (position: number) => {
      const point = curve.getPointAtLength(position).matrixTransform(matrix);
      return (point.x - event.clientX) ** 2 + (point.y - event.clientY) ** 2;
    };
    // Find the nearest point along the arc in screen pixels.
    const step = length / 24;
    let closest = 0;
    let best = Infinity;
    for (let i = 0; i <= 24; i++) {
      const sample = i * step;
      const score = distance(sample);
      if (score < best) { closest = sample; best = score; }
    }
    let start = Math.max(0, closest - step);
    let end = Math.min(length, closest + step);
    for (let i = 0; i < 12; i++) {
      const left = (2 * start + end) / 3;
      const right = (start + 2 * end) / 3;
      if (distance(left) < distance(right)) end = right;
      else start = left;
    }
    const position = (start + end) / 2;
    const nearest = distance(position) < best ? position : closest;
    onSeek(nearest / length * duration);
  }

  return (
    <div className="poster-seek">
      <input type="range" aria-label="Vị trí phát" min={0} max={duration || 1} step={0.1}
        aria-valuetext={`${formatTime(time)} trên ${formatTime(duration)}`}
        value={progress * duration} onChange={event => onSeek(Number(event.target.value))} />
      <svg className="poster-seek-arc" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0 || !duration) return;
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = event.pointerId;
          seekToPointer(event);
        }}
        onPointerMove={event => { if (pointer.current === event.pointerId) seekToPointer(event); }}
        onPointerUp={event => {
          if (pointer.current !== event.pointerId) return;
          seekToPointer(event);
          pointer.current = null;
        }}
        onLostPointerCapture={() => { pointer.current = null; }}>
        <path className="poster-seek-track" ref={path} d={posterEdge} />
        {progress > 0 && <path className="poster-seek-fill" ref={filledPath} />}
        <path className="poster-seek-hit" d={posterEdge} />
      </svg>
      <span className="poster-seek-played">{formatTime(time)}</span>
      <span className="poster-seek-duration">{formatTime(duration)}</span>
    </div>
  );
}
