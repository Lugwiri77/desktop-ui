'use client'

/**
 * A staff member's role and permissions. Administrators only.
 *
 * Choosing a role fills in that role's usual permissions; any of them can then be turned
 * on or off for this one person. Every permission that is saved is shown here, grouped by
 * what it is for. (Before, about twenty were saved from the role's defaults but never
 * shown, so nobody could see or change them.)
 */

import { useIdParam } from '@/app/components/use-id-param'
import { useEffect, useMemo, useState, Suspense } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isAdministrator } from '@/lib/roles'
import { getDepartments, getStaffRBACRole, updateStaffRBACRole, type Department } from '@/lib/graphql'
import { DesktopPage } from '@/app/components/desktop-page'
import { LoadingRows, Notice, PageHeader, Panel } from '@/app/components/kastaem-kit'
import { BackButton } from '@/app/components/back-button'
import { Button } from '@/app/components/button'
import { Checkbox, CheckboxField } from '@/app/components/checkbox'
import { Description, Field, Label } from '@/app/components/fieldset'
import { Radio, RadioField, RadioGroup } from '@/app/components/radio'
import { Select } from '@/app/components/select'

// ---------------------------------------------------------------------------
// Roles and what each turns on
// ---------------------------------------------------------------------------

type Role = 'Administrator' | 'CEO' | 'HRManager' | 'ITAdministrator' | 'DepartmentManager' | 'Staff'

const ROLES: { id: Role; label: string; text: string }[] = [
  { id: 'Staff', label: 'Staff', text: 'An ordinary employee. Sees the organisation and little else until given more.' },
  { id: 'DepartmentManager', label: 'Department manager', text: 'Runs one department: its people, its requests and its visitors.' },
  { id: 'HRManager', label: 'HR manager', text: 'Registers staff, sets their roles and manages departments.' },
  { id: 'ITAdministrator', label: 'IT administrator', text: 'The database, integrations, security settings and backups.' },
  { id: 'CEO', label: 'Chief executive', text: 'Everything an administrator can do.' },
  { id: 'Administrator', label: 'Administrator', text: 'Everything.' },
]

type Perms = Record<string, boolean>

interface Item {
  key: string
  label: string
  text?: string
}
interface Group {
  title: string
  text?: string
  sections: { title?: string; items: Item[] }[]
}

