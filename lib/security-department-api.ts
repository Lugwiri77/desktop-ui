/**
 * The Security department: its manager's view of guards, gates, shifts and incidents.
 *
 * Matches the server (graphql/queries/security_department.rs, external_security.rs).
 * Rewritten: 14 of the 24 operations here didn't exist on the server (visitor assignment,
 * password resets, analytics, exports, and others), so those screens could only fail.
 * Gates and locations (bottom of the file) are shared with the locations screen.
 */

import { graphql } from './graphql'

// ---------- Gates ----------

/** As the server sends it */
export type GateLocation = 'MAIN_GATE' | 'SIDE_GATE' | 'STAFF_ENTRANCE' | 'VIP_ENTRANCE' | 'PARKING_ENTRANCE' | 'BACK_ENTRANCE'

export const GATE_KINDS: { value: GateLocation; label: string }[] = [
  { value: 'MAIN_GATE', label: 'Main gate' },
  { value: 'SIDE_GATE', label: 'Side gate' },
  { value: 'STAFF_ENTRANCE', label: 'Staff entrance' },
  { value: 'VIP_ENTRANCE', label: 'VIP entrance' },
  { value: 'PARKING_ENTRANCE', label: 'Parking entrance' },
  { value: 'BACK_ENTRANCE', label: 'Back entrance' },
]
/** Accepts either case: some answers carry the database's lowercase name */
export const gateLabel = (g?: string | null) =>
  !g ? '' : GATE_KINDS.find((k) => k.value === g.toUpperCase())?.label ?? g.replace(/_/g, ' ').toLowerCase()

export interface SecurityGate {
  id: string
  locationId: string
  gateCode: string
  gateName: string
  gateType: GateLocation
  description?: string
  isActive: boolean
  isMonitored: boolean
  createdAt: string
}

export interface OrganizationLocation {
  id: string
  locationCode: string
  locationName: string
  locationType: string
  addressLine1?: string
  city?: string
  country?: string
  phoneNumber?: string
  isActive: boolean
  createdAt: string
}

// ---------- Overview ----------

export interface SecurityOverview {
  internalStaffCount: number
  externalStaffCount: number
  activeVisitorsCount: number
  incidentsTodayCount: number
  gatesCount: number
  /** Share of gates with a guard on an active shift now, 0–100 */
  coveragePercentage: number
}

export async function getSecurityOverview(): Promise<SecurityOverview> {
  const data = await graphql<{ securityDepartmentOverview: SecurityOverview }>(
    `query SecurityOverview { securityDepartmentOverview { internalStaffCount externalStaffCount activeVisitorsCount incidentsTodayCount gatesCount coveragePercentage } }`,
  )
  return data.securityDepartmentOverview
}

export interface VisitorStatistics {
  currentlyInside: number
  checkedInToday: number
  checkedOutToday: number
  pendingRouting: number
  inService: number
  completed: number
  averageDurationMinutes: number
  peakHour?: string | null
  totalThisWeek: number
  /** This week against last, in percent */
  comparisonWithLastWeek: number
}

export async function getVisitorStatistics(): Promise<VisitorStatistics> {
  const data = await graphql<{ visitorStatistics: VisitorStatistics }>(
    `query SecurityVisitorStatistics { visitorStatistics { currentlyInside checkedInToday checkedOutToday pendingRouting inService completed averageDurationMinutes peakHour totalThisWeek comparisonWithLastWeek } }`,
  )
  return data.visitorStatistics
}

// ---------- People ----------

/** Employees in the Security department */
export interface InternalSecurityStaff {
  id: string
  fullName: string
  email: string
  role: string
  department: string
  isActive: boolean
}

export async function getInternalSecurityStaff(): Promise<InternalSecurityStaff[]> {
  const data = await graphql<{ securityDepartmentInternalStaff: InternalSecurityStaff[] }>(
    `query InternalSecurityStaff { securityDepartmentInternalStaff { id fullName email role department isActive } }`,
  )
  return data.securityDepartmentInternalStaff
}

