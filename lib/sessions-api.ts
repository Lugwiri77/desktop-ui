/**
 * Scheduled audio/video sessions (REST + WebRTC signalling)
 *
 * Backend: backend/src/spreang_chat/sessions.rs, documented in
 * backend/SPREANG_CHAT_DOCUMENTATION.md §17.
 *
 * A session is a meeting held inside a chat room, and the room's membership is normally
 * the guest list: if you can open the room, you can join its sessions.
 *
 * The exception is a *guest* (§17.8) — someone invited to one session without being given
 * the room. That is what `inviteGuest` is for, and it is the case the waiting room exists
 * to serve: HR running ten interview candidates through a panel in a day.
 *
 * Media is peer-to-peer in a full mesh: the server relays SDP offers, answers and ICE
 * candidates and never touches audio or video. That is why `sendSignal` takes a `to` —
 * in a mesh there is no "other side" — and why `MAX_MESH_PARTICIPANTS` is small.
 */

import { get, post, patch, put, del } from './api';

const BASE = '/api/spreang-chat';

/**
 * Must match the server's own limit, which refuses to schedule a session in a larger
 * room. Stated here so the UI can explain the ceiling before a request fails.
 */
export const MAX_MESH_PARTICIPANTS = 8;

// ============================================================================
// TYPES
// ============================================================================

export type SessionStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';

export interface ChatSession {
  id: string;
  room_id: string;
  room_name: string | null;
  title: string;
  agenda: string | null;
  scheduled_for: string;
  duration_minutes: number;
  is_video: boolean;
  status: SessionStatus;
  created_by: string;
  started_at: string | null;
  ended_at: string | null;
  /** How many people are in the call right now. */
  present_count: number;
  /**
   * How many are waiting to be let in.
   *
   * Sent to everyone, not just hosts: the count is not sensitive and it is the badge that
   * prompts a host to look. The names behind it are hosts-only.
   */
  waiting_count: number;
  waiting_room_enabled: boolean;
  /** Whether the signed-in user may start, end or cancel it. */
  can_host: boolean;
}

export interface SessionPeer {
  user_id: string;
  user_type: string;
  name: string | null;
  is_host: boolean;
  is_muted: boolean;
  is_video_off: boolean;
  /**
   * Whether this person is presenting their screen (§17.9).
   *
   * On the peer list and not only broadcast, so joining a call where a document is
   * already up renders that tile correctly on arrival instead of showing a cropped
   * screen until the next state change.
   */
  is_screen_sharing: boolean;
  joined_at: string;
}

export interface TurnCredentials {
  username: string;
  password: string;
  uris: string[];
  ttl: number;
}

export interface JoinedSession {
  session: ChatSession;
  turn: TurnCredentials;
  /**
   * Everyone already in the call when you arrived.
   *
   * You offer to each of these and they answer. Offering in one direction only — newcomer
   * to incumbent — is what stops both ends offering at once and glaring.
   */
  peers: SessionPeer[];
}

/** The server accepted the join but a host has to let you in first. */
export interface KnockingSession {
  status: 'knocking';
  session: ChatSession;
  /** 1-based place in the queue, by appointment time then arrival. */
  position: number;
}

/**
 * Either you are in, or you are waiting.
 *
 * A union rather than one shape with optional fields, because the two outcomes need
 * completely different handling: one hands over TURN credentials and peers to connect to,
 * the other hands over a place in a queue and nothing to connect to at all.
 */
export type JoinResult =
  | ({ status: 'joined' } & JoinedSession)
  | KnockingSession;

export interface WaitingParticipant {
  user_id: string;
  user_type: string;
  name: string | null;
  knocked_at: string;
  /** Their appointment, when they are a guest with one. The queue sorts by this first. */
  expected_at: string | null;
  note: string | null;
  /** True when they are not a member of the session's room. */
  is_guest: boolean;
}

export type GuestState = 'invited' | 'knocking' | 'admitted' | 'denied' | 'left';

export interface SessionGuest {
  user_id: string;
  user_type: string;
  name: string | null;
  expected_at: string | null;
  note: string | null;
  invited_by: string;
  state: GuestState;
}

export interface InviteGuestInput {
  /** What a host actually has: the candidate's email off their CV. */
  email?: string;
  user_id?: string;
  /** Their slot. The queue sorts by this, so an interview day runs to its schedule. */
  expected_at?: string;
  /** The host's own note — "Backend role, second round". Never shown to the guest. */
  note?: string;
}