const GROUPS: Group[] = [
  {
    title: 'Organisation',
    sections: [
      {
        items: [
          { key: 'can_view_org_info', label: 'See the organisation’s details' },
          { key: 'can_update_org_info', label: 'Change the organisation’s details' },
          { key: 'can_update_org_settings', label: 'Change organisation settings' },
          { key: 'can_manage_database_config', label: 'Manage the database', text: 'Where the organisation’s data is kept' },
        ],
      },
    ],
  },
  {
    title: 'Staff',
    sections: [
      {
        items: [
          { key: 'can_view_staff_list', label: 'See the staff list' },
          { key: 'can_view_staff_details', label: 'See a person’s details' },
          { key: 'can_register_staff', label: 'Register staff' },
          { key: 'can_update_staff_info', label: 'Change a person’s details' },
          { key: 'can_deactivate_staff', label: 'Deactivate staff' },
          { key: 'can_reset_staff_passwords', label: 'Set new passwords' },
          { key: 'can_assign_roles', label: 'Give people roles' },
          { key: 'can_manage_permissions', label: 'Change people’s permissions' },
        ],
      },
    ],
  },
  {
    title: 'Departments',
    sections: [
      {
        items: [
          { key: 'can_view_departments', label: 'See departments' },
          { key: 'can_create_departments', label: 'Create departments' },
          { key: 'can_update_departments', label: 'Change departments' },
          { key: 'can_delete_departments', label: 'Remove departments' },
          { key: 'can_assign_department_managers', label: 'Choose department managers' },
          { key: 'can_view_department_staff', label: 'See a department’s staff' },
          { key: 'can_update_department_staff', label: 'Move staff between departments' },
          { key: 'can_approve_department_requests', label: 'Approve a department’s requests' },
        ],
      },
    ],
  },
  {
    title: 'Visitors',
    text: 'Pick a starting point, then adjust. A starting point changes only the permissions in this box.',
    sections: [
      {
        title: 'At the gate',
        items: [
          { key: 'can_scan_visitor_entry', label: 'Check visitors in', text: 'Scan their code or check the one sent to them' },
          { key: 'can_scan_visitor_exit', label: 'Check visitors out' },
          { key: 'can_view_visitor_logs', label: 'See who is on the premises', text: 'And every entry and exit' },
          { key: 'can_manage_security_alerts', label: 'Receive security alerts' },
        ],
      },
      {
        title: 'At reception',
        items: [
          { key: 'can_route_visitors', label: 'Send visitors to someone' },
          { key: 'can_assign_visitor_destination', label: 'Choose the office or person' },
          { key: 'can_update_visitor_status', label: 'Change a visitor’s status' },
          { key: 'can_send_visitor_notifications', label: 'Text visitors updates' },
        ],
      },
      {
        title: 'Seeing visitors',
        items: [
          { key: 'can_view_assigned_visitors', label: 'See the department’s visitors', text: 'Visitors sent to a person always reach them' },
          { key: 'can_mark_visitor_served', label: 'Mark a visitor done' },
          { key: 'can_transfer_visitors', label: 'Pass a visitor on' },
          { key: 'can_view_visitor_history', label: 'See where a visitor has been' },
        ],
      },
      {
        title: 'Reports',
        items: [
          { key: 'can_view_visitor_analytics', label: 'See visitor figures' },
          { key: 'can_export_visitor_reports', label: 'Download visitor reports' },
          { key: 'can_generate_visitor_insights', label: 'Visitor trends' },
        ],
      },
    ],
  },
  {
    title: 'VIP visitors',
    text: 'Visitors asking for the chief executive are sent to these people first.',
    sections: [
      {
        items: [
          { key: 'is_chief_executive_officer', label: 'Is the chief executive' },
          { key: 'is_secretary', label: 'Is the secretary' },
          { key: 'is_executive_assistant', label: 'Is an executive assistant' },
          { key: 'is_personal_assistant', label: 'Is a personal assistant' },
        ],
      },
    ],
  },
  {
    title: 'Work trips',
    text: 'Who approves trips and claims is set per person under Work trips → Approvers.',
    sections: [
      {
        items: [
          { key: 'can_manage_work_trips', label: 'Manage work trips', text: 'Settings, approvers, budgets and the fleet; sees all trips and spending' },
          { key: 'can_view_work_trip_spending', label: 'See work-trip spending', text: 'Read only, for finance and audit' },
        ],
      },
    ],
  },
  {
    title: 'Places to stay',
    text: 'Everyone in the business can see bookings and check guests in. Asking Kastaem to host stays with administrators.',
    sections: [
      {
        items: [
          { key: 'can_manage_stays', label: 'Manage places to stay', text: 'Create and change listings, link them to your units, add photos, pause and list again' },
        ],
      },
    ],
  },
  {
    title: 'Public transport',
    text: 'Everyone in the business can see the fleet, shifts and fares taken. Asking Kastaem to switch public transport on stays with administrators.',
    sections: [
      {
        items: [
          { key: 'can_manage_transport', label: 'Manage public transport', text: 'Vehicles and their QR codes, routes and fares, crew, refunds, confirming cash, booking rules, departures and seat maps, and the reports' },
          { key: 'can_dispatch_vehicles', label: 'Dispatch vehicles', text: 'Start and close shifts and record the cash each shift took; give booked trips their vehicle and crew' },
          { key: 'can_sell_tickets', label: 'Sell tickets', text: 'Sell booked seats at the counter, find and cancel bookings, and board passengers' },
          { key: 'can_handle_parcels', label: 'Handle parcels', text: 'Take parcels in, load them on vehicles and hand them over' },
          { key: 'can_manage_settlements', label: 'Owner settlements', text: "The sacco's levy, crew pay and deductions, each vehicle's daily statement, and owner shares the sacco pays itself" },
        ],
      },
    ],
  },
  {
    title: 'Food orders',
    text: 'For restaurants, cafés and fast food selling on Kastaem. Asking Kastaem to switch food ordering on stays with administrators.',
    sections: [
      {
        items: [
          { key: 'can_manage_food', label: 'Manage food', text: 'The menu, prices and photos, the restaurant’s hours and delivery, and the reports; also works orders' },
          { key: 'can_handle_food_orders', label: 'Handle food orders', text: 'Accept, prepare, send and hand over orders, reject or cancel them (the customer is refunded), and mark dishes sold out' },
        ],
      },
    ],
  },
  {
    title: 'Deliveries',
    text: 'For courier firms delivering with Kastaem. Asking Kastaem to switch deliveries on stays with administrators.',
    sections: [
      {
        items: [
          { key: 'can_manage_deliveries', label: 'Manage deliveries', text: 'Add, pause and remove the firm’s riders, and see their deliveries and what Kastaem owes the firm' },
        ],
      },
    ],
  },
  {
    title: 'Congregations',
    text: 'For churches, mosques, temples and other religious organisations. Giving and pledges stay with administrators.',
    sections: [
      {
        items: [
          { key: 'can_manage_congregation', label: 'Manage the congregation', text: 'The page in the app, members and households, services and groups; also posts notices' },
          { key: 'can_post_announcements', label: 'Post notices', text: 'Post and withdraw notices to everyone or to a group' },
          { key: 'can_pastoral_care', label: 'Pastoral care', text: 'Read and reply to prayer requests, and see who sent them' },
        ],
      },
    ],
  },
  {
    title: 'Schools',
    text: 'For schools, colleges and universities. Teachers see their own classes without these.',
    sections: [
      {
        items: [
          { key: 'can_manage_students', label: 'Manage students', text: 'Admit and update students, their guardians and app invitations, and who may collect each child' },
          { key: 'can_manage_fees', label: 'School fees', text: 'The bursar: fee structures, billing the term, fee accounts, recording cash and bank payments, credits and refunds' },
          { key: 'can_work_student_gate', label: 'Student gate', text: 'Check students in and out and hand them over to whoever collects them (the Security department can already)' },
          { key: 'can_manage_pickups', label: 'Approve pickups', text: "Approve someone collecting a child who isn't on the child's list" },
          { key: 'can_manage_grades', label: 'Grades and diary', text: 'Enter and finalise grades and the class diary for any class' },
          { key: 'can_manage_curriculum', label: 'Classes and timetable', text: 'Classes, subjects, terms and the timetable' },
          { key: 'can_manage_facilities', label: 'Rooms and library', text: 'Rooms and the library' },
        ],
      },
    ],
  },
  {
    title: 'System',
    sections: [
      {
        items: [
          { key: 'can_manage_integrations', label: 'Manage integrations' },
          { key: 'can_manage_api_keys', label: 'Manage API keys' },
          { key: 'can_manage_security_settings', label: 'Change security settings' },
          { key: 'can_configure_backups', label: 'Set up backups' },
          { key: 'can_view_system_logs', label: 'See system logs' },
          { key: 'can_view_audit_logs', label: 'See the audit log' },
          { key: 'can_view_compliance_data', label: 'See compliance data' },
          { key: 'can_export_reports', label: 'Download reports' },
        ],
      },
    ],
  },
  {
    title: 'Records in general',
    sections: [
      {
        items: [
          { key: 'can_read', label: 'Read' },
          { key: 'can_create', label: 'Create' },
          { key: 'can_update', label: 'Update' },
          { key: 'can_write', label: 'Write and edit content' },
          { key: 'can_approve', label: 'Approve' },
          { key: 'can_publish', label: 'Publish' },
          { key: 'can_delete', label: 'Delete permanently' },
        ],
      },
    ],
  },
]

