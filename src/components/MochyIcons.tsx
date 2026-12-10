import React, { useMemo, useState } from 'react';
import { Music2 } from 'lucide-react';
import { getCoverSources } from '../services/artwork';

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
  const sources = useMemo(() => src && highResolution ? getCoverSources(src) : src ? [src] : [], [src, highResolution]);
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
      src={sources[index]}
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
