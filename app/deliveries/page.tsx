'use client'

/**
 * Deliveries, for courier firms (backend src/delivery/firm.rs; docs/deliveries.md). People
 * send packages in the Spreang app and pay Kastaem; the nearest free rider (a courier firm's
 * or a Kastaem driver who opted in) takes each one. A firm adds its riders here by their
 * Spreang username or phone; they accept in the app, go online, and deliver against the
 * sender's and receiver's codes. Kastaem pays the firm each rider's share, less commission.
 *
 * Who: the administrator everything (asking Kastaem too); staff with Manage deliveries the
 * riders, jobs and earnings. Only Transportation → Courier (or Trucking) businesses; they ask
 * Kastaem with their Communications Authority courier licence and business permit.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { AccountType } from '@/lib/roles'
import { type FirmRider, type FirmStatus, type VehicleKind, deliveryApi, JOB_COLOR, kes } from '@/lib/delivery-api'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Textarea } from '../components/textarea'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')
const when = (d: string | null | undefined) =>
    d ? new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
const FRESH = { staleTime: 0, refetchOnMount: 'always' as const }
const STATUS_KEY = ['deliveries', 'status']

type View = 'riders' | 'jobs' | 'earnings' | 'firm'

export default function DeliveriesPage() {
    return (
        <DesktopPage allow={(u) => u.accountType === AccountType.Business} elsewhere="/dashboard">
            {() => <Deliveries />}
        </DesktopPage>
    )
}

function Deliveries() {
    const q = useQuery({
        queryKey: STATUS_KEY,
        queryFn: deliveryApi.status,
        ...FRESH,
        refetchInterval: (x) => (x.state.data?.status === 'pending' ? 30_000 : 60_000),
    })
    const s = q.data
    const [view, setView] = useState<View>('riders')
    const tabs = useMemo(() => {
        if (!s?.eligible || !s.canManage) return []
        const t: { id: View; label: string; count?: number }[] = []
        if (s.status === 'approved' || s.status === 'suspended') {
            t.push({ id: 'riders', label: 'Riders', count: s.activeRiders || undefined })
            t.push({ id: 'jobs', label: 'Deliveries', count: s.liveJobs || undefined })
            t.push({ id: 'earnings', label: 'Earnings' })
        }
        t.push({ id: 'firm', label: 'Firm details' })
        return t
    }, [s])
    const current = tabs.some((t) => t.id === view) ? view : tabs[0]?.id

    return (
        <div className="space-y-6">
            <PageHeader
                title="Deliveries"
                description="People send packages in the Spreang app and pay Kastaem. Your riders take the ones near them, collect against the sender's code and hand over against the receiver's. Kastaem pays you each delivery, less its commission."
            />
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {s && !s.eligible && <Notice>{s.message}</Notice>}
            {s?.eligible && !s.canManage && <Notice>Ask your administrator for the Manage deliveries permission.</Notice>}
            {s?.eligible && s.canManage && (
                <>
                    {s.status === 'suspended' && <Notice tone="attention">Kastaem has paused your firm{s.decisionNote ? `: ${s.decisionNote}` : ''}. Your riders get no new deliveries. Contact Kastaem support.</Notice>}
                    {s.status !== 'approved' && s.status !== 'suspended' && <AskKastaem status={s} />}
                    {s.status === 'approved' && (
                        <StatGrid
                            items={[
                                { label: 'Riders online', value: `${s.onlineRiders} of ${s.activeRiders}`, tone: s.onlineRiders ? 'success' : 'default' },
                                { label: 'Delivering now', value: s.liveJobs, tone: s.liveJobs ? 'primary' : 'default' },
                                { label: 'Done in the last day', value: s.doneLast24h },
                                { label: 'Kastaem owes you', value: kes(Number(s.dueKes) + Number(s.comingKes)), hint: `${kes(s.dueKes)} due now; the rest ${s.releaseAfterHours} h after each delivery` },
                            ]}
                        />
                    )}
                    {current && tabs.length > 1 && <Tabs<View> tabs={tabs} value={current} onChange={setView} />}
                    {current === 'riders' && <Riders status={s} />}
                    {current === 'jobs' && <Jobs />}
                    {current === 'earnings' && <EarningsView />}
                    {current === 'firm' && <FirmDetails status={s} />}
                </>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Asking Kastaem
// ---------------------------------------------------------------------------------

function AskKastaem({ status }: { status: FirmStatus }) {
    const qc = useQueryClient()
    const [form, setForm] = useState({ caLicenceNo: status.caLicenceNo ?? '', businessPermitNo: status.businessPermitNo ?? '', note: '' })
    const [error, setError] = useState<string | null>(null)
    const send = useMutation({
        mutationFn: (fn: () => Promise<FirmStatus>) => fn(),
        onMutate: () => setError(null),
        onSuccess: (next) => qc.setQueryData(STATUS_KEY, next),
        onError: (e) => setError(msg(e)),
    })
    if (status.status === 'pending') {
        return (
            <Section title="Your request is with Kastaem">
                <p className="text-sm text-zinc-600 dark:text-zinc-300">
                    Sent {when(status.requestedAt)} with courier licence {status.caLicenceNo} and business permit {status.businessPermitNo}. Kastaem checks them, usually within two
                    working days, and emails you. Once approved you add your riders here.
                </p>
                {error && <Notice tone="error">{error}</Notice>}
                {status.isAdmin && (
                    <Button plain className="mt-3" disabled={send.isPending} onClick={() => confirm('Withdraw your request?') && send.mutate(deliveryApi.withdraw)}>
                        Withdraw request
                    </Button>
                )}
            </Section>
        )
    }
    return (
        <Section title="Deliver on Kastaem">
            {status.status === 'declined' && <Notice tone="attention">Kastaem couldn&apos;t approve your firm last time: {status.decisionNote}. Sort that out, then ask again.</Notice>}
            <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-300">
                <li>Check the name and phone customers and Kastaem see, on the Firm details tab.</li>
                <li>Send Kastaem your Communications Authority postal and courier licence number and your single business permit number.</li>
                <li>Once approved, add your riders by their Spreang username or phone. They accept in the app and go online.</li>
            </ol>
            <RateTable status={status} />
            {error && <Notice tone="error">{error}</Notice>}
            {status.isAdmin ? (
                <>
                    <div className="mt-4 grid grid-cols-2 gap-4">
                        <Field label="Communications Authority courier licence number">
                            <Input value={form.caLicenceNo} onChange={(e) => setForm({ ...form, caLicenceNo: e.target.value })} placeholder="CA/PCS/2026/0000" />
                        </Field>
                        <Field label="Single business permit number">
                            <Input value={form.businessPermitNo} onChange={(e) => setForm({ ...form, businessPermitNo: e.target.value })} />
                        </Field>
                        <Field label="Anything Kastaem should know (optional)" wide>
                            <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="How many riders, which areas you cover" />
                        </Field>
                    </div>
                    <Button
                        color="dark/zinc"
                        className="mt-4"
                        disabled={send.isPending || form.caLicenceNo.trim().length < 3 || form.businessPermitNo.trim().length < 3}
                        onClick={() => send.mutate(() => deliveryApi.request({ ...form, note: form.note.trim() || undefined }))}
                    >
                        Send request
                    </Button>
                </>
            ) : (
                <p className="mt-3 text-sm text-zinc-500">Your administrator sends the request.</p>
            )}
        </Section>
    )
}

/** What customers pay and what the firm gets, by vehicle */
function RateTable({ status }: { status: FirmStatus }) {
    if (status.rates.length === 0) return null
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
                <thead className="text-xs text-zinc-500">
                    <tr>
                        <th className="py-1 pr-4 font-medium">Vehicle</th>
                        <th className="py-1 pr-4 font-medium">Customer pays</th>
                        <th className="py-1 pr-4 font-medium">Kastaem keeps</th>
                        <th className="py-1 font-medium">Late cancellation</th>
                    </tr>
                </thead>
                <tbody>
                    {status.rates.map((r) => (
                        <tr key={r.vehicleKind} className="border-t border-line">
                            <td className="py-1.5 pr-4 font-medium text-ink">{r.label}</td>
                            <td className="py-1.5 pr-4">
                                {kes(r.baseKes)} for the first 2 km, then {kes(r.perKmKes)} a km (at least {kes(r.minimumKes)})
                            </td>
                            <td className="py-1.5 pr-4">{Number(r.commissionPercent)}%</td>
                            <td className="py-1.5">{kes(r.cancellationKes)}, less commission, to the rider</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Riders
// ---------------------------------------------------------------------------------

const RIDERS_KEY = ['deliveries', 'riders']

function Riders({ status }: { status: FirmStatus }) {
    const qc = useQueryClient()
    const riders = useQuery({ queryKey: RIDERS_KEY, queryFn: deliveryApi.riders, ...FRESH, refetchInterval: 20_000 })
    const [adding, setAdding] = useState(false)
    const [suspending, setSuspending] = useState<FirmRider | null>(null)
    const [error, setError] = useState<string | null>(null)
    const act = useMutation({
        mutationFn: (fn: () => Promise<FirmRider[]>) => fn(),
        onMutate: () => setError(null),
        onSuccess: (list) => {
            qc.setQueryData(RIDERS_KEY, list)
            qc.invalidateQueries({ queryKey: STATUS_KEY })
            setSuspending(null)
        },
        onError: (e) => setError(msg(e)),
    })
    const list = riders.data ?? []
    return (
        <Section
            title="Riders"
            description="People who deliver for you. Each needs the Spreang app: add them by username or phone, and they accept the invitation in Services → Deliveries → Deliver."
            actions={
                status.status === 'approved' && (
                    <Button color="dark/zinc" onClick={() => setAdding(true)}>
                        <PlusIcon /> Add a rider
                    </Button>
                )
            }
        >
            {riders.isLoading && <LoadingRows />}
            {riders.error && <Notice tone="error">{msg(riders.error)}</Notice>}
            {error && <Notice tone="error">{error}</Notice>}
            {!riders.isLoading && list.length === 0 && <EmptyState title="No riders yet" text="Add the people who deliver for you. They accept in the Spreang app." />}
            {list.length > 0 && (
                <table className="w-full text-left text-sm">
                    <thead className="text-xs text-zinc-500">
                        <tr>
                            <th className="py-2 pr-4 font-medium">Rider</th>
                            <th className="py-2 pr-4 font-medium">Vehicle</th>
                            <th className="py-2 pr-4 font-medium">Now</th>
                            <th className="py-2 pr-4 font-medium">Deliveries</th>
                            <th className="py-2 font-medium" />
                        </tr>
                    </thead>
                    <tbody>
                        {list.map((r) => (
                            <tr key={r.id} className="border-t border-line align-top">
                                <td className="py-2 pr-4">
                                    <p className="font-medium text-ink">{r.name ?? r.username}</p>
                                    <p className="text-xs text-zinc-500">
                                        {r.username ? `@${r.username}` : ''} {r.phone}
                                    </p>
                                </td>
                                <td className="py-2 pr-4">
                                    {r.vehicleLabel} · {r.plate}
                                </td>
                                <td className="py-2 pr-4">
                                    {r.status === 'invited' && <Badge color="zinc">Hasn&apos;t accepted yet</Badge>}
                                    {r.status === 'suspended' && (
                                        <Badge color="red" title={r.statusNote ?? undefined}>
                                            Paused
                                        </Badge>
                                    )}
                                    {r.status === 'active' && (r.onAJob ? <Badge color="amber">Delivering</Badge> : r.online ? <Badge color="green">Online</Badge> : <Badge color="zinc">Offline</Badge>)}
                                </td>
                                <td className="py-2 pr-4">
                                    {r.deliveries}
                                    {r.rating != null && <span className="text-zinc-500"> · ★ {r.rating}</span>}
                                </td>
                                <td className="py-2 text-right">
                                    <div className="flex justify-end gap-1">
                                        {r.status === 'active' && (
                                            <Button plain onClick={() => setSuspending(r)}>
                                                Pause
                                            </Button>
                                        )}
                                        {r.status === 'suspended' && (
                                            <Button plain disabled={act.isPending} onClick={() => act.mutate(() => deliveryApi.reinstate(r.id))}>
                                                Let them deliver again
                                            </Button>
                                        )}
                                        {!r.onAJob && (
                                            <Button
                                                plain
                                                disabled={act.isPending}
                                                onClick={() => confirm(`Remove ${r.name ?? r.username} from your riders?`) && act.mutate(() => deliveryApi.remove(r.id))}
                                            >
                                                Remove
                                            </Button>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {adding && <AddRider onClose={() => setAdding(false)} />}
            {suspending && (
                <ReasonDialog
                    title={`Pause ${suspending.name ?? suspending.username}`}
                    text="They get no new deliveries until you let them deliver again. A delivery they have now carries on."
                    busy={act.isPending}
                    error={error}
                    onClose={() => setSuspending(null)}
                    onSave={(why) => act.mutate(() => deliveryApi.suspend(suspending.id, why))}
                />
            )}
        </Section>
    )
}

function AddRider({ onClose }: { onClose: () => void }) {
    const qc = useQueryClient()
    const [f, setF] = useState<{ who: string; vehicleKind: VehicleKind; plate: string }>({ who: '', vehicleKind: 'boda', plate: '' })
    const [error, setError] = useState<string | null>(null)
    const [done, setDone] = useState<string | null>(null)
    const add = useMutation({
        mutationFn: () => deliveryApi.invite({ ...f, who: f.who.trim() }),
        onMutate: () => setError(null),
        onSuccess: (r) => {
            qc.invalidateQueries({ queryKey: RIDERS_KEY })
            setDone(r.name ?? f.who)
        },
        onError: (e) => setError(msg(e)),
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Add a rider</DialogTitle>
            <DialogBody>
                {done ? (
                    <p className="text-sm text-zinc-600 dark:text-zinc-300">
                        {done} is invited. They open Services → Deliveries → Deliver in the Spreang app and accept, then go online.
                    </p>
                ) : (
                    <div className="space-y-4">
                        <Field label="Their Spreang username or phone number">
                            <Input value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })} placeholder="@kamau or 0712 345 678" autoFocus />
                        </Field>
                        <div className="grid grid-cols-2 gap-4">
                            <Field label="What they ride">
                                <Select value={f.vehicleKind} onChange={(e) => setF({ ...f, vehicleKind: e.target.value as VehicleKind })}>
                                    <option value="boda">Boda</option>
                                    <option value="car">Car</option>
                                    <option value="van">Van</option>
                                </Select>
                            </Field>
                            <Field label="Number plate">
                                <Input value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} placeholder="KMFB 123A" />
                            </Field>
                        </div>
                        <p className="text-xs text-zinc-500">A boda carries small and medium packages; a car up to a carton; a van anything up to 200 kg.</p>
                        {error && <Notice tone="error">{error}</Notice>}
                    </div>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    {done ? 'Close' : 'Cancel'}
                </Button>
                {!done && (
                    <Button color="dark/zinc" disabled={add.isPending || f.who.trim().length < 3 || f.plate.trim().length < 4} onClick={() => add.mutate()}>
                        Invite
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------------

function Jobs() {
    const [view, setView] = useState<'live' | 'done' | 'all'>('live')
    const jobs = useQuery({ queryKey: ['deliveries', 'jobs', view], queryFn: () => deliveryApi.jobs(view), ...FRESH, refetchInterval: view === 'live' ? 15_000 : false })
    const list = jobs.data ?? []
    return (
        <div className="space-y-4">
            <div className="flex gap-2">
                {(['live', 'done', 'all'] as const).map((v) => (
                    <Button key={v} {...(view === v ? { color: 'dark/zinc' as const } : { plain: true })} onClick={() => setView(v)}>
                        {v === 'live' ? 'Now' : v === 'done' ? 'Delivered' : 'All'}
                    </Button>
                ))}
            </div>
            {jobs.isLoading && <LoadingRows />}
            {jobs.error && <Notice tone="error">{msg(jobs.error)}</Notice>}
            {!jobs.isLoading && list.length === 0 && (
                <EmptyState title={view === 'live' ? 'Nobody is delivering right now' : 'No deliveries yet'} text="Deliveries your riders take show here." />
            )}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {list.map((j) => (
                    <div key={j.id} className="card p-4 text-sm">
                        <div className="flex items-start justify-between gap-2">
                            <div>
                                <p className="font-display font-semibold tracking-wider text-ink">{j.code}</p>
                                <p className="text-xs text-zinc-500">
                                    {j.kind === 'food' ? 'Food' : `${j.vehicleLabel} · ${j.size}`} · {Number(j.km).toFixed(1)} km · {when(j.acceptedAt ?? j.createdAt)}
                                </p>
                            </div>
                            <Badge color={JOB_COLOR[j.status] ?? 'zinc'}>{j.statusText}</Badge>
                        </div>
                        <div className="mt-3 space-y-0.5 text-zinc-600 dark:text-zinc-300">
                            <p>
                                <span className="text-zinc-400">From</span> {j.pickup.address}
                            </p>
                            <p>
                                <span className="text-zinc-400">To</span> {j.receiverName}, {j.drop.address}
                            </p>
                            <p>
                                <span className="text-zinc-400">Rider</span> {j.rider?.name ?? '—'} {j.rider?.plate ? `· ${j.rider.plate}` : ''}
                            </p>
                            {j.returnReason && <p className="text-amber-700">Coming back: {j.returnReason}</p>}
                            {j.cancelReason && <p className="text-red-600">{j.cancelReason}</p>}
                            <p className="font-medium text-ink">
                                You get {kes(j.status === 'cancelled' ? 0 : j.earnsKes)}
                                {j.rating ? ` · ${'★'.repeat(j.rating)}${'☆'.repeat(5 - j.rating)}` : ''}
                            </p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Earnings
// ---------------------------------------------------------------------------------

function EarningsView() {
    const e = useQuery({ queryKey: ['deliveries', 'earnings'], queryFn: deliveryApi.earnings, ...FRESH })
    const d = e.data
    return (
        <Section title="What Kastaem owes you" description={d?.howPaid}>
            {e.isLoading && <LoadingRows />}
            {e.error && <Notice tone="error">{msg(e.error)}</Notice>}
            {d && (
                <>
                    <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-300">
                        <b className="text-ink">{kes(d.dueKes)}</b> due now · <b className="text-ink">{kes(d.comingKes)}</b> coming (released some hours after each delivery, so a
                        customer can raise a problem first)
                    </p>
                    {d.items.length === 0 ? (
                        <EmptyState title="Nothing yet" text="Each delivery your riders finish shows here." />
                    ) : (
                        <table className="w-full text-left text-sm">
                            <thead className="text-xs text-zinc-500">
                                <tr>
                                    <th className="py-2 pr-4 font-medium">Delivery</th>
                                    <th className="py-2 pr-4 font-medium">Rider</th>
                                    <th className="py-2 pr-4 font-medium">Done</th>
                                    <th className="py-2 pr-4 font-medium">Amount</th>
                                    <th className="py-2 font-medium">Paid</th>
                                </tr>
                            </thead>
                            <tbody>
                                {d.items.map((i) => (
                                    <tr key={i.jobId} className="border-t border-line">
                                        <td className="py-2 pr-4 font-medium text-ink">{i.code}</td>
                                        <td className="py-2 pr-4">{i.riderName ?? '—'}</td>
                                        <td className="py-2 pr-4">{when(i.doneAt)}</td>
                                        <td className="py-2 pr-4">{kes(i.amountKes)}</td>
                                        <td className="py-2">
                                            {i.paidOut ? (
                                                <Badge color="green">Paid</Badge>
                                            ) : i.payableAt && new Date(i.payableAt) > new Date() ? (
                                                <span className="text-zinc-500">from {when(i.payableAt)}</span>
                                            ) : (
                                                <Badge color="amber">In the next payout</Badge>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </>
            )}
        </Section>
    )
}

// ---------------------------------------------------------------------------------
// Firm details
// ---------------------------------------------------------------------------------

function FirmDetails({ status }: { status: FirmStatus }) {
    const qc = useQueryClient()
    const [f, setF] = useState({ displayName: status.displayName, phone: status.phone ?? '' })
    const [saved, setSaved] = useState(false)
    const save = useMutation({
        mutationFn: () => deliveryApi.profile(f.displayName.trim(), f.phone.trim()),
        onMutate: () => setSaved(false),
        onSuccess: (next) => {
            qc.setQueryData(STATUS_KEY, next)
            setSaved(true)
        },
    })
    return (
        <div className="space-y-6">
            <Section title="Your firm" description="Senders see this name beside the rider. Kastaem calls this number about deliveries.">
                <div className="grid grid-cols-2 gap-4">
                    <Field label="Name senders see">
                        <Input value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
                    </Field>
                    <Field label="Phone">
                        <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="0711 000 000" />
                    </Field>
                </div>
                {save.error && <Notice tone="error">{msg(save.error)}</Notice>}
                <div className="mt-4 flex items-center gap-3">
                    <Button color="dark/zinc" disabled={save.isPending || f.displayName.trim().length < 2} onClick={() => save.mutate()}>
                        Save
                    </Button>
                    {saved && <span className="text-sm text-green-700">Saved</span>}
                </div>
                {status.status === 'approved' && (
                    <p className="mt-4 text-sm text-zinc-500">
                        Approved {when(status.decidedAt)} · courier licence {status.caLicenceNo} · business permit {status.businessPermitNo}
                    </p>
                )}
            </Section>
            {status.status === 'approved' && (
                <Section title="Prices" description="Kastaem sets the prices senders pay. Your share is the price less Kastaem's commission.">
                    <RateTable status={status} />
                </Section>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Bits
// ---------------------------------------------------------------------------------

function ReasonDialog({ title, text, busy, error, onClose, onSave }: { title: string; text: string; busy: boolean; error: string | null; onClose: () => void; onSave: (r: string) => void }) {
    const [r, setR] = useState('')
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{title}</DialogTitle>
            <DialogBody>
                <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">{text}</p>
                <Textarea rows={2} value={r} onChange={(e) => setR(e.target.value)} placeholder="Why (the rider sees this)" />
                {error && <Notice tone="error">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={busy} onClick={() => onSave(r.trim())}>
                    Pause
                </Button>
            </DialogActions>
        </Dialog>
    )
}

/** A panel with a line under its title */
function Section({ description, children, ...p }: React.ComponentProps<typeof Panel> & { description?: React.ReactNode }) {
    return (
        <Panel {...p}>
            {description && <p className="-mt-3 mb-4 text-sm text-zinc-500">{description}</p>}
            {children}
        </Panel>
    )
}

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
    return (
        <label className={wide ? 'col-span-2 block text-sm' : 'block text-sm'}>
            <span className="font-medium text-zinc-900 dark:text-white">{label}</span>
            {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
            <div className="mt-1">{children}</div>
        </label>
    )
}
