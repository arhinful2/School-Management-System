import React from 'react';

interface AvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-xs',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({ name, photoUrl, size = 'sm', className = '' }: AvatarProps) {
  const safeSrc =
    photoUrl &&
    (photoUrl.startsWith('data:image/') ||
      photoUrl.startsWith('https://') ||
      photoUrl.startsWith('http://') ||
      photoUrl.startsWith('/assets/'))
      ? photoUrl
      : '';

  const dims = SIZE_CLASSES[size];

  if (safeSrc) {
    return (
      <img
        src={safeSrc}
        alt={name}
        className={`${dims} rounded-full object-cover border border-slate-200 bg-slate-100 shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${dims} rounded-full bg-emerald-50 text-[#047857] border border-emerald-200 flex items-center justify-center font-semibold tracking-tight shrink-0 ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}