const ALL_KEYS = GROUPS.flatMap((g) => g.sections.flatMap((s) => s.items.map((i) => i.key)))
const VISITOR_KEYS = GROUPS.find((g) => g.title === 'Visitors')!.sections.flatMap((s) => s.items.map((i) => i.key))

/** The permissions each role turns on; everything not listed is off. */
const ROLE_GRANTS: Record<Exclude<Role, 'Administrator' | 'CEO'>, string[]> = {
  HRManager: [
    'can_view_org_info', 'can_register_staff', 'can_update_staff_info', 'can_deactivate_staff', 'can_view_staff_list',
    'can_view_staff_details', 'can_assign_roles', 'can_manage_permissions', 'can_reset_staff_passwords',
    'can_create_departments', 'can_update_departments', 'can_delete_departments', 'can_view_departments',
    'can_assign_department_managers', 'can_view_department_staff', 'can_update_department_staff', 'can_view_audit_logs',
    'can_export_reports', 'can_view_compliance_data', 'can_read', 'can_view_visitor_logs', 'can_route_visitors',
    'can_assign_visitor_destination', 'can_update_visitor_status', 'can_view_assigned_visitors', 'can_transfer_visitors',
    'can_view_visitor_history', 'can_view_visitor_analytics', 'can_export_visitor_reports', 'can_generate_visitor_insights',
  ],
  ITAdministrator: [
    'can_manage_database_config', 'can_view_org_info', 'can_view_staff_list', 'can_view_staff_details', 'can_view_departments',
    'can_manage_integrations', 'can_view_system_logs', 'can_manage_security_settings', 'can_configure_backups',
    'can_manage_api_keys', 'can_view_audit_logs', 'can_read', 'can_view_visitor_logs', 'can_view_visitor_analytics',
    'can_manage_work_trips', 'can_view_work_trip_spending',
  ],
  DepartmentManager: [
    'can_view_org_info', 'can_view_staff_list', 'can_view_staff_details', 'can_view_departments', 'can_view_department_staff',
    'can_update_department_staff', 'can_approve_department_requests', 'can_export_reports', 'can_update', 'can_approve',
    'can_write', 'can_read', 'can_view_visitor_logs', 'can_update_visitor_status', 'can_view_assigned_visitors',
    'can_mark_visitor_served', 'can_transfer_visitors', 'can_view_visitor_history', 'can_view_visitor_analytics',
    'can_export_visitor_reports',
  ],
  Staff: ['can_view_org_info', 'can_read'],
}

