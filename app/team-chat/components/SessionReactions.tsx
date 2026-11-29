'use client';

/**
 * Reactions (§17.8).
 *
 * Two pieces: the bar you send from, and the overlay that shows what arrives.
 *
 * Nothing here is stored. A reaction is a thumbs-up that lasts a few seconds; keeping one
 * would make it a message, and the side chat is where messages go. So one sent while your
 * connection is down is simply missed — which is the right behaviour for applause, and
 * why there is no history to fetch and no empty state to design.
 */

import { LiveReaction } from '@/lib/hooks/use-session-call';
import { SESSION_REACTIONS } from '@/lib/sessions-api';

/**
 * What has just come in, floating over the tiles.
 *
 * Positioned along the bottom and keyed by the reaction's local id so each one animates
 * out on its own clock — several people clapping at once is the normal case, and a single
 * shared timer would cut the later ones short.
 */
export function SessionReactionOverlay({ reactions }: { reactions: LiveReaction[] }) {
  if (reactions.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-center gap-2 p-4">
      {reactions.map((r) => (
        <div
          key={r.id}
          className="reaction-float flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 backdrop-blur"
        >
          <span className="text-xl leading-none">{r.reaction}</span>
          <span className="text-xs text-zinc-300">{r.name || r.userId.slice(0, 8)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The bar. Deliberately a fixed short list rather than a full emoji picker: the whole
 * value of a reaction is that it costs one click during someone else's sentence.
 */
export function SessionReactionBar({
  onReact,
  disabled,
}: {
  onReact: (reaction: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-1 rounded-full bg-zinc-800 px-2 py-1">
      {SESSION_REACTIONS.map((r) => (
        <button
          key={r}
          onClick={() => onReact(r)}
          disabled={disabled}
          title={`React ${r}`}
          className="rounded-full px-1.5 py-0.5 text-lg leading-none transition hover:bg-zinc-700 disabled:opacity-40"
        >
          {r}
        </button>
      ))}
    </div>
  );
}
