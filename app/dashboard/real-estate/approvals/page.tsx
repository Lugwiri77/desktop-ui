'use client'

/**
 * Visitor approvals: who is at the gate waiting for a tenant, and what tenants decided.
 * Refreshes on its own. For administrators and Security staff of a real-estate business.
 *
 * Security staff can send the tenant a new code or cancel a request when the visitor
 * leaves. Administrators and the Security manager can also decide for a tenant who can't
 * be reached; that needs a reason, which goes in the request's history.
 *
 * Fixed here: waiting requests were never counted or offered any action (see
 * lib/real-estate-approval-api.ts), the override always failed, and sign-out left the
 * session open on the server.
 */

import { Suspense, useMemo, useState } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowPathIcon, MagnifyingGlassIcon } from '@heroicons/react/16/solid'
import { CheckCircleIcon } from '@heroicons/react/24/outline'
import { getTenantsByProperty, getUnitsByProperty } from '@/lib/real-estate-api'
import {
    cancelApproval,
    getApprovalHistory,
    getVisitorApprovals,
    isStale,
    isWaiting,
    overrideApproval,
    resendApproval,
    type ApprovalStatus,
    type ResendMethod,
    type VisitorApproval,
} from '@/lib/real-estate-approval-api'
import { isAdministrator, isSecurityDepartmentManager, type UserInfo } from '@/lib/roles'
import { Badge } from '../../../components/badge'
import { Button } from '../../../components/button'
import { DatePicker } from '../../../components/DatePicker'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../components/dialog'
import { Description, Field, Label } from '../../../components/fieldset'
import { Input, InputGroup } from '../../../components/input'
import { Select } from '../../../components/select'
import { Textarea } from '../../../components/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/table'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../../components/kastaem-kit'
import { localDate, message } from '../../../payments/payments-ui'
import { PropertyPicker, useChosenProperty } from '../real-estate-ui'

/** Administrators and the Security department of a real-estate business */
const canWatch = (u: UserInfo) =>
    !!u.realEstateBusinessSubcategory &&
    (isAdministrator(u.userRole) || u.department?.toLowerCase() === 'security' || u.staffRole === 'Security' || u.staffRole === 'SecurityManager')
const canDecide = (u: UserInfo) => isAdministrator(u.userRole) || isSecurityDepartmentManager(u) || u.staffRole === 'SecurityManager'

export default function ApprovalsPage() {
    return (
        <DesktopPage allow={canWatch}>
            {(user) => (
                <Suspense>
                    <Approvals user={user} />
                </Suspense>
            )}
        </DesktopPage>
    )
}

type View = 'waiting' | 'all' | ApprovalStatus

const time = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—')
const minutesLeft = (iso?: string | null) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60_000)) : 0)

function StatusBadge({ a }: { a: VisitorApproval }) {
    if (isStale(a)) return <Badge color="orange">Code ran out</Badge>
    switch (a.approvalStatus) {
        case 'pending':
            return <Badge color="amber">Waiting · {minutesLeft(a.otpExpiresAt)} min</Badge>
        case 'approved':
            return <Badge color="lime">Let in</Badge>
        case 'rejected':
            return <Badge color="red">Turned away</Badge>
        case 'expired':
            return <Badge color="zinc">No answer</Badge>
        case 'cancelled':
            return <Badge color="zinc">Cancelled</Badge>
        default:
            return <Badge color="zinc">{a.approvalStatus}</Badge>
    }
}