function defaultsFor(role: Role): Perms {
  // Administrators and chief executives get every permission; the VIP flags describe a
  // person rather than grant anything, so they stay off
  const on =
      role === 'Administrator' || role === 'CEO' ? new Set(ALL_KEYS.filter((k) => k.startsWith('can_'))) : new Set(ROLE_GRANTS[role])
  return Object.fromEntries(ALL_KEYS.map((k) => [k, on.has(k)]))
}

/** Starting points for the Visitors box. Each sets every visitor permission, on or off. */
const VISITOR_PRESETS: { label: string; text: string; on: string[] }[] = [
  {
    label: 'Gate officer',
    text: 'Check in and out, logs, alerts',
    on: ['can_scan_visitor_entry', 'can_scan_visitor_exit', 'can_view_visitor_logs', 'can_manage_security_alerts', 'can_view_visitor_history'],
  },
  {
    label: 'Head of security',
    text: 'The gate, plus figures and reports',
    on: [
      'can_scan_visitor_entry', 'can_scan_visitor_exit', 'can_view_visitor_logs', 'can_manage_security_alerts',
      'can_view_visitor_history', 'can_view_visitor_analytics', 'can_export_visitor_reports',
    ],
  },
  {
    label: 'Receptionist',
    text: 'Sends visitors where they’re going',
    on: [
      'can_view_visitor_logs', 'can_route_visitors', 'can_assign_visitor_destination', 'can_update_visitor_status',
      'can_send_visitor_notifications', 'can_view_assigned_visitors', 'can_transfer_visitors', 'can_view_visitor_history',
    ],
  },
  {
    label: 'Head of reception',
    text: 'Reception, plus figures and reports',
    on: [
      'can_view_visitor_logs', 'can_route_visitors', 'can_assign_visitor_destination', 'can_update_visitor_status',
      'can_send_visitor_notifications', 'can_view_assigned_visitors', 'can_transfer_visitors', 'can_view_visitor_history',
      'can_view_visitor_analytics', 'can_export_visitor_reports',
    ],
  },
  {
    label: 'Sees visitors',
    text: 'Takes, finishes and passes on',
    on: ['can_update_visitor_status', 'can_view_assigned_visitors', 'can_mark_visitor_served', 'can_transfer_visitors'],
  },
  {
    label: 'Contracted guard',
    text: 'Check in and out only',
    on: ['can_scan_visitor_entry', 'can_scan_visitor_exit'],
  },
]

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

