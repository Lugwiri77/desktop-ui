/**
 * Public transport, for operators (matatu saccos, bus and shuttle companies, owners):
 * /api/transport/office (backend src/transport/office.rs, parcels.rs).
 */

import { del, get, post, put } from './api'

const B = '/api/transport/office'

export type OperatorKind = 'sacco' | 'company' | 'owner'
export type VehicleKind = 'matatu' | 'minibus' | 'bus' | 'shuttle' | 'other'
export type VehicleStatus = 'active' | 'off_road' | 'retired'

export interface TransportStatus {
    businessName: string
    enabled: boolean
    eligible: boolean
    notEligibleMessage: string | null
    permissions: { admin: boolean; manage: boolean; dispatch: boolean; parcels: boolean; settlements: boolean; tickets?: boolean }
    request: {
        id: string
        operatorKind: OperatorKind
        operatorName: string
        ntsaLicenceNo: string
        registrationNo: string | null
        status: 'pending' | 'approved' | 'declined' | 'withdrawn'
        fleetSize: number
        note: string | null
        declineReason: string | null
        createdAt: string
        decidedAt: string | null
    } | null
    operator: {
        displayName: string
        operatorKind: OperatorKind
        registrationNo: string | null
        ntsaLicenceNo: string
        supportPhone: string | null
        parcelsEnabled: boolean
        crewCanStartShifts: boolean
        allowOtherAmount: boolean
    } | null
    counts: { vehicles: number; routes: number; crew: number; openShifts: number; toConfirm: number }
    faresEnabled: boolean
    refundWindowHours: number
    releaseAfterHours: number
}

export interface Vehicle {
    id: string
    plate: string
    plateShown: string
    fleetNumber: string | null
    nickname: string | null
    kind: VehicleKind
    seats: number
    ownerName: string | null
    ownerPhone: string | null
    defaultRouteId: string | null
    defaultRouteName: string | null
    inspectionExpiresOn: string | null
    insuranceExpiresOn: string | null
    papersDue: boolean
    status: VehicleStatus
    openShiftId: string | null
    lastScannedAt: string | null
    scans: number | null
    todayKes: string
    /** The owner's linked Kastaem account (name · @username), when linked */
    ownerAccount: string | null
}

export interface VehicleInput {
    plate: string
    fleetNumber?: string | null
    nickname?: string | null
    kind: VehicleKind
    seats: number
    ownerName?: string | null
    ownerPhone?: string | null
    defaultRouteId?: string | null
    inspectionExpiresOn?: string | null
    insuranceExpiresOn?: string | null
    /** Phone number or username of the owner's Kastaem account; '' unlinks; left out: unchanged */
    ownerAccount?: string
}

export interface VehicleQr {
    vehicleId: string
    plate: string
    plateShown: string
    operatorName: string
    fleetNumber: string | null
    nickname: string | null
    svg: string
    replaced: boolean
    worksNow: boolean
}

export interface RouteSummary {
    id: string
    code: string | null
    name: string
    active: boolean
    stages: number
    fares: number
    pairs: number
    adjusting: boolean
    adjustKes: number
    adjustUntil: string | null
}

export interface PeakWindow {
    days: number[]
    from: string
    to: string
}

export interface Stage {
    id: string
    name: string
    position: number
    latitude: number | null
    longitude: number | null
    /** Minutes after leaving the first stage (booked trips' times) */
    minutesFromStart?: number | null
}

export interface Fare {
    fromStageId: string
    toStageId: string
    fareKes: string
    peakFareKes: string | null
    nowKes: string
}

export interface Route {
    id: string
    code: string | null
    name: string
    active: boolean
    peakWindows: PeakWindow[]
    peakNow: boolean
    adjustKes: number
    adjustUntil: string | null
    adjustReason: string | null
    stages: Stage[]
    fares: Fare[]
}