function Approvals({ user }: { user: UserInfo }) {
    const { list, chosen, choose } = useChosenProperty()
    const [date, setDate] = useState(localDate())
    const [view, setView] = useState<View>('waiting')
    const [search, setSearch] = useState('')
    const [open, setOpen] = useState<VisitorApproval | null>(null)
    const today = date === localDate()

    const approvals = useQuery({
        queryKey: ['visitor-approvals', date],
        queryFn: () => getVisitorApprovals({ startDate: date, endDate: date }),
        // The gate needs to see answers as they come in; a past day doesn't change
        refetchInterval: today ? 8_000 : false,
    })

    // Names for tenants and units, looked up once per property
    const tenants = useQueries({ queries: list.map((p) => ({ queryKey: ['tenants', p.id], queryFn: () => getTenantsByProperty(p.id) })) })
    const units = useQueries({ queries: list.map((p) => ({ queryKey: ['units', p.id], queryFn: () => getUnitsByProperty(p.id) })) })
    const tenantName = useMemo(() => new Map(tenants.flatMap((q) => q.data ?? []).map((t) => [t.id, `${t.firstName} ${t.lastName}`])), [tenants])
    const unitNumber = useMemo(() => new Map(units.flatMap((q) => q.data ?? []).map((u) => [u.id, u.unitNumber])), [units])

    const forProperty = (approvals.data ?? []).filter((a) => !chosen || list.length < 2 || a.propertyId === chosen.id)
    const waiting = forProperty.filter((a) => a.approvalStatus === 'pending')
    const count = (s: ApprovalStatus) => forProperty.filter((a) => a.approvalStatus === s).length
    const q = search.trim().toLowerCase()
    const shown = forProperty
        .filter((a) => (view === 'all' ? true : view === 'waiting' ? a.approvalStatus === 'pending' : a.approvalStatus === view))
        .filter(
            (a) =>
                !q ||
                `${a.visitorFullName} ${a.visitorPhone} ${unitNumber.get(a.unitId) ?? ''} ${tenantName.get(a.tenantId) ?? ''}`.toLowerCase().includes(q),
        )

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={chosen && list.length > 1 ? chosen.propertyName : 'Property'}
                title="Visitor approvals"
                description="Visitors waiting at the gate for a tenant to let them in, and what tenants decided."
                actions={
                    <>
                        <PropertyPicker list={list} chosen={chosen} choose={choose} />
                        <Button outline onClick={() => approvals.refetch()} disabled={approvals.isFetching}>
                            <ArrowPathIcon data-slot="icon" className={`size-4 ${approvals.isFetching ? 'animate-spin' : ''}`} />
                            Refresh
                        </Button>
                    </>
                }
            />

            {approvals.error && <Notice tone="error">{message(approvals.error, 'Couldn’t load the approvals.')}</Notice>}
            {!canDecide(user) && (
                <Notice>Tenants decide who comes in. You can send a tenant a new code, or cancel a request when the visitor leaves. If a tenant can’t be reached, ask your security manager.</Notice>
            )}

            <StatGrid
                loading={approvals.isLoading}
                items={[
                    { label: 'Waiting', value: waiting.length, tone: waiting.length ? 'warning' : undefined, onClick: () => setView('waiting') },
                    { label: 'Let in', value: count('approved'), tone: 'success', onClick: () => setView('approved') },
                    { label: 'Turned away', value: count('rejected'), tone: count('rejected') ? 'danger' : undefined, onClick: () => setView('rejected') },
                    { label: 'No answer', value: count('expired') + waiting.filter((a) => isStale(a)).length, onClick: () => setView('expired') },
                ]}
            />

            <Panel>
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <Tabs<View>
                        value={view}
                        onChange={setView}
                        tabs={[
                            { id: 'waiting', label: 'Waiting', count: waiting.length },
                            { id: 'approved', label: 'Let in', count: count('approved') },
                            { id: 'rejected', label: 'Turned away', count: count('rejected') },
                            { id: 'expired', label: 'No answer', count: count('expired') },
                            { id: 'all', label: 'All', count: forProperty.length },
                        ]}
                    />
                    <div className="flex flex-wrap items-end gap-3">
                        <InputGroup className="sm:w-64">
                            <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Visitor, unit or tenant" aria-label="Search" />
                        </InputGroup>
                        <div className="w-44">
                            <DatePicker label="Day" name="day" value={date} onChange={(e) => setDate(e.target.value || localDate())} maxDate={localDate()} />
                        </div>
                    </div>
                </div>

                <div className="mt-4">
                    {approvals.isLoading ? (
                        <LoadingRows />
                    ) : !shown.length ? (
                        !approvals.error && (
                            <EmptyState
                                icon={CheckCircleIcon}
                                title={view === 'waiting' ? 'Nobody waiting' : 'Nothing here'}
                                text={q ? 'Nobody matches that search.' : today ? 'Requests appear here as visitors arrive.' : 'No requests that day.'}
                            />
                        )
                    ) : (
                        <Table bleed className="[--gutter:--spacing(6)]">
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Visitor</TableHeader>
                                    <TableHeader>For</TableHeader>
                                    <TableHeader>Arrived</TableHeader>
                                    <TableHeader>Status</TableHeader>
                                    <TableHeader>
                                        <span className="sr-only">Open</span>
                                    </TableHeader>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {shown.map((a) => (
                                    <TableRow key={a.id}>
                                        <TableCell>
                                            <p className="font-medium text-ink">{a.visitorFullName}</p>
                                            <p className="max-w-xs truncate text-xs text-ink-faint">{[a.visitorPhone, a.purposeOfVisit].filter(Boolean).join(' · ')}</p>
                                        </TableCell>
                                        <TableCell>
                                            <p className="text-ink">Unit {unitNumber.get(a.unitId) ?? '…'}</p>
                                            <p className="text-xs text-ink-faint">{tenantName.get(a.tenantId) ?? ''}</p>
                                        </TableCell>
                                        <TableCell className="tabular-nums text-ink-muted">{time(a.createdAt)}</TableCell>
                                        <TableCell>
                                            <StatusBadge a={a} />
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button plain onClick={() => setOpen(a)}>
                                                {a.approvalStatus === 'pending' ? 'Act' : 'Details'}
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </Panel>

            {open && (
                <ApprovalDialog
                    approval={(approvals.data ?? []).find((a) => a.id === open.id) ?? open}
                    unit={unitNumber.get(open.unitId)}
                    tenant={tenantName.get(open.tenantId)}
                    canDecide={canDecide(user)}
                    onClose={() => setOpen(null)}
                />
            )}
        </div>
    )
}

// ---------- One request: history and actions ----------

const ACTION_LABEL: Record<string, string> = {
    requested: 'Asked the tenant',
    approved: 'Tenant let them in',
    rejected: 'Tenant turned them away',
    expired: 'No answer in time',
    resent: 'Sent a new code',
    called: 'Called the tenant',
    overridden: 'Decided for the tenant',
    cancelled: 'Cancelled',
}

type Step = 'view' | 'approve' | 'reject' | 'cancel'

function ApprovalDialog({
    approval: a,
    unit,
    tenant,
    canDecide,
    onClose,
}: {
    approval: VisitorApproval
    unit?: string
    tenant?: string
    canDecide: boolean
    onClose: () => void
}) {
    const qc = useQueryClient()
    const history = useQuery({ queryKey: ['approval-history', a.id], queryFn: () => getApprovalHistory(a.id) })
    const [step, setStep] = useState<Step>('view')
    const [reason, setReason] = useState('')
    const [method, setMethod] = useState<ResendMethod>('otp_sms')
    const [result, setResult] = useState('')
    const pending = a.approvalStatus === 'pending'

    const act = useMutation({
        mutationFn: async (what: 'resend' | 'approve' | 'reject' | 'cancel') => {
            if (what === 'resend') return resendApproval(a.id, method)
            if (what === 'cancel') return cancelApproval(a.id)
            if (reason.trim().length < 10) throw new Error('Give a reason of at least 10 characters. It is kept with the request.')
            return overrideApproval(a.id, what, reason.trim())
        },
        onSuccess: (_msg, what) => {
            qc.invalidateQueries({ queryKey: ['visitor-approvals'] })
            qc.invalidateQueries({ queryKey: ['approval-history', a.id] })
            setStep('view')
            setReason('')
            setResult(
                what === 'resend'
                    ? 'A new code is on its way to the tenant.'
                    : what === 'cancel'
                      ? 'Request cancelled.'
                      : what === 'approve'
                        ? `${a.visitorFullName} can go in.`
                        : `${a.visitorFullName} is turned away.`,
            )
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{a.visitorFullName}</DialogTitle>
            <DialogBody>
                {result && (
                    <Notice tone="success" className="mb-4">
                        {result}
                    </Notice>
                )}
                {act.error && (
                    <Notice tone="error" className="mb-4">
                        {message(act.error, 'That didn’t work.')}
                    </Notice>
                )}

                <dl className="grid grid-cols-[7rem_1fr] gap-y-2 text-sm">
                    <dt className="text-ink-faint">Status</dt>
                    <dd>
                        <StatusBadge a={a} />
                    </dd>
                    <dt className="text-ink-faint">Visiting</dt>
                    <dd className="text-ink">
                        Unit {unit ?? '…'}
                        {tenant && ` · ${tenant}`}
                    </dd>
                    <dt className="text-ink-faint">Phone</dt>
                    <dd className="text-ink">{a.visitorPhone}</dd>
                    {a.purposeOfVisit && (
                        <>
                            <dt className="text-ink-faint">Purpose</dt>
                            <dd className="text-ink">{a.purposeOfVisit}</dd>
                        </>
                    )}
                    <dt className="text-ink-faint">Arrived</dt>
                    <dd className="text-ink">{time(a.createdAt)}</dd>
                    {a.tenantResponseNotes && (
                        <>
                            <dt className="text-ink-faint">Note</dt>
                            <dd className="text-ink">{a.tenantResponseNotes}</dd>
                        </>
                    )}
                </dl>

                {pending && step === 'view' && (
                    <div className="mt-6 space-y-4 rounded-lg border border-line-soft p-4">
                        <div className="flex flex-wrap items-end gap-3">
                            <Field className="w-48">
                                <Label>Send a new code by</Label>
                                <Select value={method} onChange={(e) => setMethod(e.target.value as ResendMethod)}>
                                    <option value="otp_sms">SMS</option>
                                    <option value="push_notification">App notification</option>
                                    <option value="otp_email">Email</option>
                                </Select>
                            </Field>
                            <Button outline onClick={() => act.mutate('resend')} disabled={act.isPending}>
                                Send new code
                            </Button>
                        </div>
                        <div className="flex flex-wrap gap-2 border-t border-line-soft pt-4">
                            {canDecide && (
                                <>
                                    <Button outline onClick={() => setStep('approve')}>
                                        Let in for the tenant…
                                    </Button>
                                    <Button outline onClick={() => setStep('reject')}>
                                        Turn away for the tenant…
                                    </Button>
                                </>
                            )}
                            <Button plain onClick={() => setStep('cancel')}>
                                Visitor left
                            </Button>
                        </div>
                    </div>
                )}

                {(step === 'approve' || step === 'reject') && (
                    <div className="mt-6 space-y-4 rounded-lg border border-warning/30 bg-accent-soft/40 p-4">
                        <p className="text-sm text-ink">
                            {step === 'approve'
                                ? `Let ${a.visitorFullName} in without the tenant’s answer?`
                                : `Turn ${a.visitorFullName} away without the tenant’s answer?`}{' '}
                            Your name and reason are kept with the request.
                        </p>
                        <Field>
                            <Label>Reason</Label>
                            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Tenant phoned the gate; their phone is off" autoFocus />
                            <Description>At least 10 characters.</Description>
                        </Field>
                        <div className="flex justify-end gap-2">
                            <Button plain onClick={() => setStep('view')}>
                                Back
                            </Button>
                            <Button color={step === 'approve' ? 'green' : 'red'} onClick={() => act.mutate(step)} disabled={act.isPending}>
                                {act.isPending ? 'Saving…' : step === 'approve' ? 'Let in' : 'Turn away'}
                            </Button>
                        </div>
                    </div>
                )}

                {step === 'cancel' && (
                    <div className="mt-6 space-y-3 rounded-lg border border-line-soft p-4">
                        <p className="text-sm text-ink">Cancel this request? The tenant’s code stops working.</p>
                        <div className="flex justify-end gap-2">
                            <Button plain onClick={() => setStep('view')}>
                                Back
                            </Button>
                            <Button color="red" onClick={() => act.mutate('cancel')} disabled={act.isPending}>
                                Cancel request
                            </Button>
                        </div>
                    </div>
                )}

                <h3 className="mt-6 text-sm font-semibold text-ink">History</h3>
                {history.isLoading ? (
                    <LoadingRows rows={2} />
                ) : history.error ? (
                    <p className="mt-2 text-sm text-ink-faint">{message(history.error, 'Couldn’t load the history.')}</p>
                ) : !history.data?.length ? (
                    <p className="mt-2 text-sm text-ink-faint">Nothing yet.</p>
                ) : (
                    <ol className="mt-2 space-y-2 border-l border-line pl-4">
                        {history.data.map((h) => (
                            <li key={h.id} className="text-sm">
                                <span className="tabular-nums text-ink-faint">{time(h.timestamp)}</span>{' '}
                                <span className="text-ink">{ACTION_LABEL[h.action] ?? h.action}</span>
                                {h.performedByRole && <span className="text-ink-muted"> · {h.performedByRole}</span>}
                                {h.notes && h.action === 'overridden' && <p className="text-xs text-ink-muted">{h.notes}</p>}
                            </li>
                        ))}
                    </ol>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Close
                </Button>
            </DialogActions>
        </Dialog>
    )
}
