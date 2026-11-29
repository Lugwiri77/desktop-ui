/**
 * A visit the person at the gate is booked for today.
 *
 * There is no separate visit pass: the gate scans (or looks up) the person, and the
 * server says whether, and for what, they are expected. `bookedVisit` comes back on the
 * check-in results (`scanVisitorEntry`, `checkInReturningVisitor`,
 * `registerWalkInVisitor`) and on `lookupVisitorByIdOrPhone`.
 */

export type BookedVisitState = 'cleared' | 'awaiting_approval' | 'too_early' | 'ended';

export interface BookedVisit {
    preVisitRequestId: string;
    state: BookedVisitState;
    /** One line for the guard: "Expected 10:00–11:00 · Finance" */
    message: string;
    purposeOfVisit: string;
    departmentName: string | null;
    hostName: string | null;
    startsAt: string;
    endsAt: string;
    numberOfVisitors: number;
    requiresEscort: boolean;
    vehicleRegistration: string | null;
}

/**
 * Add inside the selection of each query or mutation above, e.g.
 *
 *   scanVisitorEntry(input: $input) {
 *     id
 *     ...
 *     ${BOOKED_VISIT_FIELDS}
 *   }
 */
export const BOOKED_VISIT_FIELDS = `
  bookedVisit {
    preVisitRequestId
    state
    message
    purposeOfVisit
    departmentName
    hostName
    startsAt
    endsAt
    numberOfVisitors
    requiresEscort
    vehicleRegistration
  }
`;

/**
 * The booked visit on any result, or null. Reads the field defensively so the screens
 * work whether or not the API helper's own type has been given `bookedVisit` yet.
 */
export function bookedVisitOf(result: unknown): BookedVisit | null {
    if (!result || typeof result !== 'object') return null;
    const visit = (result as { bookedVisit?: BookedVisit | null }).bookedVisit;
    return visit ?? null;
}