import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Music2 } from 'lucide-react';
import { getCoverSources, thumbnailSources } from '../services/artwork';

// Chromium's lazy loading may fetch entire horizontal carousels at startup.
// Share a single observer across list rows and stop observing after first use.
let observer: IntersectionObserver | undefined;
const requests = new WeakMap<Element, () => void>();
function useNearViewport(defer: boolean) {
  const ref = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const image = ref.current;
    if (!image || !defer || ready) return;
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) requests.get(entry.target)?.();
      }
    }, { rootMargin: '220px' });
    requests.set(image, () => setReady(true));
    observer.observe(image);
    return () => {
      observer?.unobserve(image);
      requests.delete(image);
    };
  }, [defer, ready]);
  return { ref, visible: !defer || ready };
}

export function HarunaLogo({ size = 26 }: { size?: number }) {
  return <img className="haruna-logo" src="/images/haruna-logo.png" alt="" width={size} height={size} />;
}

export const ArtworkThumb: React.FC<{
  src?: string;
  alt: string;
  size?: number;
  rounded?: string;
  className?: string;
  highResolution?: boolean;
}> = ({ src, alt, size = 48, rounded = '10px', className = '', highResolution = false }) => {
  const desktop = import.meta.env.MODE === 'desktop';
  const { ref, visible } = useNearViewport(desktop && !!src && !highResolution && typeof IntersectionObserver !== 'undefined');
  const sources = useMemo(() => !src ? [] : highResolution ? getCoverSources(src)
    : desktop ? thumbnailSources(src, size) : [src], [src, highResolution, desktop, size]);
  const [fallback, setFallback] = useState<{ sources: string[]; index: number }>();
  const index = fallback?.sources === sources ? fallback.index : 0;
  if (!src) {
    return (
      <div
        className={`art-placeholder ${className}`}
        style={{ width: size, height: size, borderRadius: rounded }}
      >
        <Music2 size={Math.max(16, Math.round(size * 0.42))} />
      </div>
    );
  }
  return (
    <img
      ref={ref}
      src={visible ? sources[index] : undefined}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={index + 1 < sources.length ? () => setFallback({ sources, index: index + 1 }) : undefined}
      className={`art-img ${className}`}
      style={{ width: size, height: size, borderRadius: rounded }}
    />
  );
};
