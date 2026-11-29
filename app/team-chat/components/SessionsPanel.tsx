'use client';

/**
 * Upcoming and running sessions for one room (§17), with scheduling.
 *
 * Sits beside the transcript rather than on its own page: a department's meetings belong
 * with the department's conversation, and the room is the guest list.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isToday, isTomorrow } from 'date-fns';
import {
  CalendarClock,
  CalendarPlus,
  Radio,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AccountTypeWire } from '@/lib/chat-websocket';
import {
  cancelSession,
  ChatSession,
  listSessions,
  MAX_MESH_PARTICIPANTS,
  scheduleSession,
  SESSION_LIST_QUERY,
  updateSession,
} from '@/lib/sessions-api';
import SessionRoom from './SessionRoom';

interface Props {
  roomId: string;
  roomName: string;
  currentUserId: string;
  userType: AccountTypeWire;
  onClose: () => void;
}

/** "Today 14:30", "Tomorrow 09:00", otherwise the date. */
function whenLabel(iso: string): string {
  const at = new Date(iso);
  if (isToday(at)) return `Today ${format(at, 'h:mm a')}`;
  if (isTomorrow(at)) return `Tomorrow ${format(at, 'h:mm a')}`;
  return format(at, 'd MMM, h:mm a');
}

/** `datetime-local` wants `YYYY-MM-DDTHH:mm` in local time, with no zone. */
/** The next quarter-hour, an hour from now, as `[date, time]` input values. */
function defaultWhen(): [string, string] {
  const at = new Date(Date.now() + 60 * 60 * 1000);
  at.setMinutes(Math.ceil(at.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
    `${pad(at.getHours())}:${pad(at.getMinutes())}`,
  ];
}

/**
 * Turns the two input values into an instant.
 *
 * `new Date('YYYY-MM-DDTHH:mm')` is parsed as *local* time, which is what the two inputs
 * mean — and `toISOString` then converts to UTC, which is what the server stores. Doing it
 * with `Date.UTC` instead would silently shift every meeting by the reader's offset.
 */
function toInstant(date: string, time: string): string {
  return new Date(`${date}T${time}`).toISOString();
}

/** One candidate in the schedule form, before it becomes an `InviteGuestInput`. */
interface GuestRow {
  /** Local only, so React can key rows that have no email typed yet. */
  id: number;
  email: string;
  /** `datetime-local` value. */
  expectedAt: string;
  note: string;
}

let guestRowSeq = 0;

export default function SessionsPanel({
  roomId,
  roomName,
  currentUserId,
  userType,
  onClose,
}: Props) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [inCall, setInCall] = useState<ChatSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [whenDate, setWhenDate] = useState(() => defaultWhen()[0]);
  const [whenTime, setWhenTime] = useState(() => defaultWhen()[1]);
  const [duration, setDuration] = useState(30);
  const [withVideo, setWithVideo] = useState(true);
  const [waitingRoom, setWaitingRoom] = useState(false);
  /**
   * Candidates to invite with the meeting.
   *
   * One row per person, each with their own slot — which is the whole point: the waiting
   * queue sorts by appointment, so a day of interviews runs to its schedule rather than
   * to whoever turned up earliest.
   */
  const [guests, setGuests] = useState<GuestRow[]>([]);
  const [guestFailures, setGuestFailures] = useState<
    { email: string | null; message: string }[]
  >([]);

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ['sessions', roomId],
    queryFn: () => listSessions(roomId),
    ...SESSION_LIST_QUERY,
  });

  const create = useMutation({
    mutationFn: () =>
      scheduleSession({
        room_id: roomId,
        title: title.trim(),
        agenda: agenda.trim() || undefined,
        // `datetime-local` gives local wall-clock time; toISOString converts to UTC,
        // which is what the server stores.
        scheduled_for: toInstant(whenDate, whenTime),
        duration_minutes: duration,
        is_video: withVideo,
        waiting_room_enabled: waitingRoom,
        guests: guests
          .filter((g) => g.email.trim())
          .map((g) => ({
            email: g.email.trim(),
            // `datetime-local` has no zone; the server wants an instant.
            expected_at: g.expectedAt ? new Date(g.expectedAt).toISOString() : undefined,
            note: g.note.trim() || undefined,
          })),
      }),
    onSuccess: (session) => {
      setTitle('');
      setAgenda('');
      const [d, tm] = defaultWhen();
      setWhenDate(d);
      setWhenTime(tm);
      setWaitingRoom(false);
      setGuests([]);
      setError(null);
      qc.invalidateQueries({ queryKey: ['sessions'] });

      // The form stays open when an invitation did not land, so the host can see which
      // and fix it. Closing and showing a toast would lose the only place that says
      // *which* address failed.
      setGuestFailures(session.guest_failures ?? []);
      if ((session.guest_failures ?? []).length === 0) setShowForm(false);
    },
    onError: (e: Error) => setError(e.message),
  });

  /**
   * Moving a meeting.
   *
   * Editing in place rather than on a separate screen: the host is looking at the list of
   * meetings, and the one they want to move is in front of them.
   *
   * Only offered before it starts. A running meeting cannot be rescheduled — the server
   * refuses it — and the honest reason is that people are already in it.
   */
  const [editing, setEditing] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');

  const reschedule = useMutation({
    mutationFn: (sessionId: string) =>
      updateSession(sessionId, { scheduled_for: toInstant(editDate, editTime) }),
    onSuccess: () => {
      setEditing(null);
      setError(null);
      // Everyone expected is told by the server — a socket event, a notification, and an
      // email to any guest. Nothing to do here but refresh what is on screen.
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e: Error) => setError(e.message),
  });

  const drop = useMutation({
    mutationFn: (sessionId: string) => cancelSession(sessionId),
    onSuccess: () => {
      setError(null);
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e: Error) => setError(e.message),
  });

  return (
    <>
      <div className="flex w-80 shrink-0 flex-col border-l border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Sessions</h3>
          <div className="flex items-center gap-1">
            {/* An interview is the same object as any other session, so this is a
                preset rather than a second kind of thing: waiting room on, a longer
                slot, and one empty candidate row ready to type into. Anything else
                would mean two code paths for one meeting. */}
            <button
              onClick={() => {
                setTitle('Interview');
                setDuration(45);
                setWaitingRoom(true);
                setWithVideo(true);
                setGuests([{ id: ++guestRowSeq, email: '', expectedAt: '', note: '' }]);
                setGuestFailures([]);
                setShowForm(true);
              }}
              title="Schedule an interview with someone outside the organisation"
              className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <UserPlus className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                setShowForm((v) => !v);
                setGuestFailures([]);
              }}
              title="Schedule a session"
              className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <CalendarPlus className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

          {showForm && (
            <div className="mb-4 space-y-2.5 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Daily standup"
                className="w-full rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
              <input
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                placeholder="Agenda (optional)"
                className="w-full rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
              {/* Separate date and time inputs, not one `datetime-local`.
                  This panel is 320px wide; after padding and the duration select beside
                  it, the combined input got about 210px — and WebKit lays
                  `datetime-local` out as a date field followed by a time field, so the
                  time half was clipped off the end. The date could be changed and the
                  time could not, which is exactly how it looked.
                  Two inputs cannot be clipped into uselessness, and they read better in
                  a narrow panel besides. */}
              <div className="flex gap-2">
                <input
                  type="date"
                  value={whenDate}
                  onChange={(e) => setWhenDate(e.target.value)}
                  className="min-w-0 flex-1 rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                />
                <input
                  type="time"
                  value={whenTime}
                  onChange={(e) => setWhenTime(e.target.value)}
                  className="w-[92px] shrink-0 rounded-md border border-zinc-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-sm text-zinc-700 dark:text-zinc-300">Runs for</span>
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                >
                  {[15, 30, 45, 60, 90].map((m) => (
                    <option key={m} value={m}>
                      {m}m
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={withVideo}
                  onChange={(e) => setWithVideo(e.target.checked)}
                  className="rounded border-zinc-300 dark:border-zinc-600"
                />
                Video, not just audio
              </label>

              {/* Off by default, and worth saying why in the label: for a stand-up this
                  only means somebody has to sit at the door for a meeting where everyone
                  present is already a colleague. It earns its keep for interviews. */}
              <label className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={waitingRoom}
                  onChange={(e) => setWaitingRoom(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-300 dark:border-zinc-600"
                />
                <span>
                  Waiting room
                  <span className="block text-xs text-zinc-500">
                    A host lets people in one at a time. Guests always wait, whatever this
                    says.
                  </span>
                </span>
              </label>

              {/* Guests: the only way to schedule a meeting with somebody outside the
                  organisation. Without this a host had to start the meeting first and
                  invite from inside it, which is no use for an interview arranged
                  days ahead. */}
              <div className="rounded-md border border-zinc-200 p-2.5 dark:border-zinc-700">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Guests from outside
                  </span>
                  <button
                    onClick={() =>
                      setGuests((rows) => [
                        ...rows,
                        { id: ++guestRowSeq, email: '', expectedAt: '', note: '' },
                      ])
                    }
                    className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-500 dark:text-blue-400"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>

                {guests.length === 0 ? (
                  <p className="mt-1 text-xs text-zinc-500">
                    They get this one meeting and never see the room. Each is emailed the
                    time, and gets a notification in the app.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {guests.map((row, index) => (
                      <div key={row.id} className="space-y-1">
                        <div className="flex gap-1.5">
                          <input
                            value={row.email}
                            onChange={(e) =>
                              setGuests((rows) =>
                                rows.map((r) =>
                                  r.id === row.id ? { ...r, email: e.target.value } : r
                                )
                              )
                            }
                            type="email"
                            placeholder="Their email address"
                            className="min-w-0 flex-1 rounded border border-zinc-300 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                          />
                          <button
                            onClick={() =>
                              setGuests((rows) => rows.filter((r) => r.id !== row.id))
                            }
                            title="Remove"
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            value={row.expectedAt}
                            onChange={(e) =>
                              setGuests((rows) =>
                                rows.map((r) =>
                                  r.id === row.id
                                    ? { ...r, expectedAt: e.target.value }
                                    : r
                                )
                              )
                            }
                            type="datetime-local"
                            title={`Slot for candidate ${index + 1}`}
                            className="min-w-0 flex-1 rounded border border-zinc-300 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                          />
                          <input
                            value={row.note}
                            onChange={(e) =>
                              setGuests((rows) =>
                                rows.map((r) =>
                                  r.id === row.id ? { ...r, note: e.target.value } : r
                                )
                              )
                            }
                            maxLength={500}
                            placeholder="Note for you"
                            className="min-w-0 flex-1 rounded border border-zinc-300 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {guestFailures.length > 0 && (
                <div className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 dark:border-amber-900 dark:bg-amber-950/40">
                  <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                    The meeting was scheduled, but these invitations did not go out:
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {guestFailures.map((f, i) => (
                      <li key={i} className="text-xs text-amber-700 dark:text-amber-400">
                        {f.email ?? 'a guest'} — {f.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="text-xs text-zinc-500">
                Calls are peer-to-peer, so up to {MAX_MESH_PARTICIPANTS} people can take part.
              </p>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => setShowForm(false)}
                  className="rounded-md border border-zinc-300 px-2.5 py-1 text-sm font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  onClick={() => create.mutate()}
                  disabled={create.isPending || !title.trim() || !whenDate || !whenTime}
                  className="rounded-md bg-zinc-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
                >
                  {create.isPending ? 'Scheduling…' : 'Schedule'}
                </button>
              </div>
            </div>
          )}

          {isLoading && <p className="text-sm text-zinc-500">Loading…</p>}

          {/* Stated plainly, because there is no "invite" button on this panel and its
              absence is otherwise puzzling. The room's membership is the guest list, so a
              colleague is brought in by adding them to the room under Members.
              An outsider — an interview candidate, say — is different: they are invited to
              one meeting from inside the call, so they never get the room. */}
          <p className="mb-3 rounded-md bg-zinc-50 px-3 py-2 text-xs text-zinc-500 dark:bg-zinc-900">
            Everyone in this room can join its sessions. To bring in a colleague, add them
            to the room under Members. To bring in someone from outside, start the meeting
            and invite them from the waiting room — they get that one meeting, not the room.
          </p>

          {!isLoading && sessions.length === 0 && !showForm && (
            <p className="text-sm text-zinc-500">
              Nothing scheduled. Anyone in this room can set up a session.
            </p>
          )}

          <ul className="space-y-2">
            {sessions.map((s) => {
              const live = s.status === 'live';
              return (
                <li
                  key={s.id}
                  className={`rounded-md border p-3 ${
                    live
                      ? 'border-green-600/40 bg-green-50 dark:bg-green-950/20'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-900 dark:text-white">
                        {s.title}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500">
                        {live ? (
                          <>
                            <Radio className="h-3 w-3 text-green-600" />
                            <span className="text-green-700 dark:text-green-500">Live now</span>
                            <span>·</span>
                            <Users className="h-3 w-3" />
                            {s.present_count}
                            {s.waiting_count > 0 && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                                {s.waiting_count} waiting
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            {whenLabel(s.scheduled_for)} · {s.duration_minutes}m
                            {s.is_video && <Video className="h-3 w-3" />}
                            {s.waiting_room_enabled && <span>· waiting room</span>}
                          </>
                        )}
                      </p>
                      {s.agenda && (
                        <p className="mt-1 truncate text-xs text-zinc-500">{s.agenda}</p>
                      )}
                    </div>

                    {/* Only offered before it starts: a meeting in progress cannot be
                        moved, because people are already in it. */}
                    {s.can_host && s.status === 'scheduled' && (
                      <button
                        onClick={() => {
                          const at = new Date(s.scheduled_for);
                          const pad = (n: number) => String(n).padStart(2, '0');
                          setEditDate(
                            `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
                          );
                          setEditTime(`${pad(at.getHours())}:${pad(at.getMinutes())}`);
                          setEditing(editing === s.id ? null : s.id);
                        }}
                        title="Change the time"
                        className="shrink-0 rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {/* Only offered before it starts. A running session is ended from
                        inside the call, where the host can see who is still in it. */}
                    {s.can_host && s.status === 'scheduled' && (
                      <button
                        onClick={() => drop.mutate(s.id)}
                        disabled={drop.isPending}
                        title="Cancel this session"
                        className="shrink-0 rounded p-1 text-zinc-400 hover:bg-red-100 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Only a host can start a meeting; everyone else joins one already
                      running. Offering "Start" to a non-host would produce a 409 from
                      the server, so the button says what will actually happen. */}
                  <button
                    onClick={() => setInCall(s)}
                    disabled={!live && !s.can_host}
                    className={`mt-2.5 w-full rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                      live
                        ? 'bg-green-600 text-white hover:bg-green-700'
                        : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900'
                    }`}
                  >
                    {live ? 'Join now' : s.can_host ? 'Start meeting' : 'Waiting for a host'}
                  </button>

                  {editing === s.id && (
                    <div className="mt-2 space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-700 dark:bg-zinc-900">
                      <p className="text-xs text-zinc-500">
                        Everyone expected will be told, including any guests — by
                        notification, and by email for a guest.
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="min-w-0 flex-1 rounded border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-600 dark:bg-zinc-950 dark:text-white"
                        />
                        <input
                          type="time"
                          value={editTime}
                          onChange={(e) => setEditTime(e.target.value)}
                          className="w-[86px] shrink-0 rounded border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-600 dark:bg-zinc-950 dark:text-white"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => reschedule.mutate(s.id)}
                          disabled={reschedule.isPending || !editDate || !editTime}
                          className="rounded bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
                        >
                          {reschedule.isPending ? 'Moving…' : 'Move it'}
                        </button>
                        <button
                          onClick={() => setEditing(null)}
                          className="rounded px-2.5 py-1 text-xs text-zinc-600 dark:text-zinc-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {inCall && (
        <SessionRoom
          // Keyed by session so a second call mounts clean rather than reusing the
          // previous call's peer connections.
          key={inCall.id}
          session={inCall}
          currentUserId={currentUserId}
          userType={userType}
          onClose={() => setInCall(null)}
        />
      )}
    </>
  );
}