export interface RouteInput {
    code?: string | null
    name: string
    peakWindows: PeakWindow[]
    active: boolean
    stages: { id?: string; name: string; latitude?: number | null; longitude?: number | null; minutesFromStart?: number | null }[]
    defaultFareKes?: number | null
}

export interface CrewMember {
    id: string
    personId: string
    firstName: string
    lastName: string
    username: string | null
    phone: string | null
    photoUrl: string | null
    role: 'driver' | 'conductor'
    status: 'invited' | 'active' | 'suspended'
    badgeNo: string | null
    badgeExpiresOn: string | null
    licenceNo: string | null
    licenceExpiresOn: string | null
    papersDue: boolean
    invitedAt: string
    joinedAt: string | null
    openShiftId: string | null
    onPlate: string | null
}

export interface CrewInput {
    role: 'driver' | 'conductor'
    badgeNo?: string | null
    badgeExpiresOn?: string | null
    licenceNo?: string | null
    licenceExpiresOn?: string | null
}

export interface ShiftRow {
    id: string
    plate: string
    plateShown: string
    nickname: string | null
    routeName: string | null
    status: 'open' | 'closed' | 'confirmed'
    startedAt: string
    endedAt: string | null
    driver: string | null
    conductor: string | null
    cashKes: string
    expensesKes: string
    cashReceivedKes: string | null
    appKes: string
    appPassengers: number
    closedBy: 'staff' | 'crew' | 'system' | null
    cashDueKes: string
}

export interface Expense {
    kind: 'fuel' | 'stage' | 'repairs' | 'parking' | 'other'
    amountKes: number
    note?: string | null
}

export interface ShiftDetail {
    id: string
    vehicleId: string
    plate: string
    plateShown: string
    nickname: string | null
    route: Route | null
    status: 'open' | 'closed' | 'confirmed'
    startedAt: string
    endedAt: string | null
    driver: string | null
    conductor: string | null
    fares: { id: string; paidAt: string | null; amountKes: string; passengers: number; fromStage: string | null; toStage: string | null; code: string; method: string; status: string }[]
    totals: { paidKes: string; fares: number; passengers: number }
    close: { cashKes: string; cashPassengers: number | null; expenses: Expense[]; expensesKes: string; note: string | null; by: string | null }
    confirm: { cashReceivedKes: string | null; note: string | null; at: string | null }
    parcels: { id: string; trackingCode: string; origin: string; destination: string; description: string; status: string }[]
}

export interface FarePayment {
    id: string
    createdAt: string
    paidAt: string | null
    plate: string
    plateShown: string
    fromStage: string | null
    toStage: string | null
    passengers: number
    amountKes: string
    feeKes: string
    feeBorneBy: 'payer' | 'earner'
    method: 'wallet' | 'mpesa' | 'card'
    status: 'pending' | 'paid' | 'failed' | 'refunded'
    code: string
    receipt: string | null
    refundedKes: string
    payerFirstName: string
    refund: 'due' | 'sent' | null
    refundProblem: string | null
    routeName: string | null
    canRefund: boolean
}

export interface Payments {
    from: string
    to: string
    payments: FarePayment[]
    totals: { paidKes: string; kastaemFeesKes: string; toReceiveKes: string }
}

export interface Report {
    from: string
    to: string
    totals: { appKes: string; cashKes: string; expensesKes: string; netKes: string; passengers: number; payments: number; appShare: string }
    byDay: { date: string; appKes: string; payments: number; passengers: number }[]
    byVehicle: { plate: string; appKes: string; shifts: number; cashKes: string; expensesKes: string }[]
    byRoute: { route: string; appKes: string; passengers: number }[]
    byHour: { hour: number; passengers: number }[]
    expenses: { kind: string; amountKes: string }[]
    kastaem: { waitingKes: string; dueKes: string; paidOutKes: string }
    parcels: Record<string, number>
}

export type ParcelStatus = 'received' | 'loaded' | 'arrived' | 'collected' | 'returned' | 'cancelled'