function StaffRBACRolesPageBody() {
  return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <StaffRole />}</DesktopPage>
}

function StaffRole() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const staffId = useIdParam()

  const staff = useQuery({ queryKey: ['staff-rbac', staffId], queryFn: () => getStaffRBACRole(staffId) })
  const { data: departments = [] } = useQuery<Department[]>({ queryKey: ['departments'], queryFn: getDepartments })

  const [role, setRole] = useState<Role>('Staff')
  const [departmentId, setDepartmentId] = useState('')
  const [perms, setPerms] = useState<Perms>({})
  const [error, setError] = useState('')

  useEffect(() => {
    const s = staff.data
    if (!s) return
    const r = (s.staffRoleType as Role) || 'Staff'
    setRole(r)
    setDepartmentId(s.departmentId ?? '')
    let saved: Perms | null = null
    try {
      saved = s.granularPermissions ? (JSON.parse(s.granularPermissions) as Perms) : null
    } catch {
      saved = null
    }
    setPerms(saved ?? defaultsFor(r))
  }, [staff.data])

  const save = useMutation({
    mutationFn: () =>
        updateStaffRBACRole({
          staffId,
          staffRoleType: role,
          departmentId: role === 'DepartmentManager' ? departmentId : undefined,
          granularPermissions: JSON.stringify(perms),
        }),
    onSuccess: (r) => {
      if (!r.success) return setError(r.message || 'Could not save. Try again.')
      queryClient.invalidateQueries({ queryKey: ['staff-rbac', staffId] })
      queryClient.invalidateQueries({ queryKey: ['staff'] })
      toast.success(r.message || 'Role and permissions saved.')
      router.push('/staff')
    },
    onError: (e: Error) => setError(e.message || 'Could not save. Try again.'),
  })

  const submit = () => {
    setError('')
    if (role === 'DepartmentManager' && !departmentId) return setError('Choose the department they manage.')
    save.mutate()
  }

  const changeRole = (r: Role) => {
    setRole(r)
    setPerms(defaultsFor(r))
  }

  const s = staff.data

  return (
      <div className="max-w-4xl space-y-6">
        <BackButton href="/staff">Staff</BackButton>
        <PageHeader
            eyebrow="Staff"
            title={s ? `${s.firstName} ${s.lastName}` : 'Role and permissions'}
            description={s ? `@${s.username}${s.departmentName ? ` · ${s.departmentName}` : ''}` : undefined}
        />

        {staff.isError && <Notice tone="error">{(staff.error as Error)?.message || 'Could not load their role.'}</Notice>}
        {error && (
            <Notice tone="error" onDismiss={() => setError('')}>
              {error}
            </Notice>
        )}

        {staff.isLoading ? (
            <Panel>
              <LoadingRows rows={5} />
            </Panel>
        ) : (
            s && (
                <>
                  <Panel title="Role">
                    <p className="mb-5 text-sm text-ink-muted">Choosing a role fills in its usual permissions below. You can change any of them afterwards.</p>
                    <RadioGroup value={role} onChange={(v) => changeRole(v as Role)} className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 *:mb-0">
                      {ROLES.map((r) => (
                          <RadioField key={r.id}>
                            <Radio value={r.id} color="blue" />
                            <Label>{r.label}</Label>
                            <Description>{r.text}</Description>
                          </RadioField>
                      ))}
                    </RadioGroup>

                    {role === 'DepartmentManager' && (
                        <Field className="mt-6 max-w-sm">
                          <Label>Department they manage</Label>
                          <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                            <option value="">Choose a department</option>
                            {departments.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name}
                                </option>
                            ))}
                          </Select>
                        </Field>
                    )}
                  </Panel>

                  {GROUPS.map((g) => (
                      <PermissionGroup
                          key={g.title}
                          group={g}
                          perms={perms}
                          onToggle={(key, on) => setPerms((p) => ({ ...p, [key]: on }))}
                          presets={
                              g.title === 'Visitors' && (
                                  <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
                                    {VISITOR_PRESETS.map((p) => (
                                        <button
                                            key={p.label}
                                            type="button"
                                            onClick={() => setPerms((cur) => ({ ...cur, ...Object.fromEntries(VISITOR_KEYS.map((k) => [k, p.on.includes(k)])) }))}
                                            className="rounded-lg px-3 py-2 text-left ring-1 ring-line transition-colors hover:bg-primary-soft hover:ring-primary/20"
                                        >
                                          <span className="block text-sm font-medium text-ink">{p.label}</span>
                                          <span className="block text-xs text-ink-faint">{p.text}</span>
                                        </button>
                                    ))}
                                  </div>
                              )
                          }
                      />
                  ))}

                  <div className="sticky bottom-0 -mx-1 flex gap-3 border-t border-line bg-canvas/95 px-1 py-4 backdrop-blur">
                    <Button className="btn-primary" onClick={submit} disabled={save.isPending}>
                      {save.isPending ? 'Saving…' : 'Save'}
                    </Button>
                    <Button plain onClick={() => router.push('/staff')}>
                      Cancel
                    </Button>
                  </div>
                </>
            )
        )}
      </div>
  )
}

