'use client'

/**
 * School settings: pick-up and drop-off rules. Administrators of education institutions.
 *
 * Fixed here:
 *   - Only organisations whose type was literally "education" or "institution" could
 *     open it; real schools are "EducationalInstitution" and the like, so nobody could.
 *   - The form never loaded the school's current settings: it opened on defaults, so
 *     saving overwrote whatever had been set. It now loads them first.
 *   - Guardian alerts, ID checks and QR check-in were offered, but the server never
 *     reports them back, so the form could only guess. They're left out until it does;
 *     pick-up hours are sent only when filled in.
 */

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { graphql } from '@/lib/graphql'
import { isAdministrator, isEducationInstitution, type UserInfo } from '@/lib/roles'
import { Button } from '../../components/button'
import { Checkbox, CheckboxField } from '../../components/checkbox'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { DesktopPage } from '../../components/desktop-page'
import { LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'

type Settings = { enablePickupDropoff: boolean; requirePickupApproval: boolean; minorStudentAgeThreshold?: number | null }
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function EducationSettingsPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole) && isEducationInstitution(u.accountType, u.organizationType)}>
            {(user) => <SchoolSettings user={user} />}
        </DesktopPage>
    )
}

function SchoolSettings({ user }: { user: UserInfo }) {
    const qc = useQueryClient()
    const institutionId = user.organizationId ?? ''
    const current = useQuery({
        queryKey: ['institution-settings', institutionId],
        queryFn: () =>
            graphql<{ getInstitutionSettings: Settings }>(
                `query Settings($institutionId: String!) { getInstitutionSettings(institutionId: $institutionId) { enablePickupDropoff requirePickupApproval minorStudentAgeThreshold } }`,
                { institutionId },
            ).then((d) => d.getInstitutionSettings),
    })

    const [form, setForm] = useState<Settings & { age: string; start: string; end: string }>({ enablePickupDropoff: true, requirePickupApproval: true, age: '18', start: '', end: '' })
    useEffect(() => {
        if (current.data)
            setForm((f) => ({ ...f, ...current.data, age: current.data!.minorStudentAgeThreshold != null ? String(current.data!.minorStudentAgeThreshold) : '18' }))
    }, [current.data])

    const save = useMutation({
        mutationFn: async () => {
            const age = Number(form.age)
            if (!(Number.isInteger(age) && age >= 1 && age <= 30)) throw new Error('The age must be a whole number from 1 to 30.')
            if ((form.start && !form.end) || (!form.start && form.end)) throw new Error('Give both the earliest and latest pick-up time, or neither.')
            if (form.start && form.end && form.start >= form.end) throw new Error('The earliest pick-up time must come before the latest.')
            const d = await graphql<{ updateInstitutionSettings: { success: boolean; message: string } }>(
                `mutation SaveSettings($input: UpdateInstitutionSettingsInput!) { updateInstitutionSettings(input: $input) { success message } }`,
                {
                    input: {
                        institutionId,
                        enablePickupDropoff: form.enablePickupDropoff,
                        requirePickupApproval: form.requirePickupApproval,
                        minorStudentAgeThreshold: age,
                        ...(form.start && form.end ? { allowedPickupTimeStart: `${form.start}:00`, allowedPickupTimeEnd: `${form.end}:00` } : {}),
                    },
                },
            )
            if (!d.updateInstitutionSettings.success) throw new Error(d.updateInstitutionSettings.message)
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: ['institution-settings', institutionId] }),
    })

    return (
        <div className="max-w-2xl space-y-6">
            <PageHeader title="School settings" description="How students are dropped off and collected." />

            {current.error && <Notice tone="error">{message(current.error, 'Couldn’t load your settings, so nothing can be saved yet.')}</Notice>}
            {save.isSuccess && (
                <Notice tone="success" onDismiss={() => save.reset()}>
                    Saved.
                </Notice>
            )}
            {save.error && (
                <Notice tone="error" onDismiss={() => save.reset()}>
                    {message(save.error, 'Couldn’t save.')}
                </Notice>
            )}

            <Panel>
                {current.isLoading ? (
                    <LoadingRows rows={4} />
                ) : (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault()
                            save.mutate()
                        }}
                    >
                        <FieldGroup>
                            <CheckboxField>
                                <Checkbox checked={form.enablePickupDropoff} onChange={(v) => setForm((f) => ({ ...f, enablePickupDropoff: v }))} />
                                <Label>Record drop-off and pick-up at the gate</Label>
                                <Description>Security staff check students in and out on the Student check-in screen.</Description>
                            </CheckboxField>
                            <CheckboxField disabled={!form.enablePickupDropoff}>
                                <Checkbox checked={form.requirePickupApproval} onChange={(v) => setForm((f) => ({ ...f, requirePickupApproval: v }))} />
                                <Label>A guardian must approve each pick-up</Label>
                                <Description>For students under the age below. The guardian approves in the Kastaem app.</Description>
                            </CheckboxField>
                            <Field disabled={!form.enablePickupDropoff} className="max-w-40">
                                <Label>Approval needed under age</Label>
                                <Input type="number" min="1" max="30" value={form.age} onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))} />
                            </Field>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field disabled={!form.enablePickupDropoff}>
                                    <Label>Earliest pick-up (optional)</Label>
                                    <Input type="time" value={form.start} onChange={(e) => setForm((f) => ({ ...f, start: e.target.value }))} />
                                </Field>
                                <Field disabled={!form.enablePickupDropoff}>
                                    <Label>Latest pick-up (optional)</Label>
                                    <Input type="time" value={form.end} onChange={(e) => setForm((f) => ({ ...f, end: e.target.value }))} />
                                </Field>
                            </div>
                            <p className="text-sm text-ink-muted">Leave the times empty to keep the hours you set before.</p>
                        </FieldGroup>
                        <div className="mt-8 flex justify-end">
                            <Button type="submit" className="btn-primary" disabled={save.isPending || !!current.error}>
                                {save.isPending ? 'Saving…' : 'Save'}
                            </Button>
                        </div>
                    </form>
                )}
            </Panel>
        </div>
    )
}
