/**
 * A room's upcoming and running meetings (§17), with scheduling.
 *
 * Beside the conversation rather than on its own page: a department's meetings belong
 * with its room, and the room's members are the guest list.
 *
 * No 'use client': only RoomView imports it.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { format, isToday, isTomorrow } from 'date-fns'
import { CalendarDaysIcon, ClockIcon, PlusIcon, SignalIcon, TrashIcon, UserPlusIcon, UsersIcon, VideoCameraIcon, XMarkIcon } from '@heroicons/react/16/solid'
import { AccountTypeWire } from '@/lib/chat-websocket'
import { cancelSession, ChatSession, listSessions, MAX_MESH_PARTICIPANTS, scheduleSession, SESSION_LIST_QUERY, updateSession } from '@/lib/sessions-api'
import { LoadingRows, Notice } from '../../components/kastaem-kit'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../components/alert'
import { Button } from '../../components/button'
import SessionRoom from './SessionRoom'

interface Props {
  roomId: string
  currentUserId: string
  userType: AccountTypeWire
  onClose: () => void
}

const field =
    'w-full min-w-0 rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm text-ink placeholder:text-ink-faint focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none'

function whenLabel(iso: string): string {
  const at = new Date(iso)
  if (isToday(at)) return `Today ${format(at, 'h:mm a')}`
  if (isTomorrow(at)) return `Tomorrow ${format(at, 'h:mm a')}`
  return format(at, 'EEE d MMM, h:mm a')
}

const pad = (n: number) => String(n).padStart(2, '0')
const dateValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const timeValue = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** The next quarter-hour, an hour from now. */
function defaultWhen(): [string, string] {
  const at = new Date(Date.now() + 60 * 60 * 1000)
  at.setMinutes(Math.ceil(at.getMinutes() / 15) * 15, 0, 0)
  return [dateValue(at), timeValue(at)]
}

/**
 * The two inputs as an instant. `new Date('YYYY-MM-DDTHH:mm')` reads local time, which is
 * what was typed; toISOString gives the UTC the server stores.
 */
const toInstant = (date: string, time: string) => new Date(`${date}T${time}`).toISOString()

/** One guest row in the form. `id` is local, so rows can be keyed before an email is typed. */
interface GuestRow {
  id: number
  email: string
  expectedAt: string
  note: string
}
let guestRowSeq = 0
const newGuest = (): GuestRow => ({ id: ++guestRowSeq, email: '', expectedAt: '', note: '' })

