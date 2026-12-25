/**
 * Courier firms: /api/deliveries/firm (backend src/delivery/firm.rs; docs/deliveries.md).
 * Businesses registered under Transportation → Courier (or Trucking) ask Kastaem with their
 * Communications Authority postal/courier licence and business permit. Once approved they add
 * riders (people with the Spreang app, by username or phone), who accept in the app and take
 * deliveries near them. Kastaem pays the firm each rider's share, less its commission.
 */

import { get, post, put } from './api'

const F = '/api/deliveries/firm'

export type Money = string | number
export const kes = (v: Money | null | undefined) => `KES ${Math.round(Number(v ?? 0)).toLocaleString('en-KE')}`

export type FirmState = 'none' | 'pending' | 'approved' | 'declined' | 'suspended'
export type VehicleKind = 'boda' | 'car' | 'van'

export interface Rate {
    vehicleKind: VehicleKind
    label: string
    description: string
    baseKes: Money
    perKmKes: Money
    minimumKes: Money
    cancellationKes: Money
    commissionPercent: Money
    active: boolean
}

export interface FirmStatus {
    eligible: boolean
    message?: string
    isAdmin: boolean
    canManage: boolean
    status: FirmState
    caLicenceNo: string | null
    businessPermitNo: string | null
    requestNote: string | null
    requestedAt: string | null
    decidedAt: string | null
    decisionNote: string | null
    displayName: string
    phone: string | null
    activeRiders: number
    onlineRiders: number
    liveJobs: number
    doneLast24h: number
    dueKes: Money
    comingKes: Money
    releaseAfterHours: number
    rates: Rate[]
}

export interface FirmRider {
    id: string
    name: string | null
    username: string | null
    phone: string | null
    vehicleKind: VehicleKind
    vehicleLabel: string
    plate: string
    status: 'invited' | 'active' | 'suspended'
    statusNote: string | null
    online: boolean
    locationAt: string | null
    deliveries: number
    rating: number | null
    addedAt: string
    onAJob: boolean
}

export interface Place {
    address: string
    notes: string | null
    latitude: number
    longitude: number
    name?: string | null
    phone?: string | null
}

export interface Job {
    id: string
    code: string
    kind: 'parcel' | 'food'
    status: string
    statusText: string
    pickup: Place
    drop: Place
    receiverName: string
    size: string
    vehicleLabel: string
    description: string
    fragile: boolean
    km: Money
    earnsKes: Money
    senderName: string | null
    acceptedAt: string | null
    pickedUpAt: string | null
    deliveredAt: string | null
    returnReason: string | null
    cancelReason: string | null
    rating: number | null
    review: string | null
    createdAt: string
    rider?: { id: string; name: string | null; plate: string | null; phone?: string | null }
}

export interface Earnings {
    dueKes: Money
    comingKes: Money
    howPaid: string
    items: { jobId: string; code: string; amountKes: Money; remainingKes: Money; payableAt: string | null; paidOut: boolean; riderName: string | null; doneAt: string | null }[]
}

export const deliveryApi = {
    status: () => get<FirmStatus>(F),
    profile: (displayName: string, phone: string) => put<FirmStatus>(`${F}/profile`, { displayName, phone: phone || undefined }),
    request: (b: { caLicenceNo: string; businessPermitNo: string; note?: string }) => post<FirmStatus>(`${F}/request`, b),
    withdraw: () => post<FirmStatus>(`${F}/withdraw`),
    riders: () => get<{ riders: FirmRider[] }>(`${F}/riders`).then((r) => r.riders),
    invite: (b: { who: string; vehicleKind: VehicleKind; plate: string }) => post<{ invited: boolean; name: string | null }>(`${F}/riders`, b),
    suspend: (id: string, reason: string) => post<{ riders: FirmRider[] }>(`${F}/riders/${id}/suspend`, { reason }).then((r) => r.riders),
    reinstate: (id: string) => post<{ riders: FirmRider[] }>(`${F}/riders/${id}/reinstate`).then((r) => r.riders),
    remove: (id: string) => post<{ riders: FirmRider[] }>(`${F}/riders/${id}/remove`).then((r) => r.riders),
    jobs: (status: 'live' | 'done' | 'all') => get<{ jobs: Job[] }>(`${F}/jobs?status=${status}`).then((r) => r.jobs),
    earnings: () => get<Earnings>(`${F}/earnings`),
}

export const JOB_COLOR: Record<string, 'green' | 'amber' | 'red' | 'zinc' | 'blue'> = {
    assigned: 'blue',
    picked_up: 'amber',
    returning: 'amber',
    delivered: 'green',
    returned: 'zinc',
    cancelled: 'red',
}
