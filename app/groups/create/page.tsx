'use client'

/** Start a chama, savings group or investment club. Administrators and IT administrators. */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { createGroup, GroupType, type CreateGroupInput } from '@/lib/groups-api'
import { formatCurrency } from '@/lib/formatting-utils'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { Checkbox, CheckboxField } from '../../components/checkbox'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'
import { Textarea } from '../../components/textarea'
import { DesktopPage } from '../../components/desktop-page'
import { Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { GROUP_TYPE_LABEL } from '../group-ui'

const FREQUENCIES = [
    ['weekly', 'Weekly'],
    ['bi-weekly', 'Every two weeks'],
    ['monthly', 'Monthly'],
    ['quarterly', 'Every three months'],
    ['annual', 'Yearly'],
]

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function CreateGroupPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole) || u.staffRole === 'ITAdministrator'} elsewhere="/groups">
            {() => <CreateGroup />}
        </DesktopPage>
    )
}

function CreateGroup() {
    const router = useRouter()
    const qc = useQueryClient()
    const [form, setForm] = useState({
        name: '',
        description: '',
        groupType: GroupType.Chama as GroupType,
        contributionFrequency: 'monthly',
        contributionAmount: '',
        contributionDay: '1',
        maxMembers: '',
        isPublic: true,
        requiresApproval: true,
        allowLoans: true,
        location: '',
        meetingSchedule: '',
        rules: '',
    })
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }))
    const text = (key: keyof typeof form) => (e: { target: { value: string } }) => set(key, e.target.value as never)
    const weekly = form.contributionFrequency === 'weekly' || form.contributionFrequency === 'bi-weekly'

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        if (!form.name.trim()) return setError('Give the group a name.')
        if (form.contributionAmount && !(Number(form.contributionAmount) > 0)) return setError('The contribution must be above zero.')
        const day = Number(form.contributionDay)
        if (form.contributionAmount && !(Number.isInteger(day) && day >= 1 && day <= (weekly ? 7 : 28)))
            return setError(weekly ? 'Pick a day of the week.' : 'The contribution day must be between 1 and 28.')
        if (form.maxMembers && !(Number(form.maxMembers) >= 2)) return setError('A group needs room for at least two members.')

        // Only what was filled in, so the server's defaults stand for the rest
        const input: CreateGroupInput = {
            name: form.name.trim(),
            groupType: form.groupType,
            isPublic: form.isPublic,
            requiresApproval: form.requiresApproval,
            allowLoans: form.allowLoans,
        }
        for (const k of ['description', 'location', 'meetingSchedule', 'rules'] as const) if (form[k].trim()) input[k] = form[k].trim()
        if (form.contributionAmount) {
            input.contributionAmount = String(Number(form.contributionAmount))
            input.contributionFrequency = form.contributionFrequency
            input.contributionDay = day
        }
        if (form.maxMembers) input.maxMembers = Number(form.maxMembers)

        setSaving(true)
        try {
            const result = await createGroup(input)
            if (!result.success || !result.group) return setError(result.message || 'Couldn’t create the group.')
            qc.invalidateQueries({ queryKey: ['groups'] })
            router.push(`/groups/view?id=${result.group.id}`)
        } catch (err) {
            setError(message(err, 'Couldn’t create the group. Try again.'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="max-w-3xl space-y-6">
            <BackButton href="/groups">Groups</BackButton>
            <PageHeader title="New group" description="You become the group’s administrator and can invite members once it’s set up." />

            {error && (
                <Notice tone="error" onDismiss={() => setError('')}>
                    {error}
                </Notice>
            )}

            <form onSubmit={submit} className="space-y-6">
                <Panel title="About the group">
                    <FieldGroup>
                        <Field>
                            <Label>Name</Label>
                            <Input value={form.name} onChange={text('name')} maxLength={120} placeholder="e.g. Umoja Women’s Chama" />
                        </Field>
                        <Field>
                            <Label>Kind of group</Label>
                            <Select value={form.groupType} onChange={text('groupType')}>
                                {Object.values(GroupType).map((t) => (
                                    <option key={t} value={t}>
                                        {GROUP_TYPE_LABEL[t]}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field>
                            <Label>Description (optional)</Label>
                            <Textarea rows={3} value={form.description} onChange={text('description')} placeholder="What the group is for" />
                        </Field>
                        <div className="grid gap-6 sm:grid-cols-2">
                            <Field>
                                <Label>Where you meet (optional)</Label>
                                <Input value={form.location} onChange={text('location')} placeholder="e.g. Kisumu" />
                            </Field>
                            <Field>
                                <Label>When you meet (optional)</Label>
                                <Input value={form.meetingSchedule} onChange={text('meetingSchedule')} placeholder="e.g. First Saturday, 2 pm" />
                            </Field>
                        </div>
                    </FieldGroup>
                </Panel>

                <Panel title="Contributions">
                    <FieldGroup>
                        <div className="grid gap-6 sm:grid-cols-3">
                            <Field>
                                <Label>Amount (optional)</Label>
                                <Input type="number" inputMode="decimal" min="1" step="0.01" value={form.contributionAmount} onChange={text('contributionAmount')} placeholder="1000" />
                                {Number(form.contributionAmount) > 0 && <Description>{formatCurrency(form.contributionAmount, 'KES')} each</Description>}
                            </Field>
                            <Field disabled={!form.contributionAmount}>
                                <Label>How often</Label>
                                <Select value={form.contributionFrequency} onChange={text('contributionFrequency')}>
                                    {FREQUENCIES.map(([v, l]) => (
                                        <option key={v} value={v}>
                                            {l}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                            <Field disabled={!form.contributionAmount}>
                                <Label>{weekly ? 'Day of the week' : 'Day of the month'}</Label>
                                {weekly ? (
                                    <Select value={form.contributionDay} onChange={text('contributionDay')}>
                                        {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d, i) => (
                                            <option key={d} value={String(i + 1)}>
                                                {d}
                                            </option>
                                        ))}
                                    </Select>
                                ) : (
                                    <Input type="number" min="1" max="28" value={form.contributionDay} onChange={text('contributionDay')} />
                                )}
                            </Field>
                        </div>
                        <Field className="sm:max-w-xs">
                            <Label>Most members (optional)</Label>
                            <Input type="number" min="2" value={form.maxMembers} onChange={text('maxMembers')} placeholder="No limit" />
                        </Field>
                    </FieldGroup>
                </Panel>

                <Panel title="Rules">
                    <FieldGroup>
                        <CheckboxField>
                            <Checkbox checked={form.isPublic} onChange={(v) => set('isPublic', v)} />
                            <Label>Anyone can find it</Label>
                            <Description>Untick to keep it to people you invite.</Description>
                        </CheckboxField>
                        <CheckboxField>
                            <Checkbox checked={form.requiresApproval} onChange={(v) => set('requiresApproval', v)} />
                            <Label>Approve new members</Label>
                            <Description>An official accepts each request to join.</Description>
                        </CheckboxField>
                        <CheckboxField>
                            <Checkbox checked={form.allowLoans} onChange={(v) => set('allowLoans', v)} />
                            <Label>Members can borrow from the group</Label>
                        </CheckboxField>
                        <Field>
                            <Label>Group rules (optional)</Label>
                            <Textarea rows={5} value={form.rules} onChange={text('rules')} placeholder="Late contributions, loans, leaving the group…" />
                        </Field>
                    </FieldGroup>
                </Panel>

                <div className="flex justify-end gap-3">
                    <Button plain href="/groups">
                        Cancel
                    </Button>
                    <Button type="submit" className="btn-primary" disabled={saving}>
                        {saving ? 'Creating…' : 'Create group'}
                    </Button>
                </div>
            </form>
        </div>
    )
}
