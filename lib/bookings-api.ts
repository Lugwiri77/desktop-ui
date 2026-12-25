/**
 * Booking seats ahead on buses and shuttles, for the operator's office:
 * /api/transport/office/bookings (backend src/transport/booking_office.rs).
 */

import { del, get, post, put } from './api'

const B = '/api/transport/office/bookings'

export type Money = string | number

export interface CancelRule {
    hoursBefore: number
    refundPercent: number
    kastaem?: boolean
}

export interface BookingSettings {
    enabled: boolean
    seatSelection: boolean
    bookAheadDays: number
    closesMinutesBefore: number
    cancelRules: CancelRule[]
    allowSeatChange: boolean
    terms: string | null
}

export interface BookingOverview {
    settings: BookingSettings
    kastaem: { bookingsEnabled: boolean; pausedMessage: string | null; holdMinutes: number; fullRefundHours: number; maxSeats: number; releaseAfterHours: number }
    transportEnabled: boolean
    permissions: { manage: boolean; dispatch: boolean; tickets: boolean }
    counts: { schedules: number; upcomingTrips: number; tripsToday: number; seatsNext7Days: number; takenLast7DaysKes: Money; refundsDue: number }
}

/** rows front to back; a cell is a seat number, or null for an aisle, door or the driver */
export interface SeatLayout {
    rows: (string | null)[][]
    vip: string[]
}

export interface SeatMapVehicle {
    id: string
    plateShown: string
    kind: string
    seats: number
    status: string
    hasSeatMap: boolean
    layout: SeatLayout
    seatCount: number
}

export interface SeatTemplate {
    key: string
    name: string
    layout: SeatLayout
}

export interface Schedule {
    id: string
    routeId: string
    routeName: string
    direction: 'forward' | 'reverse'
    departsTime: string
    days: number[]
    vehicleId: string | null
    plateShown: string | null
    seats: number | null
    extraKes: number
    vipExtraKes: number
    startsOn: string | null
    endsOn: string | null
    active: boolean
    from: string | null
    to: string | null
    missingFares: number
}

export interface ScheduleInput {
    routeId: string
    direction: 'forward' | 'reverse'
    departsTime: string
    days: number[]
    vehicleId?: string | null
    seats?: number | null
    extraKes: number
    vipExtraKes: number
    startsOn?: string | null
    endsOn?: string | null
    active: boolean
}

export type TripStatus = 'scheduled' | 'departed' | 'arrived' | 'cancelled'

export interface TripRow {
    id: string
    departsAt: string
    status: TripStatus
    salesClosed: boolean
    routeName: string
    direction: string
    from: string | null
    to: string | null
    vehicleId: string | null
    plateShown: string | null
    seatCount: number
    driverName: string | null
    conductorName: string | null
    booked: number
    boarded: number
    held: number
    oneOff: boolean
}

export interface TripStop {
    stageId: string
    name: string
    at: string | null
}

export interface ManifestRow {
    seat: string
    vip: boolean
    passengerName: string
    passengerPhone: string | null
    fromPos: number
    toPos: number
    boardedAt: string | null
    bookingId: string
    code?: string
    soldAtOffice: boolean
    priceKes: Money
    method: string
}

export interface TripDetail {
    id: string
    status: TripStatus
    departsAt: string
    routeName: string
    operatorName: string | null
    stops: TripStop[]
    layout: SeatLayout
    seats: { seat: string; vip: boolean; free: boolean; priceKes: number | null }[]
    seatsLeft: number
    seatCount: number
    vehicle: { plateShown: string; kind: string } | null
    bookingOpen: boolean
    salesClosed?: boolean
    passengers: ManifestRow[]
    held: { seat: string; fromPos: number; toPos: number; holdUntil: string | null }[]
    vehicleId: string | null
    driverId: string | null
    conductorId: string | null
    driverName: string | null
    conductorName: string | null
    cancelReason: string | null
    oneOff: boolean
    extraKes: number
    vipExtraKes: number
}

export interface BookingRow {
    id: string
    code: string
    status: 'held' | 'paid' | 'cancelled' | 'expired' | 'failed'
    from: string
    to: string
    seats: number
    amountKes: Money
    method: string
    tripDepartsAt: string
    contactName: string | null
    contactPhone: string | null
    createdAt: string
    soldAtOffice: boolean
    refundedKes: Money
}

export interface BookingDetail {
    id: string
    code: string
    qr: string
    status: BookingRow['status']
    tripId: string
    routeName: string
    plateShown: string | null
    from: TripStop
    to: TripStop
    tripDepartsAt: string
    tripStatus: TripStatus
    seats: { seat: string; vip: boolean; priceKes: Money; passengerName: string; boardedAt: string | null }[]
    amountKes: Money
    totalKes: Money
    method: string
    holdUntil: string | null
    failure: string | null
    paidAt: string | null
    cancelledAt: string | null
    cancelledBy: string | null
    cancelReason: string | null
    refundedKes: Money
    refund: { status: string; amountKes: Money; percent: number; method: string | null; sentAt: string | null } | null
    contactName?: string | null
    contactPhone?: string | null
    alreadyBoardedAt?: string | null
}

