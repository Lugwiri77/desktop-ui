'use client'

/**
 * Set up rent automation for one unit: pick the property and unit, and its tenant is
 * billed every period from the start date.
 *
 * Fixed here:
 *   - "Yearly" failed every time. The form sent "annually", but the server's frequency is
 *     "yearly".
 *   - Tenant details (and every step of linking their account) were printed to the
 *     console. Nothing is logged now.
 *   - A unit has one tenant, so they're selected automatically instead of from a list of
 *     one.
 *   - The start date's earliest day was today in UTC, which in Nairobi is still yesterday
 *     before 3 a.m. It's now today on this computer.
 *   - "Add property" linked to a page that doesn't exist; it now goes to Properties.
 *
 * Invoices go to the tenant's Kastaem account. A tenant registered without one is matched
 * to an account by their email or phone when the unit is chosen; if none matches, they
 * have to join Kastaem first.
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircleIcon, HomeModernIcon } from '@heroicons/react/24/outline'
import { graphql } from '@/lib/graphql'
import { formatCurrency } from '@/lib/formatting-utils'
import { getMyProperties, getTenantByUnit, getUnitsByProperty } from '@/lib/real-estate-api'
import { isAdministrator, type UserInfo } from '@/lib/roles'
import type { Tenant } from '@/types/real-estate'
import { BackButton } from '../../../components/back-button'
import { Button } from '../../../components/button'
import { DatePicker } from '../../../components/DatePicker'
import { Description, Field, FieldGroup, Label } from '../../../components/fieldset'
import { Input } from '../../../components/input'
import { Select } from '../../../components/select'
import { Textarea } from '../../../components/textarea'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../../components/kastaem-kit'
import { FREQUENCY_LABEL, ordinal } from '../schedule-utils'

const FREQUENCIES = ['monthly', 'quarterly', 'yearly'] as const
type Frequency = (typeof FREQUENCIES)[number]

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const pad = (n: number) => String(n).padStart(2, '0')
const asValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The next date falling on `day` of the month, from tomorrow on, as YYYY-MM-DD. */
function nextOn(day: number) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const d = new Date(today.getFullYear(), today.getMonth(), day)
    if (d <= today) d.setMonth(d.getMonth() + 1)
    return asValue(d)
}

export default function CreateSchedulePage() {
    return (
        <DesktopPage allow={(u) => !!u.realEstateBusinessSubcategory && isAdministrator(u.userRole)} elsewhere="/property-management">
            {(user) => <CreateSchedule user={user} />}
        </DesktopPage>
    )
}

