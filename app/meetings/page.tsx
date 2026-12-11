'use client';

/**
 * Meetings (§17) — every session the signed-in user can attend, across all rooms.
 *
 * Exists because sessions live inside rooms, and a room is the wrong place to answer
 * "what am I in today". `GET /sessions` without a `room_id` already returns exactly this:
 * every session in every room the caller can reach, access applied in the query rather
 * than filtered afterwards.
 *
 * Read-only apart from joining. Scheduling belongs in the room, where the guest list is
 * visible — here you cannot see who a given room contains.
 */

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isPast, isToday, isTomorrow } from 'date-fns';
import { CalendarClock, Mic, Radio, Users, Video } from 'lucide-react';
import type { UserInfo } from '@/lib/roles';
import { AccountTypeWire } from '@/lib/chat-websocket';
import { ChatSession, listSessions, SESSION_LIST_QUERY } from '@/lib/sessions-api';
import SessionRoom from '../team-chat/components/SessionRoom';
import { Button } from '../components/button';
import { DesktopPage } from '../components/desktop-page';
import { EmptyState, LoadingRows, PageHeader } from '../components/kastaem-kit';

function whenLabel(iso: string): string {
  const at = new Date(iso);
  if (isToday(at)) return `Today ${format(at, 'h:mm a')}`;
  if (isTomorrow(at)) return `Tomorrow ${format(at, 'h:mm a')}`;
  return format(at, 'EEE d MMM, h:mm a');
}

// Sign-out used to clear only this computer's storage, leaving the session open on the server.
export default function MeetingsPage() {
  return <DesktopPage>{(user) => <Meetings user={user} />}</DesktopPage>;
}

function Meetings({ user: userInfo }: { user: UserInfo }) {
  const qc = useQueryClient();
  const [inCall, setInCall] = useState<ChatSession | null>(null);

  /**
   * Past meetings are off by default: the question this page answers is what is next.
   *
   * Worth having at all because a host often wants yesterday's interview — to check it
   * happened, or to find the recording.
   */
  const [includePast, setIncludePast] = useState(false);

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ['sessions', 'all', includePast],
    queryFn: () => listSessions(undefined, includePast),
    // Appointments are asked for on every mount rather than read out of the persisted
    // cache — see SESSION_LIST_QUERY for the reschedule this page used to miss.
    ...SESSION_LIST_QUERY,
  });

  const live = sessions.filter((s) => s.status === 'live');
  // A scheduled session whose time has passed but which nobody started is still
  // joinable, so it stays in the list rather than disappearing.
  const upcoming = sessions.filter((s) => s.status === 'scheduled');
  const finished = sessions.filter((s) => s.status === 'ended' || s.status === 'cancelled');

  return (
      <div className="space-y-6">
        <PageHeader
            eyebrow={userInfo.organizationName ?? 'Your organisation'}
            title="Meetings"
            description="Every meeting you can attend, across all your rooms. Schedule new ones inside a room in Team chat."
            actions={<Button outline href="/team-chat">Team chat</Button>}
        />

        {isLoading && <LoadingRows />}

        {!isLoading && sessions.length === 0 && (
            <div className="card">
              <EmptyState
                  icon={CalendarClock}
                  title="Nothing scheduled or running"
                  text="Meetings are held inside a room, so start or schedule one from Team chat. It appears here for everyone in that room."
              />
            </div>
        )}

        {live.length > 0 && (
            <section>
              <h2 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
                <Radio className="size-3.5 text-success" />
                Happening now
              </h2>
              <ul className="space-y-2">
                {live.map((s) => (
                    <SessionCard key={s.id} session={s} onJoin={() => setInCall(s)} live />
                ))}
              </ul>
            </section>
        )}

        {upcoming.length > 0 && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">Coming up</h2>
              <ul className="space-y-2">
                {upcoming.map((s) => (
                    <SessionCard key={s.id} session={s} onJoin={() => setInCall(s)} />
                ))}
              </ul>
            </section>
        )}

        {finished.length > 0 && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">Finished</h2>
              <ul className="space-y-2">
                {finished.map((s) => (
                    <SessionCard key={s.id} session={s} onJoin={() => {}} />
                ))}
              </ul>
            </section>
        )}

        {/* Below the lists, not above: it is a way to look further back, not a filter
          somebody needs to notice before they can read the page. */}
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          <input type="checkbox" checked={includePast} onChange={(e) => setIncludePast(e.target.checked)} className="rounded border-line" />
          Show meetings that have finished
        </label>

        {inCall && (
            <SessionRoom
                key={inCall.id}
                session={inCall}
                currentUserId={userInfo.userId}
                userType={userInfo.accountType.toLowerCase() as AccountTypeWire}
                onClose={() => {
                  setInCall(null);
                  qc.invalidateQueries({ queryKey: ['sessions'] });
                }}
            />
        )}
      </div>
  );
}

