'use client'

/**
 * The tenants of one property: who's in which unit, registering a new tenant in a vacant
 * unit, changing a tenancy (moving in, away, suspended, moved out), and inviting a tenant
 * to the Kastaem app so they can approve their own visitors. Property administrators only.
 *
 * Moving out ends the tenancy for good and frees the unit, so it asks first. The server
 * keeps the unit in step: registering or reactivating a tenant marks it occupied, moving
 * out marks it vacant.
 *
 * Fixed here:
 *   - The move-in date defaulted to today in UTC, so before 3 a.m. it was yesterday.
 *   - Any status was one click away, moving out included, with no confirmation.
 *   - Empty email, ID and emergency-contact fields were saved as "".
 *   - Coming from a vacant unit (Units → Add tenant) didn't pick that unit.
 */

import { Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon, PaperAirplaneIcon, PlusIcon } from '@heroicons/react/16/solid'
import { KeyIcon } from '@heroicons/react/24/outline'
import { getAvailableUnits, getTenantsByProperty, getUnitsByProperty, registerTenant, updateTenantStatus } from '@/lib/real-estate-api'
import type { ApprovalMethod, Property, RegisterTenantInput, Tenant, TenantStatus } from '@/types/real-estate'
import type { UserInfo } from '@/lib/roles'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../../components/alert'
import { Button } from '../../../components/button'
import { Checkbox, CheckboxField } from '../../../components/checkbox'
import { DatePicker } from '../../../components/DatePicker'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../components/dialog'
import { Description, Field, FieldGroup, Fieldset, Label, Legend } from '../../../components/fieldset'
import { Input, InputGroup } from '../../../components/input'
import { Radio, RadioField, RadioGroup } from '../../../components/radio'
import { Select } from '../../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/table'
import { InvitationDialog } from '../../../components/InvitationDialog'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../../components/kastaem-kit'
import { day, localDate, message } from '../../../payments/payments-ui'
import { NoProperty, PropertyPicker, STAFF_HOME, TENANT_STATUS, TenantStatusBadge, isPropertyAdmin, kes, unitTypeLabel, useChosenProperty } from '../real-estate-ui'

export default function TenantsPage() {
    return (
        <DesktopPage allow={isPropertyAdmin} elsewhere={STAFF_HOME}>
            {(user) => (
                <Suspense>
                    <Tenants user={user} />
                </Suspense>
            )}
        </DesktopPage>
    )
}

type View = 'current' | 'past'