export interface SessionMessage {
  id: string;
  session_id: string;
  sender_id: string;
  sender_type: string;
  sender_name: string | null;
  body: string;
  created_at: string;
}

// ============================================================================
// REST
// ============================================================================

/**
 * React Query options every session list must use.
 *
 * ---------------------------------------------------------------------------
 * Why this is not left to the app's defaults
 * ---------------------------------------------------------------------------
 *
 * The shared `QueryClient` sets `refetchOnMount: false` with a five-minute `staleTime`,
 * and persists its cache to localStorage. Sensible for most data and wrong for a meeting
 * time, which produced this bug: a host moved an interview from 20:00 to 19:30, the
 * room's Sessions panel showed 19:30, and the Meetings page kept saying 20:00.
 *
 * Both queries are keyed under `['sessions']` and the reschedule does invalidate that, but
 * the Meetings page was unmounted at the time — so the query was *marked* stale and then,
 * because `refetchOnMount` is false, never refetched when the page came back. It only
 * corrected on the next 30-second poll, which is why it took "several refreshes". A reload
 * was worse: the persisted cache came back with a fresh `dataUpdatedAt`, so the old time
 * was not even considered stale.
 *
 * `refetchOnMount: 'always'` is the fix — opening a list of appointments asks the server
 * what they are. `staleTime: 0` keeps a window-focus refetch from being skipped for the
 * same reason.
 *
 * Mounting is the only safety net available outside a call: the chat socket, which carries
 * `session_updated`, is connected only while in one, so a client sitting on the Meetings
 * page has nothing pushed to it.
 */
export const SESSION_LIST_QUERY = {
  refetchOnMount: 'always',
  staleTime: 0,
  // A session going live is pushed over the socket to anyone in the call, but this catches
  // one started, moved, or cancelled while the list was just sitting open.
  refetchInterval: 30_000,
} as const;

export async function listSessions(
  roomId?: string,
  includePast = false
): Promise<ChatSession[]> {
  const params = new URLSearchParams();
  if (roomId) params.set('room_id', roomId);
  if (includePast) params.set('include_past', 'true');
  const qs = params.toString();
  const res = await get<{ sessions: ChatSession[] }>(
    `${BASE}/sessions${qs ? `?${qs}` : ''}`
  );
  return res.sessions ?? [];
}

export interface ScheduleSessionInput {
  room_id: string;
  title: string;
  agenda?: string;
  /** ISO 8601. Sent as UTC; the server stores it with its offset. */
  scheduled_for: string;
  duration_minutes?: number;
  is_video?: boolean;
  /**
   * Make room *members* knock. Off by default — a stand-up with a waiting room means
   * somebody sits at the door for a meeting where everyone is already a colleague.
   *
   * Invited guests always knock regardless of this.
   */
  waiting_room_enabled?: boolean;
  /**
   * Outsiders to invite along with the meeting.
   *
   * Sent here rather than as follow-up calls because the invitation email carries the
   * meeting *time* — so the guest list has to be known once the time is. An interview is
   * also defined by who is coming and when, so creating one without its candidates is
   * creating half a thing.
   */
  guests?: InviteGuestInput[];
}

/** A scheduled session, plus what happened to the guests asked for alongside it. */
export interface ScheduledSession extends ChatSession {
  guests: SessionGuest[];
  /**
   * Invitations that did not land, with the reason — an address with no account being
   * the common one. The meeting exists regardless; these are worth showing so a host
   * does not believe somebody was invited who was not.
   */
  guest_failures: { email: string | null; message: string }[];
}

export async function scheduleSession(
  input: ScheduleSessionInput
): Promise<ScheduledSession> {
  return post<ScheduledSession>(`${BASE}/sessions`, input);
}

export async function updateSession(
  sessionId: string,
  changes: {
    title?: string;
    agenda?: string;
    scheduled_for?: string;
    duration_minutes?: number;
    waiting_room_enabled?: boolean;
  }
): Promise<ChatSession> {
  return patch<ChatSession>(`${BASE}/sessions/${sessionId}`, changes);
}

/**
 * Enters the call, and starts it if nobody had.
 *
 * There is no separate "start": waiting for a host would mean a stand-up cannot begin
 * until its organiser arrives.
 */
