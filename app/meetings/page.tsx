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

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isPast, isToday, isTomorrow } from 'date-fns';
import { CalendarClock, Mic, Radio, Users, Video } from 'lucide-react';
import { ApplicationLayout } from '../components/application-layout';
import { Heading } from '../components/heading';
import { isAuthenticated } from '@/lib/api';
import { loadUserInfo, getUserRoleDisplayName, isAdministrator, UserInfo } from '@/lib/roles';
import { createLayoutUserInfo } from '@/lib/layout-utils';
import { AccountTypeWire } from '@/lib/chat-websocket';
import { ChatSession, listSessions, SESSION_LIST_QUERY } from '@/lib/sessions-api';
import SessionRoom from '../team-chat/components/SessionRoom';

function whenLabel(iso: string): string {
  const at = new Date(iso);
  if (isToday(at)) return `Today ${format(at, 'h:mm a')}`;
  if (isTomorrow(at)) return `Tomorrow ${format(at, 'h:mm a')}`;
  return format(at, 'EEE d MMM, h:mm a');
}

export default function MeetingsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [inCall, setInCall] = useState<ChatSession | null>(null);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.push('/login');
      return;
    }
    const info = loadUserInfo();
    if (!info) {
      router.push('/login');
      return;
    }
    setUserInfo(info);
  }, [router]);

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
    enabled: !!userInfo,
  });

  if (!userInfo) {
    return (
        <div className="flex h-screen items-center justify-center">
          <p className="text-sm text-zinc-500">Loading…</p>
        </div>
    );
  }

  const isAdmin = isAdministrator(userInfo.userRole);
  const live = sessions.filter((s) => s.status === 'live');
  // A scheduled session whose time has passed but which nobody started is still
  // joinable, so it stays in the list rather than disappearing.
  const upcoming = sessions.filter((s) => s.status === 'scheduled');
  const finished = sessions.filter((s) => s.status === 'ended' || s.status === 'cancelled');

  return (
      <ApplicationLayout
          userInfo={createLayoutUserInfo(userInfo)}
          onLogout={() => {
            localStorage.clear();
            router.push('/login');
          }}
          roleDisplayName={getUserRoleDisplayName(userInfo.userRole)}
          isAdmin={isAdmin}
      >
        <div className="flex items-center justify-between">
          <Heading>Meetings</Heading>
          <p className="text-sm text-zinc-500">
            {userInfo.organizationName ?? 'Your organisation'}
          </p>
        </div>

        {isLoading && <p className="mt-4 text-sm text-zinc-500">Loading…</p>}

        {!isLoading && sessions.length === 0 && (
            <div className="mt-6 flex flex-col items-center gap-2 rounded-lg border border-dashed border-zinc-300 py-12 dark:border-zinc-700">
              <CalendarClock className="h-9 w-9 text-zinc-300 dark:text-zinc-700" />
              <p className="text-sm text-zinc-500">Nothing scheduled or running.</p>
              <p className="max-w-sm text-center text-xs text-zinc-400">
                Meetings are held inside a room, so start or schedule one from Team Chat. It
                will appear here for everyone in that room.
              </p>
            </div>
        )}

        {live.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-zinc-500">
                <Radio className="h-3.5 w-3.5 text-green-600" />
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
            <section className="mt-6">
              <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
                Coming up
              </h2>
              <ul className="space-y-2">
                {upcoming.map((s) => (
                    <SessionCard key={s.id} session={s} onJoin={() => setInCall(s)} />
                ))}
              </ul>
            </section>
        )}

        {finished.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
                Finished
              </h2>
              <ul className="space-y-2">
                {finished.map((s) => (
                    <SessionCard key={s.id} session={s} onJoin={() => {}} />
                ))}
              </ul>
            </section>
        )}

        {/* Below the lists, not above: it is a way to look further back, not a filter
          somebody needs to notice before they can read the page. */}
        <label className="mt-6 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <input
              type="checkbox"
              checked={includePast}
              onChange={(e) => setIncludePast(e.target.checked)}
              className="rounded border-zinc-300 dark:border-zinc-600"
          />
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
      </ApplicationLayout>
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
                  ? 'border-green-600/40 bg-success-soft hover:bg-green-100 dark:bg-green-950/20 dark:hover:bg-green-950/40'
                  : canEnter
                      ? 'border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900'
                      : 'border-zinc-200 dark:border-zinc-800'
          }`}
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-zinc-900 dark:text-white">
            {session.title}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
            <span className="truncate">{session.room_name ?? 'Internal room'}</span>
            <span>·</span>
            {live ? (
                <>
              <span className="flex items-center gap-1 text-success dark:text-green-500">
                <Users className="h-3 w-3" />
                {session.present_count} in the call
              </span>
                  {/* Shown to everyone, not only hosts. It is not sensitive, and a colleague
                  noticing "2 waiting" is often how a host who missed it finds out. */}
                  {session.waiting_count > 0 && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-400">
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
                  {overdue && <span className="text-amber-600">not started yet</span>}
                </>
            )}
            <span>·</span>
            <span className="flex items-center gap-1">
            {session.is_video ? <Video className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
              {session.is_video ? 'Video' : 'Audio'}
          </span>
          </p>
          {session.agenda && (
              <p className="mt-1 truncate text-xs text-zinc-500">{session.agenda}</p>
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
                    ? 'bg-green-600 text-white hover:bg-green-700'
                    : 'bg-primary text-white hover:bg-zinc-800 '
            }`}
        >
          {live ? 'Join' : session.can_host ? 'Start' : 'Host not here'}
        </button>
      </li>
  );
}