export type SecurityRole = 'SECURITY_MANAGER' | 'TEAM_LEAD' | 'SECURITY_GUARD'
export const ROLE_LABEL: Record<SecurityRole, string> = {
  SECURITY_MANAGER: 'Security manager',
  TEAM_LEAD: 'Team lead',
  SECURITY_GUARD: 'Guard',
}

/** A guard from a security company, or hired directly */
export interface ExternalSecurityStaff {
  id: string
  firstName: string
  lastName: string
  workEmail: string
  phoneNumber?: string | null
  idNumber?: string | null
  badgeNumber?: string | null
  /** Display name from the server: "Security Guard", "Team Lead", "Security Manager" */
  securityRole: string
  /** Display name, e.g. "Main Gate" */
  assignedGate?: string | null
  isActive: boolean
}

export const roleFromLabel = (label: string): SecurityRole =>
  /manager/i.test(label) ? 'SECURITY_MANAGER' : /lead/i.test(label) ? 'TEAM_LEAD' : 'SECURITY_GUARD'

export async function getExternalSecurityStaff(): Promise<ExternalSecurityStaff[]> {
  const data = await graphql<{ securityDepartmentExternalStaff: ExternalSecurityStaff[] }>(
    `query ExternalSecurityStaff { securityDepartmentExternalStaff { id firstName lastName workEmail phoneNumber idNumber badgeNumber securityRole assignedGate isActive } }`,
  )
  return data.securityDepartmentExternalStaff
}

export interface RegisterGuardInput {
  firstName: string
  lastName: string
  phoneNumber: string
  idNumber: string
  workEmail: string
  personalEmail?: string
  username: string
  password: string
  role: 'SECURITY_GUARD' | 'TEAM_LEAD'
  badgeNumber: string
  assignedGate?: GateLocation
}

/** Gives the guard a sign-in for the gate app. Security department manager only. */
export async function registerGuard(input: RegisterGuardInput): Promise<{ id: string }> {
  const data = await graphql<{ registerSecurityStaff: { id: string } }>(
    `mutation RegisterGuard($input: RegisterSecurityStaffInput!) { registerSecurityStaff(input: $input) { id } }`,
    { input },
  )
  return data.registerSecurityStaff
}

/** Change a guard's role or phone, or stop / restore their access */
export async function updateGuard(staffId: string, change: { role?: SecurityRole; phoneNumber?: string; isActive?: boolean }): Promise<void> {
  await graphql(
    `mutation UpdateGuard($staffId: ID!, $role: SecurityStaffRole, $phoneNumber: String, $isActive: Boolean) {
      updateSecurityStaff(staffId: $staffId, role: $role, phoneNumber: $phoneNumber, isActive: $isActive) { id }
    }`,
    { staffId, ...change },
  )
}

/** Set a new password for a guard who forgot theirs; signs them out of the gate app everywhere */
export async function resetGuardPassword(staffId: string, newPassword: string): Promise<void> {
  await graphql(
    `mutation ResetGuardPassword($staffId: ID!, $newPassword: String!) { resetSecurityStaffPassword(staffId: $staffId, newPassword: $newPassword) }`,
    { staffId, newPassword },
  )
}

// ---------- Shifts ----------

export type ShiftStatus = 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'MISSED' | 'CANCELLED'

export interface Shift {
  id: string
  staffId: string
  gateLocation: GateLocation
  shiftStart: string
  shiftEnd: string
  actualCheckIn?: string | null
  actualCheckOut?: string | null
  status: ShiftStatus
  isLateCheckIn: boolean
  notes?: string | null
}