function PermissionGroup({
                           group,
                           perms,
                           onToggle,
                           presets,
                         }: {
  group: Group
  perms: Perms
  onToggle: (key: string, on: boolean) => void
  presets?: React.ReactNode
}) {
  const keys = useMemo(() => group.sections.flatMap((s) => s.items.map((i) => i.key)), [group])
  const on = keys.filter((k) => perms[k]).length

  return (
      <Panel
          title={group.title}
          actions={
            <span className="text-xs tabular-nums text-ink-faint">
          {on} of {keys.length} on
        </span>
          }
      >
        {group.text && <p className="mb-5 text-sm text-ink-muted">{group.text}</p>}
        {presets}
        <div className="space-y-6">
          {group.sections.map((section, i) => (
              <div key={section.title ?? i}>
                {section.title && <p className="mb-3 text-xs font-semibold tracking-wide text-ink-faint uppercase">{section.title}</p>}
                <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                  {section.items.map((item) => (
                      <CheckboxField key={item.key}>
                        <Checkbox color="blue" checked={!!perms[item.key]} onChange={(v) => onToggle(item.key, v)} />
                        <Label>{item.label}</Label>
                        {item.text && <Description>{item.text}</Description>}
                      </CheckboxField>
                  ))}
                </div>
              </div>
          ))}
        </div>
      </Panel>
  )
}



/** useIdParam reads the query string, which needs a Suspense boundary in the static export. */
export default function StaffRBACRolesPage() {
    return (
        <Suspense>
            <StaffRBACRolesPageBody />
        </Suspense>
    )
}
