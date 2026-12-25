/**
 * Congregations, for religious organisations' offices (/api/faith/office, backend
 * src/faith/office.rs; docs/religious.md). Members join in the Spreang app with their own
 * consent; the office keeps the member list, services, groups, notices, prayer requests
 * and appeals. Giving itself (funds, gifts, the QR code) is church-giving-api.ts.
 *
 * Belonging reveals religion (sensitive personal data): only staff with Manage the
 * congregation see members, only Pastoral care sees prayer requests, and pledges are
 * the administrator's.
 */

import { del, get, post, put } from './api'

const O = '/api/faith/office'

export type JoinMode = 'open' | 'approval' | 'invite'
export type MemberStatus = 'invited' | 'pending' | 'member' | 'visitor' | 'declined' | 'left' | 'removed'
export type MemberRole = 'member' | 'leader' | 'clergy'
export type GatheringKind = 'service' | 'prayer' | 'study' | 'youth' | 'children' | 'other'

export interface FaithPage {
    id: string
    name: string
    tradition: string | null
    about: string | null
    phone: string | null
    email: string | null
    area: string | null
    city: string | null
    address: string | null
    latitude: number | null
    longitude: number | null
    website: string | null
    joinMode: JoinMode
    kind: string | null
    logoUrl: string | null
    verified: boolean
    listed: boolean
    hiddenByKastaem: boolean
    hiddenReason: string | null
    findable: boolean
}

export interface FaithOverview {
    page: FaithPage
    can: { admin: boolean; members: boolean; notices: boolean; pastoral: boolean; pledges: boolean }
    members: number
    visitors: number
    waiting: number
    inTheApp: number
    groups: number
    openPrayers: number | null
    groupRequests: number
    searchNote: string
}

export interface FaithMember {
    id: string
    inTheApp: boolean
    firstName: string
    lastName: string
    name: string
    phone: string | null
    status: MemberStatus
    role: MemberRole
    title: string | null
    householdId: string | null
    household: string | null
    source: 'app' | 'invite' | 'office'
    consentByOffice: boolean
    notes: string | null
    statusNote: string | null
    joinedAt: string | null
    addedAt: string
    groups: string[]
}

export interface Household {
    id: string
    name: string
    people: number
}

export interface Gathering {
    id: string
    name: string
    kind: GatheringKind
    weekday: number | null
    onDate: string | null
    startsAt: string
    endsAt: string | null
    place: string | null
    language: string | null
    onlineUrl: string | null
    active: boolean
    when: string
}

export interface FaithGroup {
    id: string
    name: string
    about: string | null
    meets: string | null
    openToJoin: boolean
    active: boolean
    members: number
    waiting: number
    leaders: string[]
}

export interface GroupMember {
    memberId: string
    name: string
    phone: string | null
    role: 'member' | 'leader'
    status: 'pending' | 'active'
}

export interface FaithNotice {
    id: string
    groupId: string | null
    groupName: string | null
    title: string
    body: string
    pinned: boolean
    publishAt: string
    expiresAt: string | null
    notify: boolean
    pushed: boolean
    postedBy: string | null
    state: 'showing' | 'scheduled' | 'ended' | 'withdrawn'
}

export interface PrayerRequest {
    id: string
    body: string
    sharedWith: 'pastoral' | 'congregation'
    anonymous: boolean
    wantsContact: boolean
    status: 'open' | 'praying' | 'answered' | 'closed'
    reply: string | null
    repliedBy: string | null
    at: string
    name: string
    phone: string | null
}

export interface Pledge {
    id: string
    fundName: string
    amountKes: number
    givenKes: number
    leftKes: number
    dueBy: string | null
    status: 'open' | 'fulfilled' | 'cancelled'
    pledgedAt: string
    percent: number
    giver: string | null
    phone: string | null
}

export type SharePage = { url: string; svg: string; name: string; works: boolean; note: string }

export interface AppealFund {
    id: string
    name: string
    description: string | null
    targetKes: number | null
    endsOn: string | null
    raisedKes: number | null
    pledges: number | null
    percent: number | null
}

export type PageInput = Omit<FaithPage, 'id' | 'name' | 'kind' | 'logoUrl' | 'verified' | 'hiddenByKastaem' | 'hiddenReason' | 'findable'> & { displayName: string }

export interface GatheringInput {
    name: string
    kind: GatheringKind
    weekday: number | null
    onDate: string | null
    startsAt: string
    endsAt: string | null
    place: string | null
    language: string | null
    onlineUrl: string | null
    active?: boolean
}

const qs = (o: Record<string, string | undefined>) => {
    const p = Object.entries(o).filter(([, v]) => v)
    return p.length ? '?' + p.map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&') : ''
}

