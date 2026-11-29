import { graphql } from './graphql';
import { BOOKED_VISIT_FIELDS, type BookedVisit } from './booked-visit';

// ============================================================================
// Types
// ============================================================================

export type VisitorType = 'personal' | 'business_staff' | 'institution_staff' | 'walk_in';
export type VisitorStatus = 'checked_in' | 'pending_routing' | 'routed' | 'in_service' | 'transferred' | 'completed' | 'checked_out';
export type GateLocation = 'main_gate' | 'side_gate' | 'staff_entrance' | 'vip_entrance' | 'parking_entrance' | 'back_entrance';

export interface VehicleInfo {
  vehicleRegistration: string;
  vehicleMake?: string;
  vehicleModel?: string;
  vehicleColor?: string;
  parkingSlot?: string;
}

export interface VisitorProfile {
  visitorFullName: string;
  visitorPhoneNumber: string;
  visitorEmail?: string;
  visitorIdNumber?: string;
  visitorOrganization?: string;
  /** Null for a first-time guest found only through today's booking */
  lastVisitDate: string | null;
  totalVisits: number;
  lastPurpose?: string;
  currentVisitorLogId?: string;
  visitorAccountId?: string;
  /** What they're booked for today, if anything */
  bookedVisit?: BookedVisit | null;
}

export interface VisitorLog {
  id: string;
  visitorType: VisitorType;
  visitorFullName: string;
  visitorPhoneNumber: string;
  visitorEmail?: string;
  visitorIdNumber?: string;
  visitorOrganization?: string;
  entryTime?: string;
  actualExitTime?: string;
  purposeOfVisit?: string;
  status: VisitorStatus;
  entryGate?: GateLocation;
  exitGate?: GateLocation;
  locationId?: string;
  hasVehicle: boolean;
  vehicleRegistration?: string;
  vehicleMake?: string;
  vehicleModel?: string;
  vehicleColor?: string;
  parkingSlot?: string;
  entryNotes?: string;
  exitNotes?: string;
  createdAt: string;
  updatedAt?: string;
  /** Returned by the check-in mutations only: the booking they were admitted under */
  bookedVisit?: BookedVisit | null;
}

// ============================================================================
// Input Types
// ============================================================================

export interface RegisterWalkInVisitorInput {
  firstName: string;
  lastName: string;
  idNumber: string;
  phoneNumber: string;
  email?: string;
  company?: string;
  purposeOfVisit?: string;
  personToVisit?: string;
  vehicleInfo?: VehicleInfo;
  entryGate?: GateLocation;
  locationId?: string;
  entryNotes?: string;
}

export interface CheckInReturningVisitorInput {
  visitorIdentifier: string; // ID number or phone number from lookup
  purposeOfVisit?: string;
  personToVisit?: string;
  vehicleInfo?: VehicleInfo;
  entryGate?: GateLocation;
  locationId?: string;
  entryNotes?: string;
}

export interface CheckOutVisitorInput {
  visitorLogId: string;
  exitGate?: GateLocation;
  exitNotes?: string;
}

// ============================================================================
// Queries
// ============================================================================

/**
 * Lookup returning visitor by ID number or phone number
 * Returns visitor profile with visit history
 */
export async function lookupVisitorByIdOrPhone(searchQuery: string): Promise<VisitorProfile | null> {
  const query = `
    query LookupVisitor($searchQuery: String!) {
      lookupVisitorByIdOrPhone(searchQuery: $searchQuery) {
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorIdNumber
        visitorOrganization
        lastVisitDate
        totalVisits
        lastPurpose
        currentVisitorLogId
        visitorAccountId
        ${BOOKED_VISIT_FIELDS}
      }
    }
  `;

  const data = await graphql<{ lookupVisitorByIdOrPhone: VisitorProfile | null }>(query, { searchQuery });
  return data.lookupVisitorByIdOrPhone;
}

// ============================================================================
// Mutations
// ============================================================================

