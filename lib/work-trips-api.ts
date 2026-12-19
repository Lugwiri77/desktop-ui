/**
 * Work trips for the organisation (`/api/taxi/organization/...`).
 *
 * Staff ride with the Kastaem app on their personal account. Once their app account is
 * linked here, a trip can be billed to the organisation's wallet (waiting for an
 * approver above the limits) or paid by them and claimed back. This dashboard is where
 * administrators set that up and where approvers and finance decide and follow it.
 *
 * The organisation is always the signed-in person's own; the server never takes it from
 * the request.
 */

import { get, post, put, del } from './api';

// ============================================================================
// Types (the server's snake_case)
// ============================================================================

export interface OrgMe {
    organization_name: string;
    organization_type: 'business' | 'institution';
    is_admin: boolean;
    /** Settings, staff, approvers, budgets, fleet, and everything below (permission
     *  "Manage work trips", or administrator / CEO / IT administrator by role) */
    can_manage: boolean;
    /** All trips, claims, budgets and spending, read only ("View work trip spending") */
    can_view_spending: boolean;
    /** Listed as an approver (administrators approve anyway) */
    is_approver: boolean;
    department: string | null;
    /** Your own app account's link: invited | active, or null */
    my_link_status: string | null;
    /** Set while Kastaem has paused work trips for this organisation (or everyone):
     *  nobody can bill trips or claim, and approving / paying is blocked */
    platform_pause: string | null;
}

export interface WorkSettings {
    billing_enabled: boolean;
    claims_enabled: boolean;
    require_approval: boolean;
    auto_approve_limit: number | null;
    approval_timeout_minutes: number;
    claim_window_days: number;
    /** File a claim by itself when staff pay a work trip themselves (off: they claim from history) */
    auto_claim: boolean;
}

export interface Approver {
    id: string;
    approver_id: string;
    department: string | null;
    max_approval_amount: number | null;
    created_at: string;
}

export interface Budget {
    id: string;
    department: string;
    monthly_budget: number;
    current_usage: number;
    budget_period_start: string;
    budget_period_end: string;
}

export interface StaffLink {
    id: string;
    personal_account_id: string;
    staff_id: string | null;
    first_name: string;
    last_name: string;
    phone_hint: string;
    department: string | null;
    /** invited | active */
    status: string;
    can_bill_org: boolean;
    monthly_limit: number | null;
    invited_at: string;
    accepted_at: string | null;
}

export interface TripRequest {
    id: string;
    organization_name: string;
    requester_name: string;
    department: string | null;
    purpose: string;
    approval_reason: string;
    vehicle_type: string;
    pickup_address: string | null;
    destination_address: string | null;
    fare: number;
    currency: string;
    distance_km: number;
    duration_minutes: number;
    status: string;
    ride_id: string | null;
    decided_by_name: string | null;
    decided_at: string | null;
    decision_note: string | null;
    expires_at: string;
    created_at: string;
}

export interface Claim {
    id: string;
    claim_number: string;
    organization_name: string;
    claimant_name: string;
    ride_id: string;
    receipt_number: string;
    department: string | null;
    purpose: string;
    amount: number;
    currency: string;
    /** wallet | qr | cash */
    paid_with: string;
    /** submitted | approved (to reimburse) | paid (reimbursed) | rejected | cancelled */
    status: string;
    pickup_address: string | null;
    destination_address: string | null;
    trip_date: string | null;
    decided_by_name: string | null;
    decided_at: string | null;
    decision_note: string | null;
    approved_at: string | null;
    paid_at: string | null;
    /** wallet | mpesa | bank | payroll | cash */
    reimbursed_method: string | null;
    reimbursed_reference: string | null;
    reimbursed_by_name: string | null;
    created_at: string;
}

export type ReimburseMethod = 'mpesa' | 'bank' | 'payroll' | 'cash';

export const REIMBURSE_METHODS: { value: ReimburseMethod; label: string }[] = [
    { value: 'mpesa', label: 'M-Pesa' },
    { value: 'bank', label: 'Bank transfer' },
    { value: 'payroll', label: 'Payroll' },
    { value: 'cash', label: 'Cash' },
];

export const reimbursedLabel = (method: string | null) =>
    method === 'wallet' ? 'Kastaem wallet' : REIMBURSE_METHODS.find((m) => m.value === method)?.label ?? method ?? '';