export interface ParcelRow {
    id: string
    trackingCode: string
    senderName: string
    receiverName: string
    origin: string
    destination: string
    description: string
    feeKes: string
    payment: 'unpaid' | 'pending' | 'cash' | 'mpesa'
    status: ParcelStatus
    plate: string | null
    createdAt: string
}

export interface Parcel extends Omit<ParcelRow, 'plate'> {
    plate: string | null
    senderPhone: string
    receiverPhone: string
    weightKg: string | null
    declaredValueKes: string | null
    feePaidBy: 'sender' | 'receiver'
    receipt: string | null
    collectedByName: string | null
    collectedAt: string | null
    events: { status: string; by: string; note: string | null; at: string }[]
    /** Only when just taken in: give it to the sender for the receiver */
    collectCode?: string
    receiverNotified?: boolean
}

export interface ParcelInput {
    senderName: string
    senderPhone: string
    receiverName: string
    receiverPhone: string
    origin: string
    destination: string
    description: string
    weightKg?: number | null
    declaredValueKes?: number | null
    feeKes: number
    feePaidBy: 'sender' | 'receiver'
    payment: 'cash' | 'mpesa' | 'unpaid'
    phoneNumber?: string | null
}

export interface LiveVehicle {
    shiftId: string
    plateShown: string
    nickname: string | null
    routeName: string | null
    startedAt: string
    driver: string | null
    conductor: string | null
    position: import('@/app/components/live-vehicles').LivePosition | null
    speeding: boolean
    overLimit: number
    topSpeedKmh: number | null
}

