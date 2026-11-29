'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isSameDay } from 'date-fns';
import { CalendarClock, Send, ShieldOff, Users, Video } from 'lucide-react';
import {
  listOrgMembers,
  listOrgMessages,
  markOrgRoomRead,
  OrgRoom,
  roomTypeLabel,
  sendOrgMessage,
} from '@/lib/org-chat-api';
import MembersPanel from './MembersPanel';
import SessionsPanel from './SessionsPanel';
import SessionRoom from './SessionRoom';
import { AccountTypeWire } from '@/lib/chat-websocket';
import {
  ChatSession,
  listSessions,
  SESSION_LIST_QUERY,
  startInstantSession,
} from '@/lib/sessions-api';

interface Props {
  room: OrgRoom;
  currentUserId: string;
  /** Administrators of the organisation may manage any of its rooms. */
  isOrgAdmin: boolean;
  /** Lowercased account type, as the chat socket's Connect frame wants it. */
  userType: AccountTypeWire;
}

/** Only one side panel is open at a time; they compete for the same space. */
type Panel = 'none' | 'members' | 'sessions';

export default function RoomView({ room, currentUserId, isOrgAdmin, userType }: Props) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>('none');
  const [inCall, setInCall] = useState<ChatSession | null>(null);
  const [startingCall, setStartingCall] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ['orgMessages', room.id],
    queryFn: () => listOrgMessages(room.id),
    refetchInterval: 10_000,
  });

  // Fetched here rather than only in the panel, because the transcript needs it: the
  // message rows carry a sender id, and this is what turns that into a name.
  const { data: members = [] } = useQuery({
    queryKey: ['orgMembers', room.id],
    queryFn: () => listOrgMembers(room.id),
  });

  // Polled here, not only in the panel: a meeting running in this room has to be
  // visible without opening anything, or people miss it.
  // Same key and same options as the panel's query, deliberately: two queries sharing a
  // key must not disagree about freshness, or which of them mounted last decides how
  // current the banner is.
  const { data: roomSessions = [] } = useQuery({
    queryKey: ['sessions', room.id],
    queryFn: () => listSessions(room.id),
    ...SESSION_LIST_QUERY,
  });
  const liveSession = roomSessions.find((s) => s.status === 'live') ?? null;

  const nameFor = useMemo(() => {
    const byId = new Map(
      members.map((m) => [m.user_id, m.name || m.username || m.user_id.slice(0, 8)])
    );
    return (senderId: string) => byId.get(senderId) ?? 'Former member';
  }, [members]);

  // A member may manage the room if they are an org administrator, or if they were given
  // room-level rights. Mirrors the server's check so the controls match what it allows.
  const canManage = useMemo(() => {
    if (isOrgAdmin) return true;
    return members.some((m) => m.user_id === currentUserId && m.is_admin);
  }, [isOrgAdmin, members, currentUserId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, room.id]);

  // Report other people's messages as read while the room is open.
  //
  // Keyed on the newest such message rather than the array, so ordinary re-renders do not
  // re-post the same ids.
  const unreadIds = messages.filter((m) => m.sender_id !== currentUserId).map((m) => m.id);
  const newestFromOthers = unreadIds[unreadIds.length - 1];

  useEffect(() => {
    if (!newestFromOthers) return;
    markOrgRoomRead(room.id, unreadIds)
      .then(() => qc.invalidateQueries({ queryKey: ['orgRooms'] }))
      // Non-fatal: the badge stays up, which is wrong but not worth interrupting for.
      .catch((e) => console.warn('Could not mark room read:', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, newestFromOthers]);

  const send = useMutation({
    mutationFn: (content: string) => sendOrgMessage(room.id, content),
    onSuccess: () => {
      setDraft('');
      setError(null);
      qc.invalidateQueries({ queryKey: ['orgMessages', room.id] });
      qc.invalidateQueries({ queryKey: ['orgRooms'] });
    },
    onError: (e: Error) => setError(e.message),
  });

  const submit = () => {
    const body = draft.trim();
    if (body) send.mutate(body);
  };

  return (
    <div className="flex h-full flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-zinc-900 dark:text-white">
              {room.name}
            </h2>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500">
              <span>
                {room.department
                  ? `${roomTypeLabel(room.room_type)} · ${room.department}`
                  : roomTypeLabel(room.room_type)}
              </span>
              <span>·</span>
              {/* Said plainly rather than implied by a missing padlock. An internal room
                  is the organisation's record and the server can read it; people writing
                  in one should know that. */}
              <span className="flex items-center gap-1">
                <ShieldOff className="h-3.5 w-3.5" />
                Internal — not end-to-end encrypted
              </span>
            </div>
            {room.description && (
              <p className="mt-1 truncate text-sm text-zinc-500">{room.description}</p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* The "New Meeting" case. Zoom's most-used action is starting one now, and
                without this the only way into a call was to schedule it first. */}
            {liveSession ? (
              <button
                onClick={() => setInCall(liveSession)}
                className="flex items-center gap-1.5 rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700"
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                </span>
                Join call · {liveSession.present_count}
              </button>
            ) : (
              <button
                onClick={async () => {
                  setStartingCall(true);
                  try {
                    // Named after the room so the entry in the session list is
                    // recognisable later, rather than an untitled one.
                    const session = await startInstantSession(room.id, `${room.name} call`);
                    setInCall(session);
                    qc.invalidateQueries({ queryKey: ['sessions', room.id] });
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setStartingCall(false);
                  }
                }}
                disabled={startingCall}
                className="flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
              >
                <Video className="h-4 w-4" />
                {startingCall ? 'Starting…' : 'Meet now'}
              </button>
            )}

            <button
              onClick={() => setPanel((p) => (p === 'sessions' ? 'none' : 'sessions'))}
              className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium ${
                panel === 'sessions'
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                  : 'border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200'
              }`}
            >
              <CalendarClock className="h-4 w-4" />
              Sessions
            </button>
            <button
              onClick={() => setPanel((p) => (p === 'members' ? 'none' : 'members'))}
              className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium ${
                panel === 'members'
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                  : 'border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200'
              }`}
            >
              <Users className="h-4 w-4" />
              {members.length > 0 ? members.length : ''} Members
            </button>
          </div>
        </div>

        {/* Transcript */}
        <div className="flex-1 space-y-1 overflow-y-auto px-5 py-4">
          {isLoading && <p className="text-sm text-zinc-500">Loading conversation…</p>}

          {!isLoading && messages.length === 0 && (
            <p className="text-sm text-zinc-500">
              Nothing here yet. Anything written in this room stays with the organisation.
            </p>
          )}

          {messages.map((m, i) => {
            const mine = m.sender_id === currentUserId;
            const prev = messages[i - 1];
            const newDay = !prev || !isSameDay(new Date(prev.sent_at), new Date(m.sent_at));
            // Consecutive messages from the same person are grouped: the name is shown
            // once rather than above every bubble.
            const sameAuthorRun = prev && prev.sender_id === m.sender_id && !newDay;

            return (
              <div key={m.id}>
                {newDay && (
                  <p className="py-3 text-center text-xs text-zinc-400">
                    {format(new Date(m.sent_at), 'EEEE d MMMM')}
                  </p>
                )}
                <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[70%] ${sameAuthorRun ? 'mt-0.5' : 'mt-2'}`}>
                    {/* Who wrote it. Essential in a multi-party room and the reason the
                        member roster is fetched here. */}
                    {!mine && !sameAuthorRun && (
                      <p className="mb-0.5 px-1 text-xs font-medium text-zinc-500">
                        {m.sender_name || nameFor(m.sender_id)}
                      </p>
                    )}
                    <div
                      className={`rounded-lg px-3 py-2 ${
                        mine
                          ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                          : 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white'
                      }`}
                    >
                      <p className="whitespace-pre-wrap text-sm">{m.content ?? ''}</p>
                      <p className={`mt-1 text-[11px] ${mine ? 'opacity-60' : 'text-zinc-500'}`}>
                        {format(new Date(m.sent_at), 'h:mm a')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
          {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={2}
              placeholder={`Message ${room.name}…`}
              className="flex-1 resize-none rounded-md border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
            <button
              onClick={submit}
              disabled={send.isPending || !draft.trim()}
              className="flex items-center gap-1.5 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </div>
        </div>
      </div>

      {panel === 'members' && (
        <MembersPanel
          roomId={room.id}
          createdBy={room.created_by}
          currentUserId={currentUserId}
          canManage={canManage}
          onClose={() => setPanel('none')}
        />
      )}

      {panel === 'sessions' && (
        <SessionsPanel
          roomId={room.id}
          roomName={room.name}
          currentUserId={currentUserId}
          userType={userType}
          onClose={() => setPanel('none')}
        />
      )}

      {inCall && (
        <SessionRoom
          key={inCall.id}
          session={inCall}
          currentUserId={currentUserId}
          userType={userType}
          onClose={() => {
            setInCall(null);
            qc.invalidateQueries({ queryKey: ['sessions', room.id] });
          }}
        />
      )}
    </div>
  );
}
