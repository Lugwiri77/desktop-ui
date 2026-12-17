import { graphql } from './graphql';
import { BOOKED_VISIT_FIELDS, type BookedVisit } from './booked-visit';

// ============================================================================
// Types
// ============================================================================

export interface SecurityGateStats {
  gateLocation: string;
  totalEntriesToday: number;
  totalExitsToday: number;
  currentVisitorsInside: number;
  peakTime?: string;
  lastActivity?: string;
  organizationId: string;
  organizationType: string;
}

// ============================================================================
// Queries
// ============================================================================

/**
 * Get security gate statistics
 * Note: Returns array of stats per gate
 */
export async function getSecurityGateStats(): Promise<SecurityGateStats[]> {
  const query = `
    query GetSecurityGateStats {
      securityGateStats {
        gateLocation
        totalEntriesToday
        totalExitsToday
        currentVisitorsInside
        peakTime
        lastActivity
        organizationId
        organizationType
      }
    }
  `;

  const data = await graphql<{ securityGateStats: SecurityGateStats[] }>(query);
  return data.securityGateStats;
}

/**
 * Search for a visitor by name or phone
 */
export async function searchVisitor(query: string) {
  const gqlQuery = `
    query SearchVisitor($query: String!) {
      searchVisitor(query: $query) {
        id
        visitorFullName
        visitorPhoneNumber
        status
        entryTime
        destinationDepartment {
          name
        }
      }
    }
  `;

  const data = await graphql<{ searchVisitor: any[] }>(gqlQuery, { query });
  return data.searchVisitor;
}

// ============================================================================
// Mutations
// ============================================================================

export interface ScanEntryInput {
  qrData: string;
  entryNotes?: string;
}

export interface ScanExitInput {
  qrData: string;
  exitNotes?: string;
}

export interface VisitorScanResult {
  id: string;
  visitorFullName: string;
  visitorPhoneNumber: string;
  visitorIdNumber?: string;
  visitorAccountId?: string;
  entryTime: string;
  status: string;
  otpVerified: boolean;
  otpRequired?: boolean;
  idVerificationRequired?: boolean; // NEW: True if visitor has no ID on file
  /** What they're booked for today, if anything (their own QR code is the pass) */
  bookedVisit?: BookedVisit | null;
  /** Staying with this business today (a place to stay): let in, nowhere to route them */
  stayGuest?: { bookingCode: string; place: string; checkedIn: boolean; message: string } | null;
}

export interface VerifyOtpInput {
  visitorLogId: string;
  otpCode: string;
}

/**
 * Scan visitor entry at security gate
 * Returns visitor info including OTP requirement status
 */
export async function scanVisitorEntry(input: ScanEntryInput): Promise<VisitorScanResult> {
  const mutation = `
    mutation ScanVisitorEntry($input: ScanEntryInput!) {
      scanVisitorEntry(input: $input) {
        id
        visitorFullName
        visitorPhoneNumber
        visitorIdNumber
        visitorAccountId
        entryTime
        status
        otpVerified
        ${BOOKED_VISIT_FIELDS}
        stayGuest { bookingCode place checkedIn message }
      }
    }
  `;

  const data = await graphql<{ scanVisitorEntry: VisitorScanResult }>(mutation, { input });

  // Determine if OTP is required by checking if visitor is verified
  // If not verified after scan, it means OTP is required
  const result = data.scanVisitorEntry;
  result.otpRequired = !result.otpVerified && result.status.toUpperCase() === 'CHECKED_IN';

  // Determine if ID verification is required (visitor has no ID on file). A cleared
  // booking has already been routed onwards (status ROUTED or PENDING_ROUTING), but the
  // guard still has to see their ID, so it counts too.
  const clearedBooking = result.bookedVisit?.state === 'cleared';
  result.idVerificationRequired =
      !result.visitorIdNumber && (result.status.toUpperCase() === 'CHECKED_IN' || clearedBooking);

  return result;
}

/**
 * Verify visitor OTP code
 * Call this after scanning if OTP is required
 */
export async function verifyVisitorOtp(input: VerifyOtpInput): Promise<boolean> {
  const mutation = `
    mutation VerifyVisitorOtp($visitorLogId: String!, $otpCode: String!) {
      verifyVisitorOtp(visitorLogId: $visitorLogId, otpCode: $otpCode)
    }
  `;

  const data = await graphql<{ verifyVisitorOtp: boolean }>(mutation, {
    visitorLogId: input.visitorLogId,
    otpCode: input.otpCode,
  });

  return data.verifyVisitorOtp;
}