export const transportApi = {
    status: () => get<TransportStatus>(`${B}/status`),
    request: (body: { operatorKind: OperatorKind; operatorName: string; registrationNo?: string; ntsaLicenceNo: string; fleetSize: number; note?: string }) =>
        post<{ id: string }>(`${B}/request`, body),
    withdraw: () => post(`${B}/request/withdraw`),
    profile: (body: { displayName: string; supportPhone?: string | null; parcelsEnabled: boolean; crewCanStartShifts: boolean; allowOtherAmount: boolean }) =>
        put<TransportStatus>(`${B}/profile`, body),

    vehicles: () => get<{ vehicles: Vehicle[] }>(`${B}/vehicles`).then((r) => r.vehicles),
    addVehicle: (v: VehicleInput) => post<{ id: string }>(`${B}/vehicles`, v),
    editVehicle: (id: string, v: VehicleInput) => put<{ id: string; codeReplaced: boolean }>(`${B}/vehicles/${id}`, v),
    vehicleStatus: (id: string, status: VehicleStatus) => post(`${B}/vehicles/${id}/status`, { status }),
    qr: (id: string) => get<VehicleQr>(`${B}/vehicles/${id}/qr`),
    replaceQr: (id: string) => post<VehicleQr>(`${B}/vehicles/${id}/qr/replace`),

    routes: () => get<{ routes: RouteSummary[] }>(`${B}/routes`).then((r) => r.routes),
    route: (id: string) => get<Route>(`${B}/routes/${id}`),
    addRoute: (r: RouteInput) => post<Route>(`${B}/routes`, r),
    editRoute: (id: string, r: RouteInput) => put<Route>(`${B}/routes/${id}`, r),
    saveFares: (id: string, fares: { fromStageId: string; toStageId: string; fareKes: number | null; peakFareKes: number | null }[]) =>
        put<Route>(`${B}/routes/${id}/fares`, { fares }),
    adjust: (id: string, adjustKes: number, hours: number, reason?: string) => post<Route>(`${B}/routes/${id}/adjust`, { adjustKes, hours, reason }),

    crew: () => get<{ crew: CrewMember[] }>(`${B}/crew`).then((r) => r.crew),
    invite: (body: CrewInput & { phoneOrUsername: string }) => post<{ id: string; firstName: string }>(`${B}/crew`, body),
    editCrew: (id: string, body: CrewInput) => put(`${B}/crew/${id}`, body),
    crewStatus: (id: string, status: 'active' | 'suspended' | 'removed') => post(`${B}/crew/${id}/status`, { status }),

    shifts: (status?: string) => get<{ shifts: ShiftRow[] }>(`${B}/shifts${status ? `?status=${status}` : ''}`).then((r) => r.shifts),
    shift: (id: string) => get<ShiftDetail>(`${B}/shifts/${id}`),
    live: () => get<{ vehicles: LiveVehicle[]; speedLimitKmh: number }>(`${B}/live`),
    dispatch: (body: { vehicleId: string; routeId?: string | null; driverId?: string | null; conductorId?: string | null }) => post<ShiftDetail>(`${B}/shifts`, body),
    closeShift: (id: string, body: { cashKes: number; cashPassengers?: number | null; expenses: Expense[]; note?: string | null }) =>
        post<ShiftDetail>(`${B}/shifts/${id}/close`, body),
    confirmShift: (id: string, cashReceivedKes: number, note?: string) => post<ShiftDetail>(`${B}/shifts/${id}/confirm`, { cashReceivedKes, note }),

    payments: (q: { from?: string; to?: string; vehicleId?: string; status?: string; q?: string }) => {
        const p = new URLSearchParams(Object.entries(q).filter(([, v]) => !!v) as [string, string][])
        return get<Payments>(`${B}/payments?${p}`)
    },
    refund: (id: string, reason: string) => post<{ refundId: string; status: string; method: string | null; problem: string | null }>(`${B}/payments/${id}/refund`, { reason }),

    reports: (from: string, to: string) => get<Report>(`${B}/reports?from=${from}&to=${to}`),

    parcels: (status?: string, q?: string) => {
        const p = new URLSearchParams()
        if (status) p.set('status', status)
        if (q) p.set('q', q)
        return get<{ parcels: ParcelRow[]; counts: Record<string, number>; canHandle: boolean }>(`${B}/parcels?${p}`)
    },
    parcel: (id: string) => get<Parcel>(`${B}/parcels/${id}`),
    addParcel: (p: ParcelInput) => post<Parcel>(`${B}/parcels`, p),
    parcelStatus: (id: string, status: 'loaded' | 'arrived' | 'returned' | 'cancelled', vehicleId?: string, note?: string) =>
        post<Parcel>(`${B}/parcels/${id}/status`, { status, vehicleId, note }),
    collectParcel: (id: string, code: string, name?: string) => post<Parcel>(`${B}/parcels/${id}/collect`, { code, name }),
    payParcel: (id: string, how: 'cash' | 'mpesa', phoneNumber?: string) => post<Parcel>(`${B}/parcels/${id}/pay`, { how, phoneNumber }),
}

// ---------------------------------------------------------------------------------
// Owner settlements (backend src/transport/settle.rs): the sacco takes its levy and
// deductions from each vehicle's day, pays the crew, and the owner gets the rest.
// ---------------------------------------------------------------------------------

export type LevyKind = 'none' | 'per_day' | 'percent'
export type CrewPayKind = 'none' | 'per_shift' | 'percent'
export type DeductionKind = 'loan' | 'savings' | 'fine' | 'insurance' | 'other'
export type StatementStatus = 'paying' | 'kept' | 'settled_outside' | 'nothing'
export type SharePayment = 'waiting' | 'sending' | 'paid'

export interface PayRule {
    levyKind: LevyKind
    levyAmount: number
    driverPayKind: CrewPayKind
    driverPayAmount: number
    conductorPayKind: CrewPayKind
    conductorPayAmount: number
    /** true when it's this vehicle's own rule, not the sacco default */
    own: boolean
    summary: string
}

export type PayRuleInput = Omit<PayRule, 'own' | 'summary'> & { vehicleId?: string }

