'use client'

/**
 * Pre-registered visitors: people tenants told the gate to expect. The gate checks them
 * in here when they arrive; tenants register them in the app.
 *
 * Fixed here: units and tenants showed as raw ids, "Check in" and "View QR" were alert()
 * placeholders (check-in now goes through the server, which opens the visitor's log and
 * their parking space), "Cancel" did nothing and there is no server action for it, and
 * arrival dates could show a day early (parsed as UTC).
 */

import { Suspense, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon } from '@heroicons/react/16/solid'
import { BuildingOffice2Icon, ClipboardDocumentCheckIcon } from '@heroicons/react/24/outline'
import { checkInPreRegisteredVisitor, getPreRegistrationsByProperty, getTenantsByProperty, getUnitsByProperty } from '@/lib/real-estate-api'
import { isAdministrator, type UserInfo } from '@/lib/roles'
import type { PreRegistrationStatus, VisitorPreRegistration } from '@/types/real-estate'
import { Badge } from '../../../components/badge'
import { Button } from '../../../components/button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../components/dialog'
import { Description, Field, Label } from '../../../components/fieldset'
import { Input, InputGroup } from '../../../components/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/table'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, FullPageSpinner, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../../components/kastaem-kit'
import { localDate, message } from '../../../payments/payments-ui'
import { PropertyPicker, useChosenProperty } from '../real-estate-ui'

const canWatch = (u: UserInfo) =>
    !!u.realEstateBusinessSubcategory && (isAdministrator(u.userRole) || u.department?.toLowerCase() === 'security' || u.staffRole === 'Security' || u.staffRole === 'SecurityManager')

export default function PreRegistrationsPage() {
    return (
        <DesktopPage allow={canWatch}>
            {() => (
                <Suspense>
                    <PreRegistrations />
                </Suspense>
            )}
        </DesktopPage>
    )
}

const STATUS: Record<PreRegistrationStatus, { label: string; color: 'amber' | 'lime' | 'red' | 'zinc' | 'blue' }> = {
    pending: { label: 'Awaiting tenant', color: 'amber' },
    approved: { label: 'Expected', color: 'blue' },
    rejected: { label: 'Refused', color: 'red' },
    expired: { label: 'Expired', color: 'zinc' },
    checked_in: { label: 'Checked in', color: 'lime' },
    cancelled: { label: 'Cancelled', color: 'zinc' },
}

type View = 'today' | 'upcoming' | 'past'

/** "2026-12-10" as a local day (new Date() reads it as UTC midnight, a day early west of UTC) */
const day = (ymd: string) => {
    const [y, m, d] = ymd.slice(0, 10).split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}
const canCheckIn = (p: VisitorPreRegistration) => p.registrationStatus === 'approved' && !p.checkedInAt && !!p.qrCodeData

