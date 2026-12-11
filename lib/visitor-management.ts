import { graphql, GranularPermissions } from './graphql';

// ============================================================================
// Types
// ============================================================================

export type VisitorStatus =
    | 'checked_in'
    | 'pending_routing'
    | 'routed'
    | 'in_service'
    | 'transferred'
    | 'completed'
    | 'checked_out';

export type VisitorType =
    | 'personal'
    | 'business_staff'
    | 'institution_staff'
    | 'walk_in';

export interface VisitorLog {
  id: string;
  visitorFullName: string;
  visitorPhoneNumber: string;
  visitorEmail?: string;
  visitorType: VisitorType;
  entryTime: string;
  actualExitTime?: string;
  status: VisitorStatus;
  purposeOfVisit?: string;
  destinationDepartment?: {
    id: string;
    name: string;
  };
  destinationStaff?: {
    id: string;
    firstName: string;
    lastName: string;
    workEmail: string;
  };
  destinationOfficeLocation?: string;
  isAuthorized: boolean;
  otpVerified: boolean;
  entryNotes?: string;
  exitNotes?: string;
  /** Last change (routing, service start...) */
  updatedAt?: string;
  /** The booked visit they were admitted under */
  preVisitRequestId?: string | null;
}

export interface VisitorJourneyEntry {
  id: string;
  /** e.g. checked_in, routed, transferred, served, checked_out */
  action: string;
  fromDepartment?: { id: string; name: string } | null;
  toDepartment?: { id: string; name: string } | null;
  actionTimestamp: string;
  performedBy?: { id: string; firstName: string; lastName: string } | null;
  notes?: string | null;
  location?: string | null;
}

export interface VisitorStats {
  checkedIn: number;
  pendingRouting: number;
  routed: number;
  inService: number;
  completedToday: number;
  checkedOutToday: number;
}

/** The signed-in person's own visitor-management permissions (`myVisitorAccess`). */
export interface MyVisitorAccess {
  isAdministrator: boolean;
  managesDepartment: boolean;
  canViewVisitorLogs: boolean;
  canViewVisitorAnalytics: boolean;
  canViewVisitorHistory: boolean;
  canScanVisitorEntry: boolean;
  canScanVisitorExit: boolean;
  canManageSecurityAlerts: boolean;
  canRouteVisitors: boolean;
  canAssignVisitorDestination: boolean;
  canUpdateVisitorStatus: boolean;
  canViewAssignedVisitors: boolean;
  canMarkVisitorServed: boolean;
  canTransferVisitors: boolean;
  canApproveDepartmentVisits: boolean;
}

// ============================================================================
// Enum values
// ============================================================================

/**
 * GraphQL sends enum values in capitals (`PENDING_ROUTING`, `WALK_IN`); every screen
 * compares against the lowercase names above (`pending_routing`). Without this, each
 * status filter matched nothing: reception's queue looked empty while the server was
 * returning the visitor, and the dashboard's status lists never showed anyone.
 * Everything this file returns passes through here.
 */
function normalize<T extends Partial<VisitorLog> | null | undefined>(log: T): T {
  if (!log) return log;
  return {
    ...log,
    ...(log.status ? { status: String(log.status).toLowerCase() as VisitorStatus } : {}),
    ...(log.visitorType ? { visitorType: String(log.visitorType).toLowerCase() as VisitorType } : {}),
  };
}
const normalizeAll = <T extends Partial<VisitorLog>>(logs: T[] | null | undefined): T[] => (logs ?? []).map(normalize);

/** The same names in the form GraphQL expects as an argument. */
const asEnum = (value?: string) => (value ? value.toUpperCase() : undefined);

// ============================================================================
// Queries
// ============================================================================

/**
 * What the signed-in person may do here. Any member of staff can ask; `staffRbacRole`
 * reads other people's permissions and is for administrators only, which is why
 * non-administrators saw "Only administrators can view staff RBAC roles".
 */
export async function getMyVisitorAccess(): Promise<MyVisitorAccess> {
  const data = await graphql<{ myVisitorAccess: MyVisitorAccess }>(
      `query {
       myVisitorAccess {
         isAdministrator managesDepartment
         canViewVisitorLogs canViewVisitorAnalytics canViewVisitorHistory
         canScanVisitorEntry canScanVisitorExit canManageSecurityAlerts
         canRouteVisitors canAssignVisitorDestination canUpdateVisitorStatus
         canViewAssignedVisitors canMarkVisitorServed canTransferVisitors
         canApproveDepartmentVisits
       }
     }`
  );
  return data.myVisitorAccess;
}

/**
 * Front desk: routes visitors, but isn't an administrator or gate security. For them
 * Reception is the workspace (their home, and the only visitor screen in the sidebar);
 * Visitor Management would duplicate it.
 */
export function isFrontDesk(a: MyVisitorAccess | null | undefined): boolean {
  return !!a && a.canRouteVisitors && !a.isAdministrator && !a.canScanVisitorEntry;
}

