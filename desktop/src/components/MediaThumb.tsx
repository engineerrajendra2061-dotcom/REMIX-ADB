import React, { useEffect, useState } from 'react';
import { Film } from 'lucide-react';

interface MediaThumbProps {
  src: string | null | undefined;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  iconSize?: number;
  lazy?: boolean;
}

/**
 * Shared media thumbnail renderer that gracefully falls back to a Film emblem
 * whenever the thumbnail is absent, unmounted, or fails to decode.
 */
export const MediaThumb: React.FC<MediaThumbProps> = ({
  src,
  alt = '',
  className,
  style,
  iconSize = 22,
  lazy = true
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={className}
        style={{
          width: '100%',
          height: '100%',
          display: 'grid',
          placeItems: 'center',
          background: 'rgba(10, 11, 16, 0.85)',
          color: 'var(--text-muted)',
          ...style
        }}
      >
        <Film size={iconSize} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={{ width: '100%', height: '100%', objectFit: 'cover', ...style }}
      loading={lazy ? 'lazy' : undefined}
      onError={() => setFailed(true)}
    />
  );
};
