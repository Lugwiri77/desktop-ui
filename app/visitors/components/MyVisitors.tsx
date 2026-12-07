/**
 * My visitors: those sent to me by name, and (for whoever looks after them, or the
 * department's manager) those sent to my department as a whole.
 *
 * Shown to every member of staff. Being the person a visitor was sent to is enough to
 * take them, finish with them or pass them on; the server checks the same rule.
 *
 *   Take             I'm with them now ("being seen")
 *   Done, may leave  the gate checks them out on their way
 *   Send elsewhere   to another department or person, with a note
 *
 * No 'use client': only the Visitors page imports it.
 */

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUturnRightIcon, CheckIcon, HandRaisedIcon, InboxIcon } from '@heroicons/react/16/solid'
import { completeService, getMyAssignedVisitors, getRoutingDestinations, startService, transferVisitor, VisitorLog } from '@/lib/visitor-management'
import { EmptyState, LoadingRows, Notice, Panel } from '../../components/kastaem-kit'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Select } from '../../components/select'
import { Textarea } from '../../components/textarea'

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
const clockTime = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', hour12: true })

const STATUS: Record<string, { label: string; color: 'amber' | 'blue' | 'green' | 'zinc' }> = {
    routed: { label: 'On the way', color: 'amber' },
    transferred: { label: 'Passed to you', color: 'amber' },
    in_service: { label: 'With you', color: 'blue' },
    completed: { label: 'Done, leaving', color: 'green' },
}

export default function MyVisitors({ currentUserId }: { currentUserId: string }) {
    const qc = useQueryClient()
    const [error, setError] = useState<string | null>(null)
    const [passing, setPassing] = useState<VisitorLog | null>(null)
    const [finishing, setFinishing] = useState<VisitorLog | null>(null)

    const { data: visitors = [], isLoading } = useQuery({
        queryKey: ['myAssignedVisitors'],
        queryFn: getMyAssignedVisitors,
        refetchInterval: 15_000,
    })

    // Times move without a refetch
    const [, setTick] = useState(0)
    useEffect(() => {
        const t = setInterval(() => setTick((n) => n + 1), 30_000)
        return () => clearInterval(t)
    }, [])

    const refresh = () => {
        setError(null)
        qc.invalidateQueries({ queryKey: ['myAssignedVisitors'] })
        qc.invalidateQueries({ queryKey: ['activeVisitors'] })
        qc.invalidateQueries({ queryKey: ['visitorStats'] })
    }
    const take = useMutation({ mutationFn: (id: string) => startService(id), onSuccess: refresh, onError: (e: Error) => setError(e.message) })

    // Mine first, then the department's; oldest first within each
    const sorted = [...visitors].sort((a, b) => {
        const mineA = a.destinationStaff?.id === currentUserId ? 0 : 1
        const mineB = b.destinationStaff?.id === currentUserId ? 0 : 1
        return mineA - mineB || a.entryTime.localeCompare(b.entryTime)
    })

    return (
        <Panel title="My visitors" actions={visitors.length > 0 && <span className="text-sm text-ink-faint tabular-nums">{visitors.length}</span>}>
            <p className="-mt-3 mb-5 text-sm text-ink-muted">
                Visitors sent to you, and to your department if you look after its visitors. Take them when you meet them, mark them done when they may leave,
                or send them on.
            </p>

            {error && (
                <Notice tone="error" className="mb-4" onDismiss={() => setError(null)}>
                    {error}
                </Notice>
            )}

            {isLoading ? (
                <LoadingRows rows={2} />
            ) : visitors.length === 0 ? (
                <EmptyState icon={InboxIcon} title="Nobody has been sent to you" text="When reception sends a visitor your way, they appear here and you’re notified." />
            ) : (
                <ul className="divide-y divide-line-soft">
                    {sorted.map((v) => {
                        const status = STATUS[v.status] ?? { label: v.status.replace(/_/g, ' '), color: 'zinc' as const }
                        const forMe = v.destinationStaff?.id === currentUserId
                        const open = v.status === 'routed' || v.status === 'transferred' || v.status === 'in_service'
                        return (
                            <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-medium text-ink">{v.visitorFullName}</span>
                                        <Badge color={status.color}>{status.label}</Badge>
                                        {!forMe && v.destinationDepartment && <Badge color="zinc">For {v.destinationDepartment.name}</Badge>}
                                        {v.preVisitRequestId && <Badge color="blue">Booked</Badge>}
                                    </div>
                                    <p className="mt-1 truncate text-sm text-ink-muted">
                                        {v.purposeOfVisit || 'Purpose not given'}
                                        {v.destinationOfficeLocation ? ` · ${v.destinationOfficeLocation}` : ''}
                                    </p>
                                    <p className="mt-0.5 text-xs text-ink-faint">
                                        {v.visitorPhoneNumber} · in at {clockTime(v.entryTime)} · last update {minutesSince(v.updatedAt ?? v.entryTime)} min ago
                                    </p>
                                </div>
                                {open && (
                                    <div className="flex shrink-0 flex-wrap gap-2">
                                        {(v.status === 'routed' || v.status === 'transferred') && (
                                            <Button className="btn-primary" onClick={() => take.mutate(v.id)} disabled={take.isPending}>
                                                <HandRaisedIcon className="size-4" />
                                                Take
                                            </Button>
                                        )}
                                        <Button outline onClick={() => setFinishing(v)}>
                                            <CheckIcon className="size-4" />
                                            Done, may leave
                                        </Button>
                                        <Button plain onClick={() => setPassing(v)}>
                                            <ArrowUturnRightIcon className="size-4" />
                                            Send elsewhere
                                        </Button>
                                    </div>
                                )}
                            </li>
                        )
                    })}
                </ul>
            )}

            {finishing && (
                <FinishDialog
                    visitor={finishing}
                    onClose={() => setFinishing(null)}
                    onDone={() => {
                        setFinishing(null)
                        refresh()
                    }}
                />
            )}
            {passing && (
                <PassOnDialog
                    visitor={passing}
                    onClose={() => setPassing(null)}
                    onDone={() => {
                        setPassing(null)
                        refresh()
                    }}
                />
            )}
        </Panel>
    )
}