export interface BookingReport {
    from: string
    to: string
    trips: number
    cancelledTrips: number
    boarded: number
    byMethod: { method: string; bookings: number; seats: number; amountKes: Money; refundedKes: Money }[]
    byRoute: { routeName: string; trips: number; seatsOffered: number; seatsSold: number; occupancyPercent: number; netKes: Money }[]
}

export interface SellInput {
    fromStageId: string
    toStageId: string
    seats: { seat?: string; name: string; phone?: string }[]
    method: 'cash' | 'mpesa'
    phoneNumber?: string
    contactName?: string
    contactPhone?: string
}

const qs = (o: Record<string, string | number | null | undefined>) =>
    Object.entries(o)
        .filter(([, v]) => v != null && v !== '')
        .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
        .join('&')

export const bookingsApi = {
    overview: () => get<BookingOverview>(`${B}/overview`),
    saveSettings: (s: BookingSettings) => put<BookingSettings>(`${B}/settings`, s),
    seatMaps: () => get<{ vehicles: SeatMapVehicle[]; templates: SeatTemplate[] }>(`${B}/seat-maps`),
    saveSeatMap: (vehicle: string, layout: SeatLayout) => put<{ seatCount: number; layout: SeatLayout }>(`${B}/seat-maps/${vehicle}`, { layout }),
    deleteSeatMap: (vehicle: string) => del(`${B}/seat-maps/${vehicle}`),
    schedules: () => get<{ schedules: Schedule[] }>(`${B}/schedules`).then((r) => r.schedules),
    addSchedule: (s: ScheduleInput) => post<Schedule>(`${B}/schedules`, s),
    editSchedule: (id: string, s: ScheduleInput) => put<Schedule>(`${B}/schedules/${id}`, s),
    trips: (date: string, days = 1) => get<{ date: string; trips: TripRow[] }>(`${B}/trips?${qs({ date, days })}`).then((r) => r.trips),
    addTrip: (body: { routeId: string; direction: string; departsAt: string; vehicleId?: string | null; seats?: number | null; extraKes: number; vipExtraKes: number }) =>
        post<TripDetail>(`${B}/trips`, body),
    trip: (id: string) => get<TripDetail>(`${B}/trips/${id}`),
    editTrip: (id: string, body: { vehicleId?: string | null; driverId?: string | null; conductorId?: string | null; salesClosed?: boolean; departsAt?: string }) =>
        put<TripDetail>(`${B}/trips/${id}`, body),
    cancelTrip: (id: string, reason: string) => post<TripDetail>(`${B}/trips/${id}/cancel`, { reason }),
    tripStatus: (id: string, status: TripStatus) => post<TripDetail>(`${B}/trips/${id}/status`, { status }),
    board: (id: string, code: string) => post<BookingDetail>(`${B}/trips/${id}/board`, { code }),
    sell: (id: string, body: SellInput) => post<BookingDetail>(`${B}/trips/${id}/sell`, body),
    list: (q: { q?: string; tripId?: string; status?: string }) => get<{ bookings: BookingRow[] }>(`${B}/list?${qs(q)}`).then((r) => r.bookings),
    booking: (id: string) => get<BookingDetail>(`${B}/${id}`),
    cancel: (id: string, reason: string, refundPercent: number) => post<BookingDetail & { refundKes: Money }>(`${B}/${id}/cancel`, { reason, refundPercent }),
    changeSeat: (id: string, from: string, to: string) => post<BookingDetail>(`${B}/${id}/seats`, { from, to }),
    reports: (from: string, to: string) => get<BookingReport>(`${B}/reports?${qs({ from, to })}`),
}

export const BOOKING_STATUS: Record<BookingRow['status'], { label: string; color: 'green' | 'amber' | 'zinc' | 'red' }> = {
    paid: { label: 'Paid', color: 'green' },
    held: { label: 'Waiting for payment', color: 'amber' },
    cancelled: { label: 'Cancelled', color: 'zinc' },
    expired: { label: 'Not paid in time', color: 'zinc' },
    failed: { label: 'Payment failed', color: 'red' },
}

export const TRIP_STATUS: Record<TripStatus, { label: string; color: 'sky' | 'green' | 'zinc' | 'red' }> = {
    scheduled: { label: 'Scheduled', color: 'sky' },
    departed: { label: 'On the road', color: 'green' },
    arrived: { label: 'Arrived', color: 'zinc' },
    cancelled: { label: 'Cancelled', color: 'red' },
}

export const METHOD_LABEL: Record<string, string> = { mpesa: 'M-Pesa', card: 'Card', wallet: 'Wallet', cash: 'Cash' }

export const DAY_LABEL = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
