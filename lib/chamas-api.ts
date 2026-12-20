/**
 * Chama money (backend src/chamas, REST under /api/chamas/{group}).
 *
 * Members pay contributions, fines and loan repayments through Kastaem (the same "Pay with"
 * choice as everything else). Kastaem passes the money straight on to the chama's own
 * paybill, till or bank account, or, in a merry-go-round, to the member whose turn it is.
 * Withdrawals, loans and the chama's account need two officials. Membership itself
 * (creating, inviting, roles) stays in GraphQL (lib/groups-api.ts).
 */
import { apiRequest } from '@/lib/api'
import type { PayMethod } from '@/lib/pay-options'

export type Role = 'admin' | 'chairperson' | 'treasurer' | 'secretary' | 'member'
export type Frequency = 'daily' | 'weekly' | 'monthly' | 'quarterly'

export interface PeriodLine {
    periodStart: string
    label: string
    dueKes: number
    paidKes: number
    shortKes: number
}

export interface Statement {
    memberId: string
    name: string
    role: Role
    contributionKes: number | null
    frequency: Frequency
    arrearsKes: number
    periodsMissed: number
    fineEachKes: number
    finesDueKes: number
    contributedKes: number
    loansOutstandingKes: number
    periods: PeriodLine[]
}

export interface ChamaOverview {
    id: string
    name: string
    groupType: string
    status: string
    balanceKes: number
    settings: {
        contributionKes: number | null
        frequency: Frequency
        lateFineKes: number
        maxMembers: number
        memberCount: number
        allowLoans: boolean
        loanInterestPercent: number
        periodLabel: string
    }
    me: { memberId: string; name: string; role: Role; official: boolean; canPay?: boolean }
    officials: { memberId: string; name: string; role: Role }[]
    enoughOfficials: boolean
    /** While there are fewer than three officials: why to name more */
    officialsAdvice?: string | null
    openElections?: number
    account: { method: string; label: string; waiting: boolean; usableFrom: string; failure: string | null } | null
    currentTurn: { roundId: string; name: string; periodStart: string; label: string } | null
    /** The first turn ahead, when the merry-go-round hasn't reached this period */
    nextTurn: { roundId: string; name: string; periodStart: string; label: string } | null
    waitingForOfficials: number
    nextMeeting: { id: string; title: string; scheduledAt: string; location: string | null } | null
    statement: Statement
    maxMembersAllowed: number
}

export interface ChamaPayment {
    id: string
    kind: 'contribution' | 'fine' | 'loan_repayment'
    periods: string[]
    loanId: string | null
    amountKes: number
    method: PayMethod
    status: 'pending' | 'paid' | 'failed'
    receipt: string | null
    failure: string | null
    createdAt: string
    paidAt: string | null
    checkoutUrl?: string
}

export interface Decision {
    memberId: string
    name: string
    decision: 'approve' | 'reject'
    note: string | null
    at: string
}

export interface ApprovalItem {
    kind: 'withdrawal' | 'loan' | 'account' | 'role'
    id: string
    status: string
    /** The server's words for the status (an approved account is "In use") */
    statusLabel: string
    amountKes: number | null
    title: string
    detail: string
    beneficiaryMemberId: string | null
    createdAt: string
    approvals: number
    needed: number
    decisions: Decision[]
    canDecide: boolean
    /** What an official does next at the bank, once approved */
    next: 'send' | 'disburse' | null
    /** Kastaem paying it from the chama's float (backend chamas/auto_payouts.rs) */
    autoPayout?: { releaseAt: string; status: 'waiting' | 'released' | 'stopped'; canStop: boolean } | null
    message?: string
}

export interface Loan {
    id: string
    borrowerMemberId: string
    borrower: string
    amountKes: number
    totalKes: number
    paidKes: number
    outstandingKes: number
    monthlyKes: number
    termMonths: number
    purpose: string
    status: string
    dueDate: string | null
    disbursedAt: string | null
    mine: boolean
}

export interface Round {
    id: string
    cycle: number
    position: number
    memberId: string
    name: string
    periodStart: string
    label: string
    status: 'scheduled' | 'cancelled'
    collectedKes: number
    sentKes: number
    when: 'past' | 'now' | 'upcoming'
    mine: boolean
}

export interface Rotation {
    rounds: Round[]
    frequency: Frequency
    expectedPerTurnKes: number | null
    running: boolean
    adviceAbove: number
    warning?: string | null
}

export interface Meeting {
    id: string
    title: string
    description: string | null
    type: string
    scheduledAt: string
    durationMinutes: number | null
    location: string | null
    link: string | null
    agenda: string | null
    minutes: string | null
    status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled'
    present: number
    marked: number
    myAttendance: string | null
    attendance?: { memberId: string; name: string; status: string; note: string | null }[]
    official?: boolean
}

