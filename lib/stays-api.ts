/**
 * Places to stay, for hosts: /api/stays/host (backend src/stays/host.rs).
 * Administrators manage listings; staff handle bookings and check-ins.
 */

import API_CONFIG from './config'
import { del, get, getAuthToken, post, put } from './api'

export type ListingStatus = 'draft' | 'pending_review' | 'listed' | 'paused' | 'rejected'
export type BookingStatus = 'requested' | 'awaiting_payment' | 'confirmed' | 'checked_in' | 'completed' | 'declined' | 'expired' | 'cancelled'
export type Cancellation = 'flexible' | 'moderate' | 'strict'

export type PlaceKind = 'units' | 'rooms' | 'homes'

export interface HostRequest {
    id: string
    placeKind: PlaceKind
    placeCount: number
    licenceNumber: string | null
    note: string | null
    status: 'pending' | 'approved' | 'declined' | 'withdrawn'
    decisionNote: string | null
    decidedAt: string | null
    createdAt: string
}

export interface HostStatus {
    enabled: boolean
    /** A kind of business that may host: real estate, or accommodation (hotels, B&Bs…) */
    eligible: boolean
    notEligibleMessage: string | null
    category: string | null
    /** What it would list: units (real estate), rooms (hotels), homes (holiday rentals) */
    placeKind: PlaceKind
    /** The latest request to Kastaem to switch stays on */
    request: HostRequest | null
    businessName: string
    /** Administrators, and staff given "Manage places to stay" */
    canManageListings: boolean
    /** Only administrators ask Kastaem to switch stays on */
    canRequest: boolean
    amenities: { key: string; label: string }[]
    cancellationRules: { key: Cancellation; rule: string }[]
    guestFeePercent: number
    hostCommissionPercent: number
    releaseAfterHours: number
    hostReplyHours: number
    guestReportReasons: string[]
    hostReportReasons: string[]
}

export interface ListingInput {
    title: string
    description: string
    kind: 'room' | 'apartment' | 'house' | 'other'
    address: string
    area: string
    city: string
    county?: string | null
    latitude?: number | null
    longitude?: number | null
    maxGuests: number
    bedrooms: number
    beds: number
    bathrooms: number
    amenities: string[]
    houseRules: string
    checkInFrom: string
    checkOutBy: string
    nightlyPriceKes: number
    cleaningFeeKes: number
    minNights: number
    maxNights: number
    instantBook: boolean
    cancellation: Cancellation
    unitId?: string | null
    /** How many identical rooms (a hotel's room type); 1 for a home or a unit */
    rooms?: number
    /** Keys to keep, in order; left out = unchanged */
    photos?: string[]
}

export interface Listing extends Omit<ListingInput, 'photos'> {
    id: string
    propertyId: string | null
    unitName: string | null
    photos: { key: string; url: string }[]
    status: ListingStatus
    reviewNote: string | null
    cancellationRule: string
    calendarPath: string
    upcomingBookings: number
    requests: number
    createdAt: string
    updatedAt: string
    /** Set after a change that sends a listed place back for review */
    notice?: string
    blocks?: { id: string; startsOn: string; endsOn: string; note: string | null }[]
    bookings?: { id: string; code: string; checkIn: string; checkOut: string; status: BookingStatus; guestName: string }[]
}

export interface Booking {
    id: string
    code: string
    status: BookingStatus
    statusText: string
    note: string | null
    checkIn: string
    checkOut: string
    checkInFrom: string
    checkOutBy: string
    nights: number
    guests: number
    price: { nightlyPriceKes: number; accommodationKes: number; cleaningFeeKes: number; guestFeeKes: number; totalKes: number }
    hostShareKes: number
    respondBy: string | null
    payBy: string | null
    paidAt: string | null
    mpesaReceipt: string | null
    checkedInAt: string | null
    noShow: boolean
    cancelledAt: string | null
    cancelledBy: 'guest' | 'host' | 'kastaem' | null
    cancelReason: string | null
    declineReason: string | null
    /** The room given at check-in (hotels) */
    room: string | null
    cancellationRule: string
    createdAt: string
    listing: { id: string; title: string; coverPhotoUrl: string | null; rooms: number }
    guest: { id: string; name: string; username: string; photoUrl: string | null; idChecked: boolean; phone: string | null }
    // On one booking's page
    guestReport?: Report | null
    hostReport?: Report | null
    reviews?: { byGuest: Review | null; byHost: Review | null; guestReviewVisible: boolean; hostReviewVisible: boolean }
    refunds?: { amountKes: number; reason: string; status: 'due' | 'sent'; sentAt: string | null }[]
    canAccept?: boolean
    canCheckIn?: boolean
    canMarkNoShow?: boolean
    canCancel?: boolean
    canReport?: boolean
    canReview?: boolean
}

export interface Report {
    reason: string
    details: string | null
    status: 'open' | 'resolved'
    resolution: string | null
    refundKes: number | null
    createdAt: string
}

export interface Review {
    rating: number
    comment: string | null
    createdAt: string
}

export interface CheckIn {
    booking: Booking
    person: { firstName: string; lastName: string; username: string; profilePicUrl: string | null }
    verification: string
    message: string
}

