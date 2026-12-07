/**
 * One internal room: the conversation, a composer, and the Members and Meetings panels.
 *
 * No 'use client': only the Team chat page imports it.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { format, isSameDay } from 'date-fns'
import { CalendarDaysIcon, LockOpenIcon, PaperAirplaneIcon, UsersIcon, VideoCameraIcon } from '@heroicons/react/16/solid'
import { listOrgMembers, listOrgMessages, markOrgRoomRead, OrgRoom, roomTypeLabel, sendOrgMessage } from '@/lib/org-chat-api'
import { AccountTypeWire } from '@/lib/chat-websocket'
import { ChatSession, listSessions, SESSION_LIST_QUERY, startInstantSession } from '@/lib/sessions-api'
import { Notice } from '../../components/kastaem-kit'
import { Button } from '../../components/button'
import MembersPanel from './MembersPanel'
import SessionsPanel from './SessionsPanel'
import SessionRoom from './SessionRoom'

interface Props {
  room: OrgRoom
  currentUserId: string
  /** Organisation administrators may manage any of its rooms. */
  isOrgAdmin: boolean
  /** Lower-case account type, as the chat socket wants it. */
  userType: AccountTypeWire
}

/** One side panel at a time: they share the same space. */
type Panel = 'none' | 'members' | 'sessions'

