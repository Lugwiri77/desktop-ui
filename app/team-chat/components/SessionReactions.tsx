/**
 * Reactions (§17.8): the bar you send from, and the overlay that shows what arrives.
 *
 * Nothing is stored. A reaction lasts a few seconds; keeping one would make it a message,
 * and messages go in the side chat. One sent while you're disconnected is simply missed,
 * which is right for applause.
 *
 * No 'use client': only SessionRoom imports it. (With it, the editor warned that
 * `onReact`, a function, can't be passed to a client entry point.)
 */

import { LiveReaction } from '@/lib/hooks/use-session-call'
import { SESSION_REACTIONS } from '@/lib/sessions-api'

/**
 * What has just come in, floating over the tiles. Each is keyed by its own id so it fades
 * on its own clock: several people clapping at once is the normal case.
 */
export function SessionReactionOverlay({ reactions }: { reactions: LiveReaction[] }) {
  if (reactions.length === 0) return null

  return (
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-center gap-2 p-4">
        {reactions.map((r) => (
            <div key={r.id} className="reaction-float flex items-center gap-1.5 rounded-full bg-night/80 px-3 py-1.5 ring-1 ring-white/10 backdrop-blur">
              <span className="text-xl leading-none">{r.reaction}</span>
              <span className="text-xs text-navy-100">{r.name || r.userId.slice(0, 8)}</span>
            </div>
        ))}
      </div>
  )
}

/** A short fixed list, not an emoji picker: a reaction should cost one click mid-sentence. */
export function SessionReactionBar({ onReact, disabled }: { onReact: (reaction: string) => void; disabled?: boolean }) {
  return (
      <div className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-1">
        {SESSION_REACTIONS.map((r) => (
            <button
                key={r}
                type="button"
                onClick={() => onReact(r)}
                disabled={disabled}
                title={`React ${r}`}
                className="rounded-full px-1.5 py-0.5 text-lg leading-none transition hover:bg-white/20 disabled:opacity-40"
            >
              {r}
            </button>
        ))}
      </div>
  )
}


