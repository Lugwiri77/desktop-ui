/**
 * Internal organisation chat (REST)
 *
 * Backend: backend/src/spreang_chat/org_rooms.rs plus the ordinary room and message
 * endpoints, documented in backend/SPREANG_CHAT_DOCUMENTATION.md §16.
 *
 * These are the rooms an organisation runs for its own people — a department room, an
 * all-staff room, an announcement channel. Distinct from customer support, where the
 * other party is a customer and a "channel" means a set of per-customer threads.
 *
 * Two things about this are worth knowing before touching it.
 *
 * **Creation and listing reuse the generic room endpoints.** `POST /rooms` already gates
 * every organisation room type on the caller being an administrator of the organisation
 * they name, and `GET /rooms` already returns org rooms to their participants and to the
 * organisation's administrators. Only membership needed a new endpoint, because the
 * existing `/participants` route is the personal-group consent flow and refuses org rooms.
 *
 * **These rooms are not end-to-end encrypted, and that is why this console can read
 * them.** Personal chats and personal groups hold their plaintext only on the
 * participants' devices; an organisation's records cannot work that way — a colleague
 * added to a department room has to be able to read what came before. The server decides
 * this from the room type, so there is no flag here to get wrong.
 */

import { get, post, del } from './api';

const BASE = '/api/spreang-chat';

// ============================================================================
// TYPES
// ============================================================================

/**
 * The organisation room types, in the CamelCase form `POST /rooms` expects.
 *
 * The same values come back from `GET /rooms` in snake_case, so compare with
 * `normalizeRoomType` rather than against these directly.
 */
export type OrgRoomType =
  | 'BusinessGroup'
  | 'InstitutionGroup'
  | 'BusinessDepartment'
  | 'InstitutionDepartment'
  | 'OfficialAnnouncement';

