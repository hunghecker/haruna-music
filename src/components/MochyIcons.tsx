import React from 'react';
import { Music2 } from 'lucide-react';

export const MochyMascotIcon: React.FC<{ filled?: boolean; size?: number; className?: string }> = ({
  filled = false,
  size = 22,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth={filled ? 1.5 : 1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    {/* Cute rounded mochi cat/bunny-ear silhouette inspired by Mochy Music */}
    <path d="M5 10.5C5 7.5 6.2 4.5 7.8 4.5C9.1 4.5 10 6.3 10.4 7.2C11.4 7 12.6 7 13.6 7.2C14 6.3 14.9 4.5 16.2 4.5C17.8 4.5 19 7.5 19 10.5C20 11.7 20.5 13.2 20.5 14.8C20.5 18.2 16.9 20 12 20C7.1 20 3.5 18.2 3.5 14.8C3.5 13.2 4 11.7 5 10.5Z" />
    {filled ? (
      <>
        <circle cx="9.3" cy="13.2" r="1.15" fill="#000000" stroke="none" />
        <circle cx="14.7" cy="13.2" r="1.15" fill="#000000" stroke="none" />
        <path d="M10.8 15.6C11.4 16.2 12.6 16.2 13.2 15.6" stroke="#000000" strokeWidth="1.4" fill="none" />
      </>
    ) : (
      <>
        <circle cx="9.3" cy="13.2" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="14.7" cy="13.2" r="0.9" fill="currentColor" stroke="none" />
        <path d="M10.8 15.6C11.4 16.2 12.6 16.2 13.2 15.6" strokeWidth="1.4" />
      </>
    )}
  </svg>
);

export const ArtworkThumb: React.FC<{
  src?: string;
  alt: string;
  size?: number;
  rounded?: string;
  className?: string;
}> = ({ src, alt, size = 48, rounded = '10px', className = '' }) => {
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
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={`art-img ${className}`}
      style={{ width: size, height: size, borderRadius: rounded }}
    />
  );
};