/** Dates are YYYY-MM-DD */
export async function getShifts(params: { status?: ShiftStatus; startDate?: string; endDate?: string; limit?: number } = {}): Promise<Shift[]> {
  const data = await graphql<{ getShiftAssignments: Shift[] }>(
    `query SecurityShifts($status: ShiftStatus, $startDate: NaiveDate, $endDate: NaiveDate, $limit: Int) {
      getShiftAssignments(status: $status, startDate: $startDate, endDate: $endDate, limit: $limit) {
        id staffId gateLocation shiftStart shiftEnd actualCheckIn actualCheckOut status isLateCheckIn notes
      }
    }`,
    { limit: 100, ...params },
  )
  return data.getShiftAssignments
}

/** Put a guard on a gate. Times are ISO; a shift may run past midnight. */
export async function createShift(input: { staffId: string; gateLocation: GateLocation; shiftStart: string; shiftEnd: string; requiresHandover: boolean; notes?: string }): Promise<void> {
  await graphql(
    `mutation CreateShift($input: CreateShiftAssignmentInput!) { createShiftAssignment(input: $input) { id } }`,
    { input },
  )
}

/** Only a shift that hasn't started; the reason is kept in its notes */
export async function cancelShift(shiftId: string, reason: string): Promise<void> {
  await graphql(
    `mutation CancelShift($shiftId: ID!, $reason: String!) { cancelShiftAssignment(shiftId: $shiftId, cancellationReason: $reason) { id } }`,
    { shiftId, reason },
  )
}

// ---------- Incidents ----------

export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface SecurityIncident {
  id: string
  incidentType: string
  severity: IncidentSeverity
  description: string
  location: string
  reportedByStaffId: string
  /** guard, manager, staff or administrator */
  reportedByKind: string
  incidentTime: string
  resolved: boolean
  resolvedAt?: string | null
  resolvedByStaffId?: string | null
  resolvedByKind?: string | null
  resolutionNotes?: string | null
  alertSent: boolean
}

/** Dates are YYYY-MM-DD */
export async function getIncidents(params: { severity?: IncidentSeverity; resolved?: boolean; startDate?: string; endDate?: string } = {}): Promise<SecurityIncident[]> {
  const data = await graphql<{ getIncidents: SecurityIncident[] }>(
    `query SecurityIncidents($severity: IncidentSeverity, $resolved: Boolean, $startDate: NaiveDate, $endDate: NaiveDate, $limit: Int) {
      getIncidents(severity: $severity, resolved: $resolved, startDate: $startDate, endDate: $endDate, limit: $limit) {
        id incidentType severity description location reportedByStaffId reportedByKind incidentTime resolved resolvedAt resolvedByStaffId resolvedByKind resolutionNotes alertSent
      }
    }`,
    { limit: 100, ...params },
  )
  return data.getIncidents
}

export async function resolveIncident(incidentId: string, resolutionNotes: string): Promise<void> {
  await graphql(
    `mutation ResolveSecurityIncident($incidentId: ID!, $resolutionNotes: String!) { resolveIncident(incidentId: $incidentId, resolutionNotes: $resolutionNotes) { id } }`,
    { incidentId, resolutionNotes },
  )
}

/** Critical incidents alert the security managers at once */
export async function reportIncident(input: { incidentType: string; severity: IncidentSeverity; description: string; location: string; incidentTime?: string }): Promise<void> {
  await graphql(`mutation ReportSecurityIncident($input: ReportIncidentInput!) { reportIncident(input: $input) { id } }`, { input })
}

// ---------- Gates and locations (shared with /locations) ----------

/**
 * Fetch all gates for the organization
 */
export async function getOrganizationGates(): Promise<SecurityGate[]> {
  const query = `
    query GetOrganizationGates {
      organizationGates {
        id
        locationId
        gateCode
        gateName
        gateType
        description
        isActive
        isMonitored
        createdAt
      }
    }
  `;

  const data = await graphql<{ organizationGates: SecurityGate[] }>(query);
  return data.organizationGates;
}

/**
 * Fetch all locations for the organization
 */