function Tenants({ user }: { user: UserInfo }) {
    const params = useSearchParams()
    const qc = useQueryClient()
    const { properties, list, chosen, choose } = useChosenProperty()
    const propertyId = chosen?.id ?? ''
    const tenants = useQuery({ queryKey: ['tenants', propertyId], queryFn: () => getTenantsByProperty(propertyId), enabled: !!propertyId })
    const units = useQuery({ queryKey: ['units', propertyId], queryFn: () => getUnitsByProperty(propertyId), enabled: !!propertyId })
    const [view, setView] = useState<View>('current')
    const [search, setSearch] = useState('')
    // Arriving from Units → Add tenant opens the form on that unit
    const [registering, setRegistering] = useState<string | null>(params.get('unit'))
    const [changing, setChanging] = useState<Tenant | null>(null)
    const [inviting, setInviting] = useState<Tenant | null>(null)
    const [done, setDone] = useState('')

    const unitById = useMemo(() => new Map((units.data ?? []).map((u) => [u.id, u])), [units.data])
    const all = tenants.data ?? []
    const current = all.filter((t) => t.tenantStatus !== 'terminated')
    const past = all.filter((t) => t.tenantStatus === 'terminated')
    const q = search.trim().toLowerCase()
    const shown = (view === 'current' ? current : past)
        .filter((t) => !q || `${t.firstName} ${t.lastName} ${t.phoneNumber} ${t.email ?? ''} ${unitById.get(t.unitId)?.unitNumber ?? ''}`.toLowerCase().includes(q))
        .sort((a, b) => (unitById.get(a.unitId)?.unitNumber ?? '').localeCompare(unitById.get(b.unitId)?.unitNumber ?? '', undefined, { numeric: true }))

    if (properties.isLoading) return <LoadingRows />
    if (properties.error) return <Notice tone="error">{message(properties.error, 'Couldn’t load your properties.')}</Notice>
    if (!chosen) return <NoProperty />

    const onApp = current.filter((t) => t.personalAccountId).length

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={chosen.propertyName}
                title="Tenants"
                description="Who lives or works in each unit, and their tenancy."
                actions={
                    <>
                        <PropertyPicker list={list} chosen={chosen} choose={choose} />
                        <Button className="btn-primary" onClick={() => setRegistering('')}>
                            <PlusIcon data-slot="icon" className="size-4" />
                            Register a tenant
                        </Button>
                    </>
                }
            />

            {done && (
                <Notice tone="success" onDismiss={() => setDone('')}>
                    {done}
                </Notice>
            )}
            {tenants.error && <Notice tone="error">{message(tenants.error, 'Couldn’t load the tenants.')}</Notice>}

            <StatGrid
                loading={tenants.isLoading}
                items={[
                    { label: 'Tenants', value: current.length, tone: 'primary' },
                    { label: 'Moving in', value: current.filter((t) => t.tenantStatus === 'pending_move_in').length },
                    { label: 'Suspended', value: current.filter((t) => t.tenantStatus === 'suspended').length, tone: current.some((t) => t.tenantStatus === 'suspended') ? 'warning' : undefined },
                    { label: 'On the app', value: `${onApp} of ${current.length}`, hint: 'Approve their own visitors', tone: 'success' },
                ]}
            />

            <Panel>
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <Tabs<View>
                        value={view}
                        onChange={setView}
                        tabs={[
                            { id: 'current', label: 'Current', count: current.length },
                            { id: 'past', label: 'Moved out', count: past.length },
                        ]}
                    />
                    <InputGroup className="sm:w-72">
                        <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, phone or unit" aria-label="Search tenants" />
                    </InputGroup>
                </div>

                <div className="mt-4">
                    {tenants.isLoading ? (
                        <LoadingRows />
                    ) : !all.length ? (
                        !tenants.error && (
                            <EmptyState
                                icon={KeyIcon}
                                title="No tenants yet"
                                text="Register a tenant in a vacant unit. They can then approve their own visitors from the Kastaem app."
                                action={
                                    <Button className="btn-primary" onClick={() => setRegistering('')}>
                                        Register a tenant
                                    </Button>
                                }
                            />
                        )
                    ) : !shown.length ? (
                        <p className="py-8 text-center text-sm text-ink-muted">{q ? 'Nobody matches that search.' : view === 'past' ? 'Nobody has moved out.' : 'No current tenants.'}</p>
                    ) : (
                        <Table bleed className="[--gutter:--spacing(6)]">
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Tenant</TableHeader>
                                    <TableHeader>Unit</TableHeader>
                                    <TableHeader>Status</TableHeader>
                                    <TableHeader>Moved in</TableHeader>
                                    <TableHeader>App</TableHeader>
                                    <TableHeader>
                                        <span className="sr-only">Actions</span>
                                    </TableHeader>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {shown.map((t) => {
                                    const unit = unitById.get(t.unitId)
                                    return (
                                        <TableRow key={t.id}>
                                            <TableCell>
                                                <p className="font-medium text-ink">
                                                    {t.firstName} {t.lastName}
                                                </p>
                                                <p className="text-xs text-ink-faint">{[t.phoneNumber, t.email].filter(Boolean).join(' · ')}</p>
                                            </TableCell>
                                            <TableCell>
                                                <p className="text-ink">{unit?.unitNumber ?? '—'}</p>
                                                {unit && <p className="text-xs text-ink-faint">{kes(unit.monthlyRent)} a month</p>}
                                            </TableCell>
                                            <TableCell>
                                                <TenantStatusBadge status={t.tenantStatus} />
                                            </TableCell>
                                            <TableCell className="text-sm text-ink-muted">{day(t.moveInDate.slice(0, 10))}</TableCell>
                                            <TableCell className="text-sm">
                                                {t.personalAccountId ? <span className="text-success">Linked</span> : <span className="text-ink-faint">Not yet</span>}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                {t.tenantStatus !== 'terminated' && (
                                                    <div className="flex justify-end gap-2">
                                                        {!t.personalAccountId && (
                                                            <Button plain onClick={() => setInviting(t)}>
                                                                <PaperAirplaneIcon data-slot="icon" className="size-4" />
                                                                Invite
                                                            </Button>
                                                        )}
                                                        <Button plain onClick={() => setChanging(t)}>
                                                            Change
                                                        </Button>
                                                    </div>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </Panel>

            {registering !== null && (
                <RegisterDialog
                    property={chosen}
                    unitId={registering}
                    onClose={() => setRegistering(null)}
                    onDone={(name) => {
                        setRegistering(null)
                        setView('current')
                        setDone(`${name} is registered and the unit is marked occupied. Invite them to the app so they can approve their own visitors.`)
                    }}
                />
            )}
            {changing && (
                <StatusDialog
                    tenant={changing}
                    unitNumber={unitById.get(changing.unitId)?.unitNumber}
                    onClose={() => setChanging(null)}
                    onDone={(text) => {
                        setChanging(null)
                        setDone(text)
                    }}
                />
            )}
            {inviting && (
                <InvitationDialog
                    isOpen
                    onClose={() => setInviting(null)}
                    organizationType="business"
                    organizationId={user.organizationId ?? ''}
                    inviteeType="tenant"
                    inviteeId={inviting.id}
                    inviteeTableName="tenants"
                    inviteeName={`${inviting.firstName} ${inviting.lastName}`}
                    inviteeEmail={inviting.email}
                    inviteePhone={inviting.phoneNumber}
                    onSuccess={() => qc.invalidateQueries({ queryKey: ['tenants', propertyId] })}
                />
            )}
        </div>
    )
}

// ---------- Register a tenant ----------

const OTP_METHODS: { value: ApprovalMethod; label: string }[] = [
    { value: 'otp_sms', label: 'SMS' },
    { value: 'whatsapp', label: 'WhatsApp' },
    { value: 'otp_email', label: 'Email' },
    { value: 'push_notification', label: 'App notification' },
    { value: 'voice_call', label: 'Voice call' },
]

const phoneOk = (p: string) => /^\+?\d{9,15}$/.test(p.replace(/[\s-]/g, ''))

function RegisterDialog({ property, unitId, onClose, onDone }: { property: Property; unitId: string; onClose: () => void; onDone: (name: string) => void }) {
    const qc = useQueryClient()
    const vacant = useQuery({ queryKey: ['available-units', property.id], queryFn: () => getAvailableUnits(property.id) })
    const units = [...(vacant.data ?? [])].sort((a, b) => a.unitNumber.localeCompare(b.unitNumber, undefined, { numeric: true }))
    const [f, setF] = useState({
        unitId,
        firstName: '',
        lastName: '',
        phoneNumber: '',
        email: '',
        nationalId: '',
        emergencyContactName: '',
        emergencyContactPhone: '',
        moveInDate: localDate(),
        requireApprovalForVisitors: property.requireVisitorApproval,
        allowPreRegistration: property.allowPreRegistration,
        otpDeliveryMethod: 'otp_sms' as ApprovalMethod,
    })
    const text = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
    const chosenUnit = units.find((u) => u.id === f.unitId)

    const save = useMutation({
        mutationFn: async () => {
            if (!f.unitId || !chosenUnit) throw new Error('Choose the unit they’re renting.')
            const first = f.firstName.trim()
            const last = f.lastName.trim()
            if (!first || !last) throw new Error('Enter their first and last name.')
            const phone = f.phoneNumber.replace(/[\s-]/g, '')
            if (!phoneOk(phone)) throw new Error('Enter their phone number, like 0712345678.')
            const email = f.email.trim()
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email address doesn’t look right.')
            if (f.otpDeliveryMethod === 'otp_email' && !email) throw new Error('Visitor codes go by email, so enter their email address.')
            const emergencyPhone = f.emergencyContactPhone.replace(/[\s-]/g, '')
            if (emergencyPhone && !phoneOk(emergencyPhone)) throw new Error('The emergency contact’s phone number doesn’t look right.')
            if (!f.moveInDate) throw new Error('Choose the move-in date.')

            const optional = (v: string) => v.trim() || undefined
            const input: RegisterTenantInput = {
                propertyId: property.id,
                unitId: f.unitId,
                firstName: first,
                lastName: last,
                phoneNumber: phone,
                email: email || undefined,
                nationalId: optional(f.nationalId),
                emergencyContactName: optional(f.emergencyContactName),
                emergencyContactPhone: emergencyPhone || undefined,
                moveInDate: f.moveInDate,
                requireApprovalForVisitors: f.requireApprovalForVisitors,
                allowPreRegistration: f.allowPreRegistration,
                otpDeliveryMethod: f.otpDeliveryMethod,
            }
            await registerTenant(input)
            return `${first} ${last}`
        },
        onSuccess: (name) => {
            for (const key of ['tenants', 'units', 'available-units', 'property-stats']) qc.invalidateQueries({ queryKey: [key, property.id] })
            onDone(name)
        },
    })

    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>Register a tenant</DialogTitle>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t register the tenant.')}
                    </Notice>
                )}
                {vacant.isLoading ? (
                    <LoadingRows rows={2} />
                ) : !units.length ? (
                    <Notice tone="attention">
                        {property.propertyName} has no vacant units. Add a unit, or move a tenant out first.{' '}
                        <a className="font-medium underline" href={`/dashboard/real-estate/units?property=${property.id}`}>
                            Go to units
                        </a>
                    </Notice>
                ) : (
                    <>
                        <FieldGroup>
                            <Field>
                                <Label>Unit</Label>
                                <Select value={f.unitId} onChange={text('unitId')}>
                                    <option value="">Choose a vacant unit…</option>
                                    {units.map((u) => (
                                        <option key={u.id} value={u.id}>
                                            {u.unitNumber} · {unitTypeLabel(u.unitType)}
                                            {u.monthlyRent ? ` · ${kes(u.monthlyRent)}` : ''}
                                        </option>
                                    ))}
                                </Select>
                                {unitId && !vacant.isLoading && !units.some((u) => u.id === unitId) && <Description>That unit isn’t vacant any more. Choose another.</Description>}
                            </Field>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>First name</Label>
                                    <Input value={f.firstName} onChange={text('firstName')} autoFocus />
                                </Field>
                                <Field>
                                    <Label>Last name</Label>
                                    <Input value={f.lastName} onChange={text('lastName')} />
                                </Field>
                            </div>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>Phone</Label>
                                    <Input type="tel" value={f.phoneNumber} onChange={text('phoneNumber')} placeholder="07…" />
                                </Field>
                                <Field>
                                    <Label>Email (optional)</Label>
                                    <Input type="email" value={f.email} onChange={text('email')} />
                                </Field>
                            </div>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>ID or passport number (optional)</Label>
                                    <Input value={f.nationalId} onChange={text('nationalId')} />
                                </Field>
                                <DatePicker label="Moving in on" name="moveInDate" value={f.moveInDate} onChange={(e) => setF((x) => ({ ...x, moveInDate: e.target.value }))} required />
                            </div>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>Emergency contact (optional)</Label>
                                    <Input value={f.emergencyContactName} onChange={text('emergencyContactName')} placeholder="Name" />
                                </Field>
                                <Field>
                                    <Label>Their phone (optional)</Label>
                                    <Input type="tel" value={f.emergencyContactPhone} onChange={text('emergencyContactPhone')} />
                                </Field>
                            </div>
                        </FieldGroup>

                        <Fieldset className="mt-8">
                            <Legend>Visitors</Legend>
                            <FieldGroup>
                                <CheckboxField>
                                    <Checkbox checked={f.requireApprovalForVisitors} onChange={(on) => setF((x) => ({ ...x, requireApprovalForVisitors: on }))} />
                                    <Label>They approve their visitors at the gate</Label>
                                </CheckboxField>
                                <CheckboxField>
                                    <Checkbox checked={f.allowPreRegistration} onChange={(on) => setF((x) => ({ ...x, allowPreRegistration: on }))} />
                                    <Label>They can register visitors in advance</Label>
                                </CheckboxField>
                                <Field>
                                    <Label>Send visitor codes by</Label>
                                    <Select value={f.otpDeliveryMethod} onChange={text('otpDeliveryMethod')}>
                                        {OTP_METHODS.map((m) => (
                                            <option key={m.value} value={m.value}>
                                                {m.label}
                                            </option>
                                        ))}
                                    </Select>
                                </Field>
                            </FieldGroup>
                        </Fieldset>
                    </>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                {units.length > 0 && (
                    <Button className="btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
                        {save.isPending ? 'Registering…' : 'Register tenant'}
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    )
}

// ---------- Change a tenancy ----------

const STATUS_ORDER: TenantStatus[] = ['pending_move_in', 'active', 'inactive', 'suspended', 'terminated']

function StatusDialog({ tenant, unitNumber, onClose, onDone }: { tenant: Tenant; unitNumber?: string; onClose: () => void; onDone: (text: string) => void }) {
    const qc = useQueryClient()
    const [next, setNext] = useState<TenantStatus>(tenant.tenantStatus)
    const [confirming, setConfirming] = useState(false)
    const name = `${tenant.firstName} ${tenant.lastName}`

    const save = useMutation({
        mutationFn: async () => {
            const r = await updateTenantStatus(tenant.id, next)
            if (!r.success) throw new Error(r.message || 'The server refused the change.')
        },
        onSuccess: () => {
            for (const key of ['tenants', 'units', 'available-units', 'property-stats']) qc.invalidateQueries({ queryKey: [key, tenant.propertyId] })
            onDone(
                next === 'terminated'
                    ? `${name} has moved out${unitNumber ? ` and unit ${unitNumber} is vacant again` : ''}.`
                    : `${name} is now ${TENANT_STATUS[next].label.toLowerCase()}.`,
            )
        },
    })

    const submit = () => (next === 'terminated' ? setConfirming(true) : save.mutate())

    return (
        <>
            <Dialog open={!confirming} onClose={onClose}>
                <DialogTitle>
                    {name}
                    {unitNumber && <span className="font-normal text-ink-muted"> · unit {unitNumber}</span>}
                </DialogTitle>
                <DialogBody>
                    {save.error && (
                        <Notice tone="error" className="mb-4">
                            {message(save.error, 'Couldn’t change the tenancy.')}
                        </Notice>
                    )}
                    <RadioGroup value={next} onChange={(v) => setNext(v as TenantStatus)} aria-label="Tenancy">
                        {STATUS_ORDER.map((s) => (
                            <RadioField key={s}>
                                <Radio value={s} />
                                <Label>
                                    {TENANT_STATUS[s].label}
                                    {s === tenant.tenantStatus && <span className="ml-2 text-xs font-normal text-ink-faint">now</span>}
                                </Label>
                                <Description>{TENANT_STATUS[s].help}</Description>
                            </RadioField>
                        ))}
                    </RadioGroup>
                </DialogBody>
                <DialogActions>
                    <Button plain onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        className={next === 'terminated' ? undefined : 'btn-primary'}
                        color={next === 'terminated' ? 'red' : undefined}
                        onClick={submit}
                        disabled={next === tenant.tenantStatus || save.isPending}
                    >
                        {save.isPending ? 'Saving…' : next === 'terminated' ? 'Move out…' : 'Save'}
                    </Button>
                </DialogActions>
            </Dialog>

            <Alert open={confirming} onClose={() => setConfirming(false)}>
                <AlertTitle>Move {name} out?</AlertTitle>
                <AlertDescription>
                    Their tenancy ends{unitNumber ? ` and unit ${unitNumber} becomes vacant` : ''}. This can’t be undone: to have them back, register them again.
                </AlertDescription>
                <AlertActions>
                    <Button plain onClick={() => setConfirming(false)}>
                        Cancel
                    </Button>
                    <Button
                        color="red"
                        disabled={save.isPending}
                        onClick={() => {
                            setConfirming(false)
                            save.mutate()
                        }}
                    >
                        Move out
                    </Button>
                </AlertActions>
            </Alert>
        </>
    )
}