export async function joinSession(sessionId: string): Promise<JoinResult> {
  const res = await post<JoinedSession | KnockingSession>(
    `${BASE}/sessions/${sessionId}/join`,
    {}
  );

  // Branched on the body, not the status code.
  //
  // The server answers 202 for a knock and 200 for a join, but the Tauri bridge only
  // reports whether a request succeeded — `authenticated_request` returns the body and
  // discards `response.status()` — so the status is not available here. The two bodies are
  // unambiguous, which makes this sound rather than merely convenient: a knock carries a
  // `status` discriminator and no `turn`, and there is nothing to connect to without TURN
  // credentials anyway.
  if ((res as KnockingSession).status === 'knocking') {
    return res as KnockingSession;
  }
  return { status: 'joined', ...(res as JoinedSession) };
}

/** Leaves without ending it for anyone else. The last person out ends it. */
export async function leaveSession(sessionId: string): Promise<ChatSession> {
  return post<ChatSession>(`${BASE}/sessions/${sessionId}/leave`, {});
}

/** Hosts only: closes the call for everyone. */
export async function endSession(sessionId: string): Promise<ChatSession> {
  return post<ChatSession>(`${BASE}/sessions/${sessionId}/end`, {});
}

/** Hosts only, and only before it has started. */
export async function cancelSession(sessionId: string): Promise<ChatSession> {
  return post<ChatSession>(`${BASE}/sessions/${sessionId}/cancel`, {});
}

/**
 * Starts a meeting right now — the "New Meeting" case.
 *
 * There is no dedicated endpoint because none is needed: a session scheduled for this
 * instant becomes `live` the moment its first participant joins, which the caller does
 * immediately. Keeping one code path means an ad-hoc meeting and a scheduled one are the
 * same object afterwards, so it appears in the room's session list, can be joined late,
 * and ends the same way.
 *
 * `scheduled_for` is now rather than a moment in the past: a past time is legal but reads
 * oddly in a list of upcoming sessions.
 */
export async function startInstantSession(
  roomId: string,
  title: string,
  isVideo = true
): Promise<ChatSession> {
  return scheduleSession({
    room_id: roomId,
    title,
    scheduled_for: new Date().toISOString(),
    duration_minutes: 30,
    is_video: isVideo,
  });
}

export async function listSessionPeers(sessionId: string): Promise<SessionPeer[]> {
  const res = await get<{ participants: SessionPeer[] }>(
    `${BASE}/sessions/${sessionId}/participants`
  );
  return res.participants ?? [];
}

/**
 * Relays one WebRTC message to one peer.
 *
 * Fire-and-forget by design: the server acknowledges the relay, not the delivery. ICE
 * candidates in particular are sent in a stream and an individual loss is normal.
 */
export async function sendSignal(
  sessionId: string,
  to: string,
  signalType: 'offer' | 'answer' | 'ice-candidate',
  data: unknown
): Promise<void> {
  await post(`${BASE}/sessions/${sessionId}/signal`, {
    to,
    signal_type: signalType,
    data,
  });
}

/**
 * Announces your own mute or camera state.
 *
 * Advisory: the server cannot verify a microphone is really muted, so this only drives
 * the other participants' tiles. Muting the local track is what actually stops the audio.
 */
export async function setMediaState(
  sessionId: string,
  state: { is_muted?: boolean; is_video_off?: boolean }
): Promise<SessionPeer[]> {
  const res = await patch<{ participants: SessionPeer[] }>(
    `${BASE}/sessions/${sessionId}/media`,
    state
  );
  return res.participants ?? [];
}

// ============================================================================
// THE WAITING ROOM (§17.8)
// ============================================================================

/**
 * Hosts only: who is at the door, in the order to deal with them.
 *
 * Sorted by appointment time and then arrival, which is what makes a day of interviews
 * workable — the 11:00 candidate comes before the 11:30 one even if the 11:30 one turned
 * up early.
 */
export async function listWaitingRoom(sessionId: string): Promise<WaitingParticipant[]> {
  const res = await get<{ waiting: WaitingParticipant[] }>(
    `${BASE}/sessions/${sessionId}/waiting-room`
  );
  return res.waiting ?? [];
}

/**
 * Hosts only: let one person in.
 *
 * This only opens the door. They then join themselves, which is what gets them TURN
 * credentials and a peer list — so somebody admitted while their laptop is asleep simply
 * joins when they come back.
 *
 * Returns the queue that is left.
 */
export async function admitParticipant(
  sessionId: string,
  userId: string
): Promise<WaitingParticipant[]> {
  const res = await post<{ waiting: WaitingParticipant[] }>(
    `${BASE}/sessions/${sessionId}/waiting-room/${userId}/admit`,
    {}
  );
  return res.waiting ?? [];
}

