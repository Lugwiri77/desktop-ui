/** GPS trackers fitted to a fleet's vehicles (backend src/tracking.rs, docs/tracking.md) */
import { del, get, post } from './api'

export interface Tracker {
    id: string
    vehicleId: string
    uniqueId: string
    model: string | null
    simPhone: string | null
    inTraccar: boolean
    lastSeenAt: string | null
    lastSeenShown: string | null
    /** Heard from in the last 15 minutes */
    reporting: boolean
    addedAt: string
}

export interface TrackerBody {
    vehicleId: string
    uniqueId: string
    model?: string | null
    simPhone?: string | null
}

export interface TrackersApi {
    list: () => Promise<{ trackers: Tracker[]; traccarLinked: boolean }>
    fit: (b: TrackerBody) => Promise<{ id: string; inTraccar: boolean; traccarLinked: boolean }>
    remove: (id: string) => Promise<unknown>
}

/** base: '/api/schools/office/transport' or '/api/transport/office' */
export const trackersApi = (base: string): TrackersApi => ({
    list: () => get(`${base}/trackers`),
    fit: (b) => post(`${base}/trackers`, b),
    remove: (id) => del(`${base}/trackers/${id}`),
})

export const schoolTrackers = trackersApi('/api/schools/office/transport')
export const psvTrackers = trackersApi('/api/transport/office')
