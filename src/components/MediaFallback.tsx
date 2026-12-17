import React, { useEffect, useState } from 'react';
import { Disc3, X } from 'lucide-react';

const GRADIENTS = [
  'from-cyan-950 via-neutral-900 to-violet-950',
  'from-slate-900 via-cyan-950/80 to-neutral-950',
  'from-violet-950 via-neutral-900 to-fuchsia-950/70',
  'from-neutral-900 via-indigo-950/80 to-neutral-950',
  'from-emerald-950/80 via-neutral-900 to-cyan-950',
  'from-rose-950/70 via-neutral-900 to-violet-950',
];

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return h;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

interface ArtworkProps {
  src?: string;
  alt: string;
  className?: string;
  iconClassName?: string;
  seed?: string;
  showTitleOnFallback?: boolean;
}

export const Artwork: React.FC<ArtworkProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  iconClassName = 'w-8 h-8 text-cyan-400/70',
  seed,
  showTitleOnFallback = false,
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (src && !hasError) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy={src.startsWith('http') ? 'no-referrer' : undefined}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onError={() => setHasError(true)}
        className={`bg-neutral-900 ${className}`}
      />
    );
  }

  const gradient = GRADIENTS[hashSeed(seed || alt || 'aetherwave') % GRADIENTS.length];
  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      aria-label={alt}
      className={`bg-gradient-to-br ${gradient} flex flex-col items-center justify-center p-2 select-none overflow-hidden ${className}`}
    >
      <Disc3 className={iconClassName} />
      {showTitleOnFallback && alt && (
        <span className="mt-1.5 text-[10px] font-mono text-neutral-300/80 text-center line-clamp-2 px-1">
          {alt}
        </span>
      )}
    </div>
  );
};

interface ArtistAvatarProps {
  src?: string;
  name: string;
  className?: string;
  textClassName?: string;
}

export const ArtistAvatar: React.FC<ArtistAvatarProps> = ({
  src,
  name,
  className = 'w-8 h-8 rounded-full',
  textClassName = 'text-xs',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (src && !hasError) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy={src.startsWith('http') ? 'no-referrer' : undefined}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onError={() => setHasError(true)}
        className={`object-cover bg-neutral-900 ${className}`}
      />
    );
  }

  const gradient = GRADIENTS[hashSeed(name || 'artist') % GRADIENTS.length];
  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      aria-label={name}
      className={`bg-gradient-to-br ${gradient} flex items-center justify-center font-bold text-cyan-200 select-none ${className}`}
    >
      <span className={textClassName}>{getInitials(name)}</span>
    </div>
  );
};

interface LightboxModalProps {
  src: string | null;
  alt?: string;
  onClose: () => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({ src, alt = 'Image preview', onClose }) => {
  if (!src) return null;
  return (
    <div
      onClick={onClose}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-[70] bg-neutral-950/92 backdrop-blur-md flex items-center justify-center p-4"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close image preview"
        className="absolute top-4 right-4 p-2 rounded-full bg-neutral-900 border border-neutral-700 text-neutral-200 hover:text-white transition-colors"
      >
        <X className="w-5 h-5" />
      </button>
      <img
        src={src}
        alt={alt}
        referrerPolicy={src.startsWith('http') ? 'no-referrer' : undefined}
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        className="max-w-full max-h-[85vh] rounded-xl object-contain bg-neutral-900 border border-neutral-800 shadow-2xl"
      />
    </div>
  );
};
