'use client'

/**
 * Rent automation: the recurring rent invoices the server sends tenants on its own.
 *
 * Fixed here:
 *   - The list never loaded. The query declared issuerType as a String, but the server
 *     expects its OwnerType enum, so every request was rejected before it ran.
 *   - Each schedule showed "Unit N/A" and "Tenant" placeholders. The unit, property and
 *     tenant are now looked up from your properties' tenants, matched on the account the
 *     schedule bills.
 *   - "Monthly revenue" added quarterly and yearly amounts as if they were monthly. Each
 *     schedule is now converted to its monthly share first.
 *   - Editing linked to a page that doesn't exist; the amount, day and name are now edited
 *     in a dialog. Deleting asks first in the app, not with window.confirm, which the
 *     desktop webview may never show.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PauseIcon, PencilSquareIcon, PlayIcon, PlusIcon, TrashIcon } from '@heroicons/react/16/solid'
import { CalendarDaysIcon } from '@heroicons/react/24/outline'
import { graphql } from '@/lib/graphql'
import { formatCurrency } from '@/lib/formatting-utils'
import { getMyProperties, getTenantsByProperty, getUnitsByProperty } from '@/lib/real-estate-api'
import { isAdministrator, type UserInfo } from '@/lib/roles'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../components/alert'
import { BackButton } from '../../components/back-button'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../components/kastaem-kit'
import { FREQUENCY_LABEL, monthlyShare, ordinal } from './schedule-utils'

interface BillingSchedule {
    id: string
    recipientId: string
    scheduleName: string
    invoiceType: string
    description: string | null
    amountKes: string
    frequency: string
    customMonths: number | null
    dueDay: number
    nextBillingDate: string
    isActive: boolean
    pausedReason: string | null
}

const SCHEDULES = `
  query RentSchedules($issuerType: OwnerType!, $issuerId: String!) {
    getBillingSchedulesByIssuer(issuerType: $issuerType, issuerId: $issuerId, activeOnly: false) {
      id recipientId scheduleName invoiceType description amountKes frequency customMonths dueDay nextBillingDate isActive pausedReason
    }
  }`

/** Who a schedule bills, as far as the properties' tenant lists can tell. */
interface Occupant {
    tenant: string
    units: string[]
}

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

/** "2026-12-01" as a local date: new Date() on a bare date reads it as UTC midnight. */
const localDate = (d: string) => new Date(`${d}T00:00`)
const daysUntil = (d: string) => Math.round((localDate(d).getTime() - new Date().setHours(0, 0, 0, 0)) / 86_400_000)
const showDate = (d: string) => localDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export default function RentAutomationPage() {
    return (
        <DesktopPage allow={(u) => !!u.realEstateBusinessSubcategory && isAdministrator(u.userRole)} elsewhere="/property-management">
            {(user) => <RentAutomation user={user} />}
        </DesktopPage>
    )
}

type Filter = 'all' | 'active' | 'paused'

