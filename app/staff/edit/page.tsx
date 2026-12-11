'use client'

/**
 * Change a staff member's details, or set them a new password. Administrators only.
 *
 * Only the fields that changed are sent, so an unchanged username isn't re-checked for
 * uniqueness against itself.
 */

import { useIdParam } from '@/app/components/use-id-param'
import { useEffect, useState, Suspense } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { get, put } from '@/lib/api'
import { isAdministrator } from '@/lib/roles'
import { getDepartments, type Department } from '@/lib/graphql'
import { DesktopPage } from '../../components/desktop-page'
import { LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { BackButton } from '@/app/components/back-button'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Field, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'

interface StaffMember {
  id: string
  first_name: string
  middle_name?: string
  last_name: string
  username: string
  work_email: string
  phone_number: string
  designation?: string
  department_id?: string
  staff_type: string
}

const FIELDS = ['first_name', 'middle_name', 'last_name', 'username', 'work_email', 'phone_number', 'designation', 'department_id'] as const
type Form = Record<(typeof FIELDS)[number], string>

const formFrom = (s: StaffMember): Form => ({
  first_name: s.first_name,
  middle_name: s.middle_name ?? '',
  last_name: s.last_name,
  username: s.username,
  work_email: s.work_email,
  phone_number: s.phone_number,
  designation: s.designation ?? '',
  department_id: s.department_id ?? '',
})

/** Optional fields go to the server as null when cleared. */
const OPTIONAL = new Set<string>(['middle_name', 'designation', 'department_id'])

function EditStaffPageBody() {
  return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <EditStaff />}</DesktopPage>
}