export interface OrgRoom {
  id: string;
  name: string;
  room_type: string;
  description: string | null;
  department: string | null;
  organization_id: string | null;
  created_by: string;
  is_signal_e2ee: boolean;
  unread_count?: number;
  last_message_time?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrgMember {
  user_id: string;
  name: string | null;
  username: string | null;
  /** `administrator` or `staff`. */
  staff_type: string | null;
  department: string | null;
  /** Room admin — may edit the room and change who is in it. Not org-wide admin. */
  is_admin: boolean;
  joined_at: string;
}

export interface OrgMessage {
  id: string;
  room_id: string;
  sender_id: string;
  sender_type: string;
  content: string | null;
  sender_name?: string | null;
  sent_at: string;
}

/** A colleague who can be put in a room, as `/auth/staff` reports them. */
export interface Colleague {
  id: string;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  username: string;
  department?: string | null;
  designation?: string | null;
  /** `administrator` or `staff`. */
  staff_type?: string | null;
  profile_pic_url?: string | null;
}

export function colleagueName(c: Colleague): string {
  const full = [c.first_name, c.last_name].filter(Boolean).join(' ').trim();
  return full || c.username;
}

/** `GET /rooms` answers snake_case; `POST /rooms` takes CamelCase. */
export function normalizeRoomType(raw: string | undefined | null): string {
  return (raw ?? '').replace(/_/g, '').toLowerCase();
}

const ORG_ROOM_TYPES = new Set(
  [
    'businessgroup',
    'institutiongroup',
    'businessdepartment',
    'institutiondepartment',
    'officialannouncement',
  ]
);

export function isOrgRoom(room: { room_type?: string }): boolean {
  return ORG_ROOM_TYPES.has(normalizeRoomType(room.room_type));
}

/** Human label for a room type, used in the room list and the create form. */
export function roomTypeLabel(raw: string | undefined | null): string {
  switch (normalizeRoomType(raw)) {
    case 'businessdepartment':
    case 'institutiondepartment':
      return 'Department';
    case 'officialannouncement':
      return 'Announcements';
    case 'businessgroup':
    case 'institutiongroup':
      return 'Team';
    default:
      return 'Room';
  }
}

// ============================================================================
// ROOMS
// ============================================================================

/**
 * The organisation's internal rooms.
 *
 * `GET /rooms` returns everything the caller can reach — direct chats and support threads
 * included — so it is filtered here. Filtering client-side rather than adding a query
 * parameter keeps one room-listing path on the server, which is also the one that decides
 * access.
 */
export async function listOrgRooms(): Promise<OrgRoom[]> {
  const res = await get<any>(`${BASE}/rooms`);
  // The endpoint answers with a bare array; each entry wraps the room alongside its
  // participants, so unwrap before filtering.
  const raw: any[] = Array.isArray(res) ? res : (res?.rooms ?? res?.data ?? []);

  return raw
    .map((entry) => ({ ...(entry?.room ?? entry), unread_count: entry?.unread_count, last_message_time: entry?.last_message_time }))
    .filter((room) => room?.id && isOrgRoom(room))
    .sort((a, b) => {
      // Most recently active first, with never-used rooms after the active ones rather
      // than at the very bottom of an alphabetical list where they get lost.
      const at = a.last_message_time ? new Date(a.last_message_time).getTime() : 0;
      const bt = b.last_message_time ? new Date(b.last_message_time).getTime() : 0;
      if (at !== bt) return bt - at;
      return (a.name ?? '').localeCompare(b.name ?? '');
    });
}

export interface CreateOrgRoomInput {
  name: string;
  room_type: OrgRoomType;
  description?: string;
  /** Required for the two department types, rejected as pointless for the others. */
  department?: string;
  organization_id: string;
  /** `Business` or `Institution`. */
  organization_type: string;
  /** Colleagues to enrol at creation. They can also be added afterwards. */
  member_ids?: string[];
}

/**
 * Creates an internal room. Administrators only, enforced server-side.
 *
 * Members passed here are enrolled immediately with no invitation step: employment is
 * the consent, which is the same reasoning the server applies. The account type on each
 * participant is the *organisation's*, not the person's role — a staff member and an
 * administrator are both "institution" as far as a participant row is concerned.
 */
export async function createOrgRoom(input: CreateOrgRoomInput): Promise<OrgRoom> {
  const accountType = input.organization_type.toLowerCase();

  const res = await post<any>(`${BASE}/rooms`, {
    name: input.name,
    room_type: input.room_type,
    description: input.description || undefined,
    department: input.department || undefined,
    organization_id: input.organization_id,
    organization_type: input.organization_type,
    participants: (input.member_ids ?? []).map((user_id) => ({
      user_id,
      user_type: accountType,
      is_admin: false,
    })),
  });

  return res?.room ?? res;
}

export async function deleteOrgRoom(roomId: string): Promise<void> {
  await del(`${BASE}/rooms/${roomId}`);
}

// ============================================================================
// MEMBERSHIP
// ============================================================================

export async function listOrgMembers(roomId: string): Promise<OrgMember[]> {
  const res = await get<{ members: OrgMember[] }>(`${BASE}/rooms/${roomId}/org-members`);
  return res.members ?? [];
}

/**
 * Adds a colleague, or updates the rights of one already in the room.
 *
 * Idempotent server-side, so a double click is harmless rather than a 409.
 *
 * `canManageRoom` is room-scoped: it lets this person add and remove others here without
 * making them an administrator of the organisation. That is the mechanism for a
 * department head running their own room.
 */
export async function addOrgMember(
  roomId: string,
  userId: string,
  canManageRoom = false
): Promise<OrgMember[]> {
  const res = await post<{ members: OrgMember[] }>(`${BASE}/rooms/${roomId}/org-members`, {
    user_id: userId,
    is_admin: canManageRoom,
  });
  return res.members ?? [];
}

export async function removeOrgMember(roomId: string, userId: string): Promise<OrgMember[]> {
  const res = await del<{ members: OrgMember[] }>(`${BASE}/rooms/${roomId}/org-members/${userId}`);
  return res.members ?? [];
}

/**
 * Everyone in the organisation who could be added to a room.
 *
 * Deliberately not filtered on `is_active`: that column is a session flag the login
 * handler writes on sign-in and sign-out, not an employment status, and it defaults to
 * false. Hiding people on it would hide every colleague who is merely signed out.
 */
export async function listColleagues(): Promise<Colleague[]> {
  const res = await get<{ staff: Colleague[] }>('/auth/staff');
  return res.staff ?? [];
}

// ============================================================================
// MESSAGES
// ============================================================================

export async function listOrgMessages(roomId: string, limit = 50): Promise<OrgMessage[]> {
  const res = await get<any>(`${BASE}/rooms/${roomId}/messages/paginated?limit=${limit}`);
  const raw = res?.messages ?? res?.data ?? res ?? [];
  const messages: OrgMessage[] = Array.isArray(raw) ? raw : [];

  // Sorted oldest-first at the boundary, as in support-api.ts. The endpoint returns
  // `sent_at DESC`, which is right for paging but backwards for a transcript.
  return messages
    .slice()
    .sort((a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime());
}

/**
 * Posts to the room as yourself.
 *
 * The generic message endpoint, unlike support replies: here the author *is* the
 * participant, so there is no organisation-as-sender indirection to arrange.
 */
export async function sendOrgMessage(roomId: string, content: string): Promise<OrgMessage> {
  const res = await post<any>(`${BASE}/messages`, {
    room_id: roomId,
    content,
    message_type: 'Text',
  });
  return res?.message ?? res;
}

/** Reports messages read so unread badges settle and senders' ticks turn through. */
export async function markOrgRoomRead(roomId: string, messageIds: string[]): Promise<void> {
  if (messageIds.length === 0) return;
  await post(`${BASE}/rooms/${roomId}/messages/bulk-read`, { message_ids: messageIds });
}
