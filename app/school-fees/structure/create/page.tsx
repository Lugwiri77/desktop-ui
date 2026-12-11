'use client'

/**
 * Add a fee to a term. Administrators only, as the server only accepts it from them.
 *
 * A new fee is always active; it can be retired from School fees. The old form had an
 * "Active" checkbox that was never sent to the server, so it's gone rather than kept as a
 * control that does nothing.
 *
 * Grades come from the classes the institution has set up for that year, falling back to
 * the usual grades for its kind of school before any classes exist.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { CheckCircleIcon } from '@heroicons/react/24/outline'
import { createFeeStructure, getInstitutionClasses } from '@/lib/education-api'
import { formatCurrency } from '@/lib/formatting-utils'
import { isAdministrator, isEducationInstitution, type UserInfo } from '@/lib/roles'
import { BackButton } from '../../../components/back-button'
import { Button } from '../../../components/button'
import { Checkbox, CheckboxField } from '../../../components/checkbox'
import { Description, Field, FieldGroup, Label } from '../../../components/fieldset'
import { Input } from '../../../components/input'
import { Select } from '../../../components/select'
import { Textarea } from '../../../components/textarea'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, Notice, PageHeader, Panel } from '../../../components/kastaem-kit'
import { academicYearOptions, currentPeriod, feeTypeLabel, schoolTypeLabel, termLabel, termsFor } from '../../terms'

const FEE_TYPES = [
    'TUITION', 'REGISTRATION', 'ADMISSION', 'EXAM', 'LIBRARY', 'LABORATORY', 'SPORTS', 'TRANSPORT', 'MEALS',
    'ACCOMMODATION', 'ACTIVITY', 'TECHNOLOGY', 'UNIFORM', 'MATERIALS', 'FIELD_TRIP', 'GRADUATION', 'OTHER',
]

/** Used only until the institution has classes for the year. */
const DEFAULT_GRADES: Record<string, string[]> = {
    primaryschool: ['PP1', 'PP2', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9'],
    secondaryschool: ['Form 1', 'Form 2', 'Form 3', 'Form 4', 'Grade 10', 'Grade 11', 'Grade 12'],
    university: ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5', 'Masters', 'PhD'],
    college: ['Year 1', 'Year 2', 'Year 3', 'Certificate', 'Diploma'],
}

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function CreateFeeStructurePage() {
    return (
        <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType) && isAdministrator(u.userRole)} elsewhere="/school-fees">
            {(user) => <CreateFee user={user} />}
        </DesktopPage>
    )
}