function SessionCard({
                       session,
                       onJoin,
                       live = false,
                     }: {
  session: ChatSession;
  onJoin: () => void;
  live?: boolean;
}) {
  const overdue = !live && isPast(new Date(session.scheduled_for));
  // A scheduled meeting can only be opened by a host. Everyone else waits for one, so
  // the card is inert rather than offering a click that the server refuses.
  const canEnter = live || session.can_host;

  return (
      <li
          // The whole card joins, not only the button. Clicking the row did nothing, which
          // reads as the feature being broken rather than as a missed target.
          onClick={canEnter ? onJoin : undefined}
          role={canEnter ? 'button' : undefined}
          tabIndex={canEnter ? 0 : undefined}
          onKeyDown={(e) => {
            if (canEnter && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onJoin();
            }
          }}
          className={`flex items-center justify-between gap-4 rounded-lg border p-4 ${
              canEnter ? 'cursor-pointer' : ''
          } ${
              live
                  ? 'border-success/40 bg-success-soft'
                  : canEnter
                      ? 'border-line bg-surface hover:bg-canvas'
                      : 'border-line bg-surface'
          }`}
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">
            {session.title}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-faint">
            <span className="truncate">{session.room_name ?? 'Internal room'}</span>
            <span>·</span>
            {live ? (
                <>
              <span className="flex items-center gap-1 text-success">
                <Users className="size-3" />
                {session.present_count} in the call
              </span>
                  {/* Shown to everyone, not only hosts. It is not sensitive, and a colleague
                  noticing "2 waiting" is often how a host who missed it finds out. */}
                  {session.waiting_count > 0 && (
                      <span className="rounded bg-accent-soft px-1.5 py-0.5 font-medium text-accent-text">
                  {session.waiting_count} waiting
                </span>
                  )}
                </>
            ) : (
                <>
                  <span>{whenLabel(session.scheduled_for)}</span>
                  <span>·</span>
                  <span>{session.duration_minutes}m</span>
                  {/* Said rather than hidden: a session whose time has passed but which
                  nobody started is still joinable, and looks wrong without a word. */}
                  {overdue && <span className="text-accent-text">not started yet</span>}
                </>
            )}
            <span>·</span>
            <span className="flex items-center gap-1">
            {session.is_video ? <Video className="size-3" /> : <Mic className="size-3" />}
              {session.is_video ? 'Video' : 'Audio'}
          </span>
          </p>
          {session.agenda && (
              <p className="mt-1 truncate text-xs text-ink-muted">{session.agenda}</p>
          )}
        </div>

        <button
            onClick={(e) => {
              // The row already handles this; stopping propagation keeps one click from
              // firing onJoin twice.
              e.stopPropagation();
              onJoin();
            }}
            disabled={!canEnter}
            className={`shrink-0 rounded-md px-4 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                live
                    ? 'bg-success text-white hover:opacity-90'
                    : 'bg-primary text-white hover:opacity-90'
            }`}
        >
          {live ? 'Join' : session.can_host ? 'Start' : 'Host not here'}
        </button>
      </li>
  );
}