export interface Unit {
    id: string
    unitNumber: string
    unitType: string | null
    status: string
    bedrooms: number | null
    bathrooms: number | null
    propertyId: string
    propertyName: string
    address: string | null
    city: string | null
    county: string | null
    latitude: number | null
    longitude: number | null
    listingId: string | null
    /** Free (available in Real estate) and not already listed */
    canList: boolean
    /** Why it isn't free: "has a tenant", "is reserved", "is under maintenance" */
    busy: string | null
}

export interface Earnings {
    /** Where the business chose to be paid (Payouts); null: not chosen, so nothing is paid out yet */
    paidTo: string | null
    payableNowKes: number
    comingKes: number
    onHoldKes: number
    paidOutKes: number
    items: { bookingId: string; code: string; title: string; amountKes: number; remainingKes: number; availableAt: string; onHold: boolean; holdReason: string | null }[]
    payouts: { amountKes: number; method: string; reference: string | null; paidAt: string; status: string; to: string | null }[]
}

const B = '/api/stays/host'

export const staysApi = {
    status: () => get<HostStatus>(`${B}/status`),
    request: (body: { placeKind: PlaceKind; placeCount: number; licenceNumber?: string; note?: string }) => post<HostStatus>(`${B}/request`, body),
    withdrawRequest: () => post<HostStatus>(`${B}/request/withdraw`),
    units: () => get<{ units: Unit[] }>(`${B}/units`).then((r) => r.units),
    listings: () => get<{ listings: Listing[] }>(`${B}/listings`).then((r) => r.listings),
    listing: (id: string) => get<Listing>(`${B}/listings/${id}`),
    create: (input: ListingInput) => post<Listing>(`${B}/listings`, input),
    update: (id: string, input: ListingInput) => put<Listing>(`${B}/listings/${id}`, input),
    remove: (id: string) => del(`${B}/listings/${id}`),
    submit: (id: string) => post<Listing>(`${B}/listings/${id}/submit`),
    pause: (id: string) => post<Listing>(`${B}/listings/${id}/pause`),
    resume: (id: string) => post<Listing>(`${B}/listings/${id}/resume`),
    block: (id: string, startsOn: string, endsOn: string, note?: string) => post<Listing>(`${B}/listings/${id}/blocks`, { startsOn, endsOn, note }),
    unblock: (id: string, blockId: string) => del<Listing>(`${B}/listings/${id}/blocks/${blockId}`),
    bookings: (view: 'requests' | 'upcoming' | 'current' | 'past' | 'all') => get<{ bookings: Booking[] }>(`${B}/bookings?view=${view}`).then((r) => r.bookings),
    booking: (id: string) => get<Booking>(`${B}/bookings/${id}`),
    accept: (id: string) => post<Booking>(`${B}/bookings/${id}/accept`),
    decline: (id: string, reason?: string) => post<Booking>(`${B}/bookings/${id}/decline`, { reason }),
    cancel: (id: string, reason: string) => post<Booking>(`${B}/bookings/${id}/cancel`, { reason }),
    checkIn: (id: string, code: string, room?: string) => post<CheckIn>(`${B}/bookings/${id}/check-in`, { code, room: room || undefined }),
    noShow: (id: string) => post<Booking>(`${B}/bookings/${id}/no-show`),
    report: (id: string, reason: string, details?: string) => post<Booking>(`${B}/bookings/${id}/report`, { reason, details }),
    review: (id: string, rating: number, comment?: string) => post<Booking>(`${B}/bookings/${id}/review`, { rating, comment }),
    earnings: () => get<Earnings>(`${B}/earnings`),
    async uploadPhoto(listingId: string, file: File): Promise<Listing> {
        const form = new FormData()
        form.append('file', file)
        const base = (API_CONFIG.BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
        const r = await fetch(`${base}${B}/listings/${listingId}/photos`, {
            method: 'POST',
            body: form,
            headers: { 'X-Client-Type': 'desktop', Authorization: `Bearer ${getAuthToken() ?? ''}` },
        })
        const data = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(data.error || `Upload failed (${r.status})`)
        return data as Listing
    },
    /** Full link for other booking sites to import the calendar from */
    calendarUrl: (path: string) => `${(API_CONFIG.BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')}${path}`,
}

export const REPORT_REASON_LABELS: Record<string, string> = {
    guest_conduct: 'Guest behaviour',
    damage: 'Damage to the place',
    too_many_guests: 'More guests than booked',
    rules_broken: 'House rules broken',
    not_as_described: 'Not as described',
    not_available: "Couldn't get in",
    not_clean: 'Not clean',
    safety: 'Safety',
    host_conduct: 'Host behaviour',
    other: 'Something else',
}

export const LISTING_STATUS: Record<ListingStatus, { label: string; color: 'zinc' | 'amber' | 'green' | 'red' | 'blue' }> = {
    draft: { label: 'Draft', color: 'zinc' },
    pending_review: { label: 'With Kastaem for review', color: 'amber' },
    listed: { label: 'Listed', color: 'green' },
    paused: { label: 'Paused', color: 'blue' },
    rejected: { label: 'Changes needed', color: 'red' },
}

export const kes = (n: number | string | null | undefined) => `KES ${Math.round(Number(n ?? 0)).toLocaleString('en-KE')}`