/**
 * The same, in the snake_case shape the existing gate, routing and service components
 * take. Only the visitor fields are filled; the rest stay off.
 */
export function asGranularPermissions(a: MyVisitorAccess): GranularPermissions {
  return {
    can_view_visitor_logs: a.canViewVisitorLogs,
    can_view_visitor_analytics: a.canViewVisitorAnalytics,
    can_view_visitor_history: a.canViewVisitorHistory,
    can_scan_visitor_entry: a.canScanVisitorEntry,
    can_scan_visitor_exit: a.canScanVisitorExit,
    can_manage_security_alerts: a.canManageSecurityAlerts,
    can_route_visitors: a.canRouteVisitors,
    can_assign_visitor_destination: a.canAssignVisitorDestination,
    can_update_visitor_status: a.canUpdateVisitorStatus,
    can_view_assigned_visitors: a.canViewAssignedVisitors,
    can_mark_visitor_served: a.canMarkVisitorServed,
    can_transfer_visitors: a.canTransferVisitors,
  } as unknown as GranularPermissions;
}

/**
 * Get all active visitors (not checked out yet)
 */
export async function getActiveVisitors(status?: VisitorStatus): Promise<VisitorLog[]> {
  const query = `
    query GetActiveVisitors($status: VisitorStatus) {
      activeVisitors(status: $status) {
        id
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorType
        entryTime
        status
        purposeOfVisit
        destinationDepartment {
          id
          name
        }
        destinationStaff {
          id
          firstName
          lastName
          workEmail
        }
        destinationOfficeLocation
        isAuthorized
        otpVerified
        updatedAt
        preVisitRequestId
      }
    }
  `;

  const data = await graphql<{ activeVisitors: VisitorLog[] }>(query, { status: asEnum(status) });
  return normalizeAll(data.activeVisitors);
}

/**
 * Get visitors assigned to current staff member
 */
export async function getMyAssignedVisitors(): Promise<VisitorLog[]> {
  const query = `
    query GetMyAssignedVisitors {
      myAssignedVisitors {
        id
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorType
        entryTime
        status
        purposeOfVisit
        destinationDepartment {
          id
          name
        }
        destinationStaff {
          id
          firstName
          lastName
          workEmail
        }
        destinationOfficeLocation
        isAuthorized
        otpVerified
        updatedAt
        preVisitRequestId
        entryNotes
      }
    }
  `;

  const data = await graphql<{ myAssignedVisitors: VisitorLog[] }>(query);
  return normalizeAll(data.myAssignedVisitors);
}

/**
 * Get visitors for a specific department
 */
export async function getDepartmentVisitors(departmentId: string): Promise<VisitorLog[]> {
  const query = `
    query GetDepartmentVisitors($departmentId: String!) {
      departmentVisitors(departmentId: $departmentId) {
        id
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorType
        entryTime
        actualExitTime
        status
        purposeOfVisit
        destinationStaff {
          id
          firstName
          lastName
          workEmail
        }
        destinationOfficeLocation
        isAuthorized
        otpVerified
      }
    }
  `;

  const data = await graphql<{ departmentVisitors: VisitorLog[] }>(query, { departmentId });
  return normalizeAll(data.departmentVisitors);
}

/**
 * Get a single visitor log by ID
 */
export async function getVisitorLog(id: string): Promise<VisitorLog | null> {
  const query = `
    query GetVisitorLog($id: String!) {
      visitorLog(id: $id) {
        id
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorType
        entryTime
        actualExitTime
        status
        purposeOfVisit
        destinationDepartment {
          id
          name
        }
        destinationStaff {
          id
          firstName
          lastName
          workEmail
        }
        destinationOfficeLocation
        isAuthorized
        otpVerified
        entryNotes
        exitNotes
      }
    }
  `;

  const data = await graphql<{ visitorLog: VisitorLog | null }>(query, { id });
  return normalize(data.visitorLog);
}

/**
 * Get visitor journey (status change history)
 */
export async function getVisitorJourney(visitorLogId: string): Promise<VisitorJourneyEntry[]> {
  const query = `
    query GetVisitorJourney($visitorLogId: String!) {
      visitorJourney(visitorLogId: $visitorLogId) {
        id
        action
        fromDepartment { id name }
        toDepartment { id name }
        actionTimestamp
        performedBy { id firstName lastName }
        notes
        location
      }
    }
  `;

  const data = await graphql<{ visitorJourney: VisitorJourneyEntry[] }>(query, { visitorLogId });
  return data.visitorJourney;
}

/**
 * Get visitor statistics
 */
export async function getVisitorStats(): Promise<VisitorStats> {
  const query = `
    query GetVisitorStats {
      visitorStats {
        checkedIn
        pendingRouting
        routed
        inService
        completedToday
        checkedOutToday
      }
    }
  `;

  const data = await graphql<{ visitorStats: VisitorStats }>(query);
  return data.visitorStats;
}

