'use client'

/**
 * The older roles screen: job roles as yes/no flags, and seven broad permissions.
 *
 * Kept 'use client' because a server page.tsx renders it.
 */

import { useIdParam } from '@/app/components/use-id-param'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { get, put } from '@/lib/api'
import { isAdministrator } from '@/lib/roles'
import { DesktopPage } from '@/app/components/desktop-page'
import { LoadingRows, Notice, PageHeader, Panel } from '@/app/components/kastaem-kit'
import { BackButton } from '@/app/components/back-button'
import { Button } from '@/app/components/button'
import { Checkbox, CheckboxField } from '@/app/components/checkbox'
import { Description, Label } from '@/app/components/fieldset'

const ROLES = [
  ['is_super_admin', 'Super admin', 'Full control of the system'],
  ['is_chief_executive_officer', 'Chief executive officer', 'Executive leadership'],
  ['is_chairman', 'Chairman', 'Chairs the board'],
  ['is_board_of_directors', 'Board member', 'Sits on the board'],
  ['is_director', 'Director', 'Heads a department'],
  ['is_admin', 'Admin', 'Administrative access'],
  ['is_hr', 'Human resources', ''],
  ['is_procurement', 'Procurement', ''],
  ['is_finance', 'Finance', ''],
  ['is_maintenance', 'Maintenance', ''],
  ['is_public_relations', 'Public relations', ''],
  ['is_security', 'Security', ''],
  ['is_store_keeper', 'Store keeper', ''],
  ['is_transport', 'Transport', ''],
  ['is_secretary', 'Secretary', 'Receives VIP visitors'],
  ['is_executive_assistant', 'Executive assistant', 'Receives VIP visitors'],
  ['is_personal_assistant', 'Personal assistant', 'Receives VIP visitors'],
] as const

const PERMISSIONS = [
  ['can_read', 'Read', 'See records'],
  ['can_create', 'Create', 'Add new records'],
  ['can_update', 'Update', 'Change existing records'],
  ['can_write', 'Write', 'Write and edit content'],
  ['can_approve', 'Approve', 'Approve requests'],
  ['can_publish', 'Publish', 'Publish content publicly'],
  ['can_delete', 'Delete', 'Delete records permanently'],
] as const

type Flags = Record<string, boolean>

interface StaffRolesPermissions {
  first_name: string
  last_name: string
  username: string
  designation?: string
  roles: Flags
  permissions: Flags
}

export default function StaffRolesPermissionsClient() {
  return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <RolesPermissions />}</DesktopPage>
}

function RolesPermissions() {
  const router = useRouter()
  const staffId = useIdParam()

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['staffRolesPermissions', staffId],
    queryFn: async () => (await get<{ data: StaffRolesPermissions }>(`/auth/staff/${staffId}/roles-permissions`)).data,
  })

  const [roles, setRoles] = useState<Flags>({})
  const [permissions, setPermissions] = useState<Flags>({})
  useEffect(() => {
    if (!data) return
    setRoles(data.roles)
    setPermissions(data.permissions)
  }, [data])

  const save = useMutation({
    mutationFn: () => put(`/auth/staff/${staffId}/roles-permissions`, { roles, permissions }),
    onSuccess: () => {
      toast.success('Roles and permissions saved.')
      router.push('/staff')
    },
  })

  return (
      <div className="max-w-4xl space-y-6">
        <BackButton href="/staff">Staff</BackButton>
        <PageHeader
            eyebrow="Staff"
            title="Roles and permissions"
            description={data ? `${data.first_name} ${data.last_name} (@${data.username})${data.designation ? ` · ${data.designation}` : ''}` : undefined}
        />

        {isError && <Notice tone="error">{(error as Error)?.message || 'Could not load their roles.'}</Notice>}
        {save.isError && <Notice tone="error">{(save.error as Error).message || 'Could not save. Try again.'}</Notice>}

        {isLoading ? (
            <Panel>
              <LoadingRows rows={5} />
            </Panel>
        ) : (
            data && (
                <>
                  <Panel title="Roles">
                    <p className="mb-5 text-sm text-ink-muted">What they do in the organisation.</p>
                    <FlagList items={ROLES} values={roles} onChange={setRoles} />
                  </Panel>
                  <Panel title="Permissions">
                    <p className="mb-5 text-sm text-ink-muted">What they may do with records.</p>
                    <FlagList items={PERMISSIONS} values={permissions} onChange={setPermissions} />
                  </Panel>
                  <div className="flex gap-3">
                    <Button className="btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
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

function FlagList({ items, values, onChange }: { items: readonly (readonly [string, string, string])[]; values: Flags; onChange: (v: Flags) => void }) {
  return (
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
        {items.map(([key, label, hint]) => (
            <CheckboxField key={key}>
              <Checkbox color="blue" checked={!!values[key]} onChange={(on) => onChange({ ...values, [key]: on })} />
              <Label>{label}</Label>
              {hint && <Description>{hint}</Description>}
            </CheckboxField>
        ))}
      </div>
  )
}