function EditStaff() {
  const router = useRouter()
  const staffId = useIdParam()

  const staffQuery = useQuery({
    queryKey: ['staffMember', staffId],
    queryFn: async () => {
      const res = await get<{ status: string; staff?: StaffMember; message?: string }>(`/auth/staff/${staffId}`)
      if (res.status !== 'success' || !res.staff) throw new Error(res.message || 'That staff member wasn’t found.')
      return res.staff
    },
  })
  const { data: departments, isLoading: departmentsLoading } = useQuery<Department[]>({ queryKey: ['departments'], queryFn: getDepartments })

  const member = staffQuery.data
  const [form, setForm] = useState<Form | null>(null)
  useEffect(() => {
    if (member) setForm(formFrom(member))
  }, [member])

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (e: { target: { name: string; value: string } }) => setForm((f) => (f ? { ...f, [e.target.name]: e.target.value } : f))

  const changes = (): Record<string, string | null> => {
    if (!member || !form) return {}
    const before = formFrom(member)
    const out: Record<string, string | null> = {}
    for (const k of FIELDS) {
      const value = form[k].trim()
      if (value !== before[k]) out[k] = value || (OPTIONAL.has(k) ? null : value)
    }
    return out
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const update = changes()
    if (Object.keys(update).length === 0) return router.push('/staff')

    setSaving(true)
    try {
      const res = await put<{ status: string; message?: string }>(`/auth/staff/${staffId}`, update)
      if (res.status !== 'success') throw new Error(res.message || 'Could not save the changes.')
      toast.success('Saved.')
      router.push('/staff')
    } catch (err) {
      setError((err as Error)?.message || 'Could not save the changes.')
      setSaving(false)
    }
  }

  const name = member ? `${member.first_name} ${member.last_name}` : 'Staff member'

  return (
      <div className="max-w-4xl space-y-6">
        <BackButton href="/staff">Staff</BackButton>
        <PageHeader
            eyebrow="Staff"
            title={
              <span className="flex items-center gap-3">
            {name}
                {member?.staff_type === 'administrator' && <Badge color="amber">Administrator</Badge>}
          </span>
            }
            description="Change their details or set them a new password."
        />

        {staffQuery.isError && <Notice tone="error">{(staffQuery.error as Error).message}</Notice>}
        {error && (
            <Notice tone="error" onDismiss={() => setError('')}>
              {error}
            </Notice>
        )}

        {!form ? (
            !staffQuery.isError && (
                <Panel>
                  <LoadingRows rows={4} />
                </Panel>
            )
        ) : (
            <>
              <form onSubmit={save} className="space-y-6">
                <Panel title="Details">
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                    <Field>
                      <Label>First name</Label>
                      <Input name="first_name" value={form.first_name} onChange={set} required />
                    </Field>
                    <Field>
                      <Label>Middle name</Label>
                      <Input name="middle_name" value={form.middle_name} onChange={set} />
                    </Field>
                    <Field>
                      <Label>Last name</Label>
                      <Input name="last_name" value={form.last_name} onChange={set} required />
                    </Field>
                    <Field>
                      <Label>Username</Label>
                      <Input name="username" value={form.username} onChange={set} required autoComplete="off" />
                    </Field>
                    <Field>
                      <Label>Work email</Label>
                      <Input type="email" name="work_email" value={form.work_email} onChange={set} required />
                    </Field>
                    <Field>
                      <Label>Phone number</Label>
                      <Input type="tel" name="phone_number" value={form.phone_number} onChange={set} required />
                    </Field>
                    <Field>
                      <Label>Designation</Label>
                      <Input name="designation" value={form.designation} onChange={set} />
                    </Field>
                    <Field>
                      <Label>Department</Label>
                      <Select name="department_id" value={form.department_id} onChange={set} disabled={departmentsLoading}>
                        <option value="">No department</option>
                        {departments?.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                </Panel>

                <div className="flex gap-3">
                  <Button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Saving…' : 'Save'}
                  </Button>
                  <Button plain onClick={() => router.push('/staff')}>
                    Cancel
                  </Button>
                </div>
              </form>

              <NewPassword staffId={staffId} firstName={member?.first_name ?? 'them'} />
            </>
        )}
      </div>
  )
}

/** A separate form, so setting a password never sends half-edited details with it. */
function NewPassword({ staffId, firstName }: { staffId: string; firstName: string }) {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const close = () => {
    setOpen(false)
    setPassword('')
    setAgain('')
    setError('')
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError('The password needs at least 8 characters.')
    if (password !== again) return setError('The two passwords don’t match.')
    setBusy(true)
    try {
      const res = await put<{ status: string; message?: string }>(`/auth/staff/${staffId}/reset-password`, { new_password: password })
      if (res.status !== 'success') throw new Error(res.message || 'Could not set the password.')
      toast.success(`New password set. Give it to ${firstName} in person.`)
      close()
    } catch (err) {
      setError((err as Error)?.message || 'Could not set the password.')
    } finally {
      setBusy(false)
    }
  }

  return (
      <Panel
          title="Password"
          actions={
              !open && (
                  <Button outline onClick={() => setOpen(true)}>
                    Set a new password
                  </Button>
              )
          }
      >
        {!open ? (
            <p className="text-sm text-ink-muted">For when {firstName} has forgotten theirs. Their current password stops working at once.</p>
        ) : (
            <form onSubmit={submit} className="space-y-4">
              {error && <Notice tone="error">{error}</Notice>}
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <Field>
                  <Label>New password</Label>
                  <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" />
                </Field>
                <Field>
                  <Label>Type it again</Label>
                  <Input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
                </Field>
              </div>
              <div className="flex gap-3">
                <Button type="submit" className="btn-danger" disabled={busy}>
                  {busy ? 'Setting…' : 'Set password'}
                </Button>
                <Button plain onClick={close}>
                  Cancel
                </Button>
              </div>
            </form>
        )}
      </Panel>
  )
}


/** useIdParam reads the query string, which needs a Suspense boundary in the static export. */
export default function EditStaffPage() {
    return (
        <Suspense>
            <EditStaffPageBody />
        </Suspense>
    )
}
