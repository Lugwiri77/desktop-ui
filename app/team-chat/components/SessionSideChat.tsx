'use client';

/**
 * The side chat of a running session (§17.8).
 *
 * A panel beside the tiles rather than a separate screen: the point of a meeting aside is
 * that you can read it without looking away from whoever is talking.
 *
 * The history is the session's own, not the room's — a guest can post here, and putting
 * their words in the department's log would give them a foothold in a room they cannot
 * see. So this is also the one part of a meeting that is deliberately server-visible,
 * unlike the end-to-end encrypted personal chats elsewhere in the app.
 */

import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { SessionMessage } from '@/lib/sessions-api';

interface Props {
  messages: SessionMessage[];
  currentUserId: string;
  /** False while knocking or after the call ends, when there is nothing to post to. */
  canPost: boolean;
  onSend: (body: string) => Promise<void>;
  onClose: () => void;
}

export default function SessionSideChat({
  messages,
  currentUserId,
  canPost,
  onSend,
  onClose,
}: Props) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  // Pinned to the newest message. A meeting aside is read from the bottom, and anything
  // else means missing the line somebody just typed while you were talking.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const submit = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSend(body);
      // Cleared only on success, so a failed send does not lose what was typed.
      setDraft('');
    } catch (e) {
      setError((e as Error)?.message ?? 'Could not send that');
    } finally {
      setSending(false);
    }
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Chat</h3>
          <p className="text-[11px] text-zinc-500">Visible to everyone in the meeting</p>
        </div>
        <button
          onClick={onClose}
          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          title="Hide chat"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <p className="text-xs text-zinc-500">
            Nothing yet. Anything typed here stays with the meeting.
          </p>
        )}

        {messages.map((m) => {
          const mine = m.sender_id === currentUserId;
          return (
            <div key={m.id} className={mine ? 'text-right' : ''}>
              {/* The name is shown even on your own messages: a panel of interviewers
                  wants to know who said what when reading back. */}
              <p className="text-[11px] text-zinc-500">
                {mine ? 'You' : m.sender_name || m.sender_id.slice(0, 8)}
                {' · '}
                {new Date(m.created_at).toLocaleTimeString('en-US', { hour12: true,
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
              <p
                className={`mt-0.5 inline-block max-w-full whitespace-pre-wrap break-words rounded-lg px-2.5 py-1.5 text-left text-sm ${
                  mine ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-100'
                }`}
              >
                {m.body}
              </p>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {error && (
        <p className="border-t border-red-900 bg-red-950/50 px-4 py-2 text-xs text-red-200">
          {error}
        </p>
      )}

      <div className="border-t border-zinc-800 p-3">
        {canPost ? (
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              // Enter sends, shift+Enter makes a newline. The common act is one line.
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submit();
                }
              }}
              rows={1}
              maxLength={4000}
              placeholder="Message the meeting"
              className="max-h-24 min-h-[38px] flex-1 resize-none rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-zinc-500 focus:outline-none"
            />
            <button
              onClick={submit}
              disabled={sending || !draft.trim()}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
              title="Send"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <p className="text-xs text-zinc-500">
            You can read the chat, but you have to be in the meeting to post.
          </p>
        )}
      </div>
    </aside>
  );
}