function FinishDialog({ visitor, onClose, onDone }: { visitor: VisitorLog; onClose: () => void; onDone: () => void }) {
    const [notes, setNotes] = useState('')
    const finish = useMutation({ mutationFn: () => completeService(visitor.id, notes.trim() || undefined), onSuccess: onDone })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{visitor.visitorFullName} is done</DialogTitle>
            <DialogDescription>They may leave. The gate checks them out on their way.</DialogDescription>
            <DialogBody className="space-y-4">
                <Field>
                    <Label>Note</Label>
                    <Description>Optional, kept with the visit</Description>
                    <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
                </Field>
                {finish.isError && <Notice tone="error">{(finish.error as Error).message}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => finish.mutate()} disabled={finish.isPending}>
                    {finish.isPending ? 'Saving…' : 'Done, may leave'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function PassOnDialog({ visitor, onClose, onDone }: { visitor: VisitorLog; onClose: () => void; onDone: () => void }) {
    const [departmentId, setDepartmentId] = useState('')
    const [staffId, setStaffId] = useState('')
    const [notes, setNotes] = useState('')
    const { data: destinations = [] } = useQuery({ queryKey: ['routingDestinations'], queryFn: getRoutingDestinations, staleTime: 60_000 })
    const department = destinations.find((d) => d.id === departmentId)

    const pass = useMutation({
        mutationFn: () =>
            transferVisitor({ visitorLogId: visitor.id, toDepartmentId: departmentId || undefined, toStaffId: staffId || undefined, notes: notes.trim() }),
        onSuccess: onDone,
    })

    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>Send {visitor.visitorFullName} elsewhere</DialogTitle>
            <DialogDescription>The person or department you choose is told they’re coming.</DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <Field>
                        <Label>Department</Label>
                        <Select
                            value={departmentId}
                            onChange={(e) => {
                                setDepartmentId(e.target.value)
                                setStaffId('')
                            }}
                        >
                            <option value="">Choose a department…</option>
                            {destinations.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.name}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    {department && department.staff.length > 0 && (
                        <Field>
                            <Label>Person</Label>
                            <Select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                                <option value="">Anyone in {department.name}</option>
                                {department.staff.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name}
                                        {s.isOnline ? ' · online' : ''}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    )}
                    <Field>
                        <Label>Note for them</Label>
                        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="What they need help with" />
                    </Field>
                    {pass.isError && <Notice tone="error">{(pass.error as Error).message}</Notice>}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => pass.mutate()} disabled={pass.isPending || !(departmentId || staffId) || !notes.trim()}>
                    {pass.isPending ? 'Sending…' : 'Send'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}


