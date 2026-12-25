import { useEffect, useState } from 'react';

// Track already-decoded image URLs so revisits paint immediately without fade flash
const loadedAvatarUrls = new Set<string>();

function getInitials(label?: string): string {
  const cleaned = (label || '').trim();
  if (!cleaned) return 'T';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export interface LazyAvatarProps {
  src?: string | null;
  alt: string;
  /** Optional display name for initials fallback when alt is empty (e.g. decorative). */
  name?: string;
  className?: string;
  size?: number;
  /** Use eager + high fetchPriority for above-the-fold avatars. */
  eager?: boolean;
}

/**
 * Fast avatar with instant local CSS initials placeholder (no external ui-avatars
 * network round-trip), async decoding, and session-level decoded URL cache.
 */
export function LazyAvatar({
  src,
  alt,
  name,
  className = 'w-10 h-10 rounded-full',
  size = 48,
  eager = false,
}: LazyAvatarProps) {
  const cleanSrc = src?.trim() || '';
  const isUiAvatar = cleanSrc.includes('ui-avatars.com');
  const usableSrc = cleanSrc && !isUiAvatar ? cleanSrc : '';

  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(() => Boolean(usableSrc && loadedAvatarUrls.has(usableSrc)));

  useEffect(() => {
    setFailed(false);
    setLoaded(Boolean(usableSrc && loadedAvatarUrls.has(usableSrc)));
  }, [usableSrc]);

  const initials = getInitials(name || alt);

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-[var(--tm-surface-subtle)] text-[var(--tm-brand)] font-bold select-none ${className}`}
      aria-hidden={alt === '' ? true : undefined}
    >
      <span
        className="text-[12px] leading-none tracking-tight pointer-events-none"
        aria-hidden="true"
      >
        {initials}
      </span>
      {usableSrc && !failed && (
        <img
          src={usableSrc}
          alt={alt}
          width={size}
          height={size}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={eager ? 'high' : undefined}
          onLoad={() => {
            loadedAvatarUrls.add(usableSrc);
            setLoaded(true);
          }}
          onError={() => setFailed(true)}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-150 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </span>
  );
}
