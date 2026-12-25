/**
 * The school gate (/api/schools, backend src/education/gate.rs).
 *
 * The server decides who may take a child out: a guardian the school lets collect them,
 * an authorised pickup person at an allowed time, someone with a guardian's pickup pass
 * for today, someone a guardian approved with the approval code, or, for a boarder, only
 * a leave-out both the school and a guardian approved. A child old enough (or set to
 * "may leave alone") needs nobody. Fees never show at the gate.
 */

import { get, post, put } from './api'

const G = '/api/schools/gate'
const O = '/api/schools/office'

export type CollectorKind = 'guardian' | 'pickup' | 'pass' | 'approved' | 'leave_out' | 'bus'

export interface Collector {
    kind: CollectorKind
    id: string | null
    name: string
    phone: string | null
    relationship: string | null
    /** "•••• 678", to compare with the ID they show */
    idNumber: string | null
    photoUrl: string | null
    allowedNow: boolean
    note: string | null
    vehicle?: string | null
}

export interface GateCard {
    studentId: string
    name: string
    firstName: string
    photoUrl: string | null
    class: string
    admissionNo: string
    isBoarder: boolean
    status: 'in' | 'left' | 'not_in'
    inAt: string | null
    outAt: string | null
    collectedBy: string | null
    mustBeCollected: boolean
    collectors: Collector[]
    canLeave: boolean
    blocked: string | null
    medical: { allergies: string | null; emergencyNotes: string | null } | null
}

export interface ScanResult {
    kind: 'student' | 'pass' | 'person'
    passId?: string
    passProblem?: string | null
    card?: GateCard
    person?: { name: string; photoUrl: string | null }
    children?: { collector: { kind: CollectorKind; id: string }; card: GateCard }[]
}

export interface GateSearchRow {
    studentId: string
    name: string
    class: string
    admissionNo: string
    photoUrl: string | null
    status: GateCard['status']
    isBoarder: boolean
}

export interface PickupPass {
    id: string
    studentId: string
    childName: string
    collectorName: string
    collectorPhone: string | null
    relationship: string | null
    onKastaem: boolean
    validOnText: string
    code: string
    status: 'active' | 'used' | 'cancelled' | 'expired'
    usedAt: string | null
    issuedBy: string
}

export interface LeaveOut {
    id: string
    studentId: string
    studentName: string
    class: string | null
    reason: string
    leavesAt: string
    returnsAt: string
    leavesText: string
    returnsText: string
    collectorName: string | null
    requestedBy: 'guardian' | 'school'
    schoolStatus: 'pending' | 'approved' | 'declined'
    guardianStatus: 'pending' | 'approved' | 'declined'
    status: 'requested' | 'approved' | 'declined' | 'cancelled' | 'out' | 'returned'
    guardianName: string | null
    late: boolean
}

export interface SmallKid {
    studentId: string
    name: string
    class: string
    photoUrl: string | null
    inAt: string | null
    status: GateCard['status']
}

export interface GateToday {
    dayText: string
    classes: { gradeLevel: string; classSection: string | null }[]
    inSchool: number
    leftToday: number
    boarders: number
    students: number
    pickupWindow: { start: string | null; end: string | null }
    latePickups: SmallKid[]
    notInClass: SmallKid[]
    passes: PickupPass[]
    leaveOuts: LeaveOut[]
    permissions: { pickups: boolean }
}

export type Mark = 'present' | 'absent' | 'late' | 'excused'

export interface RegisterRow {
    studentId: string
    name: string
    photoUrl: string | null
    admissionNo: string
    classSection: string | null
    gateIn: string | null
    gateOut: string | null
    isBoarder: boolean
    mark: Mark | null
    note: string | null
    flag: string | null
}

export interface StudentGate {
    studentId: string
    name: string
    isBoarder: boolean
    requiresGuardian: boolean | null
    canSelfCheckout: boolean | null
    mustBeCollected: boolean
    age: number
    minorAge: number
    /** What to print on the student's card as a QR */
    cardCode: string | null
}

const q = (o: Record<string, string | undefined>) => {
    const p = Object.entries(o).filter(([, v]) => v)
    return p.length ? '?' + p.map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&') : ''
}

export const gateApi = {
    scan: (code: string) => post<ScanResult>(`${G}/scan`, { code }),
    search: (text: string) => get<{ students: GateSearchRow[] }>(`${G}/search${q({ q: text })}`).then((r) => r.students),
    card: (studentId: string) => get<GateCard>(`${G}/students/${studentId}`),
    checkIn: (studentId: string) => post<{ message: string; already: boolean; card: GateCard }>(`${G}/students/${studentId}/in`),
    checkOut: (studentId: string, body: { kind: CollectorKind | 'self' | 'named'; id?: string | null; name?: string; relationship?: string; idChecked?: boolean }) =>
        post<{ message: string; card: GateCard }>(`${G}/students/${studentId}/out`, body),

    today: () => get<GateToday>(`${O}/gate/today`),
    register: (gradeLevel: string, classSection?: string, day?: string) =>
        get<{ dayText: string; canMark: boolean; students: RegisterRow[] }>(`${O}/register${q({ gradeLevel, classSection, day })}`),
    mark: (marks: { studentId: string; status: Mark; note?: string }[], day?: string) =>
        post<{ marked: number; notInClass: { studentId: string; name: string }[] }>(`${O}/register`, { day, marks }),
    leaveOuts: (all = false) => get<{ leaveOuts: LeaveOut[] }>(`${O}/leave-outs${all ? '?status=all' : ''}`).then((r) => r.leaveOuts),
    newLeaveOut: (body: { studentId: string; reason: string; leavesAt: string; returnsAt: string; collectorName?: string }) => post<LeaveOut>(`${O}/leave-outs`, body),
    answerLeaveOut: (id: string, answer: 'approve' | 'decline' | 'cancel') => post<LeaveOut>(`${O}/leave-outs/${id}/${answer}`),
    studentGate: (studentId: string) => get<StudentGate>(`${O}/students/${studentId}/gate`),
    setStudentGate: (studentId: string, body: { isBoarder?: boolean; requiresGuardian?: boolean | null; canSelfCheckout?: boolean | null }) =>
        put<StudentGate>(`${O}/students/${studentId}/gate`, body),
    newCard: (studentId: string) => post<StudentGate>(`${O}/students/${studentId}/card`),
}

export const COLLECTOR_LABEL: Record<CollectorKind, string> = {
    guardian: 'Guardian',
    pickup: 'Pickup person',
    pass: 'Pickup pass',
    approved: 'Approved with code',
    leave_out: 'Leave-out',
    bus: 'School bus',
}

export const LEAVE_STATUS: Record<LeaveOut['status'], string> = {
    requested: 'Waiting',
    approved: 'Approved',
    declined: 'Declined',
    cancelled: 'Cancelled',
    out: 'Out',
    returned: 'Back',
}