function CreateSchedule({ user }: { user: UserInfo }) {
    const router = useRouter()
    const qc = useQueryClient()
    const [propertyId, setPropertyId] = useState('')
    const [unitId, setUnitId] = useState('')
    const [name, setName] = useState('')
    const [amount, setAmount] = useState('')
    const [frequency, setFrequency] = useState<Frequency>('monthly')
    const [dueDay, setDueDay] = useState('1')
    const [startDate, setStartDate] = useState(() => nextOn(1))
    const [description, setDescription] = useState('')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [created, setCreated] = useState(false)

    const properties = useQuery({ queryKey: ['my-properties'], queryFn: getMyProperties })
    const units = useQuery({ queryKey: ['units', propertyId], queryFn: () => getUnitsByProperty(propertyId), enabled: !!propertyId })

    // The unit's tenant, matched to a Kastaem account by email or phone if they have none
    // yet. Done once per unit; a failed match just means they haven't joined.
    const tenant = useQuery({
        queryKey: ['unit-tenant', unitId],
        enabled: !!unitId,
        queryFn: async (): Promise<{ tenant: Tenant | null; linked: boolean }> => {
            const t = await getTenantByUnit(unitId)
            if (!t || t.personalAccountId) return { tenant: t, linked: false }
            try {
                const r = await graphql<{ autoLinkTenantToPersonalAccount: { success: boolean } }>(
                    `mutation Link($tenantId: String!) { autoLinkTenantToPersonalAccount(tenantId: $tenantId) { success } }`,
                    { tenantId: t.id },
                )
                if (r.autoLinkTenantToPersonalAccount.success) return { tenant: await getTenantByUnit(unitId), linked: true }
            } catch {
                // No account with their email or phone
            }
            return { tenant: t, linked: false }
        },
    })

    const property = properties.data?.find((p) => p.id === propertyId)
    const unit = units.data?.find((u) => u.id === unitId)
    const who = tenant.data?.tenant ?? null
    const billable = !!who?.personalAccountId

    // Choosing a unit fills in a name and its listed rent; both can still be changed
    useEffect(() => {
        if (!property || !unit) return
        setName(`${property.propertyName}, unit ${unit.unitNumber} rent`)
        if (unit.monthlyRent) setAmount(String(Number(unit.monthlyRent)))
    }, [property, unit])

    const changeDay = (value: string) => {
        setDueDay(value)
        const day = Number(value)
        if (Number.isInteger(day) && day >= 1 && day <= 28) setStartDate(nextOn(day))
    }

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        const day = Number(dueDay)
        if (!who?.personalAccountId) return setError('This unit’s tenant has no Kastaem account to send invoices to.')
        if (!name.trim()) return setError('Give the schedule a name.')
        if (!(Number(amount) > 0)) return setError('Enter a rent above zero.')
        if (!Number.isInteger(day) || day < 1 || day > 28) return setError('Choose an invoice day from 1 to 28.')
        if (!startDate) return setError('Choose a start date.')

        setSaving(true)
        try {
            await graphql(
                `mutation Create($input: CreateBillingScheduleInput!) { createBillingSchedule(input: $input) { id } }`,
                {
                    input: {
                        scheduleName: name.trim(),
                        description: description.trim() || `Rent for ${property?.propertyName}, unit ${unit?.unitNumber}`,
                        invoiceType: 'rent',
                        issuerType: 'business_account',
                        issuerId: user.organizationId ?? '',
                        recipientType: 'personal_account',
                        recipientId: who.personalAccountId,
                        amountKes: String(Number(amount)),
                        frequency,
                        dueDay: day,
                        startDate,
                    },
                },
            )
            qc.invalidateQueries({ queryKey: ['rent-schedules'] })
            setCreated(true)
        } catch (err) {
            setError(message(err, 'Couldn’t create the schedule. Try again.'))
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
                        title="Rent automation is on"
                        text={`${who?.firstName ?? 'The tenant'} gets ${formatCurrency(amount)} invoiced ${FREQUENCY_LABEL[frequency].toLowerCase()} on the ${ordinal(Number(dueDay))}, starting ${new Date(`${startDate}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`}
                        action={
                            <div className="flex flex-wrap justify-center gap-3">
                                <Button className="btn-primary" href="/property-management/rent-automation">
                                    See all schedules
                                </Button>
                                <Button
                                    outline
                                    onClick={() => {
                                        setCreated(false)
                                        setUnitId('')
                                        setName('')
                                        setAmount('')
                                        setDescription('')
                                    }}
                                >
                                    Set up another unit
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
            <BackButton href="/property-management/rent-automation">Rent automation</BackButton>
            <PageHeader title="New rent schedule" description="The unit’s tenant gets a rent invoice every period, with a reminder before it’s due." />

            {error && (
                <Notice tone="error" onDismiss={() => setError('')}>
                    {error}
                </Notice>
            )}
            {properties.error && <Notice tone="error">{message(properties.error, 'Couldn’t load your properties.')}</Notice>}

            {properties.isLoading ? (
                <Panel>
                    <LoadingRows />
                </Panel>
            ) : properties.data?.length === 0 ? (
                <Panel>
                    <EmptyState
                        icon={HomeModernIcon}
                        title="No properties yet"
                        text="Add a property with its units and tenants first."
                        action={
                            <Button className="btn-primary" href="/property-management">
                                Go to properties
                            </Button>
                        }
                    />
                </Panel>
            ) : (
                <form onSubmit={submit} className="space-y-6">
                    <Panel title="Unit">
                        <FieldGroup>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>Property</Label>
                                    <Select
                                        value={propertyId}
                                        onChange={(e) => {
                                            setPropertyId(e.target.value)
                                            setUnitId('')
                                        }}
                                    >
                                        <option value="">Choose a property</option>
                                        {properties.data?.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {p.propertyName}, {p.city}
                                            </option>
                                        ))}
                                    </Select>
                                </Field>
                                <Field>
                                    <Label>Unit</Label>
                                    <Select value={unitId} onChange={(e) => setUnitId(e.target.value)} disabled={!propertyId || units.isLoading}>
                                        <option value="">{units.isLoading ? 'Loading units…' : 'Choose a unit'}</option>
                                        {units.data?.map((u) => (
                                            <option key={u.id} value={u.id}>
                                                Unit {u.unitNumber}
                                                {u.bedrooms ? `, ${u.bedrooms} bed` : ''}
                                                {u.monthlyRent ? `, ${formatCurrency(u.monthlyRent)}/month` : ''}
                                            </option>
                                        ))}
                                    </Select>
                                    {propertyId && units.data?.length === 0 && <Description>This property has no units yet.</Description>}
                                </Field>
                            </div>

                            {unitId &&
                                (tenant.isLoading ? (
                                    <p className="text-sm text-ink-muted">Finding the tenant…</p>
                                ) : !who ? (
                                    <Notice tone="attention">Nobody lives in this unit yet. Register its tenant first.</Notice>
                                ) : (
                                    <div className="rounded-xl bg-canvas p-4 ring-1 ring-line">
                                        <p className="text-sm font-medium text-ink">
                                            {who.firstName} {who.lastName}
                                        </p>
                                        <p className="text-xs text-ink-faint">{[who.phoneNumber, who.email].filter(Boolean).join(' · ')}</p>
                                        <p className={`mt-2 text-xs ${billable ? 'text-success' : 'text-accent-text'}`}>
                                            {billable
                                                ? tenant.data?.linked
                                                    ? 'Matched to their Kastaem account by email or phone. Invoices will reach them in the app.'
                                                    : 'Has a Kastaem account. Invoices will reach them in the app.'
                                                : 'No Kastaem account with their email or phone yet. They need to join Kastaem before rent can be automated.'}
                                        </p>
                                    </div>
                                ))}
                        </FieldGroup>
                    </Panel>

                    <Panel title="Billing">
                        <FieldGroup>
                            <Field>
                                <Label>Name</Label>
                                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sunset Apartments, unit 1A rent" />
                            </Field>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>Rent (KES)</Label>
                                    <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50000" />
                                    <Description>{unit?.monthlyRent ? 'Filled in from the unit; change it for a special rate.' : 'Per invoice.'}</Description>
                                </Field>
                                <Field>
                                    <Label>Invoiced</Label>
                                    <Select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
                                        {FREQUENCIES.map((f) => (
                                            <option key={f} value={f}>
                                                {FREQUENCY_LABEL[f]}
                                            </option>
                                        ))}
                                    </Select>
                                    {frequency !== 'monthly' && Number(amount) > 0 && (
                                        <Description>
                                            Each invoice is {formatCurrency(amount)}, so enter the {frequency === 'quarterly' ? 'three months’' : 'whole year’s'} rent.
                                        </Description>
                                    )}
                                </Field>
                            </div>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>Day of the month</Label>
                                    <Input type="number" min="1" max="28" value={dueDay} onChange={(e) => changeDay(e.target.value)} />
                                    <Description>1 to 28, so it exists in every month. The start date moves to match.</Description>
                                </Field>
                                <DatePicker label="First invoice" name="startDate" value={startDate} onChange={(e) => setStartDate(e.target.value)} minDate={asValue(new Date())} required />
                            </div>
                            <Field>
                                <Label>Note on invoices (optional)</Label>
                                <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Rent includes water and service charge" />
                            </Field>
                        </FieldGroup>
                    </Panel>

                    <div className="flex justify-end gap-3">
                        <Button plain onClick={() => router.push('/property-management/rent-automation')}>
                            Cancel
                        </Button>
                        <Button type="submit" className="btn-primary" disabled={saving || !billable}>
                            {saving ? 'Creating…' : 'Start rent automation'}
                        </Button>
                    </div>
                </form>
            )}
        </div>
    )
}