function CreateFee({ user }: { user: UserInfo }) {
    const router = useRouter()
    const institutionId = user.organizationId ?? ''
    const start = currentPeriod(user)

    const [form, setForm] = useState({
        feeName: '',
        feeType: 'TUITION',
        amount: '',
        description: '',
        academicYear: start.academicYear,
        term: start.term,
        gradeLevel: '',
        allGrades: false,
        isMandatory: true,
    })
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [created, setCreated] = useState<string | null>(null)

    const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }))

    const classes = useQuery({
        queryKey: ['institution-classes', institutionId, form.academicYear],
        queryFn: () => getInstitutionClasses(institutionId, form.academicYear),
        enabled: !!institutionId,
    })

    const fromClasses = Array.from(new Set((classes.data ?? []).map((c) => c.gradeLevel).filter((g): g is string => !!g))).sort()
    const grades = fromClasses.length ? fromClasses : DEFAULT_GRADES[user.educationalInstitutionSubcategory?.toLowerCase() ?? ''] ?? []

    const amount = Number(form.amount)

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        if (!form.feeName.trim()) return setError('Give the fee a name.')
        if (!(amount > 0)) return setError('Enter an amount above zero.')
        if (!form.allGrades && !form.gradeLevel) return setError('Choose a grade, or tick “All grades”.')

        setSaving(true)
        try {
            await createFeeStructure({
                institutionId,
                feeName: form.feeName.trim(),
                feeType: form.feeType,
                amountKes: amount,
                academicYear: form.academicYear,
                term: form.term,
                gradeLevel: form.allGrades ? null : form.gradeLevel,
                isMandatory: form.isMandatory,
                description: form.description.trim() || null,
            })
            setCreated(form.feeName.trim())
        } catch (err) {
            setError(message(err, 'Couldn’t save the fee. Try again.'))
        } finally {
            setSaving(false)
        }
    }

    if (created) {
        return (
            <div className="mx-auto max-w-xl pt-10">
                <Panel>
                    <EmptyState
                        icon={CheckCircleIcon}
                        title={`${created} added`}
                        text={`It applies to ${form.allGrades ? 'every grade' : form.gradeLevel} in ${termLabel(form.term)} ${form.academicYear}. Invoice a class to charge it to students.`}
                        action={
                            <div className="flex flex-wrap justify-center gap-3">
                                <Button className="btn-primary" href="/school-fees/bulk-invoice">
                                    Invoice a class
                                </Button>
                                <Button
                                    outline
                                    onClick={() => {
                                        setCreated(null)
                                        setForm((f) => ({ ...f, feeName: '', amount: '', description: '' }))
                                    }}
                                >
                                    Add another fee
                                </Button>
                                <Button plain href="/school-fees">
                                    Back to school fees
                                </Button>
                            </div>
                        }
                    />
                </Panel>
            </div>
        )
    }

    return (
        <div className="max-w-3xl space-y-6">
            <BackButton href="/school-fees">School fees</BackButton>
            <PageHeader eyebrow={schoolTypeLabel(user)} title="New fee" description="A charge for one term, for one grade or for all of them." />

            {error && (
                <Notice tone="error" onDismiss={() => setError('')}>
                    {error}
                </Notice>
            )}

            <form onSubmit={submit} className="space-y-6">
                <Panel title="The fee">
                    <FieldGroup>
                        <Field>
                            <Label>Name</Label>
                            <Input value={form.feeName} onChange={(e) => set('feeName', e.target.value)} placeholder="e.g. Term 2 tuition" required />
                        </Field>
                        <div className="grid gap-6 sm:grid-cols-2">
                            <Field>
                                <Label>Type</Label>
                                <Select value={form.feeType} onChange={(e) => set('feeType', e.target.value)}>
                                    {FEE_TYPES.map((t) => (
                                        <option key={t} value={t}>
                                            {feeTypeLabel(t)}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                            <Field>
                                <Label>Amount (KES)</Label>
                                <Input type="number" inputMode="decimal" step="0.01" min="0" value={form.amount} onChange={(e) => set('amount', e.target.value)} placeholder="45000" required />
                                {amount > 0 && <Description>{formatCurrency(amount)} per student</Description>}
                            </Field>
                        </div>
                        <Field>
                            <Label>Note for parents (optional)</Label>
                            <Textarea rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="What the fee covers" />
                        </Field>
                        <CheckboxField>
                            <Checkbox checked={form.isMandatory} onChange={(v) => set('isMandatory', v)} />
                            <Label>Every student pays it</Label>
                            <Description>Untick for optional charges such as transport or a trip.</Description>
                        </CheckboxField>
                    </FieldGroup>
                </Panel>

                <Panel title="Who and when">
                    <FieldGroup>
                        <div className="grid gap-6 sm:grid-cols-2">
                            <Field>
                                <Label>Academic year</Label>
                                <Select value={form.academicYear} onChange={(e) => set('academicYear', e.target.value)}>
                                    {academicYearOptions(user).map((y) => (
                                        <option key={y} value={y}>
                                            {y}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                            <Field>
                                <Label>Term</Label>
                                <Select value={form.term} onChange={(e) => set('term', e.target.value)}>
                                    {termsFor(user).map((t) => (
                                        <option key={t} value={t}>
                                            {termLabel(t)}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                        </div>
                        <CheckboxField>
                            <Checkbox
                                checked={form.allGrades}
                                onChange={(v) => setForm((f) => ({ ...f, allGrades: v, gradeLevel: v ? '' : f.gradeLevel }))}
                            />
                            <Label>All grades</Label>
                            <Description>Charged to every student, whatever their grade.</Description>
                        </CheckboxField>
                        {!form.allGrades && (
                            <Field>
                                <Label>Grade</Label>
                                <Select value={form.gradeLevel} onChange={(e) => set('gradeLevel', e.target.value)} disabled={classes.isLoading}>
                                    <option value="">{classes.isLoading ? 'Loading grades…' : 'Choose a grade'}</option>
                                    {grades.map((g) => (
                                        <option key={g} value={g}>
                                            {g}
                                        </option>
                                    ))}
                                </Select>
                                {!classes.isLoading && fromClasses.length === 0 && (
                                    <Description>No classes are set up for {form.academicYear} yet, so these are the usual grades for your kind of school.</Description>
                                )}
                            </Field>
                        )}
                    </FieldGroup>
                </Panel>

                <div className="flex justify-end gap-3">
                    <Button plain onClick={() => router.push('/school-fees')}>
                        Cancel
                    </Button>
                    <Button type="submit" className="btn-primary" disabled={saving}>
                        {saving ? 'Saving…' : 'Add fee'}
                    </Button>
                </div>
            </form>
        </div>
    )
}
