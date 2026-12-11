'use client'

/**
 * Register a member of staff. Administrators only.
 *
 * They sign in with the username and the password set here, and can change the password
 * afterwards. Roles are set on the next screen (Staff → Roles), not here: a new person
 * starts as plain staff.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { post } from '@/lib/api'
import { isAdministrator } from '@/lib/roles'
import { getDepartments, type Department } from '@/lib/graphql'
import { DesktopPage } from '../../components/desktop-page'
import { Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { BackButton } from '@/app/components/back-button'
import { Button } from '../../components/button'
import { Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'
import { DatePicker } from '../../components/DatePicker'

const EMPLOYMENT_TERMS = [
  { value: 'PermanentAndPensionable', label: 'Permanent and pensionable' },
  { value: 'FixedTerm', label: 'Fixed term' },
  { value: 'FullTimeContract', label: 'Full-time contract' },
  { value: 'PartTimeContract', label: 'Part-time contract' },
  { value: 'Casual', label: 'Casual' },
]

const EMPTY = {
  first_name: '',
  middle_name: '',
  last_name: '',
  title: '',
  date_of_birth: '',
  gender: '',
  username: '',
  work_email: '',
  personal_email: '',
  phone_number: '',
  country_code: 'KE',
  designation: '',
  department_id: '',
  tax_number: '',
  employment_number: '',
  employment_date: '',
  employment_term: '',
  job_group: '',
  password: '',
  confirm_password: '',
}

type Form = typeof EMPTY

export default function RegisterStaffPage() {
  return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <RegisterStaff />}</DesktopPage>
}

function RegisterStaff() {
  const router = useRouter()
  const [form, setForm] = useState<Form>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Picked from a list so nobody can be put in a department that doesn't exist
  const { data: departments, isLoading: departmentsLoading } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: getDepartments,
  })

  // This computer's date, not UTC's: before 3 a.m. in Nairobi UTC is still yesterday
  const today = format(new Date(), 'yyyy-MM-dd')

  /** Takes `name` and `value` only, which both inputs and DatePicker provide. */
  const set = (e: { target: { name: string; value: string } }) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (form.password.length < 8) return setError('The password needs at least 8 characters.')
    if (form.password !== form.confirm_password) return setError('The two passwords don’t match.')

    setSaving(true)
    try {
      const orNull = (v: string) => v.trim() || null
      await post('/auth/register_organization_staff', {
        first_name: form.first_name.trim(),
        middle_name: orNull(form.middle_name),
        last_name: form.last_name.trim(),
        title: orNull(form.title),
        date_of_birth: form.date_of_birth,
        gender: form.gender,
        username: form.username.trim(),
        work_email: form.work_email.trim(),
        personal_email: form.personal_email.trim(),
        phone_number: form.phone_number.trim(),
        country_code: form.country_code,
        designation: orNull(form.designation),
        department_id: form.department_id || null,
        tax_number: orNull(form.tax_number),
        employment_number: orNull(form.employment_number),
        employment_date: form.employment_date || null,
        employment_term: form.employment_term || null,
        job_group: orNull(form.job_group),
        password: form.password,
        roles: {},
        permissions: {},
        address_components: null,
      })
      toast.success(`${form.first_name.trim()} is registered.`)
      router.push('/staff')
    } catch (err) {
      setError((err as Error)?.message || 'Could not register them. Try again.')
      setSaving(false)
    }
  }

  return (
      <div className="max-w-4xl space-y-6">
        <BackButton href="/staff">Staff</BackButton>
        <PageHeader eyebrow="Staff" title="Register staff" description="They sign in with the username and password you set here." />

        {error && (
            <Notice tone="error" onDismiss={() => setError('')}>
              {error}
            </Notice>
        )}

        <form onSubmit={submit} className="space-y-6">
          <Panel title="Personal details">
            <FieldGroup>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-4">
                <Field>
                  <Label>Title</Label>
                  <Input name="title" value={form.title} onChange={set} placeholder="Mr, Ms, Dr" />
                </Field>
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
              </div>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <DatePicker label="Date of birth" name="date_of_birth" value={form.date_of_birth} onChange={set} required maxDate={today} />
                <Field>
                  <Label>Gender</Label>
                  <Select name="gender" value={form.gender} onChange={set} required>
                    <option value="">Choose…</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </Select>
                </Field>
              </div>
            </FieldGroup>
          </Panel>

          <Panel title="Sign-in and contact">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <Field>
                <Label>Username</Label>
                <Input name="username" value={form.username} onChange={set} required autoComplete="off" />
              </Field>
              <Field>
                <Label>Phone number</Label>
                <Input type="tel" name="phone_number" value={form.phone_number} onChange={set} required placeholder="712345678" />
              </Field>
              <Field>
                <Label>Work email</Label>
                <Input type="email" name="work_email" value={form.work_email} onChange={set} required />
              </Field>
              <Field>
                <Label>Personal email</Label>
                <Input type="email" name="personal_email" value={form.personal_email} onChange={set} required />
              </Field>
            </div>
          </Panel>

          <Panel title="Employment">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <Field>
                <Label>Designation</Label>
                <Input name="designation" value={form.designation} onChange={set} placeholder="e.g. Accountant" />
              </Field>
              <Field>
                <Label>Department</Label>
                <Select name="department_id" value={form.department_id} onChange={set} disabled={departmentsLoading}>
                  <option value="">{departmentsLoading ? 'Loading departments…' : 'Choose a department'}</option>
                  {departments
                      ?.filter((d) => d.isActive)
                      .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                      ))}
                </Select>
              </Field>
              <Field>
                <Label>Employment number</Label>
                <Input name="employment_number" value={form.employment_number} onChange={set} placeholder="e.g. EMP001" />
              </Field>
              <Field>
                <Label>Job group</Label>
                <Input name="job_group" value={form.job_group} onChange={set} />
              </Field>
              <DatePicker label="Employment date" name="employment_date" value={form.employment_date} onChange={set} maxDate={today} />
              <Field>
                <Label>Terms</Label>
                <Select name="employment_term" value={form.employment_term} onChange={set}>
                  <option value="">Choose…</option>
                  {EMPLOYMENT_TERMS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                  ))}
                </Select>
              </Field>
              <Field>
                <Label>Tax number (KRA PIN)</Label>
                <Input name="tax_number" value={form.tax_number} onChange={set} />
              </Field>
            </div>
          </Panel>

          <Panel title="Password">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <Field>
                <Label>Password</Label>
                <Input type="password" name="password" value={form.password} onChange={set} required minLength={8} autoComplete="new-password" />
              </Field>
              <Field>
                <Label>Type it again</Label>
                <Input type="password" name="confirm_password" value={form.confirm_password} onChange={set} required minLength={8} autoComplete="new-password" />
              </Field>
            </div>
          </Panel>

          <div className="flex gap-3">
            <Button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Registering…' : 'Register'}
            </Button>
            <Button plain onClick={() => router.push('/staff')}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
  )
}

