import { apiRequest } from './api';
import { queueMutation } from './offline-queue';
import { toast } from 'sonner';

export interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{
    message: string;
    locations?: Array<{ line: number; column: number }>;
    path?: Array<string | number>;
  }>;
}

/**
 * Execute a GraphQL query or mutation
 */
export async function graphql<T = any>(
  query: string,
  variables?: Record<string, any>
): Promise<T> {

  const response = await apiRequest<GraphQLResponse<T>>('/graphql', {
    method: 'POST',
    body: { query, variables },
  });


  if (response.errors && response.errors.length > 0) {
    const errorMessage = response.errors.map(e => e.message).join(', ');
    throw new Error(errorMessage);
  }

  if (!response.data) {
    throw new Error('No data returned from GraphQL query');
  }

  return response.data;
}

/** Where a write saved while offline is listed (the queue dialog shows these). */
export interface OfflineQueueLabel {
  /** e.g. 'education' */
  module: string;
  /** What the person did, e.g. 'Diary entry' */
  operation: string;
}

/**
 * A write that may be saved while offline and sent later.
 *
 * Online, it's the same as `graphql`. Offline, the exact request is queued and
 * `whenQueued` is returned instead of the server's answer, so use it only for writes:
 * - whose answer the screen doesn't need (just success and a message);
 * - that are still right if applied hours later (record keeping, not a gate check-in,
 *   a payment or an approval);
 * - that the server re-checks when they arrive (a refused one stays in the queue as
 *   failed, with the server's reason).
 *
 * The request is queued only when the browser says it's offline, so it never also
 * reached the server: replaying it can't make a duplicate.
 */
export async function graphqlOrQueue<T>(
  query: string,
  variables: Record<string, any>,
  label: OfflineQueueLabel,
  whenQueued: T,
): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    queueMutation({
      status: 'pending',
      module: label.module,
      operation: label.operation,
      endpoint: '/graphql',
      method: 'POST',
      body: { query, variables },
      maxRetries: 3,
      priority: 'normal',
      requiresAuth: true,
    });
    toast.info(`${label.operation} saved offline`, {
      description: 'It will be sent when you’re back online.',
    });
    return whenQueued;
  }
  return graphql<T>(query, variables);
}

// ============================================================================
// RBAC Queries
// ============================================================================

export interface StaffRBACRole {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  workEmail: string;
  departmentId?: string;
  departmentName?: string;
  staffRoleType?: string;
  granularPermissions?: string; // JSON string
}

export interface DepartmentManager {
  id: string;
  firstName: string;
  lastName: string;
  workEmail: string;
}

export interface Department {
  id: string;
  name: string;
  description?: string;
  isDefault: boolean;
  isActive: boolean;
  staffCount: number;
  manager?: DepartmentManager;
}

export interface GranularPermissions {
  // Organization & Settings Management
  can_update_org_settings: boolean;
  can_manage_database_config: boolean;
  can_view_org_info: boolean;
  can_update_org_info: boolean;

  // Staff Management (HR)
  can_register_staff: boolean;
  can_update_staff_info: boolean;
  can_deactivate_staff: boolean;
  can_view_staff_list: boolean;
  can_view_staff_details: boolean;
  can_assign_roles: boolean;
  can_manage_permissions: boolean;
  can_reset_staff_passwords: boolean;

  // Department Management
  can_create_departments: boolean;
  can_update_departments: boolean;
  can_delete_departments: boolean;
  can_view_departments: boolean;
  can_assign_department_managers: boolean;

  // Department-Scoped Operations (for Department Managers)
  can_view_department_staff: boolean;
  can_update_department_staff: boolean;
  can_approve_department_requests: boolean;

  // IT & System Administration
  can_manage_integrations: boolean;
  can_view_system_logs: boolean;
  can_manage_security_settings: boolean;
  can_configure_backups: boolean;
  can_manage_api_keys: boolean;

  // Audit & Compliance
  can_view_audit_logs: boolean;
  can_export_reports: boolean;
  can_view_compliance_data: boolean;

  // General Operations
  can_create: boolean;
  can_update: boolean;
  can_approve: boolean;
  can_delete: boolean;
  can_write: boolean;
  can_read: boolean;
  can_publish: boolean;

  // Visitor Management - Security Department
  can_scan_visitor_entry: boolean;
  can_scan_visitor_exit: boolean;
  can_view_visitor_logs: boolean;
  can_manage_security_alerts: boolean;

  // Visitor Management - Customer Care Department
  can_route_visitors: boolean;
  can_assign_visitor_destination: boolean;
  can_update_visitor_status: boolean;
  can_send_visitor_notifications: boolean;

  // Visitor Management - Department Staff
  can_view_assigned_visitors: boolean;
  can_mark_visitor_served: boolean;
  can_transfer_visitors: boolean;
  can_view_visitor_history: boolean;

  // Visitor Management - Analytics
  can_view_visitor_analytics: boolean;
  can_export_visitor_reports: boolean;
  can_generate_visitor_insights: boolean;

  // Executive/VIP Roles (for CEO visitor auto-routing)
  is_chief_executive_officer: boolean;
  is_secretary: boolean;
  is_executive_assistant: boolean;
  is_personal_assistant: boolean;
}

/**
 * Get staff member's RBAC role and permissions
 */
export async function getStaffRBACRole(staffId: string): Promise<StaffRBACRole | null> {
  const query = `
    query GetStaffRBACRole($staffId: String!) {
      staffRbacRole(staffId: $staffId) {
        id
        firstName
        lastName
        username
        workEmail
        departmentId
        departmentName
        staffRoleType
        granularPermissions
      }
    }
  `;

  const data = await graphql<{ staffRbacRole: StaffRBACRole | null }>(query, { staffId });
  return data.staffRbacRole;
}

/**
 * Get all departments for the organization
 */
export async function getDepartments(): Promise<Department[]> {
  const query = `
    query GetDepartments {
      departments {
        id
        name
        description
        isDefault
        isActive
        staffCount
        manager {
          id
          firstName
          lastName
          workEmail
        }
      }
    }
  `;

  const data = await graphql<{ departments: Department[] }>(query);
  return data.departments;
}

/**
 * Get available RBAC role types
 */
export async function getRBACRoleTypes(): Promise<string[]> {
  const query = `
    query GetRBACRoleTypes {
      rbacRoleTypes
    }
  `;

  const data = await graphql<{ rbacRoleTypes: string[] }>(query);
  return data.rbacRoleTypes;
}

// ============================================================================
// RBAC Mutations
// ============================================================================

export interface UpdateStaffRBACInput {
  staffId: string;
  staffRoleType: string;
  departmentId?: string;
  granularPermissions: string; // JSON string
}

export interface UpdateStaffRBACPayload {
  success: boolean;
  message: string;
}

/**
 * Update staff member's RBAC role and permissions
 */
export async function updateStaffRBACRole(
  input: UpdateStaffRBACInput
): Promise<UpdateStaffRBACPayload> {
  const mutation = `
    mutation UpdateStaffRBACRole($input: UpdateStaffRBACInput!) {
      updateStaffRbacRole(input: $input) {
        success
        message
      }
    }
  `;

  const data = await graphql<{ updateStaffRbacRole: UpdateStaffRBACPayload }>(
    mutation,
    { input }
  );
  return data.updateStaffRbacRole;
}