export interface Approvals {
    trips: TripRequest[];
    claims: Claim[];
}

export interface OrgTrip {
    ride_id: string;
    receipt_number: string;
    passenger_name: string;
    department: string | null;
    purpose: string | null;
    vehicle_type: string;
    pickup_address: string | null;
    destination_address: string | null;
    fare: number;
    currency: string;
    distance_km: number;
    status: string;
    /** "organization" (billed) or how the staff member paid (claimed) */
    payment_method: string;
    payment_status: string;
    claim_status: string | null;
    approved_by_name: string | null;
    requested_at: string;
    completed_at: string | null;
}

export interface SpendingRow {
    year: number;
    month: number;
    department: string | null;
    trip_count: number;
    billed_amount: number;
    claimed_amount: number;
    total_distance_km: number;
}

// ============================================================================
// Calls
// ============================================================================

const BASE = '/api/taxi/organization';

/** For calls answered with 204 No Content: there's no JSON to read. */
async function noContent(call: () => Promise<unknown>): Promise<void> {
    try {
        await call();
    } catch (e) {
        if (e instanceof SyntaxError) return;
        throw e;
    }
}

export const getMe = () => get<OrgMe>(`${BASE}/me`);

export const getSettings = () => get<WorkSettings>(`${BASE}/settings`);
export const saveSettings = (s: WorkSettings) => put<WorkSettings>(`${BASE}/settings`, s);

/** The organisation's KRA PIN, put on its eTIMS invoices (work trips, car hire, fees). */
export interface KraPin {
    pin: string | null;
    updated_at: string | null;
    /** Only administrators can change it */
    can_edit: boolean;
}
export const getKraPin = () => get<KraPin>(`${BASE}/kra-pin`);
export const saveKraPin = (pin: string) => put<KraPin>(`${BASE}/kra-pin`, { pin });
/** Shaped like P051234567X: a letter, 9 digits, a letter */
export const validKraPin = (pin: string) => /^[A-Z]\d{9}[A-Z]$/.test(pin.trim().toUpperCase());

export const listApprovers = () => get<Approver[]>(`${BASE}/approvers`);
export const addApprover = (body: { approver_id: string; department: string | null; max_approval_amount: number | null }) =>
    post<Approver>(`${BASE}/approvers`, body);
export const removeApprover = (id: string) => noContent(() => del(`${BASE}/approvers/${id}`));

export const listBudgets = () => get<Budget[]>(`${BASE}/budgets`);
export const saveBudget = (body: { department: string; monthly_budget: number; budget_period_start: string; budget_period_end: string }) =>
    post<Budget>(`${BASE}/budgets`, body);
export const removeBudget = (id: string) => noContent(() => del(`${BASE}/budgets/${id}`));

export const listStaffLinks = () => get<StaffLink[]>(`${BASE}/staff-links`);
export const inviteStaff = (body: {
    phone_number: string;
    staff_id?: string | null;
    department?: string | null;
    can_bill_org: boolean;
    monthly_limit: number | null;
}) => post(`${BASE}/staff-links`, body);
export const linkMyAccount = (phone_number: string) => post(`${BASE}/staff-links/me`, { phone_number });
export const updateStaffLink = (id: string, body: { department: string | null; can_bill_org: boolean; monthly_limit: number | null }) =>
    put(`${BASE}/staff-links/${id}`, body);
export const revokeStaffLink = (id: string) => noContent(() => del(`${BASE}/staff-links/${id}`));

export const getApprovals = () => get<Approvals>(`${BASE}/approvals`);
export const decideTrip = (id: string, approve: boolean, note?: string) =>
    put<TripRequest>(`${BASE}/trip-requests/${id}/${approve ? 'approve' : 'reject'}`, { note: note?.trim() || null });
export const decideClaim = (id: string, approve: boolean, note?: string) =>
    put<Claim>(`${BASE}/claims/${id}/${approve ? 'approve' : 'reject'}`, { note: note?.trim() || null });
/** The organisation reimbursed an approved claim itself */
export const reimburseClaim = (id: string, method: ReimburseMethod, reference?: string) =>
    put<Claim>(`${BASE}/claims/${id}/reimburse`, { method, reference: reference?.trim() || null });

export function listTrips(q: { department?: string; from?: string; to?: string; limit?: number; offset?: number } = {}) {
    const params = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
    });
    return get<OrgTrip[]>(`${BASE}/trips${params.toString() ? `?${params.toString()}` : ''}`);
}

