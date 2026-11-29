/**
 * Visit requests after the approval step: approved ones waiting for the visitor to
 * arrive, and the history of every request the signed-in member of staff may see.
 *
 * Who sees what is decided by the server (backend `queries/pre_visit.rs`):
 *   - administrators: the whole organisation
 *   - a department manager: their department's requests
 *   - customer care: general-reception requests
 *   - security: requests with a security step
 *   - anybody: requests they host, were assigned or decided
 */

import { graphql } from './graphql';

export type VisitHistoryStatus =
    | 'AWAITING_APPROVAL'
    | 'APPROVED'
    | 'ARRIVED'
    | 'LEFT'
    | 'REFUSED'
    | 'CANCELLED'
    | 'EXPIRED';

export interface VisitRecord {
    id: string;
    visitorName: string;
    visitorOrganization?: string | null;
    visitorHasAccount: boolean;
    purposeOfVisit: string;
    departmentName?: string | null;
    hostName?: string | null;
    requesterName: string;
    /** yyyy-MM-dd */
    scheduledDate: string;
    /** HH:MM:SS on the organisation's clock */
    scheduledTimeStart: string;
    scheduledTimeEnd: string;
    numberOfVisitors: number;
    hasVehicle: boolean;
    vehicleRegistration?: string | null;
    requiresEscort: boolean;
    /** Database status, e.g. `pending_approval`, `checked_in`, `rejected`. */
    status: string;
    statusLabel: string;
    hostStep?: string | null;
    securityStep?: string | null;
    decidedAt?: string | null;
    decidedByName?: string | null;
    decidedByMe: boolean;
    rejectionReason?: string | null;
    cancellationReason?: string | null;
    checkedInAt?: string | null;
    checkedOutAt?: string | null;
    createdAt: string;
    runningLate: boolean;
    /** On the organisation's today. */
    isToday: boolean;
}

export interface VisitHistoryFilter {
    statuses?: VisitHistoryStatus[];
    /** yyyy-MM-dd */
    fromDate?: string;
    toDate?: string;
    search?: string;
    limit?: number;
    offset?: number;
}

const RECORD_FIELDS = `
  id visitorName visitorOrganization visitorHasAccount purposeOfVisit departmentName
  hostName requesterName scheduledDate scheduledTimeStart scheduledTimeEnd
  numberOfVisitors hasVehicle vehicleRegistration requiresEscort
  status statusLabel hostStep securityStep decidedAt decidedByName decidedByMe
  rejectionReason cancellationReason checkedInAt checkedOutAt createdAt runningLate isToday
`;

/** Approved visits not yet arrived, today's and later, in the order they're due. */
export async function listApprovedVisitsAwaitingArrival(): Promise<VisitRecord[]> {
    const data = await graphql<{ approvedVisitsAwaitingArrival: VisitRecord[] }>(
        `query { approvedVisitsAwaitingArrival { ${RECORD_FIELDS} } }`
    );
    return data.approvedVisitsAwaitingArrival ?? [];
}

/** One page of history, newest visit first. */
export async function listVisitRequestHistory(
    filter: VisitHistoryFilter
): Promise<{ items: VisitRecord[]; hasMore: boolean }> {
    const data = await graphql<{
        visitRequestHistory: { items: VisitRecord[]; hasMore: boolean };
    }>(
        `query($filter: VisitHistoryFilter) {
       visitRequestHistory(filter: $filter) { hasMore items { ${RECORD_FIELDS} } }
     }`,
        { filter }
    );
    return data.visitRequestHistory ?? { items: [], hasMore: false };
}

// ---------------------------------------------------------------------------
// Formatting shared by the lists
// ---------------------------------------------------------------------------

/** `14:40:00` → `2:40 PM`. Server times are wall-clock times, so no timezone maths. */
export function clock(time: string): string {
    const [h, m] = time.split(':').map(Number);
    const hour = h % 12 === 0 ? 12 : h % 12;
    return `${hour}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** `2026-11-27` → `Fri 27 Nov`, read as a calendar day. */
export function day(date: string): string {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-KE', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
}

/** An instant (decision, arrival) in the viewer's own time, 12-hour. */
export function moment(iso: string): string {
    return new Date(iso).toLocaleString('en-KE', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    });
}

/** Catalyst badge colour for a status. */
export function statusColor(status: string): 'amber' | 'green' | 'blue' | 'zinc' | 'red' | 'indigo' {
    switch (status) {
        case 'pending_approval':
            return 'amber';
        case 'approved':
        case 'confirmed':
            return 'green';
        case 'checked_in':
            return 'blue';
        case 'checked_out':
        case 'completed':
            return 'indigo';
        case 'rejected':
            return 'red';
        default:
            return 'zinc';
    }
}