function RentAutomation({ user }: { user: UserInfo }) {
    const qc = useQueryClient()
    const issuerId = user.organizationId ?? ''
    const [filter, setFilter] = useState<Filter>('all')
    const [editing, setEditing] = useState<BillingSchedule | null>(null)
    const [deleting, setDeleting] = useState<BillingSchedule | null>(null)
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

    const schedulesQuery = useQuery({
        queryKey: ['rent-schedules', issuerId],
        queryFn: () =>
            graphql<{ getBillingSchedulesByIssuer: BillingSchedule[] }>(SCHEDULES, { issuerType: 'business_account', issuerId }).then((d) =>
                d.getBillingSchedulesByIssuer.filter((s) => s.invoiceType === 'rent'),
            ),
        enabled: !!issuerId,
    })

    // Account id → tenant and units, from every property's tenants. A handful of requests
    // per property, cached, instead of one per schedule.
    const occupants = useQuery({
        queryKey: ['rent-occupants'],
        queryFn: async () => {
            const map = new Map<string, Occupant>()
            const properties = await getMyProperties()
            await Promise.all(
                properties.map(async (p) => {
                    const [units, tenants] = await Promise.all([getUnitsByProperty(p.id), getTenantsByProperty(p.id)])
                    const unitNumber = new Map(units.map((u) => [u.id, u.unitNumber]))
                    for (const t of tenants) {
                        if (!t.personalAccountId) continue
                        const o = map.get(t.personalAccountId) ?? { tenant: `${t.firstName} ${t.lastName}`.trim(), units: [] }
                        o.units.push(`${p.propertyName}, unit ${unitNumber.get(t.unitId) ?? '?'}`)
                        map.set(t.personalAccountId, o)
                    }
                }),
            )
            return map
        },
        staleTime: 5 * 60_000,
    })

    const refresh = (text: string) => {
        qc.invalidateQueries({ queryKey: ['rent-schedules'] })
        setNotice({ ok: true, text })
    }
    const failed = (fallback: string) => (e: unknown) => setNotice({ ok: false, text: message(e, fallback) })

    const toggle = useMutation({
        mutationFn: (s: BillingSchedule) =>
            s.isActive
                ? graphql(`mutation Pause($scheduleId: String!, $reason: String) { pauseBillingSchedule(scheduleId: $scheduleId, reason: $reason) { success } }`, {
                    scheduleId: s.id,
                    reason: 'Paused from the desktop app',
                })
                : graphql(`mutation Resume($scheduleId: String!) { resumeBillingSchedule(scheduleId: $scheduleId) { success } }`, { scheduleId: s.id }),
        onSuccess: (_, s) => refresh(s.isActive ? `${s.scheduleName} paused. No invoices go out until you resume it.` : `${s.scheduleName} resumed.`),
        onError: failed('Couldn’t change that schedule.'),
    })

    const remove = useMutation({
        mutationFn: (id: string) => graphql(`mutation Delete($scheduleId: String!) { deleteBillingSchedule(scheduleId: $scheduleId) { success } }`, { scheduleId: id }),
        onSuccess: () => refresh('Schedule deleted. Invoices already sent are unaffected.'),
        onError: failed('Couldn’t delete that schedule.'),
        onSettled: () => setDeleting(null),
    })

    const schedules = useMemo(() => schedulesQuery.data ?? [], [schedulesQuery.data])
    const active = schedules.filter((s) => s.isActive)
    const shown = filter === 'all' ? schedules : schedules.filter((s) => (filter === 'active' ? s.isActive : !s.isActive))
    const monthly = active.reduce((sum, s) => sum + monthlyShare(s), 0)
    const next = [...active].sort((a, b) => a.nextBillingDate.localeCompare(b.nextBillingDate))[0]

    return (
        <div className="space-y-6">
            <BackButton href="/property-management">Properties</BackButton>
            <PageHeader
                title="Rent automation"
                description="Rent invoices that go to tenants by themselves, on the day you choose."
                actions={
                    <Button className="btn-primary" href="/property-management/rent-automation/create">
                        <PlusIcon data-slot="icon" className="size-4" />
                        New schedule
                    </Button>
                }
            />

            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            <StatGrid
                loading={schedulesQuery.isLoading}
                items={[
                    { label: 'Running', value: active.length, hint: `${schedules.length - active.length} paused`, tone: 'success' },
                    { label: 'Rent per month', value: formatCurrency(monthly), hint: 'Quarterly and yearly rent spread over the months', tone: 'primary' },
                    {
                        label: 'Next invoices',
                        value: next ? showDate(next.nextBillingDate) : '—',
                        hint: next ? inDays(daysUntil(next.nextBillingDate)) : 'Nothing running',
                    },
                ]}
            />

            <Panel>
                <div className="-mt-2 mb-4">
                    <Tabs<Filter>
                        value={filter}
                        onChange={setFilter}
                        tabs={[
                            { id: 'all', label: 'All', count: schedules.length },
                            { id: 'active', label: 'Running', count: active.length },
                            { id: 'paused', label: 'Paused', count: schedules.length - active.length },
                        ]}
                    />
                </div>

                {schedulesQuery.error ? (
                    <Notice tone="error">{message(schedulesQuery.error, 'Couldn’t load your rent schedules.')}</Notice>
                ) : schedulesQuery.isLoading ? (
                    <LoadingRows rows={4} />
                ) : shown.length === 0 ? (
                    <EmptyState
                        icon={CalendarDaysIcon}
                        title={filter === 'all' ? 'No rent schedules yet' : filter === 'active' ? 'Nothing running' : 'Nothing paused'}
                        text={filter === 'all' ? 'Set one up per unit and its tenant gets an invoice every period, with reminders before it’s due.' : undefined}
                        action={
                            filter === 'all' && (
                                <Button className="btn-primary" href="/property-management/rent-automation/create">
                                    New schedule
                                </Button>
                            )
                        }
                    />
                ) : (
                    <Table className="[--gutter:--spacing(6)]" bleed>
                        <TableHead>
                            <TableRow>
                                <TableHeader>Unit and tenant</TableHeader>
                                <TableHeader className="text-right">Rent</TableHeader>
                                <TableHeader>Invoiced</TableHeader>
                                <TableHeader>Next invoice</TableHeader>
                                <TableHeader />
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {shown.map((s) => {
                                const who = occupants.data?.get(s.recipientId)
                                const days = daysUntil(s.nextBillingDate)
                                return (
                                    <TableRow key={s.id}>
                                        <TableCell className="max-w-sm whitespace-normal">
                                            <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                                                {s.scheduleName}
                                                {!s.isActive && <Badge color="zinc">Paused</Badge>}
                                            </p>
                                            <p className="mt-0.5 text-xs text-ink-faint">
                                                {who ? `${who.tenant} · ${who.units.join('; ')}` : occupants.isLoading ? 'Looking up the tenant…' : 'Tenant no longer listed on your properties'}
                                            </p>
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">{formatCurrency(s.amountKes)}</TableCell>
                                        <TableCell>
                                            <p className="text-ink">{s.frequency === 'custom' && s.customMonths ? `Every ${s.customMonths} months` : FREQUENCY_LABEL[s.frequency] ?? s.frequency}</p>
                                            <p className="text-xs text-ink-faint">due on the {ordinal(s.dueDay)}</p>
                                        </TableCell>
                                        <TableCell>
                                            {s.isActive ? (
                                                <>
                                                    <p className="text-ink">{showDate(s.nextBillingDate)}</p>
                                                    <p className="text-xs text-ink-faint">{inDays(days)}</p>
                                                </>
                                            ) : (
                                                <span className="text-ink-faint">{s.pausedReason ? `Paused: ${s.pausedReason}` : 'Paused'}</span>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex justify-end gap-1">
                                                <Button plain disabled={toggle.isPending} onClick={() => toggle.mutate(s)} aria-label={s.isActive ? `Pause ${s.scheduleName}` : `Resume ${s.scheduleName}`} title={s.isActive ? 'Pause' : 'Resume'}>
                                                    {s.isActive ? <PauseIcon data-slot="icon" className="size-4" /> : <PlayIcon data-slot="icon" className="size-4 !text-success" />}
                                                </Button>
                                                <Button plain onClick={() => setEditing(s)} aria-label={`Edit ${s.scheduleName}`} title="Edit">
                                                    <PencilSquareIcon data-slot="icon" className="size-4" />
                                                </Button>
                                                <Button plain onClick={() => setDeleting(s)} aria-label={`Delete ${s.scheduleName}`} title="Delete">
                                                    <TrashIcon data-slot="icon" className="size-4 !text-danger" />
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                )}
            </Panel>

            <Notice>
                Each tenant gets their invoice on the billing date, with a reminder before it’s due. Pausing stops new invoices; anything already sent still stands.
            </Notice>

            {editing && (
                <EditScheduleDialog
                    schedule={editing}
                    onClose={() => setEditing(null)}
                    onSaved={() => {
                        setEditing(null)
                        refresh('Schedule updated. The change applies from the next invoice.')
                    }}
                />
            )}

            <Alert open={!!deleting} onClose={() => setDeleting(null)}>
                <AlertTitle>Delete {deleting?.scheduleName}?</AlertTitle>
                <AlertDescription>No more rent invoices will go to this tenant. Invoices already sent stay as they are. To stop for a while instead, pause it.</AlertDescription>
                <AlertActions>
                    <Button plain onClick={() => setDeleting(null)}>
                        Keep it
                    </Button>
                    <Button color="red" disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>
                        {remove.isPending ? 'Deleting…' : 'Delete schedule'}
                    </Button>
                </AlertActions>
            </Alert>
        </div>
    )
}

function inDays(days: number) {
    if (days < 0) return 'Due to run'
    if (days === 0) return 'Today'
    if (days === 1) return 'Tomorrow'
    return `In ${days} days`
}

function EditScheduleDialog({ schedule, onClose, onSaved }: { schedule: BillingSchedule; onClose: () => void; onSaved: () => void }) {
    const [name, setName] = useState(schedule.scheduleName)
    const [amount, setAmount] = useState(String(Number(schedule.amountKes)))
    const [dueDay, setDueDay] = useState(String(schedule.dueDay))
    const [error, setError] = useState('')

    const save = useMutation({
        mutationFn: () =>
            graphql(`mutation Update($scheduleId: String!, $input: UpdateBillingScheduleInput!) { updateBillingSchedule(scheduleId: $scheduleId, input: $input) { id } }`, {
                scheduleId: schedule.id,
                input: { scheduleName: name.trim(), amountKes: String(Number(amount)), dueDay: Number(dueDay) },
            }),
        onSuccess: onSaved,
        onError: (e) => setError(message(e, 'Couldn’t save the changes.')),
    })

    const submit = (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        if (!name.trim()) return setError('Give the schedule a name.')
        if (!(Number(amount) > 0)) return setError('Enter a rent above zero.')
        const day = Number(dueDay)
        if (!Number.isInteger(day) || day < 1 || day > 28) return setError('Choose a day from 1 to 28.')
        save.mutate()
    }

    return (
        <Dialog open onClose={onClose}>
            <form onSubmit={submit}>
                <DialogTitle>Edit schedule</DialogTitle>
                <DialogDescription>Changes apply from the next invoice. Invoices already sent keep their amount.</DialogDescription>
                <DialogBody>
                    {error && (
                        <Notice tone="error" className="mb-4">
                            {error}
                        </Notice>
                    )}
                    <FieldGroup>
                        <Field>
                            <Label>Name</Label>
                            <Input value={name} onChange={(e) => setName(e.target.value)} />
                        </Field>
                        <div className="grid gap-6 sm:grid-cols-2">
                            <Field>
                                <Label>Rent (KES)</Label>
                                <Input type="number" inputMode="decimal" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
                            </Field>
                            <Field>
                                <Label>Day of the month</Label>
                                <Input type="number" min="1" max="28" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
                                <Description>1 to 28, so it exists in every month.</Description>
                            </Field>
                        </div>
                    </FieldGroup>
                </DialogBody>
                <DialogActions>
                    <Button plain onClick={onClose}>
                        Cancel
                    </Button>
                    <Button type="submit" className="btn-primary" disabled={save.isPending}>
                        {save.isPending ? 'Saving…' : 'Save'}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    )
}