export async function getOrganizationLocations(): Promise<OrganizationLocation[]> {
  const query = `
    query GetOrganizationLocations {
      organizationLocations {
        id
        locationCode
        locationName
        locationType
        addressLine1
        city
        country
        phoneNumber
        isActive
        createdAt
      }
    }
  `;

  const data = await graphql<{ organizationLocations: OrganizationLocation[] }>(query);
  return data.organizationLocations;
}

/**
 * Create a new location
 */
export async function createLocation(input: {
  locationCode: string;
  locationName: string;
  locationType: string;
  addressLine1?: string;
  city?: string;
  country?: string;
  phoneNumber?: string;
}): Promise<OrganizationLocation> {
  const mutation = `
    mutation CreateLocation($input: CreateLocationInput!) {
      createLocation(input: $input) {
        id
        locationCode
        locationName
        locationType
        addressLine1
        city
        country
        phoneNumber
        isActive
        createdAt
      }
    }
  `;

  const data = await graphql<{ createLocation: OrganizationLocation }>(mutation, { input });
  return data.createLocation;
}

/**
 * Create a new gate
 */
export async function createGate(input: {
  locationId: string;
  gateCode: string;
  gateName: string;
  gateType: GateLocation;
  description?: string;
  isMonitored?: boolean;
}): Promise<SecurityGate> {
  const mutation = `
    mutation CreateGate($input: CreateGateInput!) {
      createGate(input: $input) {
        id
        locationId
        gateCode
        gateName
        gateType
        description
        isActive
        isMonitored
        createdAt
      }
    }
  `;

  const data = await graphql<{ createGate: SecurityGate }>(mutation, { input });
  return data.createGate;
}

/**
 * Update an existing location
 * Access: Administrators and CEO only
 */
export async function updateLocation(input: {
  locationId: string;
  locationName?: string;
  locationType?: string;
  addressLine1?: string;
  city?: string;
  country?: string;
  phoneNumber?: string;
}): Promise<OrganizationLocation> {
  const mutation = `
    mutation UpdateLocation($input: UpdateLocationInput!) {
      updateLocation(input: $input) {
        id
        locationCode
        locationName
        locationType
        addressLine1
        city
        country
        phoneNumber
        isActive
        createdAt
      }
    }
  `;

  const data = await graphql<{ updateLocation: OrganizationLocation }>(mutation, { input });
  return data.updateLocation;
}

/**
 * Delete a location (soft delete)
 * Access: Administrators and CEO only
 */
export async function deleteLocation(locationId: string): Promise<boolean> {
  const mutation = `
    mutation DeleteLocation($locationId: ID!) {
      deleteLocation(locationId: $locationId)
    }
  `;

  const data = await graphql<{ deleteLocation: boolean }>(mutation, { locationId });
  return data.deleteLocation;
}

/**
 * Update an existing gate
 * Access: Administrators and Security Department Managers
 */
export async function updateGate(input: {
  gateId: string;
  gateName?: string;
  gateType?: GateLocation;
  description?: string;
  isMonitored?: boolean;
}): Promise<SecurityGate> {
  const mutation = `
    mutation UpdateGate($input: UpdateGateInput!) {
      updateGate(input: $input) {
        id
        locationId
        gateCode
        gateName
        gateType
        description
        isActive
        isMonitored
        createdAt
      }
    }
  `;

  const data = await graphql<{ updateGate: SecurityGate }>(mutation, { input });
  return data.updateGate;
}

/**
 * Delete a gate (soft delete)
 * Access: Administrators and Security Department Managers
 */
export async function deleteGate(gateId: string): Promise<boolean> {
  const mutation = `
    mutation DeleteGate($gateId: ID!) {
      deleteGate(gateId: $gateId)
    }
  `;

  const data = await graphql<{ deleteGate: boolean }>(mutation, { gateId });
  return data.deleteGate;
}
