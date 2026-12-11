'use client'

/**
 * Start a fundraising campaign. Administrators and IT administrators only.
 *
 * Fixed here: the end date was sent as "2026-12-31T12:00", with no time zone, which the
 * server's date-time type rejects, so any campaign with an end date failed to save. It's
 * now a date, ending at the close of that day on this computer's clock, sent in UTC.
 *
 * A campaign is checked by Kastaem before it can take donations; the page says so up
 * front instead of after the fact.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { createCampaign, type CreateCampaignInput } from '@/lib/groups-api'
import { formatCurrency } from '@/lib/formatting-utils'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { Checkbox, CheckboxField } from '../../components/checkbox'
import { DatePicker } from '../../components/DatePicker'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'
import { Textarea } from '../../components/textarea'
import { DesktopPage } from '../../components/desktop-page'
import { Notice, PageHeader, Panel } from '../../components/kastaem-kit'

const CURRENCIES = [
    ['KES', 'Kenyan shilling'],
    ['USD', 'US dollar'],
    ['EUR', 'Euro'],
    ['GBP', 'British pound'],
]

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const pad = (n: number) => String(n).padStart(2, '0')
const tomorrow = () => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export default function CreateCampaignPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole) || u.staffRole === 'ITAdministrator'} elsewhere="/campaigns">
            {() => <CreateCampaign />}
        </DesktopPage>
    )
}

function CreateCampaign() {
    const router = useRouter()
    const qc = useQueryClient()
    const [form, setForm] = useState({
        title: '',
        description: '',
        story: '',
        targetAmount: '',
        currency: 'KES',
        endDate: '',
        category: '',
        location: '',
        coverImageUrl: '',
        tags: '',
        beneficiaryName: '',
        beneficiaryContact: '',
        beneficiaryIdNumber: '',
        isPublic: true,
        allowAnonymousDonations: true,
        showDonorNames: true,
    })
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }))
    const text = (key: keyof typeof form) => (e: { target: { value: string } }) => set(key, e.target.value as never)

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        if (!form.title.trim()) return setError('Give the campaign a title.')
        if (!form.description.trim()) return setError('Add a short summary.')
        if (!(Number(form.targetAmount) > 0)) return setError('Enter a target above zero.')
        if (form.coverImageUrl && !/^https:\/\//i.test(form.coverImageUrl.trim())) return setError('The cover picture must be an https:// link.')

        // Only what was filled in; empty strings would overwrite the server's defaults
        const input: CreateCampaignInput = {
            title: form.title.trim(),
            description: form.description.trim(),
            targetAmount: String(Number(form.targetAmount)),
            currency: form.currency,
            isPublic: form.isPublic,
            allowAnonymousDonations: form.allowAnonymousDonations,
            showDonorNames: form.showDonorNames,
        }
        const optional = ['story', 'category', 'location', 'coverImageUrl', 'beneficiaryName', 'beneficiaryContact', 'beneficiaryIdNumber'] as const
        for (const k of optional) if (form[k].trim()) input[k] = form[k].trim()
        if (form.endDate) input.endDate = new Date(`${form.endDate}T23:59:59`).toISOString()
        const tags = form.tags.split(',').map((t) => t.trim()).filter(Boolean)
        if (tags.length) input.tags = tags

        setSaving(true)
        try {
            const result = await createCampaign(input)
            if (!result.success || !result.campaign) return setError(result.message || 'Couldn’t create the campaign.')
            qc.invalidateQueries({ queryKey: ['campaigns'] })
            router.push(`/campaigns/view?id=${result.campaign.id}`)
        } catch (err) {
            setError(message(err, 'Couldn’t create the campaign. Try again.'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="max-w-3xl space-y-6">
            <BackButton href="/campaigns">Fundraising</BackButton>
            <PageHeader title="New campaign" description="Kastaem checks each campaign before it can take donations." />

            {error && (
                <Notice tone="error" onDismiss={() => setError('')}>
                    {error}
                </Notice>
            )}

            <form onSubmit={submit} className="space-y-6">
                <Panel title="The cause">
                    <FieldGroup>
                        <Field>
                            <Label>Title</Label>
                            <Input value={form.title} onChange={text('title')} maxLength={200} placeholder="e.g. New classrooms for Kibera Primary" />
                        </Field>
                        <Field>
                            <Label>Summary</Label>
                            <Textarea rows={3} value={form.description} onChange={text('description')} placeholder="Two or three sentences on what the money is for" />
                            <Description>Shown on the campaign card.</Description>
                        </Field>
                        <Field>
                            <Label>Full story (optional)</Label>
                            <Textarea rows={8} value={form.story} onChange={text('story')} placeholder="Why you’re raising money, and how it will be spent" />
                        </Field>
                        <div className="grid gap-6 sm:grid-cols-2">
                            <Field>
                                <Label>Category (optional)</Label>
                                <Input value={form.category} onChange={text('category')} placeholder="e.g. Education, Medical, Community" />
                            </Field>
                            <Field>
                                <Label>Location (optional)</Label>
                                <Input value={form.location} onChange={text('location')} placeholder="e.g. Nairobi" />
                            </Field>
                        </div>
                        <Field>
                            <Label>Cover picture link (optional)</Label>
                            <Input type="url" value={form.coverImageUrl} onChange={text('coverImageUrl')} placeholder="https://…" />
                        </Field>
                        <Field>
                            <Label>Tags (optional)</Label>
                            <Input value={form.tags} onChange={text('tags')} placeholder="school, building, community" />
                            <Description>Separate with commas.</Description>
                        </Field>
                    </FieldGroup>
                </Panel>

                <Panel title="Goal">
                    <FieldGroup>
                        <div className="grid gap-6 sm:grid-cols-2">
                            <Field>
                                <Label>Target</Label>
                                <Input type="number" inputMode="decimal" min="1" step="0.01" value={form.targetAmount} onChange={text('targetAmount')} placeholder="100000" />
                                {Number(form.targetAmount) > 0 && <Description>{formatCurrency(form.targetAmount, form.currency)}</Description>}
                            </Field>
                            <Field>
                                <Label>Currency</Label>
                                <Select value={form.currency} onChange={text('currency')}>
                                    {CURRENCIES.map(([code, name]) => (
                                        <option key={code} value={code}>
                                            {code}, {name}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                        </div>
                        <div>
                            <DatePicker label="Last day (optional)" name="endDate" value={form.endDate} onChange={text('endDate')} minDate={tomorrow()} />
                            <p className="mt-2 text-sm text-ink-muted">Donations close at the end of that day. Leave empty to keep it open.</p>
                        </div>
                    </FieldGroup>
                </Panel>

                <Panel title="Who benefits">
                    <FieldGroup>
                        <Field>
                            <Label>Beneficiary (optional)</Label>
                            <Input value={form.beneficiaryName} onChange={text('beneficiaryName')} placeholder="The person or organisation the money goes to" />
                        </Field>
                        <div className="grid gap-6 sm:grid-cols-2">
                            <Field>
                                <Label>Their phone or email (optional)</Label>
                                <Input value={form.beneficiaryContact} onChange={text('beneficiaryContact')} />
                            </Field>
                            <Field>
                                <Label>ID or registration number (optional)</Label>
                                <Input value={form.beneficiaryIdNumber} onChange={text('beneficiaryIdNumber')} />
                                <Description>Helps Kastaem verify the campaign.</Description>
                            </Field>
                        </div>
                    </FieldGroup>
                </Panel>

                <Panel title="Visibility">
                    <FieldGroup>
                        <CheckboxField>
                            <Checkbox checked={form.isPublic} onChange={(v) => set('isPublic', v)} />
                            <Label>Public</Label>
                            <Description>Anyone on Kastaem can find it. Untick to share it only by link.</Description>
                        </CheckboxField>
                        <CheckboxField>
                            <Checkbox checked={form.allowAnonymousDonations} onChange={(v) => set('allowAnonymousDonations', v)} />
                            <Label>Allow anonymous donations</Label>
                        </CheckboxField>
                        <CheckboxField>
                            <Checkbox checked={form.showDonorNames} onChange={(v) => set('showDonorNames', v)} />
                            <Label>Show donors’ names</Label>
                            <Description>Donors who chose to stay anonymous are never named.</Description>
                        </CheckboxField>
                    </FieldGroup>
                </Panel>

                <div className="flex justify-end gap-3">
                    <Button plain href="/campaigns">
                        Cancel
                    </Button>
                    <Button type="submit" className="btn-primary" disabled={saving}>
                        {saving ? 'Creating…' : 'Create campaign'}
                    </Button>
                </div>
            </form>
        </div>
    )
}