export interface LedgerEntry {
    direction: 'in' | 'out'
    id: string
    amountKes: number
    kind: string
    method: string | null
    reference: string | null
    who: string
    at: string
}

export interface Ledger {
    entries: LedgerEntry[]
    toAccount: { id: string; amountKes: number; method: string; to: string | null; status: string; reference: string | null; at: string }[]
    onTheWayKes: number
}

export interface AccountInput {
    /** wallet: the chama's Kastaem wallet, its float (only when walletOffered) */
    method: 'paybill' | 'till' | 'bank' | 'wallet'
    paybill?: string
    account?: string
    till?: string
    bank?: { bank_name: string; branch?: string; account_name: string; account_number: string }
}

const base = (g: string) => `/api/chamas/${g}`

/** An election for an office: secret ballot, totals once closed (backend chamas/roles.rs) */
export interface Election {
    id: string
    role: Role
    roleLabel: string
    status: 'open' | 'closed' | 'cancelled'
    closesAt: string
    createdAt: string
    /** votes: null while voting is open */
    candidates: { memberId: string; name: string; votes: number | null }[]
    voted: number
    members: number
    /** The candidate I voted for */
    myVote: string | null
    canVote: boolean
    canCancel: boolean
    result: string | null
}

export const chamasApi = {
    overview: (g: string) => apiRequest<ChamaOverview>(base(g)),
    statements: (g: string) => apiRequest<{ statements: Statement[] }>(`${base(g)}/statements`),
    ledger: (g: string) => apiRequest<Ledger>(`${base(g)}/ledger`),
    settings: (g: string, body: Partial<{ contributionKes: number; frequency: Frequency; lateFineKes: number; maxMembers: number; allowLoans: boolean; loanInterestPercent: number }>) =>
        apiRequest<ChamaOverview>(`${base(g)}/settings`, { method: 'PUT', body }),
    pay: (g: string, body: { kind: ChamaPayment['kind']; periods?: number; amountKes?: number; loanId?: string; method?: PayMethod; phoneNumber?: string }) =>
        apiRequest<ChamaPayment>(`${base(g)}/pay`, { method: 'POST', body }),
    payment: (g: string, id: string) => apiRequest<ChamaPayment>(`${base(g)}/payments/${id}`),
    approvals: (g: string) => apiRequest<{ items: ApprovalItem[]; official: boolean }>(`${base(g)}/approvals`),
    decide: (g: string, kind: ApprovalItem['kind'], id: string, decision: 'approve' | 'reject', note?: string) =>
        apiRequest<ApprovalItem>(`${base(g)}/approvals/${kind}/${id}`, { method: 'POST', body: { decision, note } }),
    requestWithdrawal: (g: string, body: { amountKes: number; kind: string; reason: string; memberId?: string }) =>
        apiRequest<ApprovalItem>(`${base(g)}/withdrawals`, { method: 'POST', body }),
    completeWithdrawal: (g: string, id: string, reference: string) =>
        apiRequest<ApprovalItem>(`${base(g)}/withdrawals/${id}/complete`, { method: 'POST', body: { reference } }),
    loans: (g: string) => apiRequest<{ loans: Loan[] }>(`${base(g)}/loans`),
    requestLoan: (g: string, body: { amountKes: number; termMonths: number; purpose: string; guarantorIds?: string[] }) =>
        apiRequest<ApprovalItem>(`${base(g)}/loans`, { method: 'POST', body }),
    disburse: (g: string, id: string, reference: string) => apiRequest<ApprovalItem>(`${base(g)}/loans/${id}/disburse`, { method: 'POST', body: { reference } }),
    cashRepayment: (g: string, id: string, amountKes: number, reference?: string) =>
        apiRequest(`${base(g)}/loans/${id}/repayments`, { method: 'POST', body: { amountKes, reference } }),
    cashContribution: (g: string, body: { memberId: string; amountKes: number; kind?: 'regular' | 'penalty' | 'additional'; reference?: string }) =>
        apiRequest<{ ok: boolean; periodStart: string | null; toTurn: boolean }>(`${base(g)}/contributions`, { method: 'POST', body }),
    account: (g: string) => apiRequest<{ account: ChamaOverview['account']; proposal: ApprovalItem | null; official: boolean; walletOffered?: boolean }>(`${base(g)}/account`),
    proposeAccount: (g: string, body: AccountInput) => apiRequest<ApprovalItem>(`${base(g)}/account`, { method: 'PUT', body }),
    rotation: (g: string) => apiRequest<Rotation>(`${base(g)}/rotation`),
    startRotation: (g: string, memberIds: string[], start?: string) => apiRequest<Rotation>(`${base(g)}/rotation`, { method: 'POST', body: { memberIds, start } }),
    stopRotation: (g: string) => apiRequest<Rotation>(`${base(g)}/rotation`, { method: 'DELETE' }),
    meetings: (g: string) =>
        apiRequest<{ upcoming: Meeting[]; past: Meeting[]; myAttendance: { attended: number; held: number }; official: boolean }>(`${base(g)}/meetings`),
    meeting: (g: string, id: string) => apiRequest<Meeting>(`${base(g)}/meetings/${id}`),
    newMeeting: (g: string, body: { title: string; scheduledAt: string; location?: string; link?: string; agenda?: string; type?: string; durationMinutes?: number }) =>
        apiRequest<Meeting>(`${base(g)}/meetings`, { method: 'POST', body }),
    markAttendance: (g: string, id: string, marks: { memberId: string; status: string }[]) =>
        apiRequest<Meeting>(`${base(g)}/meetings/${id}/attendance`, { method: 'PUT', body: { marks } }),
    saveMinutes: (g: string, id: string, minutes: string, decisions: string[]) =>
        apiRequest<Meeting>(`${base(g)}/meetings/${id}/minutes`, { method: 'PUT', body: { minutes, decisions } }),
    cancelMeeting: (g: string, id: string) => apiRequest<Meeting>(`${base(g)}/meetings/${id}/cancel`, { method: 'POST' }),
    /** Officials propose; a second official approves (with no other official it applies at once) */
    setRole: (g: string, memberId: string, role: Role) =>
        apiRequest<{ message: string; applied: boolean }>(`${base(g)}/members/${memberId}/role`, { method: 'PUT', body: { role } }),
    elections: (g: string) => apiRequest<{ items: Election[]; official: boolean }>(`${base(g)}/elections`),
    openElection: (g: string, body: { role: Role; candidates: string[]; days?: number }) =>
        apiRequest<{ id: string; message: string }>(`${base(g)}/elections`, { method: 'POST', body }),
    vote: (g: string, id: string, candidate: string) => apiRequest<{ message: string }>(`${base(g)}/elections/${id}/vote`, { method: 'POST', body: { candidate } }),
    stopAutoPayout: (g: string, kind: 'withdrawal' | 'loan', id: string) =>
        apiRequest<{ message: string }>(`${base(g)}/auto-payouts/${kind}/${id}/stop`, { method: 'POST' }),
    cancelElection: (g: string, id: string) => apiRequest<{ message: string }>(`${base(g)}/elections/${id}/cancel`, { method: 'POST' }),
}