/**
 * Register a new walk-in visitor and check them in
 * For visitors who don't have the app or QR code
 */
export async function registerWalkInVisitor(input: RegisterWalkInVisitorInput): Promise<VisitorLog> {
  const mutation = `
    mutation RegisterWalkInVisitor($input: RegisterWalkInVisitorInput!) {
      registerWalkInVisitor(input: $input) {
        id
        visitorType
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorIdNumber
        visitorOrganization
        entryTime
        actualExitTime
        purposeOfVisit
        status
        entryGate
        exitGate
        locationId
        hasVehicle
        vehicleRegistration
        vehicleMake
        vehicleModel
        vehicleColor
        parkingSlot
        entryNotes
        exitNotes
        createdAt
        updatedAt
        ${BOOKED_VISIT_FIELDS}
      }
    }
  `;

  const data = await graphql<{ registerWalkInVisitor: VisitorLog }>(mutation, { input });
  return data.registerWalkInVisitor;
}

/**
 * Check in a returning visitor (someone who has visited before)
 * Uses ID or phone to identify the visitor
 */
export async function checkInReturningVisitor(input: CheckInReturningVisitorInput): Promise<VisitorLog> {
  const mutation = `
    mutation CheckInReturningVisitor($input: CheckInReturningVisitorInput!) {
      checkInReturningVisitor(input: $input) {
        id
        visitorType
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorIdNumber
        visitorOrganization
        entryTime
        actualExitTime
        purposeOfVisit
        status
        entryGate
        exitGate
        locationId
        hasVehicle
        vehicleRegistration
        vehicleMake
        vehicleModel
        vehicleColor
        parkingSlot
        entryNotes
        exitNotes
        createdAt
        updatedAt
        ${BOOKED_VISIT_FIELDS}
      }
    }
  `;

  const data = await graphql<{ checkInReturningVisitor: VisitorLog }>(mutation, { input });
  return data.checkInReturningVisitor;
}

/**
 * Check out a visitor when they leave
 * Records exit time and gate location
 */
export async function checkOutVisitor(input: CheckOutVisitorInput): Promise<VisitorLog> {
  const mutation = `
    mutation CheckOutVisitor($input: CheckOutVisitorInput!) {
      checkOutVisitor(input: $input) {
        id
        visitorType
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorIdNumber
        visitorOrganization
        entryTime
        actualExitTime
        purposeOfVisit
        status
        entryGate
        exitGate
        locationId
        hasVehicle
        vehicleRegistration
        vehicleMake
        vehicleModel
        vehicleColor
        parkingSlot
        entryNotes
        exitNotes
        createdAt
        updatedAt
      }
    }
  `;

  const data = await graphql<{ checkOutVisitor: VisitorLog }>(mutation, { input });
  return data.checkOutVisitor;
}

/**
 * Verify and update visitor ID at security gate
 * For security staff to capture ID information during check-in
 */
export async function verifyVisitorIdAtGate(
    visitorAccountId: string,
    idNumber: string,
    idType: string,
    verificationNotes?: string
): Promise<{ success: boolean; message: string }> {
  const mutation = `
    mutation VerifyVisitorIdAtGate($input: VerifyVisitorIdInput!) {
      verifyVisitorIdAtGate(input: $input) {
        success
        message
      }
    }
  `;

  // Convert snake_case to SCREAMING_SNAKE_CASE for GraphQL enum
  // national_id -> NATIONAL_ID, driver_license -> DRIVER_LICENSE, etc.
  const toScreamingSnakeCase = (str: string) => {
    return str.toUpperCase();
  };

  const input = {
    visitorAccountId,
    idNumber,
    idType: toScreamingSnakeCase(idType),
    verificationNotes,
  };

  const data = await graphql<{ verifyVisitorIdAtGate: { success: boolean; message: string } }>(
      mutation,
      { input }
  );
  return data.verifyVisitorIdAtGate;
}