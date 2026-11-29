/**
 * Approving visit requests, and choosing which departments take them.
 *
 * Who approves (see backend `services::visit_approvals`):
 *   1. host: the person or department being visited (customer care for "general
 *      reception")
 *   2. security: only when the organisation chose "host, then security"
 * Administrators can decide either step as an override. Gate guards never approve.
 */

import { graphql } from './graphql';

export interface VisitRequestToReview {
    id: string;
    /** Pass back to `reviewVisitRequest`. */
    approvalLevel: number;
    /** `host` or `security`. */
    step: string;
    visitorName: string;
    visitorOrganization?: string | null;
    /** Security step only. */
    visitorIdNumber?: string | null;
    /** On the app: their own QR code will admit them. */
    visitorHasAccount: boolean;
    purposeOfVisit: string;
    departmentName?: string | null;
    hostName?: string | null;
    requesterName: string;
    /** yyyy-MM-dd */
    scheduledDate: string;
    /** HH:MM:SS */
    scheduledTimeStart: string;
    scheduledTimeEnd: string;
    numberOfVisitors: number;
    hasVehicle: boolean;
    vehicleRegistration?: string | null;
    requiresEscort: boolean;
    /** Assigned to this reviewer by name, rather than reached as customer care, security or admin. */
    assignedToMe: boolean;
}

export interface ReviewResult {
    success: boolean;
    message: string;
}

export interface DepartmentVisitSetting {
    departmentId: string;
    departmentType: string;
    name: string;
    takesVisits: boolean;
}

/** Visit requests waiting for the signed-in member of staff. */
export async function listVisitRequestsToReview(): Promise<VisitRequestToReview[]> {
    const data = await graphql<{ visitRequestsToReview: VisitRequestToReview[] }>(
        `query {
       visitRequestsToReview {
         id approvalLevel step visitorName visitorOrganization visitorIdNumber
         visitorHasAccount purposeOfVisit departmentName hostName requesterName
         scheduledDate scheduledTimeStart scheduledTimeEnd numberOfVisitors
         hasVehicle vehicleRegistration requiresEscort assignedToMe
       }
     }`
    );
    return data.visitRequestsToReview ?? [];
}

/**
 * Approve or refuse one step. A reason is required to refuse: the visitor is told it.
 */
export async function reviewVisitRequest(input: {
    preVisitRequestId: string;
    approvalLevel: number;
    approved: boolean;
    comments?: string;
    rejectionReason?: string;
}): Promise<ReviewResult> {
    const data = await graphql<{ reviewPreVisitRequest: ReviewResult }>(
        `mutation($input: ReviewPreVisitRequestInput!) {
       reviewPreVisitRequest(input: $input) { success message }
     }`,
        { input }
    );
    return data.reviewPreVisitRequest;
}

/** The organisation's departments and whether visitors can choose each one. */
export async function getDepartmentVisitSettings(): Promise<DepartmentVisitSetting[]> {
    const data = await graphql<{ visitDepartmentSettings: DepartmentVisitSetting[] }>(
        `query { visitDepartmentSettings { departmentId departmentType name takesVisits } }`
    );
    return data.visitDepartmentSettings ?? [];
}

/** Ticks or unticks a department. Administrators only. */
export async function setDepartmentTakesVisits(
    departmentId: string,
    takesVisits: boolean
): Promise<DepartmentVisitSetting> {
    const data = await graphql<{ setDepartmentTakesVisits: DepartmentVisitSetting }>(
        `mutation($departmentId: String!, $takesVisits: Boolean!) {
       setDepartmentTakesVisits(departmentId: $departmentId, takesVisits: $takesVisits) {
         departmentId departmentType name takesVisits
       }
     }`,
        { departmentId, takesVisits }
    );
    return data.setDepartmentTakesVisits;
}