/**
 * Hosts only: turn one person away.
 *
 * Recorded rather than merely ignored, so the same person knocking again is refused at
 * once instead of reappearing in the queue every few seconds.
 */
export async function denyParticipant(
  sessionId: string,
  userId: string
): Promise<WaitingParticipant[]> {
  const res = await post<{ waiting: WaitingParticipant[] }>(
    `${BASE}/sessions/${sessionId}/waiting-room/${userId}/deny`,
    {}
  );
  return res.waiting ?? [];
}

// ============================================================================
// GUESTS (§17.8)
// ============================================================================

/**
 * Hosts only: admit an outsider to this one session.
 *
 * The invitation grants the session and nothing about the room, which is the point — an
 * interview candidate must not be able to see the department's chat, before, during or
 * after. A room member cannot be invited this way (409): two routes in would mean two
 * contradictory waiting-room rules for the same person.
 */
export async function inviteGuest(
  sessionId: string,
  input: InviteGuestInput
): Promise<SessionGuest[]> {
  const res = await post<{ guests: SessionGuest[] }>(
    `${BASE}/sessions/${sessionId}/guests`,
    input
  );
  return res.guests ?? [];
}

export async function listGuests(sessionId: string): Promise<SessionGuest[]> {
  const res = await get<{ guests: SessionGuest[] }>(`${BASE}/sessions/${sessionId}/guests`);
  return res.guests ?? [];
}

/** Withdraws an invitation. Does not remove someone from a call they are already in. */
export async function uninviteGuest(
  sessionId: string,
  userId: string
): Promise<SessionGuest[]> {
  const res = await del<{ guests: SessionGuest[] }>(
    `${BASE}/sessions/${sessionId}/guests/${userId}`
  );
  return res.guests ?? [];
}

// ============================================================================
// SIDE CHAT AND REACTIONS (§17.8)
// ============================================================================

/**
 * The session's side chat.
 *
 * Its own history, not the room's. A guest can post here, and putting their words in the
 * department's room would give them a foothold in a room they cannot see — and a meeting
 * aside ("can you share that link?") is not department history either.
 *
 * Readable before joining, so opening a meeting shows what has already been said.
 */
export async function listSessionMessages(sessionId: string): Promise<SessionMessage[]> {
  const res = await get<{ messages: SessionMessage[] }>(
    `${BASE}/sessions/${sessionId}/messages`
  );
  return res.messages ?? [];
}

/** Posting needs you to actually be in the call, unlike reading. */
export async function postSessionMessage(
  sessionId: string,
  body: string
): Promise<SessionMessage> {
  return post<SessionMessage>(`${BASE}/sessions/${sessionId}/messages`, { body });
}

/**
 * Sends a reaction. Relayed and forgotten — there is no history to fetch.
 *
 * A reaction that can be fetched later is a message, and the side chat is where messages
 * go. So one sent while your connection is down is simply missed, which is the right
 * behaviour for applause.
 */
export async function sendReaction(sessionId: string, reaction: string): Promise<void> {
  await post(`${BASE}/sessions/${sessionId}/reactions`, { reaction });
}

/**
 * Starts or stops presenting (§17.9).
 *
 * Its own endpoint rather than a field on `setMediaState`, because this one can be
 * refused: one presenter at a time. Mute and camera are advisory and always succeed, and
 * folding this in would mean a mute toggle could suddenly 409.
 *
 * The media never reaches the server — presenting swaps the outgoing video track on each
 * peer connection. This call is what arbitrates who holds the floor, and what tells
 * everyone else to letterbox that tile instead of filling it.
 */
export async function setScreenShare(
  sessionId: string,
  sharing: boolean
): Promise<SessionPeer[]> {
  const res = await post<{ participants: SessionPeer[] }>(
    `${BASE}/sessions/${sessionId}/screen-share`,
    { sharing }
  );
  return res.participants ?? [];
}

// ============================================================================
// RECORDING (§17.11)
// ============================================================================

export type RecordingDestination = 'local' | 'organization';

export interface RecordingStarted {
  recording_id: string;
  destination: RecordingDestination;
  /**
   * A presigned PUT, valid for minutes. Absent for a local recording.
   *
   * The client uploads straight to the organisation's bucket with this. It never receives
   * a credential, and the recording bytes never pass through our servers — which is why
   * we carry neither the storage bill nor custody of somebody else's interview footage.
   */
  upload_url: string | null;
  object_key: string | null;
  content_type: string;
}