export default function SessionsPanel({ roomId, currentUserId, userType, onClose }: Props) {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [inCall, setInCall] = useState<ChatSession | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [agenda, setAgenda] = useState('')
  const [whenDate, setWhenDate] = useState(() => defaultWhen()[0])
  const [whenTime, setWhenTime] = useState(() => defaultWhen()[1])
  const [duration, setDuration] = useState(30)
  const [withVideo, setWithVideo] = useState(true)
  const [waitingRoom, setWaitingRoom] = useState(false)
  /** One row per guest, each with their own slot: the waiting queue is ordered by slot. */
  const [guests, setGuests] = useState<GuestRow[]>([])
  const [guestFailures, setGuestFailures] = useState<{ email: string | null; message: string }[]>([])

  const [editing, setEditing] = useState<string | null>(null)
  const [editDate, setEditDate] = useState('')
  const [editTime, setEditTime] = useState('')
  const [cancelling, setCancelling] = useState<ChatSession | null>(null)

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ['sessions', roomId],
    queryFn: () => listSessions(roomId),
    ...SESSION_LIST_QUERY,
  })
  const refresh = () => qc.invalidateQueries({ queryKey: ['sessions'] })

  const openForm = (interview: boolean) => {
    setGuestFailures([])
    setError(null)
    if (interview) {
      // An interview is an ordinary meeting with these settings, not a second kind of thing
      setTitle('Interview')
      setDuration(45)
      setWaitingRoom(true)
      setWithVideo(true)
      setGuests([newGuest()])
      setShowForm(true)
    } else {
      setShowForm((v) => !v)
    }
  }

  const create = useMutation({
    mutationFn: () =>
        scheduleSession({
          room_id: roomId,
          title: title.trim(),
          agenda: agenda.trim() || undefined,
          scheduled_for: toInstant(whenDate, whenTime),
          duration_minutes: duration,
          is_video: withVideo,
          waiting_room_enabled: waitingRoom,
          guests: guests
              .filter((g) => g.email.trim())
              .map((g) => ({
                email: g.email.trim(),
                expected_at: g.expectedAt ? new Date(g.expectedAt).toISOString() : undefined,
                note: g.note.trim() || undefined,
              })),
        }),
    onSuccess: (session) => {
      const [d, t] = defaultWhen()
      setTitle('')
      setAgenda('')
      setWhenDate(d)
      setWhenTime(t)
      setWaitingRoom(false)
      setGuests([])
      setError(null)
      refresh()
      // The form stays open when an invitation didn't go out, because it is the only place
      // that says which address failed
      const failures = session.guest_failures ?? []
      setGuestFailures(failures)
      if (failures.length === 0) setShowForm(false)
    },
    onError: (e: Error) => setError(e.message),
  })

  // Only before it starts: people are already in a running meeting
  const reschedule = useMutation({
    mutationFn: (sessionId: string) => updateSession(sessionId, { scheduled_for: toInstant(editDate, editTime) }),
    onSuccess: () => {
      // The server tells everyone expected, guests by email too
      setEditing(null)
      setError(null)
      refresh()
    },
    onError: (e: Error) => setError(e.message),
  })

  const drop = useMutation({
    mutationFn: (sessionId: string) => cancelSession(sessionId),
    onSuccess: () => {
      setCancelling(null)
      setError(null)
      refresh()
    },
    onError: (e: Error) => {
      setCancelling(null)
      setError(e.message)
    },
  })

  const setGuest = (id: number, patch: Partial<GuestRow>) => setGuests((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  return (
      <>
        <aside className="flex w-80 shrink-0 flex-col border-l border-line bg-white">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h3 className="text-sm font-semibold text-ink">Meetings</h3>
            <div className="flex items-center gap-0.5">
              <IconButton title="Schedule an interview with someone from outside" onClick={() => openForm(true)}>
                <UserPlusIcon className="size-4" />
              </IconButton>
              <IconButton title="Schedule a meeting" onClick={() => openForm(false)} active={showForm}>
                <PlusIcon className="size-4" />
              </IconButton>
              <IconButton title="Close" onClick={onClose}>
                <XMarkIcon className="size-4" />
              </IconButton>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {error && (
                <Notice tone="error" onDismiss={() => setError(null)}>
                  {error}
                </Notice>
            )}

            {showForm && (
                <form
                    className="space-y-2.5 rounded-xl bg-canvas p-3 ring-1 ring-line-soft"
                    onSubmit={(e) => {
                      e.preventDefault()
                      create.mutate()
                    }}
                >
                  <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title, e.g. Weekly check-in" aria-label="Title" className={field} />
                  <input value={agenda} onChange={(e) => setAgenda(e.target.value)} placeholder="Agenda (optional)" aria-label="Agenda" className={field} />

                  {/* Separate date and time: in a panel this narrow a single datetime-local box
                  clipped its time half, so the time couldn't be changed */}
                  <div className="flex gap-2">
                    <input type="date" value={whenDate} onChange={(e) => setWhenDate(e.target.value)} aria-label="Date" className={clsx(field, 'flex-1')} />
                    <input type="time" value={whenTime} onChange={(e) => setWhenTime(e.target.value)} aria-label="Time" className={clsx(field, 'w-[6.5rem] shrink-0')} />
                  </div>

                  <label className="flex items-center gap-2 text-sm text-ink-muted">
                    Lasts
                    <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={clsx(field, 'w-auto')}>
                      {[15, 30, 45, 60, 90].map((m) => (
                          <option key={m} value={m}>
                            {m} min
                          </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={withVideo} onChange={(e) => setWithVideo(e.target.checked)} className="size-4 rounded border-line accent-primary" />
                    Video, not just audio
                  </label>

                  {/* Off by default: for colleagues it only means somebody has to mind the door */}
                  <label className="flex items-start gap-2 text-sm text-ink">
                    <input type="checkbox" checked={waitingRoom} onChange={(e) => setWaitingRoom(e.target.checked)} className="mt-0.5 size-4 rounded border-line accent-primary" />
                    <span>
                  Waiting room
                  <span className="block text-xs text-ink-faint">A host lets people in one at a time. Guests always wait.</span>
                </span>
                  </label>

                  {/* The only way to arrange a meeting with someone outside ahead of time */}
                  <div className="rounded-lg bg-white p-2.5 ring-1 ring-line-soft">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink">Guests from outside</span>
                      <button type="button" onClick={() => setGuests((r) => [...r, newGuest()])} className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                        <PlusIcon className="size-3.5" />
                        Add
                      </button>
                    </div>

                    {guests.length === 0 ? (
                        <p className="mt-1 text-xs text-ink-faint">They get this one meeting, never the room. Each is emailed the time.</p>
                    ) : (
                        <div className="mt-2 space-y-2.5">
                          {guests.map((row, i) => (
                              <div key={row.id} className="space-y-1.5">
                                <div className="flex gap-1.5">
                                  <input
                                      type="email"
                                      value={row.email}
                                      onChange={(e) => setGuest(row.id, { email: e.target.value })}
                                      placeholder="Their email"
                                      aria-label={`Guest ${i + 1} email`}
                                      className={clsx(field, 'flex-1 text-xs')}
                                  />
                                  <button
                                      type="button"
                                      onClick={() => setGuests((rows) => rows.filter((r) => r.id !== row.id))}
                                      title="Remove"
                                      className="rounded p-1 text-ink-faint hover:bg-line-soft hover:text-ink"
                                  >
                                    <XMarkIcon className="size-3.5" />
                                  </button>
                                </div>
                                <input
                                    type="datetime-local"
                                    value={row.expectedAt}
                                    onChange={(e) => setGuest(row.id, { expectedAt: e.target.value })}
                                    aria-label={`Guest ${i + 1} slot`}
                                    className={clsx(field, 'text-xs')}
                                />
                                <input
                                    value={row.note}
                                    onChange={(e) => setGuest(row.id, { note: e.target.value })}
                                    maxLength={500}
                                    placeholder="Note for you, never shown to them"
                                    aria-label={`Guest ${i + 1} note`}
                                    className={clsx(field, 'text-xs')}
                                />
                              </div>
                          ))}
                        </div>
                    )}
                  </div>

                  {guestFailures.length > 0 && (
                      <Notice tone="attention">
                        <p className="font-medium">The meeting is booked, but these invitations didn’t go out:</p>
                        <ul className="mt-1 space-y-0.5 text-xs">
                          {guestFailures.map((f, i) => (
                              <li key={i}>
                                {f.email ?? 'a guest'}: {f.message}
                              </li>
                          ))}
                        </ul>
                      </Notice>
                  )}

                  <p className="text-xs text-ink-faint">Calls connect people directly, so up to {MAX_MESH_PARTICIPANTS} can take part.</p>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button plain onClick={() => setShowForm(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" className="btn-primary" disabled={create.isPending || !title.trim() || !whenDate || !whenTime}>
                      {create.isPending ? 'Booking…' : 'Book'}
                    </Button>
                  </div>
                </form>
            )}

            {isLoading && <LoadingRows rows={2} />}

            {!isLoading && sessions.length === 0 && !showForm && (
                <div className="py-6 text-center">
                  <CalendarDaysIcon className="mx-auto size-6 text-ink-faint" />
                  <p className="mt-2 text-sm text-ink-muted">Nothing booked.</p>
                  <p className="text-xs text-ink-faint">Anyone in this room can book a meeting.</p>
                </div>
            )}

            <ul className="space-y-2">
              {sessions.map((s) => {
                const live = s.status === 'live'
                return (
                    <li key={s.id} className={clsx('rounded-xl p-3 ring-1', live ? 'bg-success-soft ring-success/30' : 'ring-line-soft')}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{s.title}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-faint">
                            {live ? (
                                <>
                                  <SignalIcon className="size-3.5 text-success" />
                                  <span className="font-medium text-success">Live now</span>
                                  <span aria-hidden="true">·</span>
                                  <UsersIcon className="size-3.5" />
                                  {s.present_count}
                                  {s.waiting_count > 0 && <span className="rounded bg-accent-soft px-1.5 py-0.5 font-medium text-accent-text">{s.waiting_count} waiting</span>}
                                </>
                            ) : (
                                <>
                                  <ClockIcon className="size-3.5" />
                                  {whenLabel(s.scheduled_for)} · {s.duration_minutes} min
                                  {s.is_video && <VideoCameraIcon className="size-3.5" />}
                                  {s.waiting_room_enabled && <span>· waiting room</span>}
                                </>
                            )}
                          </p>
                          {s.agenda && <p className="mt-1 truncate text-xs text-ink-muted">{s.agenda}</p>}
                        </div>

                        {s.can_host && s.status === 'scheduled' && (
                            <div className="flex shrink-0 gap-0.5">
                              <IconButton
                                  title="Change the time"
                                  active={editing === s.id}
                                  onClick={() => {
                                    const at = new Date(s.scheduled_for)
                                    setEditDate(dateValue(at))
                                    setEditTime(timeValue(at))
                                    setEditing(editing === s.id ? null : s.id)
                                  }}
                              >
                                <ClockIcon className="size-3.5" />
                              </IconButton>
                              <IconButton title="Cancel this meeting" danger onClick={() => setCancelling(s)}>
                                <TrashIcon className="size-3.5" />
                              </IconButton>
                            </div>
                        )}
                      </div>

                      {editing === s.id && (
                          <div className="mt-2 space-y-2 rounded-lg bg-canvas p-2.5">
                            <p className="text-xs text-ink-faint">Everyone expected is told, guests by email.</p>
                            <div className="flex gap-2">
                              <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} aria-label="New date" className={clsx(field, 'flex-1 text-xs')} />
                              <input type="time" value={editTime} onChange={(e) => setEditTime(e.target.value)} aria-label="New time" className={clsx(field, 'w-[6rem] shrink-0 text-xs')} />
                            </div>
                            <div className="flex gap-2">
                              <Button className="btn-primary" onClick={() => reschedule.mutate(s.id)} disabled={reschedule.isPending || !editDate || !editTime}>
                                {reschedule.isPending ? 'Moving…' : 'Move it'}
                              </Button>
                              <Button plain onClick={() => setEditing(null)}>
                                Cancel
                              </Button>
                            </div>
                          </div>
                      )}

                      {/* Only a host can start a meeting; everyone else joins one that's running */}
                      <Button
                          className={clsx('mt-2.5 w-full justify-center', live ? 'btn-accent' : 'btn-primary')}
                          onClick={() => setInCall(s)}
                          disabled={!live && !s.can_host}
                      >
                        {live ? 'Join now' : s.can_host ? 'Start meeting' : 'Waiting for a host'}
                      </Button>
                    </li>
                )
              })}
            </ul>

            <p className="rounded-lg bg-canvas px-3 py-2 text-xs text-ink-faint">
              Everyone in this room can join its meetings. To bring in a colleague, add them under Members. To bring in someone from outside, add
              them as a guest when booking, or invite them from the waiting room during the call. Guests get that one meeting, not the room.
            </p>
          </div>
        </aside>

        <Alert open={!!cancelling} onClose={() => setCancelling(null)}>
          <AlertTitle>Cancel “{cancelling?.title}”?</AlertTitle>
          <AlertDescription>Everyone expected is told, including any guests.</AlertDescription>
          <AlertActions>
            <Button plain onClick={() => setCancelling(null)}>
              Keep it
            </Button>
            <Button className="btn-danger" onClick={() => cancelling && drop.mutate(cancelling.id)} disabled={drop.isPending}>
              {drop.isPending ? 'Cancelling…' : 'Cancel meeting'}
            </Button>
          </AlertActions>
        </Alert>

        {inCall && (
            <SessionRoom
                // Keyed by meeting so a second call starts clean, without the last one's connections
                key={inCall.id}
                session={inCall}
                currentUserId={currentUserId}
                userType={userType}
                onClose={() => setInCall(null)}
            />
        )}
      </>
  )
}

function IconButton({
                      title,
                      onClick,
                      active,
                      danger,
                      children,
                    }: {
  title: string
  onClick: () => void
  active?: boolean
  danger?: boolean
  children: React.ReactNode
}) {
  return (
      <button
          type="button"
          title={title}
          aria-label={title}
          onClick={onClick}
          className={clsx(
              'rounded-md p-1 transition-colors',
              active ? 'bg-primary-soft text-primary' : 'text-ink-faint',
              danger ? 'hover:bg-danger-soft hover:text-danger' : 'hover:bg-primary-soft hover:text-primary',
          )}
      >
        {children}
      </button>
  )
}