export interface Deduction {
    id: string
    vehicleId: string
    plate: string
    plateShown: string
    kind: DeductionKind
    label: string
    amountKes: number
    repeats: boolean
    totalKes: number | null
    takenKes: number
    startsOn: string
    endsOn: string | null
    status: 'active' | 'done' | 'cancelled'
    createdAt: string
}

export interface DeductionInput {
    vehicleId: string
    kind: DeductionKind
    label: string
    amountKes: number
    repeats: boolean
    totalKes?: number | null
    startsOn?: string | null
    endsOn?: string | null
}

export interface SettlementVehicle {
    id: string
    plate: string
    plateShown: string
    nickname: string | null
    ownerName: string | null
    ownerAccount: string | null
    status: VehicleStatus
    owedKes: number
    lastSettled: string | null
    rule: PayRule
}

export interface SettlementOverview {
    settleOwners: boolean
    settleSince: string | null
    operatorKind: OperatorKind
    releaseAfterHours: number
    defaultRule: PayRule
    vehicles: SettlementVehicle[]
    deductions: Deduction[]
}

export interface StatementLine {
    kind: 'levy' | 'deduction' | 'carried' | 'crew'
    label: string
    amountKes: number
    cashKes?: number
    dueKes?: number
}

export interface CrewPayRow {
    id: string
    role: 'driver' | 'conductor'
    name: string
    dueKes: number
    paidKes: number
    cashKes: number
    shiftId: string | null
    payment: SharePayment
}

export interface OwnerStatement {
    id: string
    vehicleId: string
    day: string
    dayShown: string
    plate: string
    plateShown: string
    ownerName: string | null
    fares: number
    shifts: number
    takingsKes: number
    levyKes: number
    deductionsKes: number
    carriedInKes: number
    saccoKes: number
    crewPayKes: number
    crewCashKes: number
    ownerKes: number
    carriedOutKes: number
    cashKes: number
    lines: StatementLine[]
    status: StatementStatus
    note: string | null
    markedAt: string | null
    ownerPayment: SharePayment | null
    crewPay?: CrewPayRow[]
}

export interface StatementList {
    from: string
    to: string
    totals: { takingsKes: number; saccoKes: number; crewPayKes: number; crewCashKes: number; ownerKes: number }
    statements: OwnerStatement[]
}

const S = `${B}/settlements`

export const settlementsApi = {
    overview: () => get<SettlementOverview>(S),
    setOn: (settleOwners: boolean) => put<{ settleOwners: boolean }>(`${S}/settings`, { settleOwners }),
    saveRule: (r: PayRuleInput) => put<PayRule>(`${S}/rules`, r),
    dropRule: (vehicleId: string) => del<{ ok: boolean }>(`${S}/rules/${vehicleId}`),
    addDeduction: (d: DeductionInput) => post<{ id: string }>(`${S}/deductions`, d),
    cancelDeduction: (id: string) => post<{ ok: boolean }>(`${S}/deductions/${id}/cancel`, {}),
    statements: (from: string, to: string, vehicleId?: string) => {
        const p = new URLSearchParams({ from, to })
        if (vehicleId) p.set('vehicleId', vehicleId)
        return get<StatementList>(`${S}/statements?${p}`)
    },
    statement: (id: string) => get<OwnerStatement>(`${S}/statements/${id}`),
    markSettled: (id: string, note: string) => post<OwnerStatement>(`${S}/statements/${id}/settled`, { note }),
}

export const kes = (v: string | number | null | undefined) =>
    v == null ? '' : `KES ${Number(v).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`

export const OPERATOR_KIND_LABEL: Record<OperatorKind, string> = {
    sacco: 'Sacco (members own the vehicles)',
    company: 'Transport company',
    owner: 'Individual owner',
}

export const VEHICLE_KIND_LABEL: Record<VehicleKind, string> = {
    matatu: 'Matatu (14-seater)',
    minibus: 'Minibus (25–33 seats)',
    bus: 'Bus',
    shuttle: 'Shuttle',
    other: 'Other',
}