export const faithApi = {
    overview: () => get<FaithOverview>(O),
    savePage: (p: PageInput) => put<FaithOverview>(`${O}/page`, p),

    members: (f: { status?: string; q?: string; household?: string } = {}) => get<{ members: FaithMember[] }>(`${O}/members${qs(f)}`).then((r) => r.members),
    invite: (who: string, householdId?: string | null) => post<{ member: FaithMember; message: string }>(`${O}/members`, { who, householdId: householdId || null }),
    record: (m: { firstName: string; lastName: string; phone: string; status: 'member' | 'visitor'; consent: boolean; householdId?: string | null }) =>
        post<{ member: FaithMember; message: string }>(`${O}/members`, { ...m, householdId: m.householdId || null }),
    editMember: (id: string, m: Partial<Pick<FaithMember, 'role' | 'title' | 'householdId' | 'notes' | 'status' | 'firstName' | 'lastName' | 'phone'>>) =>
        put<{ member: FaithMember }>(`${O}/members/${id}`, m).then((r) => r.member),
    approve: (id: string) => post<{ member: FaithMember }>(`${O}/members/${id}/approve`, {}),
    decline: (id: string, reason?: string) => post(`${O}/members/${id}/decline`, { reason: reason || null }),
    remove: (id: string, reason?: string) => post(`${O}/members/${id}/remove`, { reason: reason || null }),

    households: () => get<{ households: Household[] }>(`${O}/households`).then((r) => r.households),
    addHousehold: (name: string) => post<Household>(`${O}/households`, { name }),
    deleteHousehold: (id: string) => del(`${O}/households/${id}`),

    gatherings: () => get<{ gatherings: Gathering[] }>(`${O}/gatherings`).then((r) => r.gatherings),
    addGathering: (g: GatheringInput) => post<{ gatherings: Gathering[] }>(`${O}/gatherings`, g).then((r) => r.gatherings),
    editGathering: (id: string, g: GatheringInput) => put<{ gatherings: Gathering[] }>(`${O}/gatherings/${id}`, g).then((r) => r.gatherings),

    groups: () => get<{ groups: FaithGroup[] }>(`${O}/groups`).then((r) => r.groups),
    addGroup: (g: { name: string; about?: string | null; meets?: string | null; openToJoin: boolean }) => post<{ groups: FaithGroup[] }>(`${O}/groups`, g).then((r) => r.groups),
    editGroup: (id: string, g: { name: string; about?: string | null; meets?: string | null; openToJoin?: boolean; active?: boolean }) =>
        put<{ groups: FaithGroup[] }>(`${O}/groups/${id}`, g).then((r) => r.groups),
    groupMembers: (id: string) => get<{ members: GroupMember[] }>(`${O}/groups/${id}/members`).then((r) => r.members),
    addToGroup: (id: string, memberId: string, role: 'member' | 'leader') =>
        post<{ members: GroupMember[] }>(`${O}/groups/${id}/members`, { memberId, role }).then((r) => r.members),
    approveInGroup: (id: string, memberId: string) => post<{ members: GroupMember[] }>(`${O}/groups/${id}/members/${memberId}/approve`, {}).then((r) => r.members),
    removeFromGroup: (id: string, memberId: string) => post<{ members: GroupMember[] }>(`${O}/groups/${id}/members/${memberId}/remove`, {}).then((r) => r.members),

    notices: () => get<{ notices: FaithNotice[]; canPost: boolean }>(`${O}/notices`),
    postNotice: (n: { title: string; body: string; groupId?: string | null; pinned: boolean; publishAt?: string | null; expiresAt?: string | null; notify: boolean }) =>
        post<{ notices: FaithNotice[] }>(`${O}/notices`, n).then((r) => r.notices),
    withdrawNotice: (id: string) => post<{ notices: FaithNotice[] }>(`${O}/notices/${id}/withdraw`, {}).then((r) => r.notices),

    prayers: (status?: string) => get<{ requests: PrayerRequest[] }>(`${O}/prayer${qs({ status })}`).then((r) => r.requests),
    answerPrayer: (id: string, status: 'open' | 'praying' | 'closed', reply?: string | null) =>
        put<{ requests: PrayerRequest[] }>(`${O}/prayer/${id}`, { status, reply: reply || null }).then((r) => r.requests),

    pledges: (fundId?: string) => get<{ pledges: Pledge[]; pledgedKes: number; givenKes: number }>(`${O}/pledges${qs({ fundId })}`),
    /** The page's join link and QR code (members open it in the Spreang app) */
    share: () => get<SharePage>(`${O}/share`),
    funds: () => get<{ funds: AppealFund[] }>(`${O}/funds`).then((r) => r.funds),
    setAppeal: (id: string, targetKes: number | null, endsOn: string | null) =>
        put<{ funds: AppealFund[] }>(`${O}/funds/${id}/appeal`, { targetKes, endsOn }).then((r) => r.funds),
}

export const WEEKDAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays']

export const KIND_LABEL: Record<GatheringKind, string> = {
    service: 'Service',
    prayer: 'Prayer meeting',
    study: 'Bible or Quran study',
    youth: 'Youth',
    children: "Children's",
    other: 'Other',
}

export const STATUS_LABEL: Record<MemberStatus, string> = {
    invited: 'Invited',
    pending: 'Asked to join',
    member: 'Member',
    visitor: 'Visitor',
    declined: 'Declined',
    left: 'Left',
    removed: 'Removed',
}

export const kes = (n: number | null | undefined) => `KES ${Math.round(Number(n ?? 0)).toLocaleString('en-KE')}`