/**
 * Scan visitor exit at security gate
 */
export async function scanVisitorExit(input: ScanExitInput) {
  const mutation = `
    mutation ScanVisitorExit($qrData: String!, $exitNotes: String) {
      scanVisitorExit(qrData: $qrData, exitNotes: $exitNotes) {
        id
        visitorFullName
        visitorPhoneNumber
        actualExitTime
        status
      }
    }
  `;

  const data = await graphql<{ scanVisitorExit: any }>(mutation, input);
  return data.scanVisitorExit;
}

/**
 * Report a security incident
 */
export interface ReportIncidentInput {
  incidentType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  gateLocation?: string;
  relatedVisitorLogId?: string;
}

export async function reportIncident(input: ReportIncidentInput) {
  const mutation = `
    mutation ReportIncident($input: ReportIncidentInput!) {
      reportIncident(input: $input) {
        id
        incidentTime
        severity
      }
    }
  `;

  const data = await graphql<{ reportIncident: any }>(mutation, { input });
  return data.reportIncident;
}

/** A guard's shift. Times are ISO; the gate is uppercase, e.g. MAIN_GATE. */
export interface GuardShift {
  id: string;
  gateLocation: string;
  shiftStart: string;
  shiftEnd: string;
  actualCheckIn?: string | null;
  actualCheckOut?: string | null;
  status: 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'MISSED' | 'CANCELLED';
  isLateCheckIn: boolean;
}

const SHIFT_FIELDS = 'id gateLocation shiftStart shiftEnd actualCheckIn actualCheckOut status isLateCheckIn';

/**
 * The signed-in guard's shift: the one they're checked in to, or else their next one that
 * hasn't ended and starts within 24 hours. Null if neither.
 */
export async function getMyShift(): Promise<GuardShift | null> {
  const data = await graphql<{ currentShift: GuardShift | null }>(`query MyShift { currentShift { ${SHIFT_FIELDS} } }`);
  return data.currentShift;
}

/** Start the shift: allowed from 30 minutes before it begins until it ends. */
export async function checkInShift(shiftId: string): Promise<GuardShift> {
  const data = await graphql<{ checkInShift: GuardShift }>(
      `mutation CheckInShift($shiftId: ID!) { checkInShift(shiftId: $shiftId) { ${SHIFT_FIELDS} } }`,
      { shiftId },
  );
  return data.checkInShift;
}

/** End the shift after checking in. */
export async function checkOutShift(shiftId: string): Promise<GuardShift> {
  const data = await graphql<{ checkOutShift: GuardShift }>(
      `mutation CheckOutShift($shiftId: ID!) { checkOutShift(shiftId: $shiftId) { ${SHIFT_FIELDS} } }`,
      { shiftId },
  );
  return data.checkOutShift;
}

// ============================================================================
// Expected arrivals (§18)
// ============================================================================

/**
 * Somebody due at the gate today.
 *
 * Pre-visits and appointments alike: they are the same row, and a guard does not care
 * which half of §18 produced it — only that somebody is due at ten past two.
 */
export interface ExpectedVisitor {
  id: string;
  visitorName: string;
  visitorPhone?: string | null;
  visitorOrganization?: string | null;
  hostName?: string | null;
  purposeOfVisit: string;
  scheduledTimeStart: string;
  scheduledTimeEnd: string;
  numberOfVisitors: number;
  hasVehicle: boolean;
  vehicleRegistration?: string | null;
  requiresParking: boolean;
  requiresEscort: boolean;
  status: string;
  qrCodeToken?: string | null;
}

/**
 * Today's expected arrivals for this guard's own organisation.
 *
 * Scoped server-side from the token — the query previously had no organisation filter at
 * all, which would have handed every caller every organisation's visitor list.
 */
export async function listExpectedToday(): Promise<ExpectedVisitor[]> {
  const data = await graphql<{ expectedVisitorsToday: ExpectedVisitor[] }>(
      `query {
        expectedVisitorsToday {
          id visitorName visitorPhone visitorOrganization hostName
          purposeOfVisit scheduledTimeStart scheduledTimeEnd
          numberOfVisitors hasVehicle vehicleRegistration
          requiresParking requiresEscort status qrCodeToken
        }
      }`
  );
  return data.expectedVisitorsToday ?? [];
}