function PreRegistrations() {
    const { properties, list, chosen, choose } = useChosenProperty()
    const [view, setView] = useState<View>('today')
    const [search, setSearch] = useState('')
    const [checkingIn, setCheckingIn] = useState<VisitorPreRegistration | null>(null)
    const today = localDate()
    const id = chosen?.id ?? ''

    const regs = useQuery({ queryKey: ['pre-registrations', id], queryFn: () => getPreRegistrationsByProperty(id), enabled: !!id, refetchInterval: 30_000 })
    const units = useQuery({ queryKey: ['units', id], queryFn: () => getUnitsByProperty(id), enabled: !!id })
    const tenants = useQuery({ queryKey: ['tenants', id], queryFn: () => getTenantsByProperty(id), enabled: !!id })
    const unitNumber = useMemo(() => new Map((units.data ?? []).map((u) => [u.id, u.unitNumber])), [units.data])
    const tenantName = useMemo(() => new Map((tenants.data ?? []).map((t) => [t.id, `${t.firstName} ${t.lastName}`])), [tenants.data])

    if (properties.isLoading) return <FullPageSpinner />
    if (!list.length)
        return <EmptyState icon={BuildingOffice2Icon} title="No properties yet" text="Pre-registered visitors appear here once the business has a property." />

    const all = regs.data ?? []
    const date = (p: VisitorPreRegistration) => p.expectedArrivalDate.slice(0, 10)
    const todays = all.filter((p) => date(p) === today)
    const upcoming = all.filter((p) => date(p) > today)
    const past = all.filter((p) => date(p) < today)
    const q = search.trim().toLowerCase()
    const shown = (view === 'today' ? todays : view === 'upcoming' ? upcoming : past)
        .filter(
            (p) =>
                !q ||
                `${p.visitorFirstName} ${p.visitorLastName} ${p.visitorPhone} ${p.vehicleRegistration ?? ''} ${unitNumber.get(p.unitId) ?? ''} ${tenantName.get(p.tenantId) ?? ''}`
                    .toLowerCase()
                    .includes(q),
        )
        .sort((a, b) => (view === 'past' ? b : a).expectedArrivalDate.localeCompare((view === 'past' ? a : b).expectedArrivalDate) || (a.expectedArrivalTime ?? '').localeCompare(b.expectedArrivalTime ?? ''))

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={chosen && list.length > 1 ? chosen.propertyName : 'Property'}
                title="Expected visitors"
                description="Visitors tenants registered ahead of time. Check them in when they reach the gate."
                actions={<PropertyPicker list={list} chosen={chosen} choose={choose} />}
            />

            {regs.error && <Notice tone="error">{message(regs.error, 'Couldn’t load expected visitors.')}</Notice>}

            <StatGrid
                loading={regs.isLoading}
                items={[
                    { label: 'Expected today', value: todays.filter((p) => p.registrationStatus === 'approved').length, onClick: () => setView('today') },
                    { label: 'Checked in today', value: todays.filter((p) => p.registrationStatus === 'checked_in').length, tone: 'success', onClick: () => setView('today') },
                    { label: 'Need parking today', value: todays.filter((p) => p.parkingRequired && p.registrationStatus !== 'checked_in').length },
                    { label: 'Coming up', value: upcoming.length, onClick: () => setView('upcoming') },
                ]}
            />

            <Panel>
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <Tabs<View>
                        value={view}
                        onChange={setView}
                        tabs={[
                            { id: 'today', label: 'Today', count: todays.length },
                            { id: 'upcoming', label: 'Coming up', count: upcoming.length },
                            { id: 'past', label: 'Earlier', count: past.length },
                        ]}
                    />
                    <InputGroup className="sm:w-72">
                        <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Visitor, plate, unit or tenant" aria-label="Search" />
                    </InputGroup>
                </div>

                <div className="mt-4">
                    {regs.isLoading ? (
                        <LoadingRows />
                    ) : !shown.length ? (
                        !regs.error && (
                            <EmptyState
                                icon={ClipboardDocumentCheckIcon}
                                title={q ? 'Nobody matches' : view === 'today' ? 'Nobody expected today' : 'Nothing here'}
                                text={q ? 'Try another name, plate or unit.' : 'Tenants register visitors in the Kastaem app.'}
                            />
                        )
                    ) : (
                        <Table bleed className="[--gutter:--spacing(6)]">
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Visitor</TableHeader>
                                    <TableHeader>For</TableHeader>
                                    <TableHeader>Expected</TableHeader>
                                    <TableHeader>Vehicle</TableHeader>
                                    <TableHeader>Status</TableHeader>
                                    <TableHeader>
                                        <span className="sr-only">Check in</span>
                                    </TableHeader>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {shown.map((p) => (
                                    <TableRow key={p.id}>
                                        <TableCell>
                                            <p className="font-medium text-ink">
                                                {p.visitorFirstName} {p.visitorLastName}
                                            </p>
                                            <p className="max-w-xs truncate text-xs text-ink-faint">{[p.visitorPhone, p.purposeOfVisit].filter(Boolean).join(' · ')}</p>
                                        </TableCell>
                                        <TableCell>
                                            <p className="text-ink">Unit {unitNumber.get(p.unitId) ?? '…'}</p>
                                            <p className="text-xs text-ink-faint">{tenantName.get(p.tenantId) ?? ''}</p>
                                        </TableCell>
                                        <TableCell className="text-ink-muted">
                                            {view === 'today' ? 'Today' : day(p.expectedArrivalDate)}
                                            {p.expectedArrivalTime && <span className="tabular-nums"> · {p.expectedArrivalTime.slice(0, 5)}</span>}
                                        </TableCell>
                                        <TableCell>
                                            {p.hasVehicle ? (
                                                <>
                                                    <p className="font-mono text-sm text-ink">{p.vehicleRegistration || 'Vehicle'}</p>
                                                    {p.parkingRequired && <p className="text-xs text-ink-faint">Needs parking</p>}
                                                </>
                                            ) : (
                                                <span className="text-ink-faint">On foot</span>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Badge color={STATUS[p.registrationStatus]?.color ?? 'zinc'}>{STATUS[p.registrationStatus]?.label ?? p.registrationStatus}</Badge>
                                            {p.checkedInAt && (
                                                <p className="mt-1 text-xs tabular-nums text-ink-faint">
                                                    {new Date(p.checkedInAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                                                </p>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {canCheckIn(p) && date(p) === today && (
                                                <Button outline onClick={() => setCheckingIn(p)}>
                                                    Check in
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </Panel>

            {checkingIn && <CheckInDialog reg={checkingIn} unit={unitNumber.get(checkingIn.unitId)} onClose={() => setCheckingIn(null)} />}
        </div>
    )
}

const GATE_KEY = 'kastaem.lastGate'

function CheckInDialog({ reg, unit, onClose }: { reg: VisitorPreRegistration; unit?: string; onClose: () => void }) {
    const qc = useQueryClient()
    // The gate this desk usually works at (not personal data)
    const [gate, setGate] = useState(() => (typeof window !== 'undefined' && localStorage.getItem(GATE_KEY)) || 'Main gate')
    const name = `${reg.visitorFirstName} ${reg.visitorLastName}`

    const checkIn = useMutation({
        mutationFn: () => {
            if (!gate.trim()) throw new Error('Say which gate they came in by.')
            return checkInPreRegisteredVisitor(reg.qrCodeData!, gate.trim())
        },
        onSuccess: () => {
            localStorage.setItem(GATE_KEY, gate.trim())
            qc.invalidateQueries({ queryKey: ['pre-registrations'] })
            qc.invalidateQueries({ queryKey: ['parking'] })
            onClose()
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Check in {name}</DialogTitle>
            <DialogBody className="space-y-4">
                {checkIn.error && <Notice tone="error">{message(checkIn.error, 'Couldn’t check them in.')}</Notice>}
                <p className="text-sm text-ink-muted">
                    Visiting unit {unit ?? '…'}. Check their ID matches the name before letting them in.
                    {reg.parkingRequired && ' Their reserved parking space is marked as taken.'}
                </p>
                {reg.hasVehicle && reg.vehicleRegistration && (
                    <p className="text-sm text-ink">
                        Vehicle: <span className="font-mono">{reg.vehicleRegistration}</span>
                    </p>
                )}
                <Field>
                    <Label>Gate</Label>
                    <Input value={gate} onChange={(e) => setGate(e.target.value)} />
                    <Description>Which gate they came in by.</Description>
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Not now
                </Button>
                <Button className="btn-primary" onClick={() => checkIn.mutate()} disabled={checkIn.isPending}>
                    {checkIn.isPending ? 'Checking in…' : 'Check in'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
