/**
 * Schools: guardians in the app and fee accounts (/api/schools, backend
 * src/education/guardians.rs and fees.rs). The rest of education is GraphQL.
 *
 * Each student has one fee account: a running balance, not invoices. Billing a term
 * posts the term's fees as charges; payments, credits (bursaries, discounts after
 * billing) and refunds are lines too. Parents pay in the Spreang app or by Kastaem's
 * paybill with the student's account number.
 */

import { get, post, put } from './api'

const O = '/api/schools/office'

export interface SchoolStatus {
    institutionId: string
    name: string
    permissions: { admin: boolean; students: boolean; fees: boolean; pickups?: boolean; grades?: boolean }
    paybill: string | null
}

export type InviteStatus = 'none' | 'invited' | 'accepted' | 'declined'

export interface Guardian {
    id: string
    fullName: string
    phone: string
    email: string | null
    relationship: string
    isPrimary: boolean
    canPayFees: boolean
    canPickup: boolean
    receivesNotices: boolean
    inviteStatus: InviteStatus
    /** Their Kastaem username, once invited */
    account: string | null
    accountName: string | null
    invitedAt: string | null
}

export interface KastaemFee {
    feeKes: number
    payerPays: boolean
    totalKes: number
    passedOnKes: number
}

export interface FeePayment {
    id: string
    receiptNo: string
    method: 'mpesa' | 'card' | 'wallet' | 'paybill' | 'cash' | 'bank' | 'cheque'
    amountKes: number
    status: 'pending' | 'paid' | 'failed' | 'refunded'
    reference: string | null
    payerName: string | null
    failure: string | null
    paidAt: string | null
    paidOn: string | null
    createdAt: string
    studentId: string
    studentName?: string
    /** Came through Kastaem (and can be refunded the same way) rather than recorded by the school */
    throughKastaem: boolean
    refund: 'due' | 'sent' | null
    kastaemFee: KastaemFee
}

export interface FeeLine {
    id: string
    kind: 'charge' | 'debit' | 'payment' | 'credit' | 'refund'
    amountKes: number
    description: string
    academicYear: string | null
    term: string | null
    paymentId: string | null
    at: string
    /** Adds to what's owed */
    owed: boolean
    balanceKes: number
}

export interface FeeStatement {
    studentId: string
    name: string
    admissionNo: string
    gradeLevel: string | null
    classSection: string | null
    schoolName: string
    accountNo: string
    paybill: string | null
    /** Above zero: owed. Below: in credit. */
    balanceKes: number
    lines: FeeLine[]
    payments: FeePayment[]
    guardians?: Guardian[]
}

export interface FeeAccountRow {
    studentId: string
    name: string
    admissionNo: string
    gradeLevel: string | null
    classSection: string | null
    accountNo: string | null
    balanceKes: number
    lastPaidAt: string | null
}

export interface FeeOverview {
    owedKes: number
    creditKes: number
    studentsOwing: number
    students: number
    billedKes: number
    unbilledAssignments: number
    last30Days: { throughKastaemKes: number; recordedKes: number }
    paybill: string | null
    refundsDue: { id: string; amountKes: number; reason: string; failure: string | null; studentName: string }[]
    recent: FeePayment[]
}

const q = (o: Record<string, string | boolean | undefined | null>) => {
    const p = new URLSearchParams()
    Object.entries(o).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && v !== false && p.set(k, String(v)))
    const s = p.toString()
    return s ? `?${s}` : ''
}

export const schoolApi = {
    status: () => get<SchoolStatus>(`${O}/status`),

    guardians: (studentId: string) => get<{ guardians: Guardian[] }>(`${O}/students/${studentId}/guardians`).then((r) => r.guardians),
    addGuardian: (
        studentId: string,
        body: { phoneOrUsername: string; fullName?: string; relationship: string; isPrimary?: boolean; canPayFees?: boolean; canPickup?: boolean; receivesNotices?: boolean },
    ) => post<{ guardians: Guardian[] }>(`${O}/students/${studentId}/guardians`, body).then((r) => r.guardians),
    inviteGuardian: (id: string, phoneOrUsername?: string) => post<{ guardians: Guardian[] }>(`${O}/guardians/${id}/invite`, { phoneOrUsername }).then((r) => r.guardians),
    guardianSwitches: (id: string, body: Partial<Pick<Guardian, 'canPayFees' | 'canPickup' | 'receivesNotices' | 'isPrimary'>>) =>
        put<{ guardians: Guardian[] }>(`${O}/guardians/${id}`, body).then((r) => r.guardians),

    overview: (academicYear?: string, term?: string) => get<FeeOverview>(`${O}/fees/overview${q({ academicYear, term })}`),
    accounts: (f: { q?: string; grade?: string; owing?: boolean }) => get<{ accounts: FeeAccountRow[] }>(`${O}/fees/accounts${q(f)}`).then((r) => r.accounts),
    account: (studentId: string) => get<FeeStatement>(`${O}/fees/accounts/${studentId}`),
    /** term: the AcademicTermEnum name (TERM_1); sent the way the database spells it (term_1) */
    bill: (academicYear: string, term: string, gradeLevel?: string) =>
        post<{ students: number; charges: number; totalKes: number }>(`${O}/fees/bill`, { academicYear, term: term.toLowerCase(), gradeLevel: gradeLevel || undefined }),
    adjust: (studentId: string, kind: 'credit' | 'debit', amountKes: number, description: string) =>
        post<FeeStatement>(`${O}/fees/accounts/${studentId}/adjust`, { kind, amountKes, description }),
    record: (studentId: string, body: { amountKes: number; method: 'cash' | 'bank' | 'cheque'; reference?: string; paidOn?: string; payerName?: string }) =>
        post<FeePayment>(`${O}/fees/accounts/${studentId}/record`, body),
    payments: (from?: string, to?: string) => get<{ from: string; to: string; totalKes: number; payments: FeePayment[] }>(`${O}/fees/payments${q({ from, to })}`),
    refund: (paymentId: string, reason: string) => post<FeeStatement & { refundId: string }>(`${O}/fees/payments/${paymentId}/refund`, { reason }),
    refundSent: (refundId: string, method: 'mpesa' | 'bank' | 'cash', reference: string) => post(`${O}/fees/refunds/${refundId}/sent`, { method, reference }),
}

export const METHOD_LABEL: Record<FeePayment['method'], string> = {
    mpesa: 'M-Pesa',
    card: 'Card',
    wallet: 'Kastaem wallet',
    paybill: 'Paybill',
    cash: 'Cash',
    bank: 'Bank',
    cheque: 'Cheque',
}

export const RELATIONSHIPS = ['mother', 'father', 'guardian', 'grandparent', 'aunt', 'uncle', 'sibling', 'foster_parent', 'sponsor', 'other']
export const relationshipLabel = (r: string) => (r.charAt(0).toUpperCase() + r.slice(1)).replace(/_/g, ' ')