export type DownloadWhat = 'statement' | 'books' | 'statements' | 'member'

/**
 * Saves a statement or the books as a PDF or CSV (backend chamas/downloads.rs): my own
 * statement and the books for everyone; all members' statements, or one member's, for officials.
 */
export async function downloadChamaFile(g: string, what: DownloadWhat, format: 'pdf' | 'csv', member?: string): Promise<string> {
    const q = new URLSearchParams({ what, format, ...(member ? { member } : {}) })
    const file = await apiRequest<{ filename: string; contentType: string; dataBase64: string }>(`${base(g)}/download?${q}`)
    const bytes = Uint8Array.from(atob(file.dataBase64), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }))
    const a = document.createElement('a')
    a.href = url
    a.download = file.filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    return file.filename
}

export const kes = (n: number | null | undefined) => `KES ${Math.round(Number(n ?? 0)).toLocaleString('en-KE')}`

export const ROLE_LABEL: Record<Role, string> = {
    admin: 'Admin',
    chairperson: 'Chairperson',
    treasurer: 'Treasurer',
    secretary: 'Secretary',
    member: 'Member',
}

export const WITHDRAWAL_KINDS: { value: string; label: string }[] = [
    { value: 'emergency', label: 'Emergency' },
    { value: 'share_payout', label: 'Share payout' },
    { value: 'group_expense', label: 'Chama expense' },
    { value: 'dissolution', label: 'Closing the chama' },
]

export const STATUS_LABEL: Record<string, string> = {
    pending: 'Waiting for officials',
    approved: 'Approved: to send',
    rejected: 'Rejected',
    completed: 'Sent',
    disbursed: 'Sent',
    active: 'Being repaid',
    paid: 'Repaid',
    replaced: 'Replaced',
    failed: 'Failed',
    defaulted: 'Overdue',
    written_off: 'Written off',
}
