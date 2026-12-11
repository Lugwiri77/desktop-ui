'use client'

/**
 * Gates and shifts, for the Security department's manager: which gates have a guard now,
 * who is next, and putting guards on gates.
 *
 * Gates themselves are added and changed under Locations and gates, which this page links
 * to; it used to repeat those forms. A shift names a kind of gate (main gate, side gate…)
 * rather than one gate, so two side gates share their cover.
 *
 * Fixed here: shifts all showed as today's (server), a guard of another organisation could
 * be rostered (server), and sign-out left the session open.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PencilSquareIcon, PlusIcon } from '@heroicons/react/16/solid'
import { CalendarDaysIcon, MapPinIcon } from '@heroicons/react/24/outline'
import {
    cancelShift,
    createShift,
    GATE_KINDS,
    gateLabel,
    getOrganizationGates,
    getShifts,
    type GateLocation,
    type Shift,
    type ShiftStatus,
} from '@/lib/security-department-api'
import { Badge } from '../../../../components/badge'
import { Button } from '../../../../components/button'
import { Checkbox, CheckboxField } from '../../../../components/checkbox'
import { DatePicker } from '../../../../components/DatePicker'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../../components/dialog'
import { Description, Field, Label } from '../../../../components/fieldset'
import { Input } from '../../../../components/input'
import { Select } from '../../../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../components/table'
import { DesktopPage } from '../../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../../../../components/kastaem-kit'
import { addDays, localDate, message } from '../../../../payments/payments-ui'
import { clock, dayAndTime, isOnNow, isSecurityManager, useStaffNames } from '../security-ui'

export default function GatesPage() {
    return <DesktopPage allow={isSecurityManager}>{() => <Gates />}</DesktopPage>
}

const STATUS: Record<ShiftStatus, { label: string; color: 'blue' | 'lime' | 'zinc' | 'red' }> = {
    SCHEDULED: { label: 'Scheduled', color: 'blue' },
    ACTIVE: { label: 'On duty', color: 'lime' },
    COMPLETED: { label: 'Done', color: 'zinc' },
    MISSED: { label: 'Missed', color: 'red' },
    CANCELLED: { label: 'Cancelled', color: 'zinc' },
}

function Gates() {
    const today = localDate()
    const [placing, setPlacing] = useState<GateLocation | null>(null)
    const [cancelling, setCancelling] = useState<Shift | null>(null)
    const gates = useQuery({ queryKey: ['organization-gates'], queryFn: getOrganizationGates })
    const shifts = useQuery({
        queryKey: ['security-shifts', 'week', today],
        queryFn: () => getShifts({ startDate: addDays(-1), endDate: addDays(7) }),
        refetchInterval: 60_000,
    })
    const { names, external } = useStaffNames()

    const now = Date.now()
    const all = useMemo(() => [...(shifts.data ?? [])].sort((a, b) => a.shiftStart.localeCompare(b.shiftStart)), [shifts.data])
    const live = all.filter((s) => s.status !== 'CANCELLED')
    const activeGates = (gates.data ?? []).filter((g) => g.isActive)
    const onNow = (kind: string) => live.filter((s) => s.gateLocation === kind && isOnNow(s, now))
    const next = (kind: string) => live.find((s) => s.gateLocation === kind && s.status === 'SCHEDULED' && new Date(s.shiftStart).getTime() > now)
    const uncovered = activeGates.filter((g) => !onNow(g.gateType.toUpperCase()).length)
    const upcoming = live.filter((s) => new Date(s.shiftEnd).getTime() > now)
    const guardsAvailable = (external.data ?? []).filter((g) => g.isActive)

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Security department"
                title="Gates and shifts"
                description="Which gates have a guard now, who is next, and putting guards on gates."
                actions={
                    <>
                        <Button outline href="/locations">
                            <PencilSquareIcon data-slot="icon" className="size-4" />
                            Add or change gates
                        </Button>
                        <Button className="btn-primary" onClick={() => setPlacing('MAIN_GATE')} disabled={!guardsAvailable.length}>
                            <PlusIcon data-slot="icon" className="size-4" />
                            Put a guard on
                        </Button>
                    </>
                }
            />

            {(gates.error || shifts.error) && <Notice tone="error">{message(gates.error ?? shifts.error, 'Couldn’t load gates and shifts.')}</Notice>}
            {external.isSuccess && !guardsAvailable.length && (
                <Notice tone="attention">
                    You have no active guards yet. <a className="underline" href="/dashboard/department/security/external/register">Add a guard</a> first.
                </Notice>
            )}

            <StatGrid
                loading={gates.isLoading || shifts.isLoading}
                items={[
                    { label: 'Gates', value: activeGates.length },
                    { label: 'Covered now', value: activeGates.length - uncovered.length, tone: 'success' },
                    { label: 'No guard now', value: uncovered.length, tone: uncovered.length ? 'warning' : undefined },
                    { label: 'Shifts coming up', value: upcoming.filter((s) => s.status === 'SCHEDULED').length },
                ]}
            />

            <Panel title="Gates">
                {gates.isLoading ? (
                    <LoadingRows rows={2} />
                ) : !activeGates.length ? (
                    !gates.error && (
                        <EmptyState
                            icon={MapPinIcon}
                            title="No gates yet"
                            text="Add your locations’ gates first."
                            action={
                                <Button className="btn-primary" href="/locations">
                                    Locations and gates
                                </Button>
                            }
                        />
                    )
                ) : (
                    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {activeGates.map((g) => {
                            const kind = g.gateType.toUpperCase() as GateLocation
                            const here = onNow(kind)
                            const coming = next(kind)
                            return (
                                <li key={g.id} className="rounded-lg border border-line-soft p-4">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <p className="font-medium text-ink">{g.gateName}</p>
                                            <p className="text-xs text-ink-faint">
                                                {gateLabel(kind)} · {g.gateCode}
                                            </p>
                                        </div>
                                        {here.length ? <Badge color="lime">Covered</Badge> : <Badge color="amber">No guard</Badge>}
                                    </div>
                                    <div className="mt-3 space-y-1 text-sm">
                                        {here.map((s) => (
                                            <p key={s.id} className="text-ink">
                                                {names.get(s.staffId) ?? 'Guard'} <span className="text-ink-faint">until {clock(s.shiftEnd)}</span>
                                            </p>
                                        ))}
                                        {coming && (
                                            <p className="text-ink-muted">
                                                Next: {names.get(coming.staffId) ?? 'Guard'}, {dayAndTime(coming.shiftStart)}
                                            </p>
                                        )}
                                        {!here.length && !coming && <p className="text-ink-faint">Nobody rostered.</p>}
                                    </div>
                                    <Button plain className="mt-2" onClick={() => setPlacing(kind)} disabled={!guardsAvailable.length}>
                                        Put a guard on
                                    </Button>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </Panel>

            <Panel title="Shifts this week">
                {shifts.isLoading ? (
                    <LoadingRows />
                ) : !upcoming.length ? (
                    !shifts.error && <EmptyState icon={CalendarDaysIcon} title="No shifts coming up" text="Put guards on gates to fill the roster." />
                ) : (
                    <Table bleed className="[--gutter:--spacing(6)]">
                        <TableHead>
                            <TableRow>
                                <TableHeader>Guard</TableHeader>
                                <TableHeader>Gate</TableHeader>
                                <TableHeader>From</TableHeader>
                                <TableHeader>To</TableHeader>
                                <TableHeader>Status</TableHeader>
                                <TableHeader>
                                    <span className="sr-only">Cancel</span>
                                </TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {upcoming.map((s) => (
                                <ShiftRow key={s.id} shift={s} name={names.get(s.staffId)} onCancel={() => setCancelling(s)} />
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Panel>

            {cancelling && <CancelShiftDialog shift={cancelling} name={names.get(cancelling.staffId)} onClose={() => setCancelling(null)} />}
            {placing && <PlaceGuardDialog kind={placing} guards={guardsAvailable} onClose={() => setPlacing(null)} />}
        </div>
    )
}

function ShiftRow({ shift: s, name, onCancel }: { shift: Shift; name?: string; onCancel: () => void }) {
    const status = isOnNow(s) && s.status === 'SCHEDULED' ? { label: 'Should be on', color: 'amber' as const } : STATUS[s.status]
    return (
        <TableRow>
            <TableCell>
                <p className="font-medium text-ink">{name ?? 'Guard'}</p>
                {s.notes && <p className="max-w-xs truncate text-xs text-ink-faint">{s.notes}</p>}
            </TableCell>
            <TableCell className="text-ink-muted">{gateLabel(s.gateLocation)}</TableCell>
            <TableCell className="tabular-nums text-ink-muted">{dayAndTime(s.shiftStart)}</TableCell>
            <TableCell className="tabular-nums text-ink-muted">{clock(s.shiftEnd)}</TableCell>
            <TableCell>
                <Badge color={status?.color ?? 'zinc'}>{status?.label ?? s.status}</Badge>
                {s.isLateCheckIn && <p className="text-xs text-danger">Checked in late</p>}
            </TableCell>
            <TableCell className="text-right">
                {s.status === 'SCHEDULED' && (
                    <Button plain onClick={onCancel}>
                        Cancel
                    </Button>
                )}
            </TableCell>
        </TableRow>
    )
}

// ---------- Cancel a shift ----------

function CancelShiftDialog({ shift, name, onClose }: { shift: Shift; name?: string; onClose: () => void }) {
    const qc = useQueryClient()
    const [reason, setReason] = useState('')
    const cancel = useMutation({
        mutationFn: () => {
            if (reason.trim().length < 3) throw new Error('Give a reason. It is kept with the shift.')
            return cancelShift(shift.id, reason.trim())
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['security-shifts'] })
            qc.invalidateQueries({ queryKey: ['security-overview'] })
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Cancel {name ?? 'this guard'}’s shift?</DialogTitle>
            <DialogBody className="space-y-4">
                {cancel.error && <Notice tone="error">{message(cancel.error, 'Couldn’t cancel the shift.')}</Notice>}
                <p className="text-sm text-ink-muted">
                    {gateLabel(shift.gateLocation)}, {dayAndTime(shift.shiftStart)} to {clock(shift.shiftEnd)}. Tell the guard yourself; they aren’t notified.
                </p>
                <Field>
                    <Label>Reason</Label>
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Guard on leave" autoFocus maxLength={200} />
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Keep it
                </Button>
                <Button color="red" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
                    {cancel.isPending ? 'Cancelling…' : 'Cancel shift'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------- Put a guard on a gate ----------

function PlaceGuardDialog({ kind, guards, onClose }: { kind: GateLocation; guards: { id: string; firstName: string; lastName: string; securityRole: string }[]; onClose: () => void }) {
    const qc = useQueryClient()
    const [staffId, setStaffId] = useState(guards[0]?.id ?? '')
    const [gate, setGate] = useState<GateLocation>(kind)
    const [date, setDate] = useState(localDate())
    const [start, setStart] = useState('06:00')
    const [end, setEnd] = useState('18:00')
    const [handover, setHandover] = useState(true)
    const [notes, setNotes] = useState('')

    // Times are this computer's local time; a shift ending before it starts runs past midnight
    const from = new Date(`${date}T${start}:00`)
    const to = new Date(`${date}T${end}:00`)
    if (to <= from) to.setDate(to.getDate() + 1)
    const hours = (to.getTime() - from.getTime()) / 3_600_000

    const place = useMutation({
        mutationFn: () => {
            if (!staffId) throw new Error('Choose a guard.')
            if (!start || !end || Number.isNaN(hours)) throw new Error('Give the start and end times.')
            if (to.getTime() <= Date.now()) throw new Error('That shift has already ended.')
            if (hours > 16) throw new Error('A shift can be at most 16 hours.')
            return createShift({ staffId, gateLocation: gate, shiftStart: from.toISOString(), shiftEnd: to.toISOString(), requiresHandover: handover, notes: notes.trim() || undefined })
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['security-shifts'] })
            qc.invalidateQueries({ queryKey: ['security-overview'] })
            onClose()
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Put a guard on a gate</DialogTitle>
            <DialogBody className="space-y-4">
                {place.error && <Notice tone="error">{message(place.error, 'Couldn’t add the shift.')}</Notice>}
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                        <Label>Guard</Label>
                        <Select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                            {guards.map((g) => (
                                <option key={g.id} value={g.id}>
                                    {g.firstName} {g.lastName} · {g.securityRole}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field>
                        <Label>Gate</Label>
                        <Select value={gate} onChange={(e) => setGate(e.target.value as GateLocation)}>
                            {GATE_KINDS.map((g) => (
                                <option key={g.value} value={g.value}>
                                    {g.label}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <div className="sm:col-span-2">
                        <DatePicker label="Day" name="shift-day" value={date} onChange={(e) => setDate(e.target.value || localDate())} minDate={localDate()} maxDate={addDays(60)} />
                    </div>
                    <Field>
                        <Label>Starts</Label>
                        <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
                    </Field>
                    <Field>
                        <Label>Ends</Label>
                        <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
                        {!Number.isNaN(hours) && (
                            <Description>
                                {hours} h{to.getDate() !== from.getDate() && ', ends the next day'}
                            </Description>
                        )}
                    </Field>
                </div>
                <CheckboxField>
                    <Checkbox checked={handover} onChange={setHandover} />
                    <Label>Hands over to the next guard</Label>
                    <Description>The guard records a handover note before checking out.</Description>
                </CheckboxField>
                <Field>
                    <Label>Note for the guard</Label>
                    <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" maxLength={300} />
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => place.mutate()} disabled={place.isPending}>
                    {place.isPending ? 'Adding…' : 'Add shift'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