/**
 * Claims the recording and, for an organisation destination, gets somewhere to put it.
 *
 * Hosts only. Unlike presenting, which any participant may do, recording is a decision
 * about everyone in the meeting and about a file that outlives it.
 *
 * The server broadcasts the fact of it to everyone. There is deliberately no way to
 * record quietly: recording people requires telling them.
 */
export async function startRecording(
  sessionId: string,
  destination: RecordingDestination
): Promise<RecordingStarted> {
  return post<RecordingStarted>(`${BASE}/sessions/${sessionId}/recording`, {
    recording: true,
    destination,
  });
}

/** Idempotent, and must never fail visibly — it also runs on hang-up. */
export async function stopRecording(sessionId: string): Promise<void> {
  await post(`${BASE}/sessions/${sessionId}/recording`, { recording: false });
}

/**
 * Reports whether the upload completed.
 *
 * Called either way. A row left saying `recording` for ever makes it impossible to tell
 * a recording still in progress from one whose upload died.
 */
export async function finishRecording(
  sessionId: string,
  recordingId: string,
  uploaded: boolean,
  sizeBytes?: number
): Promise<void> {
  await patch(`${BASE}/sessions/${sessionId}/recordings/${recordingId}`, {
    uploaded,
    size_bytes: sizeBytes,
  });
}

// ============================================================================
// AN ORGANISATION'S OWN STORAGE (§17.11)
// ============================================================================

/**
 * What an administrator is allowed to know about the configuration.
 *
 * The secret is absent and the key id is masked to its last four characters. There is no
 * endpoint that returns either in full — the only legitimate reason to read a credential
 * is to use it, and using it happens server-side.
 */
export interface OrgStorage {
  configured: boolean;
  endpoint: string | null;
  region: string | null;
  bucket: string | null;
  key_prefix: string | null;
  access_key_hint: string | null;
  last_verified_at: string | null;
  last_error: string | null;
}

export interface ConfigureOrgStorageInput {
  endpoint: string;
  region?: string;
  bucket: string;
  key_prefix?: string;
  access_key_id: string;
  secret_access_key: string;
}

/** Administrators only; the organisation comes from the caller's own token. */
export async function getOrgStorage(): Promise<OrgStorage> {
  return get<OrgStorage>(`${BASE}/organization/storage`);
}

/**
 * Administrators only.
 *
 * The server verifies the credentials against the bucket *before* storing them, so a
 * rejection here means they do not work — which is far better than finding out after an
 * interview.
 */
export async function configureOrgStorage(
  input: ConfigureOrgStorageInput
): Promise<OrgStorage> {
  return put<OrgStorage>(`${BASE}/organization/storage`, input);
}

export async function forgetOrgStorage(): Promise<OrgStorage> {
  return del<OrgStorage>(`${BASE}/organization/storage`);
}

/**
 * Whether this runtime can capture a screen at all.
 *
 * `getDisplayMedia` is missing outside a secure context for the same reason
 * `getUserMedia` is, and on macOS it additionally needs the Screen Recording permission,
 * which the system prompts for on first use. Checked up front so the button can be
 * disabled with a reason rather than throwing on a property access.
 */
export function screenCaptureAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    !!(navigator.mediaDevices as MediaDevices | undefined)?.getDisplayMedia
  );
}

/**
 * What the reaction bar offers.
 *
 * A short list on purpose. The server caps the field at 16 characters rather than
 * validating against an allowlist, so this is a UI choice and not a protocol one — adding
 * one here needs no server change.
 */
export const SESSION_REACTIONS = ['👍', '👏', '😂', '🎉', '❤️', '😮', '🤝', '✋'] as const;

// ============================================================================
// ICE SERVERS
// ============================================================================

/**
 * Turns the server's TURN credentials into an RTCConfiguration.
 *
 * `stun:` URIs must not carry credentials — Chrome rejects the whole configuration if
 * they do — so they are split out from the `turn:`/`turns:` entries rather than having
 * the username and password applied to everything.
 */
export function iceServersFrom(turn: TurnCredentials): RTCIceServer[] {
  const stun = turn.uris.filter((u) => u.startsWith('stun:'));
  const relay = turn.uris.filter((u) => !u.startsWith('stun:'));

  const servers: RTCIceServer[] = [];
  if (stun.length) servers.push({ urls: stun });
  if (relay.length) {
    servers.push({ urls: relay, username: turn.username, credential: turn.password });
  }
  return servers;
}