export default function RoomView({ room, currentUserId, isOrgAdmin, userType }: Props) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel>('none')
  const [inCall, setInCall] = useState<ChatSession | null>(null)
  const [startingCall, setStartingCall] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ['orgMessages', room.id],
    queryFn: () => listOrgMessages(room.id),
    refetchInterval: 10_000,
  })

  // Fetched here, not only in the panel: it turns sender ids into names
  const { data: members = [] } = useQuery({ queryKey: ['orgMembers', room.id], queryFn: () => listOrgMembers(room.id) })

  // Fetched here too, so a meeting running in this room shows without opening anything.
  // Same key and options as the panel's, so the two never disagree about freshness.
  const { data: roomSessions = [] } = useQuery({
    queryKey: ['sessions', room.id],
    queryFn: () => listSessions(room.id),
    ...SESSION_LIST_QUERY,
  })
  const liveSession = roomSessions.find((s) => s.status === 'live') ?? null

  const nameFor = useMemo(() => {
    const byId = new Map(members.map((m) => [m.user_id, m.name || m.username || m.user_id.slice(0, 8)]))
    return (senderId: string) => byId.get(senderId) ?? 'Former member'
  }, [members])

  // The server's own rule: an organisation administrator, or somebody given room rights
  const canManage = isOrgAdmin || members.some((m) => m.user_id === currentUserId && m.is_admin)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, room.id])

  // Mark other people's messages read while the room is open. Keyed on the newest one so
  // an ordinary re-render doesn't post the same ids again.
  const fromOthers = messages.filter((m) => m.sender_id !== currentUserId).map((m) => m.id)
  const newestFromOthers = fromOthers[fromOthers.length - 1]
  useEffect(() => {
    if (!newestFromOthers) return
    markOrgRoomRead(room.id, fromOthers)
        .then(() => qc.invalidateQueries({ queryKey: ['orgRooms'] }))
        // Not worth interrupting for: the unread badge just stays up
        .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, newestFromOthers])

  const send = useMutation({
    mutationFn: (content: string) => sendOrgMessage(room.id, content),
    onSuccess: () => {
      setDraft('')
      setError(null)
      qc.invalidateQueries({ queryKey: ['orgMessages', room.id] })
      qc.invalidateQueries({ queryKey: ['orgRooms'] })
    },
    onError: (e: Error) => setError(e.message),
  })

  const submit = () => {
    const body = draft.trim()
    if (body) send.mutate(body)
  }

  const meetNow = async () => {
    setStartingCall(true)
    setError(null)
    try {
      // Named after the room, so it is recognisable in the meetings list later
      setInCall(await startInstantSession(room.id, `${room.name} call`))
      qc.invalidateQueries({ queryKey: ['sessions', room.id] })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setStartingCall(false)
    }
  }

  const togglePanel = (p: Panel) => setPanel((cur) => (cur === p ? 'none' : p))

  return (
      <div className="flex h-full min-w-0 flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-3">
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-semibold text-ink">{room.name}</h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
                <span>{room.department ? `${roomTypeLabel(room.room_type)} · ${room.department}` : roomTypeLabel(room.room_type)}</span>
                <span aria-hidden="true">·</span>
                {/* Said plainly: the organisation (and the server) can read internal rooms */}
                <span className="inline-flex items-center gap-1">
                <LockOpenIcon className="size-3.5" />
                Not end-to-end encrypted
              </span>
              </p>
              {room.description && <p className="mt-1 truncate text-sm text-ink-muted">{room.description}</p>}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {liveSession ? (
                  <Button className="btn-accent" onClick={() => setInCall(liveSession)}>
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-white" />
                </span>
                    Join call · {liveSession.present_count}
                  </Button>
              ) : (
                  <Button className="btn-primary" onClick={meetNow} disabled={startingCall}>
                    <VideoCameraIcon className="size-4" />
                    {startingCall ? 'Starting…' : 'Meet now'}
                  </Button>
              )}
              <PanelButton active={panel === 'sessions'} onClick={() => togglePanel('sessions')}>
                <CalendarDaysIcon className="size-4" />
                Meetings
              </PanelButton>
              <PanelButton active={panel === 'members'} onClick={() => togglePanel('members')}>
                <UsersIcon className="size-4" />
                Members
                {members.length > 0 && <span className="text-xs text-ink-faint tabular-nums">{members.length}</span>}
              </PanelButton>
            </div>
          </div>

          {/* Conversation */}
          <div className="flex-1 space-y-1 overflow-y-auto px-5 py-4">
            {isLoading && <p className="text-sm text-ink-faint">Loading the conversation…</p>}
            {!isLoading && messages.length === 0 && (
                <p className="py-10 text-center text-sm text-ink-faint">Nothing here yet. What’s written in this room stays with the organisation.</p>
            )}

            {messages.map((m, i) => {
              const mine = m.sender_id === currentUserId
              const prev = messages[i - 1]
              const newDay = !prev || !isSameDay(new Date(prev.sent_at), new Date(m.sent_at))
              // The name once per run of messages from the same person
              const sameRun = prev && prev.sender_id === m.sender_id && !newDay

              return (
                  <div key={m.id}>
                    {newDay && (
                        <p className="flex items-center gap-3 py-3 text-xs text-ink-faint before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
                          {format(new Date(m.sent_at), 'EEEE d MMMM')}
                        </p>
                    )}
                    <div className={clsx('flex', mine ? 'justify-end' : 'justify-start')}>
                      <div className={clsx('max-w-[70%]', sameRun ? 'mt-0.5' : 'mt-2')}>
                        {!mine && !sameRun && <p className="mb-0.5 px-1 text-xs font-medium text-ink-muted">{m.sender_name || nameFor(m.sender_id)}</p>}
                        <div className={clsx('rounded-2xl px-3.5 py-2', mine ? 'rounded-br-md bg-primary text-white' : 'rounded-bl-md bg-line-soft text-ink')}>
                          <p className="text-sm whitespace-pre-wrap">{m.content ?? ''}</p>
                          <p className={clsx('mt-1 text-[11px]', mine ? 'text-navy-200' : 'text-ink-faint')}>{format(new Date(m.sent_at), 'h:mm a')}</p>
                        </div>
                      </div>
                    </div>
                  </div>
              )
            })}
            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <div className="border-t border-line p-3">
            {error && (
                <Notice tone="error" className="mb-2" onDismiss={() => setError(null)}>
                  {error}
                </Notice>
            )}
            <div className="flex items-end gap-2">
            <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  // Enter sends; Shift+Enter starts a new line
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    submit()
                  }
                }}
                rows={2}
                placeholder={`Message ${room.name}…`}
                aria-label="Message"
                className="flex-1 resize-none rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
              <Button className="btn-primary" onClick={submit} disabled={send.isPending || !draft.trim()} aria-label="Send">
                <PaperAirplaneIcon className="size-4" />
                Send
              </Button>
            </div>
          </div>
        </div>

        {panel === 'members' && (
            <MembersPanel roomId={room.id} createdBy={room.created_by} currentUserId={currentUserId} canManage={canManage} onClose={() => setPanel('none')} />
        )}
        {panel === 'sessions' && (
            <SessionsPanel roomId={room.id} currentUserId={currentUserId} userType={userType} onClose={() => setPanel('none')} />
        )}

        {inCall && (
            <SessionRoom
                key={inCall.id}
                session={inCall}
                currentUserId={currentUserId}
                userType={userType}
                onClose={() => {
                  setInCall(null)
                  qc.invalidateQueries({ queryKey: ['sessions', room.id] })
                }}
            />
        )}
      </div>
  )
}

function PanelButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
      <button
          type="button"
          onClick={onClick}
          aria-pressed={active}
          className={clsx(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium ring-1 transition-colors',
              active ? 'bg-primary-soft text-primary ring-primary/30' : 'text-ink-muted ring-line hover:bg-canvas hover:text-ink',
          )}
      >
        {children}
      </button>
  )
}

