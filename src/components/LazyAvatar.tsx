import { useState } from 'react';

type LazyAvatarProps = {
  src: string;
  alt: string;
  className?: string;
  size?: number;
};

/**
 * Lazy-loading avatar with graceful fallback to ui-avatars placeholder.
 * Prevents blocking the main thread when rendering many tutor avatars.
 */
export function LazyAvatar({ src, alt, className, size }: LazyAvatarProps) {
  const [fallback, setFallback] = useState(false);
  const placeholder =
    size != null
      ? `https://ui-avatars.com/api/?name=${encodeURIComponent(alt || 'User')}&background=2563EB&color=fff&size=${size}`
      : `https://ui-avatars.com/api/?name=${encodeURIComponent(alt || 'User')}&background=2563EB&color=fff`;
  const finalSrc = fallback ? placeholder : src;

  return (
    <img
      src={finalSrc}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => setFallback(true)}
    />
  );
}
