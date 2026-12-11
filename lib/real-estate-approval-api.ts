/**
 * Visitor approvals at a property's gate: a visitor asks for a tenant, the tenant gets a
 * code (SMS, email or the app) and approves or turns them away. The gate watches these
 * here; an administrator or security manager can decide for an unreachable tenant.
 *
 * Matches the server (graphql/queries|mutations/real_estate.rs). Fixed here:
 *   - Waiting requests are 'pending' on the server, not 'pending_approval', so the
 *     "pending" count was always 0 and waiting requests never offered any action.
 *   - Each request loaded its tenant and unit with two more queries (every 5 seconds); the
 *     server already returns the unit and property, and the page looks the names up once.
 *   - "Requested at" was made up (the time of loading); it is now the real time.
 *   - The override sent a performedBy field the server doesn't accept, so it always failed.
 *   - Asking a tenant from the desktop used an input type that doesn't exist (removed;
 *     requests are made at the gate).
 */

import { graphql } from './graphql'

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled'

/** How a code is sent again: the server can resend by SMS, email or app notification */
export type ResendMethod = 'otp_sms' | 'otp_email' | 'push_notification'

export interface VisitorApproval {
    id: string
    visitorLogId: string
    propertyId: string
    unitId: string
    tenantId: string
    visitorFullName: string
    visitorPhone: string
    purposeOfVisit?: string | null
    approvalStatus: ApprovalStatus
    otpSentAt?: string | null
    otpExpiresAt?: string | null
    approvedAt?: string | null
    rejectedAt?: string | null
    tenantResponseNotes?: string | null
    createdAt: string
}

export interface ApprovalHistoryEntry {
    id: string
    /** requested | approved | rejected | expired | resent | called | overridden | cancelled */
    action: string
    performedBy?: string | null
    performedByRole?: string | null
    timestamp: string
    notes?: string | null
    method?: string | null
}

interface OperationResult {
    success: boolean
    message: string
}

const FIELDS = `
    id visitorLogId propertyId unitId tenantId visitorFullName visitorPhone purposeOfVisit
    approvalStatus otpSentAt otpExpiresAt approvedAt rejectedAt tenantResponseNotes createdAt
`

/** Your business's approvals, newest first. Dates are YYYY-MM-DD. */
export async function getVisitorApprovals(params: { status?: ApprovalStatus; startDate?: string; endDate?: string } = {}): Promise<VisitorApproval[]> {
    const data = await graphql<{ tenantApprovalRequests: VisitorApproval[] }>(
        `query VisitorApprovals($status: String, $startDate: String, $endDate: String) {
            tenantApprovalRequests(status: $status, startDate: $startDate, endDate: $endDate) { ${FIELDS} }
        }`,
        params,
    )
    return data.tenantApprovalRequests
}

export async function getApprovalHistory(approvalId: string): Promise<ApprovalHistoryEntry[]> {
    const data = await graphql<{ approvalHistory: ApprovalHistoryEntry[] }>(
        `query ApprovalHistory($approvalId: String!) {
            approvalHistory(approvalId: $approvalId) { id action performedBy performedByRole timestamp notes method }
        }`,
        { approvalId },
    )
    return data.approvalHistory
}

function ok(r: OperationResult, fallback: string) {
    if (!r.success) throw new Error(r.message || fallback)
    return r.message
}

/** Send the tenant a new code. Only while waiting or expired. */
export async function resendApproval(approvalId: string, method?: ResendMethod): Promise<string> {
    const data = await graphql<{ resendApprovalRequest: OperationResult }>(
        `mutation ResendApproval($input: ResendApprovalInput!) { resendApprovalRequest(input: $input) { success message } }`,
        { input: { approvalId, method } },
    )
    return ok(data.resendApprovalRequest, 'Couldn’t send a new code.')
}

/** Decide for the tenant. Administrators and security managers only; the reason (10+ characters) is kept. */
export async function overrideApproval(approvalId: string, action: 'approve' | 'reject', reason: string): Promise<string> {
    const data = await graphql<{ manualOverrideApproval: OperationResult }>(
        `mutation OverrideApproval($input: ManualOverrideInput!) { manualOverrideApproval(input: $input) { success message } }`,
        { input: { approvalId, action, reason } },
    )
    return ok(data.manualOverrideApproval, 'Couldn’t record the decision.')
}

/** The visitor left before the tenant answered */
export async function cancelApproval(approvalId: string): Promise<string> {
    const data = await graphql<{ cancelApprovalRequest: OperationResult }>(
        `mutation CancelApproval($approvalId: String!) { cancelApprovalRequest(approvalId: $approvalId) { success message } }`,
        { approvalId },
    )
    return ok(data.cancelApprovalRequest, 'Couldn’t cancel the request.')
}

/** Waiting, and the tenant's code still valid */
export const isWaiting = (a: VisitorApproval, now = Date.now()) =>
    a.approvalStatus === 'pending' && (!a.otpExpiresAt || new Date(a.otpExpiresAt).getTime() > now)

/** Waiting, but the code ran out: send a new one or decide */
export const isStale = (a: VisitorApproval, now = Date.now()) =>
    a.approvalStatus === 'pending' && !!a.otpExpiresAt && new Date(a.otpExpiresAt).getTime() <= now
