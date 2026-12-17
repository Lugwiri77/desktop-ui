'use client';

import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import API_CONFIG from '@/lib/config';
import { getAuthToken } from '@/lib/api';
import type { PassHolder } from '@/lib/ticketing-api';

/**
 * Who a scanned identity pass belongs to, with their photo large, for both door screens
 * (events and the security gate). The pass proves the phone is theirs; only the face
 * proves the person holding it is.
 */
export function PassHolderCard({ holder }: { holder: PassHolder }) {
  const src = usePhoto(holder.photoUrl);
  const showPhoto = !!src;

  return (
    <div className="mt-3 flex items-center gap-4 rounded-lg bg-white/70 p-3 dark:bg-zinc-900/50">
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`Photo of ${holder.name}`}
          className="size-28 flex-shrink-0 rounded-full border-4 border-white object-cover shadow"
        />
      ) : (
        <div className="flex size-28 flex-shrink-0 flex-col items-center justify-center rounded-full bg-zinc-200 text-zinc-500 dark:bg-zinc-800">
          <UserRound className="size-10" />
          <span className="text-xs">No photo</span>
        </div>
      )}
      <div className="min-w-0">
        <p className="text-lg font-semibold text-zinc-900 dark:text-white">{holder.name}</p>
        {holder.username && <p className="text-sm text-zinc-500">@{holder.username}</p>}
        <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{holder.verification}</p>
        <p className="mt-1.5 text-sm font-semibold text-zinc-900 dark:text-white">
          {showPhoto
            ? 'Identity pass: check the face matches the photo.'
            : 'Identity pass with no photo: check their ID.'}
        </p>
      </div>
    </div>
  );
}

/**
 * Profile photos need a signed-in account (any role), and an <img> can't send the token,
 * so it is fetched and shown from memory. Null while loading, and when there is none or it
 * fails: the card then says to check an ID.
 */
export function usePhoto(photoUrl?: string | null): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!photoUrl) return;
    const url = photoUrl.startsWith('http')
      ? photoUrl
      : `${API_CONFIG.BASE_URL.replace(/\/$/, '')}${photoUrl}`;
    const token = getAuthToken();
    let objectUrl: string | null = null;
    let cancelled = false;
    // The API reads a Bearer token only from apps that say what they are; without
    // X-Client-Type it answers 401 and the photo never shows
    fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}`, 'X-Client-Type': 'desktop' } : { 'X-Client-Type': 'desktop' },
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (cancelled || !blob || !blob.type.startsWith('image/')) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoUrl]);
  return src;
}
