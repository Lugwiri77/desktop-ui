/**
 * School transport (/api/schools/office/transport, backend src/education/transport.rs).
 *
 * The office sets up vehicles and routes (stops in order, a driver and an attendant on their
 * personal Kastaem accounts) and puts each day scholar on a route and stop, separately for
 * the morning and evening runs. The crew run each trip in the phone app; the guardians are
 * told when the child boards and gets off, and the gate records the bus as the collector.
 */

import { get, post, put } from './api'
import type { LivePosition } from '@/app/components/live-vehicles'

const T = '/api/schools/office/transport'

export type Run = 'morning' | 'evening'

export interface Vehicle {
    id: string
    registration: string
    label: string | null
    capacity: number
    operatorName: string | null
    operatorPhone: string | null
    isActive: boolean
}

export interface Crew {
    id: string
    name: string
    phone: string | null
}

export interface Stop {
    id?: string
    name: string
    position?: number
    morningTime: string | null
    eveningTime: string | null
    /** Set here, or learnt the first time a child gets on or off there (backend tracking) */
    latitude?: number | null
    longitude?: number | null
}

export interface LiveTrip {
    tripId: string
    route: string
    run: Run
    vehicle: string | null
    startedAt: string
    onBoard: number
    position: LivePosition | null
    overLimit: number
    topSpeedKmh: number | null
    speedLimitKmh: number
}

export interface Route {
    id: string
    name: string
    vehicleId: string | null
    vehicle: string | null
    driver: Crew | null
    attendant: Crew | null
    morningDeparts: string | null
    eveningDeparts: string | null
    isActive: boolean
    stops: Stop[]
    riders: { morning: number; evening: number }
}

export interface TripToday {
    id: string
    routeId: string
    routeName: string
    run: Run
    status: 'open' | 'done'
    startedAt: string
    endedAt: string | null
    riders: number
    boarded: number
    dropped: number
    absent: number
    onBoard: number
}

export interface TransportOffice {
    dayText: string
    vehicles: Vehicle[]
    routes: Route[]
    riders: number
    trips: TripToday[]
}

export interface Rider {
    studentId: string
    name: string
    class: string | null
    admissionNo: string
    stop: string
    mayWalkAlone: boolean
}

export interface Leg {
    routeId: string
    route: string
    stopId: string
    stop: string
    mayWalkAlone: boolean
}

export interface StudentTransport {
    studentId: string
    name: string
    mustBeCollected: boolean
    morning: Leg | null
    evening: Leg | null
}

export interface VehicleBody {
    registration?: string
    label?: string
    capacity?: number
    operatorName?: string
    operatorPhone?: string
    isActive?: boolean
}

export interface RouteBody {
    name?: string
    vehicleId?: string | null
    /** Phone number or Kastaem username; "" removes them */
    driver?: string
    attendant?: string
    morningDeparts?: string
    eveningDeparts?: string
    stops?: Stop[]
    isActive?: boolean
}

type LegBody = { routeId: string; stopId: string; mayWalkAlone?: boolean } | null

export const schoolTransportApi = {
    office: () => get<TransportOffice>(T),
    live: () => get<{ trips: LiveTrip[] }>(`${T}/live`).then((r) => r.trips),
    newVehicle: (body: VehicleBody) => post<{ id: string; registration: string }>(`${T}/vehicles`, body),
    editVehicle: (id: string, body: VehicleBody) => put<{ ok: boolean }>(`${T}/vehicles/${id}`, body),
    newRoute: (body: RouteBody) => post<Route>(`${T}/routes`, body),
    editRoute: (id: string, body: RouteBody) => put<Route>(`${T}/routes/${id}`, body),
    riders: (routeId: string, run: Run) => get<{ riders: Rider[] }>(`${T}/routes/${routeId}/riders?run=${run}`),
    student: (studentId: string) => get<StudentTransport>(`${T}/students/${studentId}`),
    setStudent: (studentId: string, body: { morning?: LegBody; evening?: LegBody }) => put<StudentTransport>(`${T}/students/${studentId}`, body),
}