/** A department visitors can be sent to, with its people. */
export interface RoutingDepartment {
  id: string;
  name: string;
  staff: { id: string; name: string; designation?: string | null; isOnline: boolean }[];
}

/** Departments and people a visitor can be routed or transferred to. */
export async function getRoutingDestinations(): Promise<RoutingDepartment[]> {
  const data = await graphql<{ routingDestinations: RoutingDepartment[] }>(
      `query { routingDestinations { id name staff { id name designation isOnline } } }`
  );
  return data.routingDestinations ?? [];
}

// ============================================================================
// Mutations
// ============================================================================

export interface ScanEntryInput {
  qrData: string;
  entryNotes?: string;
}

export interface RouteVisitorInput {
  visitorLogId: string;
  destinationDepartmentId?: string;
  destinationStaffId?: string;
  destinationOfficeLocation?: string;
  purposeOfVisit: string;
}

export interface TransferVisitorInput {
  visitorLogId: string;
  toDepartmentId?: string;
  toStaffId?: string;
  notes: string;
}

/**
 * Scan visitor entry at security gate
 */
export async function scanVisitorEntry(input: ScanEntryInput): Promise<VisitorLog> {
  const mutation = `
    mutation ScanVisitorEntry($input: ScanEntryInput!) {
      scanVisitorEntry(input: $input) {
        id
        visitorFullName
        visitorPhoneNumber
        visitorEmail
        visitorType
        entryTime
        status
        isAuthorized
        otpVerified
      }
    }
  `;

  const data = await graphql<{ scanVisitorEntry: VisitorLog }>(mutation, { input });
  return normalize(data.scanVisitorEntry);
}

/**
 * Route visitor to destination (Customer Care)
 */
export async function routeVisitor(input: RouteVisitorInput): Promise<VisitorLog> {
  const mutation = `
    mutation RouteVisitor($input: RouteVisitorInput!) {
      routeVisitor(input: $input) {
        id
        status
        purposeOfVisit
        destinationDepartment {
          id
          name
        }
        destinationStaff {
          id
          firstName
          lastName
          workEmail
        }
        destinationOfficeLocation
      }
    }
  `;

  const data = await graphql<{ routeVisitor: VisitorLog }>(mutation, { input });
  return normalize(data.routeVisitor);
}

/**
 * Start service (Department Staff)
 */
export async function startService(visitorLogId: string): Promise<VisitorLog> {
  const mutation = `
    mutation StartService($visitorLogId: String!) {
      startService(visitorLogId: $visitorLogId) {
        id
        status
        destinationStaff {
          id
          firstName
          lastName
          workEmail
        }
      }
    }
  `;

  const data = await graphql<{ startService: VisitorLog }>(mutation, { visitorLogId });
  return normalize(data.startService);
}

/**
 * Complete service (Department Staff)
 */
export async function completeService(visitorLogId: string, notes?: string): Promise<VisitorLog> {
  const mutation = `
    mutation CompleteService($visitorLogId: String!, $notes: String) {
      completeService(visitorLogId: $visitorLogId, notes: $notes) {
        id
        status
      }
    }
  `;

  const data = await graphql<{ completeService: VisitorLog }>(mutation, { visitorLogId, notes });
  return normalize(data.completeService);
}

/**
 * Transfer visitor to another department/staff
 */
export async function transferVisitor(input: TransferVisitorInput): Promise<VisitorLog> {
  const mutation = `
    mutation TransferVisitor($input: TransferVisitorInput!) {
      transferVisitor(input: $input) {
        id
        status
        destinationDepartment {
          id
          name
        }
        destinationStaff {
          id
          firstName
          lastName
          workEmail
        }
      }
    }
  `;

  const data = await graphql<{ transferVisitor: VisitorLog }>(mutation, { input });
  return normalize(data.transferVisitor);
}

/**
 * Scan visitor exit at security gate
 */
export async function scanVisitorExit(qrData: string, exitNotes?: string): Promise<VisitorLog> {
  const mutation = `
    mutation ScanVisitorExit($qrData: String!, $exitNotes: String) {
      scanVisitorExit(qrData: $qrData, exitNotes: $exitNotes) {
        id
        status
        actualExitTime
      }
    }
  `;

  const data = await graphql<{ scanVisitorExit: VisitorLog }>(mutation, { qrData, exitNotes });
  return normalize(data.scanVisitorExit);
}

/**
 * Verify visitor OTP
 */
export async function verifyVisitorOtp(visitorLogId: string, otpCode: string): Promise<boolean> {
  const mutation = `
    mutation VerifyVisitorOtp($visitorLogId: String!, $otpCode: String!) {
      verifyVisitorOtp(visitorLogId: $visitorLogId, otpCode: $otpCode)
    }
  `;

  const data = await graphql<{ verifyVisitorOtp: boolean }>(mutation, { visitorLogId, otpCode });
  return data.verifyVisitorOtp;
}