export function listClaims(q: { status?: string; department?: string; limit?: number; offset?: number } = {}) {
    const params = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
    });
    return get<Claim[]>(`${BASE}/claims${params.toString() ? `?${params.toString()}` : ''}`);
}

export const getSpending = (year: number) => get<SpendingRow[]>(`${BASE}/spending/${year}`);

export interface PdfFile {
    filename: string;
    content_type: string;
    data_base64: string;
}

/** A work trip's receipt (the rider's copy, with our name and KRA PIN) as a PDF. */
export async function getTripReceipt(rideId: string): Promise<{ filename: string; url: string }> {
    const file = await get<PdfFile>(`${BASE}/trips/${rideId}/receipt`);
    const bytes = Uint8Array.from(atob(file.data_base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: file.content_type }));
    return { filename: file.filename, url };
}

// ============================================================================
// Work car hire: staff hire a car billed to the organisation; an approver says yes
// ============================================================================

export interface WorkHire {
    id: string;
    hirer_name: string;
    /** "2021 Toyota Axio" */
    car: string;
    pickup_area: string | null;
    owner_first_name: string;
    department: string | null;
    purpose: string | null;
    journey_destination: string | null;
    /** self_drive | with_driver */
    hire_type: string;
    /** awaiting_approval | pending | approved | active | completed | cancelled | rejected | expired */
    status: string;
    start_date: string;
    end_date: string;
    total_days: number;
    /** The rent */
    total_amount: number;
    security_deposit: number;
    /** Rent + refundable deposit, held from the wallet when approved */
    total_held: number;
    approval_expires_at: string | null;
    approved_by_name: string | null;
    approval_note: string | null;
    can_decide: boolean;
    created_at: string;
}

export const getHireRequests = () => get<WorkHire[]>(`${BASE}/hire/requests`);
export const getWorkHires = (status?: string) =>
    get<WorkHire[]>(`${BASE}/hire/bookings${status ? `?status=${encodeURIComponent(status)}` : ''}`);
export const decideHire = (id: string, approve: boolean, note?: string) =>
    post<unknown>(`${BASE}/hire/requests/${id}/${approve ? 'approve' : 'reject'}`, { note: note?.trim() || null });

// ============================================================================
// Monthly statements
// ============================================================================

export interface StatementMonth {
    year: number;
    month: number;
    /** "November 2026" */
    period: string;
    trips: number;
    total: number;
    in_progress: boolean;
}

export interface StatementTrip {
    /** billed | claim */
    kind: string;
    ride_id: string;
    receipt_number: string;
    /** The trip's KRA eTIMS invoice number, once KRA has accepted it */
    kra_invoice_no: number | null;
    claim_number: string | null;
    paid_at: string;
    rider: string;
    department: string | null;
    purpose: string | null;
    pickup: string | null;
    destination: string | null;
    distance_km: number;
    amount: number;
    /** completed | cancelled (a cancellation fee) */
    ride_status: string;
    approved_by: string | null;
}

export interface StatementWalletLine {
    at: string;
    kind: string;
    description: string | null;
    reference: string;
    /** Positive in, negative out */
    amount: number;
    balance: number;
}

export interface OrgStatement {
    number: string;
    organization: { id: string; org_type: string; name: string; tax_pin: string | null };
    year: number;
    month: number;
    period: string;
    period_start: string;
    period_end: string;
    generated_at: string;
    in_progress: boolean;
    currency: string;
    summary: { billed_trips: number; billed: number; claims: number; claimed: number; total: number; distance_km: number };
    departments: { department: string | null; trips: number; billed: number; claimed: number; total: number }[];
    trips: StatementTrip[];
    wallet: {
        opening: number;
        money_in: number;
        money_out: number;
        closing: number;
        held_now: number | null;
        lines: StatementWalletLine[];
    } | null;
    truncated: boolean;
}

export const getStatementMonths = () => get<StatementMonth[]>(`${BASE}/statements`);

export const getStatement = (year: number, month: number) => get<OrgStatement>(`${BASE}/statements/${year}/${month}`);

/** The statement as a PDF or CSV, ready to show or save. */
export async function getStatementFile(
    year: number,
    month: number,
    format: 'pdf' | 'csv',
): Promise<{ filename: string; url: string }> {
    const file = await get<PdfFile>(`${BASE}/statements/${year}/${month}/file?format=${format}`);
    const bytes = Uint8Array.from(atob(file.data_base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: file.content_type }));
    return { filename: file.filename, url };
}

// ============================================================================
// Helpers
// ============================================================================

/** The server's `{"error": "..."}` text from a failed call, or a plain message. */
export function workError(e: unknown): string {
    const raw = typeof e === 'string' ? e : e instanceof Error ? e.message : String(e);
    const json = raw.match(/\{[\s\S]*\}/)?.[0];
    if (json) {
        try {
            const parsed = JSON.parse(json);
            if (typeof parsed.error === 'string') return parsed.error;
            if (typeof parsed.message === 'string') return parsed.message;
        } catch {
            /* not JSON */
        }
    }
    return raw || 'Something went wrong. Please try again.';
}

export const kes = (n: number | null | undefined) =>
    n == null ? '—' : `KES ${n.toLocaleString('en-KE', { maximumFractionDigits: 0 })}`;

export const when = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

export const paidWithLabel = (m: string) =>
    ({ organization: 'Billed', wallet: 'Wallet', qr: 'Wallet (QR)', cash: 'Cash' } as Record<string, string>)[m] ?? m;

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ============================================================================
// Billing: postpaid organisations (Kastaem gives credit; one bill a month)
// ============================================================================

export interface BillingAccount {
    postpaid: boolean;
    credit_limit: number;
    /** Completed trips not billed yet, and trips booked or under way */
    unbilled: number;
    /** Bills not paid yet */
    outstanding: number;
    used: number;
    available: number;
    overdue_since: string | null;
    hold_reason: string | null;
    payment_days: number;
    /** Why staff can't bill trips now (null: they can) */
    blocked: string | null;
}

export interface HowToPay {
    paybill: string | null;
    bank_name: string | null;
    bank_branch: string | null;
    bank_account_name: string | null;
    bank_account_number: string | null;
    grace_days: number;
}

export interface OrgBill {
    id: string;
    /** Also the paybill account number */
    number: string;
    organization_name: string | null;
    period_start: string;
    period_end: string;
    trips: number;
    amount: number;
    paid: number;
    credited: number;
    balance: number;
    status: 'issued' | 'paid';
    due_on: string;
    overdue: boolean;
    issued_at: string;
    paid_at: string | null;
    etims_status: string | null;
    etims_invoice_no: number | null;
    /** An M-Pesa request is waiting on a phone */
    mpesa_pending: boolean;
    /** A card checkout was opened and isn't paid yet */
    card_pending: boolean;
}

export interface BillTrip {
    ride_id: string;
    completed_at: string | null;
    rider_name: string | null;
    department: string | null;
    purpose: string | null;
    pickup_address: string | null;
    destination_address: string | null;
    amount: number;
    adjusted_from: number | null;
    adjust_reason: string | null;
}

export interface BillPayment {
    id: string;
    method: 'mpesa' | 'card' | 'bank' | 'credit';
    amount: number;
    reference: string;
    received_on: string;
    created_at: string;
}

export interface Billing {
    /** null: Kastaem gives this organisation no credit (trips are held from its wallet) */
    account: BillingAccount | null;
    how_to_pay: HowToPay;
    bills: OrgBill[];
    unbilled_trips: BillTrip[];
    can_pay: boolean;
}

export const getBilling = () => get<Billing>(`${BASE}/billing`);

export const getBill = (id: string) =>
    get<{ bill: OrgBill; trips: BillTrip[]; payments: BillPayment[]; how_to_pay: HowToPay }>(`${BASE}/billing/bills/${id}`);

/** An M-Pesa request on that phone for what's left on the bill */
export const payBillMpesa = (id: string, phone_number: string) =>
    post<{ ok: boolean; amount: number; message: string }>(`${BASE}/billing/bills/${id}/mpesa`, { phone_number });

/** A Paystack page (card, Airtel Money, PesaLink) for what's left on the bill */
export const payBillCard = (id: string) =>
    post<{ ok: boolean; amount: number; checkout_url: string }>(`${BASE}/billing/bills/${id}/card`, {});

export const paymentMethodLabel = (m: string) =>
    m === 'credit' ? 'Credit' : m === 'mpesa' ? 'M-Pesa' : m === 'card' ? 'Card / Airtel Money / PesaLink' : 'Bank';

export const day = (iso: string | null | undefined) =>
    iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const monthName = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });

