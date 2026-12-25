'use client'

/**
 * Public transport, for operators: matatu saccos, bus and shuttle companies, owners
 * (backend src/transport/office.rs; docs/public-transport.md). Passengers pay fares by
 * scanning the code inside each vehicle; the crew see each payment on their phones; the
 * office runs the fleet, routes and fares, crew, shifts and cash, refunds, parcels and
 * reports here.
 *
 * Who sees what: the administrator everything; staff by their permissions (Manage public
 * transport, Dispatch vehicles, Handle parcels, Owner settlements). Only Transportation → Public transit
 * businesses may ask Kastaem to switch it on; they can set up while they wait.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowPathIcon, PlusIcon, PrinterIcon, QrCodeIcon, TruckIcon } from '@heroicons/react/16/solid'
import { AccountType } from '@/lib/roles'
import {
    type CrewMember,
    type Expense,
    type OperatorKind,
    type Parcel,
    type ParcelInput,
    type PeakWindow,
    type Route,
    type RouteInput,
    type ShiftRow,
    type TransportStatus,
    type Vehicle,
    type VehicleInput,
    type VehicleKind,
    type VehicleQr,
    kes,
    OPERATOR_KIND_LABEL,
    transportApi,
    VEHICLE_KIND_LABEL,
} from '@/lib/transport-api'
import { DesktopPage } from '../components/desktop-page'
import { Settlements } from './settlements'
import { Bookings } from './bookings'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Textarea } from '../components/textarea'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'
import { LiveVehicles } from '../components/live-vehicles'
import { GpsTrackers } from '../components/gps-trackers'
import { psvTrackers } from '@/lib/trackers-api'

type View = 'today' | 'live' | 'fleet' | 'routes' | 'crew' | 'shifts' | 'payments' | 'bookings' | 'parcels' | 'settlements' | 'reports' | 'settings'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')
const when = (d: string | null | undefined) =>
    d ? new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
const time = (d: string | null | undefined) => (d ? new Date(d).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) : '')
const dateOnly = (d: string | null) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const isoDay = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
const FRESH = { staleTime: 0, refetchOnMount: 'always' as const }
const label = 'mb-1 block text-sm font-medium text-ink'

export default function TransportPage() {
    return (
        <DesktopPage allow={(u) => u.accountType === AccountType.Business} elsewhere="/dashboard">
            {() => <Transport />}
        </DesktopPage>
    )
}

function Transport() {
    const status = useQuery({
        queryKey: ['transport', 'status'],
        queryFn: transportApi.status,
        ...FRESH,
        refetchInterval: (q) => (q.state.data?.request?.status === 'pending' && !q.state.data.enabled ? 30_000 : false),
    })
    const s = status.data
    const [view, setView] = useState<View>('today')
    const tabs = useMemo(() => {
        if (!s) return []
        const p = s.permissions
        const t: { id: View; label: string; count?: number }[] = []
        if (s.enabled && (p.dispatch || p.manage)) t.push({ id: 'today', label: 'Today' }, { id: 'live', label: 'On the road' })
        t.push({ id: 'fleet', label: 'Fleet' }, { id: 'routes', label: 'Routes and fares' }, { id: 'crew', label: 'Crew' })
        if (s.enabled && (p.dispatch || p.manage)) t.push({ id: 'shifts', label: 'Shifts', count: s.counts.toConfirm || undefined }, { id: 'payments', label: 'Payments' })
        if (s.enabled && (p.manage || p.dispatch || p.tickets)) t.push({ id: 'bookings', label: 'Bookings' })
        if (s.enabled && s.operator?.parcelsEnabled && (p.parcels || p.manage)) t.push({ id: 'parcels', label: 'Parcels' })
        if (s.enabled && p.settlements) t.push({ id: 'settlements', label: 'Owner settlements' })
        if (s.enabled && p.manage) t.push({ id: 'reports', label: 'Reports' })
        if (s.enabled && p.admin) t.push({ id: 'settings', label: 'Settings' })
        return t
    }, [s])
    const current = tabs.some((t) => t.id === view) ? view : tabs[0]?.id

    return (
        <div className="space-y-6">
            <PageHeader
                title="Public transport"
                description="Matatus, buses and shuttles that passengers pay by scanning the Kastaem code inside. Your crew see each payment on their phones as it comes in; Kastaem pays the fares to you."
            />
            {status.isLoading && <LoadingRows />}
            {status.error && <Notice tone="error">{msg(status.error)}</Notice>}
            {s && !s.enabled && !s.eligible && <Notice>{s.notEligibleMessage}</Notice>}
            {s && !s.enabled && s.eligible && <AskKastaem status={s} />}
            {s && s.enabled && !s.faresEnabled && <Notice tone="attention">Kastaem has paused paying fares in the app for now. Passengers pay the conductor in the meantime.</Notice>}
            {s && (s.enabled || s.eligible) && current && (
                <>
                    <Tabs<View> tabs={tabs} value={current} onChange={setView} />
                    {current === 'today' && <Today status={s} go={setView} />}
                    {current === 'live' && <OnTheRoad />}
                    {current === 'fleet' && <Fleet status={s} />}
                    {current === 'routes' && <Routes status={s} />}
                    {current === 'crew' && <Crew status={s} />}
                    {current === 'shifts' && <Shifts status={s} />}
                    {current === 'payments' && <Payments status={s} />}
                    {current === 'bookings' && <Bookings />}
                    {current === 'parcels' && <Parcels />}
                    {current === 'settlements' && <Settlements />}
                    {current === 'reports' && <Reports />}
                    {current === 'settings' && <Settings status={s} />}
                </>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// On the road: the fleet from the crew's phones (backend src/tracking.rs)
// ---------------------------------------------------------------------------------

function OnTheRoad() {
    const live = useQuery({ queryKey: ['transport', 'live'], queryFn: transportApi.live, refetchInterval: 15_000 })
    const d = live.data
    return (
        <Panel title="On the road now">
            {live.error && <Notice tone="error">{(live.error as Error).message || 'Couldn’t load where the vehicles are.'}</Notice>}
            {live.isLoading && <LoadingRows />}
            {d && (
                <LiveVehicles
                    empty="No vehicle is on a shift right now."
                    items={d.vehicles.map((v) => ({
                        id: v.shiftId,
                        title: v.plateShown + (v.nickname ? ` “${v.nickname}”` : ''),
                        subtitle: [v.routeName, v.driver && `Driver ${v.driver}`, v.conductor && `Conductor ${v.conductor}`].filter(Boolean).join(' · '),
                        position: v.position,
                        warning: v.speeding
                            ? `Speeding now: ${v.position?.speedKmh} km/h`
                            : v.overLimit > 0
                              ? `${v.overLimit} readings over ${d.speedLimitKmh} km/h this shift (top ${v.topSpeedKmh} km/h)`
                              : null,
                    }))}
                />
            )}
            <p className="mt-2 text-xs text-ink-muted">
                From the driver’s or conductor’s phone while their shift is open. Vehicle owners see their own vehicle in the app. Positions are kept 60 days.
            </p>
        </Panel>
    )
}

// ---------------------------------------------------------------------------------
// Asking Kastaem
// ---------------------------------------------------------------------------------

function AskKastaem({ status }: { status: TransportStatus }) {
    const qc = useQueryClient()
    const r = status.request
    const [form, setForm] = useState({ operatorKind: 'sacco' as OperatorKind, operatorName: status.businessName, registrationNo: '', ntsaLicenceNo: '', fleetSize: 1, note: '' })
    const [error, setError] = useState<string | null>(null)
    const send = useMutation({
        mutationFn: (fn: () => Promise<unknown>) => fn(),
        onMutate: () => setError(null),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['transport', 'status'] }),
        onError: (e) => setError(msg(e)),
    })
    if (r?.status === 'pending') {
        return (
            <Panel title="Your request is with Kastaem">
                <p className="text-sm text-ink-muted">
                    Sent {when(r.createdAt)} for {r.operatorName} ({OPERATOR_KIND_LABEL[r.operatorKind].toLowerCase()}), NTSA licence {r.ntsaLicenceNo}, about {r.fleetSize}{' '}
                    vehicle{r.fleetSize === 1 ? '' : 's'}. Kastaem checks the licence and your business. Meanwhile add your vehicles, routes and crew below: they&apos;re
                    ready the moment it&apos;s switched on.
                </p>
                {status.permissions.admin && (
                    <Button plain className="mt-3" disabled={send.isPending} onClick={() => confirm('Withdraw your request?') && send.mutate(transportApi.withdraw)}>
                        Withdraw the request
                    </Button>
                )}
                {error && <Notice tone="error" className="mt-3">{error}</Notice>}
            </Panel>
        )
    }
    return (
        <Panel title="Ask Kastaem to switch on public transport">
            {r?.status === 'declined' && (
                <Notice tone="attention" className="mb-4">
                    Kastaem couldn&apos;t switch it on: {r.declineReason}. You can ask again once that&apos;s sorted.
                </Notice>
            )}
            {!status.permissions.admin ? (
                <p className="text-sm text-ink-muted">Your business administrator asks Kastaem. You can help set up the fleet, routes and crew meanwhile.</p>
            ) : (
                <>
                    <p className="mb-4 text-sm text-ink-muted">
                        Kastaem checks your NTSA operator licence before passengers can pay your vehicles. You can add vehicles, routes and crew while you wait.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <label className={label}>We are a</label>
                            <Select value={form.operatorKind} onChange={(e) => setForm({ ...form, operatorKind: e.target.value as OperatorKind })}>
                                {Object.entries(OPERATOR_KIND_LABEL).map(([k, v]) => (
                                    <option key={k} value={k}>
                                        {v}
                                    </option>
                                ))}
                            </Select>
                        </div>
                        <div>
                            <label className={label}>Name passengers know</label>
                            <Input value={form.operatorName} onChange={(e) => setForm({ ...form, operatorName: e.target.value })} />
                        </div>
                        <div>
                            <label className={label}>NTSA operator licence number</label>
                            <Input value={form.ntsaLicenceNo} onChange={(e) => setForm({ ...form, ntsaLicenceNo: e.target.value })} />
                        </div>
                        <div>
                            <label className={label}>Registration number (sacco or company, optional)</label>
                            <Input value={form.registrationNo} onChange={(e) => setForm({ ...form, registrationNo: e.target.value })} />
                        </div>
                        <div>
                            <label className={label}>How many vehicles</label>
                            <Input type="number" min={1} max={5000} value={form.fleetSize} onChange={(e) => setForm({ ...form, fleetSize: Number(e.target.value) })} />
                        </div>
                        <div className="sm:col-span-2">
                            <label className={label}>Anything Kastaem should know (optional)</label>
                            <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                        </div>
                    </div>
                    {error && <Notice tone="error" className="mt-4">{error}</Notice>}
                    <Button
                        color="dark/zinc"
                        className="mt-4"
                        disabled={send.isPending || !form.ntsaLicenceNo.trim() || !form.operatorName.trim()}
                        onClick={() =>
                            send.mutate(() =>
                                transportApi.request({ ...form, registrationNo: form.registrationNo || undefined, note: form.note || undefined }),
                            )
                        }
                    >
                        Send to Kastaem
                    </Button>
                </>
            )}
        </Panel>
    )
}

// ---------------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------------

function Today({ status, go }: { status: TransportStatus; go: (v: View) => void }) {
    const open = useQuery({ queryKey: ['transport', 'shifts', 'open'], queryFn: () => transportApi.shifts('open'), refetchInterval: 20_000 })
    const today = isoDay(new Date())
    const pay = useQuery({ queryKey: ['transport', 'payments', today, today], queryFn: () => transportApi.payments({ from: today, to: today }), refetchInterval: 20_000 })
    const [opened, setOpened] = useState<string | null>(null)
    const paid = (pay.data?.payments ?? []).filter((p) => p.status === 'paid')
    return (
        <div className="space-y-6">
            <StatGrid
                items={[
                    { label: 'Paid in the app today', value: kes(pay.data?.totals.paidKes ?? 0), hint: `${paid.length} payment${paid.length === 1 ? '' : 's'}`, tone: 'primary' },
                    { label: 'Vehicles working', value: open.data?.length ?? 0, hint: `of ${status.counts.vehicles}`, onClick: () => go('shifts') },
                    { label: 'Shifts to confirm', value: status.counts.toConfirm, hint: 'Cash handed in to count', tone: status.counts.toConfirm ? 'warning' : 'default', onClick: () => go('shifts') },
                    { label: 'Crew', value: status.counts.crew, onClick: () => go('crew') },
                ]}
                loading={open.isLoading || pay.isLoading}
            />
            <Panel title="Working now">
                {open.isLoading && <LoadingRows />}
                {open.data?.length === 0 && <EmptyState icon={TruckIcon} title="No vehicle is working" text="Crew start their shift in the Spreang app, or dispatch one from Shifts." />}
                <ul className="divide-y divide-line">
                    {open.data?.map((s) => (
                        <li key={s.id}>
                            <button className="flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left" onClick={() => setOpened(s.id)}>
                                <span>
                                    <span className="font-semibold text-ink">{s.plateShown}</span>
                                    {s.nickname && <span className="ml-1 text-ink-muted">“{s.nickname}”</span>}
                                    <span className="ml-2 text-sm text-ink-muted">
                                        {s.routeName ?? 'No route'} · since {time(s.startedAt)} · {[s.driver, s.conductor].filter(Boolean).join(', ')}
                                    </span>
                                </span>
                                <span className="tabular-nums text-sm font-medium text-ink">
                                    {kes(s.appKes)} · {s.appPassengers} passenger{s.appPassengers === 1 ? '' : 's'}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            </Panel>
            <Panel title="Latest payments">
                <PaymentList rows={paid.slice(0, 15)} />
            </Panel>
            {opened && <ShiftDialog id={opened} status={status} onClose={() => setOpened(null)} />}
        </div>
    )
}

function PaymentList({ rows }: { rows: { id: string; paidAt: string | null; plateShown: string; amountKes: string; code: string; fromStage: string | null; toStage: string | null; passengers: number; method: string }[] }) {
    if (!rows.length) return <p className="text-sm text-ink-muted">None yet.</p>
    return (
        <ul className="divide-y divide-line text-sm">
            {rows.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                        <span className="font-mono font-semibold tracking-wider text-ink">{p.code}</span>
                        <span className="ml-2 text-ink-muted">
                            {time(p.paidAt)} · {p.plateShown}
                            {p.fromStage && ` · ${p.fromStage} → ${p.toStage}`}
                            {p.passengers > 1 && ` · ${p.passengers} passengers`} · {p.method === 'mpesa' ? 'M-Pesa' : p.method}
                        </span>
                    </span>
                    <span className="font-medium tabular-nums text-ink">{kes(p.amountKes)}</span>
                </li>
            ))}
        </ul>
    )
}

// ---------------------------------------------------------------------------------
// Fleet and codes
// ---------------------------------------------------------------------------------

const VEHICLE_COLOR = { active: 'green', off_road: 'amber', retired: 'zinc' } as const
const VEHICLE_STATUS = { active: 'Working', off_road: 'Off the road', retired: 'Retired' }

function Fleet({ status }: { status: TransportStatus }) {
    const qc = useQueryClient()
    const vehicles = useQuery({ queryKey: ['transport', 'vehicles'], queryFn: transportApi.vehicles, ...FRESH })
    const routes = useQuery({ queryKey: ['transport', 'routes'], queryFn: transportApi.routes })
    const [editing, setEditing] = useState<Vehicle | 'new' | null>(null)
    const [qr, setQr] = useState<Vehicle | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [showRetired, setShowRetired] = useState(false)
    const act = useMutation({
        mutationFn: (fn: () => Promise<unknown>) => fn(),
        onMutate: () => setError(null),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['transport'] }),
        onError: (e) => setError(msg(e)),
    })
    const list = (vehicles.data ?? []).filter((v) => showRetired || v.status !== 'retired')
    const canManage = status.permissions.manage
    return (
        <Panel
            title="Fleet"
            actions={
                canManage && (
                    <Button color="dark/zinc" onClick={() => setEditing('new')}>
                        <PlusIcon data-slot="icon" />
                        Add a vehicle
                    </Button>
                )
            }
        >
            <p className="mb-4 text-sm text-ink-muted">
                Each vehicle has its own code. Print it and stick it inside where passengers can scan it; it stays the same, so print as many copies as you need. If a
                sticker is damaged or copied, replace the code: the old one stops working at once.
            </p>
            {error && <Notice tone="error" className="mb-4">{error}</Notice>}
            {vehicles.isLoading && <LoadingRows />}
            {vehicles.data?.length === 0 && <EmptyState icon={TruckIcon} title="No vehicles yet" text="Add each vehicle with its number plate." />}
            {list.length > 0 && (
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="text-ink-muted">
                            <tr>
                                <th className="py-2 pr-4 font-medium">Vehicle</th>
                                <th className="py-2 pr-4 font-medium">Route</th>
                                <th className="py-2 pr-4 font-medium">Papers</th>
                                <th className="py-2 pr-4 font-medium">Today</th>
                                <th className="py-2 pr-4 font-medium">Status</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                            {list.map((v) => (
                                <tr key={v.id}>
                                    <td className="py-3 pr-4">
                                        <p className="font-semibold text-ink">
                                            {v.plateShown}
                                            {v.fleetNumber && <span className="ml-2 font-normal text-ink-muted">#{v.fleetNumber}</span>}
                                        </p>
                                        <p className="text-ink-muted">
                                            {VEHICLE_KIND_LABEL[v.kind].split(' (')[0]} · {v.seats} seats{v.nickname ? ` · “${v.nickname}”` : ''}
                                            {v.ownerName ? ` · owner ${v.ownerName}` : ''}
                                            {v.ownerAccount ? ' · owner follows in the app' : ''}
                                        </p>
                                    </td>
                                    <td className="py-3 pr-4 text-ink-muted">{v.defaultRouteName ?? '—'}</td>
                                    <td className="py-3 pr-4">
                                        {v.papersDue ? (
                                            <Badge color="amber">Due soon</Badge>
                                        ) : (
                                            <span className="text-ink-muted">{v.inspectionExpiresOn ? `Inspection ${dateOnly(v.inspectionExpiresOn)}` : '—'}</span>
                                        )}
                                    </td>
                                    <td className="py-3 pr-4 tabular-nums">{kes(v.todayKes)}</td>
                                    <td className="py-3 pr-4">
                                        <Badge color={VEHICLE_COLOR[v.status]}>{v.openShiftId ? 'On a shift' : VEHICLE_STATUS[v.status]}</Badge>
                                    </td>
                                    <td className="py-3 text-right whitespace-nowrap">
                                        {v.status !== 'retired' && (
                                            <>
                                                <Button plain onClick={() => setQr(v)}>
                                                    <QrCodeIcon data-slot="icon" />
                                                    Code
                                                </Button>
                                                {canManage && (
                                                    <>
                                                        <Button plain onClick={() => setEditing(v)}>
                                                            Edit
                                                        </Button>
                                                        <Button
                                                            plain
                                                            disabled={act.isPending}
                                                            onClick={() => act.mutate(() => transportApi.vehicleStatus(v.id, v.status === 'active' ? 'off_road' : 'active'))}
                                                        >
                                                            {v.status === 'active' ? 'Off the road' : 'Back to work'}
                                                        </Button>
                                                        <Button
                                                            plain
                                                            disabled={act.isPending}
                                                            onClick={() =>
                                                                confirm(`Retire ${v.plateShown}? Its code stops working, and it leaves your fleet.`) &&
                                                                act.mutate(() => transportApi.vehicleStatus(v.id, 'retired'))
                                                            }
                                                        >
                                                            Retire
                                                        </Button>
                                                    </>
                                                )}
                                            </>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {(vehicles.data ?? []).some((v) => v.status === 'retired') && (
                <Button plain className="mt-3" onClick={() => setShowRetired(!showRetired)}>
                    {showRetired ? 'Hide retired vehicles' : 'Show retired vehicles'}
                </Button>
            )}
            {editing && <VehicleDialog vehicle={editing === 'new' ? null : editing} routes={routes.data ?? []} onClose={() => setEditing(null)} />}
            {qr && <QrDialog vehicle={qr} canReplace={canManage} onClose={() => setQr(null)} />}
            {(vehicles.data ?? []).some((v) => v.status !== 'retired') && (
                <div className="mt-6">
                    <GpsTrackers
                        api={psvTrackers}
                        queryKey={['transport']}
                        canManage={canManage}
                        vehicles={(vehicles.data ?? []).filter((v) => v.status !== 'retired').map((v) => ({ id: v.id, name: v.plateShown + (v.nickname ? ` “${v.nickname}”` : '') }))}
                    />
                </div>
            )}
        </Panel>
    )
}

function VehicleDialog({ vehicle, routes, onClose }: { vehicle: Vehicle | null; routes: { id: string; name: string; code: string | null }[]; onClose: () => void }) {
    const qc = useQueryClient()
    const [v, setV] = useState<VehicleInput>({
        plate: vehicle?.plateShown ?? '',
        fleetNumber: vehicle?.fleetNumber ?? '',
        nickname: vehicle?.nickname ?? '',
        kind: vehicle?.kind ?? 'matatu',
        seats: vehicle?.seats ?? 14,
        ownerName: vehicle?.ownerName ?? '',
        ownerPhone: vehicle?.ownerPhone ?? '',
        defaultRouteId: vehicle?.defaultRouteId ?? '',
        inspectionExpiresOn: vehicle?.inspectionExpiresOn ?? '',
        insuranceExpiresOn: vehicle?.insuranceExpiresOn ?? '',
    })
    // undefined: unchanged; '': unlink
    const [ownerAccount, setOwnerAccount] = useState<string | undefined>(undefined)
    const [error, setError] = useState<string | null>(null)
    const save = useMutation({
        mutationFn: () => {
            const body = { ...v, ownerAccount, defaultRouteId: v.defaultRouteId || null, inspectionExpiresOn: v.inspectionExpiresOn || null, insuranceExpiresOn: v.insuranceExpiresOn || null }
            return vehicle ? transportApi.editVehicle(vehicle.id, body) : transportApi.addVehicle(body)
        },
        onMutate: () => setError(null),
        onSuccess: (r) => {
            qc.invalidateQueries({ queryKey: ['transport'] })
            if (r && 'codeReplaced' in r && r.codeReplaced) alert('The plate changed, so the old code no longer works. Print the new code from Code.')
            onClose()
        },
        onError: (e) => setError(msg(e)),
    })
    const set = (k: keyof VehicleInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value })
    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>{vehicle ? `Edit ${vehicle.plateShown}` : 'Add a vehicle'}</DialogTitle>
            <DialogBody>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label className={label}>Number plate</label>
                        <Input value={v.plate} onChange={set('plate')} placeholder="KDA 123A" />
                    </div>
                    <div>
                        <label className={label}>Fleet number (optional)</label>
                        <Input value={v.fleetNumber ?? ''} onChange={set('fleetNumber')} />
                    </div>
                    <div>
                        <label className={label}>Kind</label>
                        <Select
                            value={v.kind}
                            onChange={(e) => {
                                const kind = e.target.value as VehicleKind
                                setV({ ...v, kind, seats: kind === 'matatu' ? 14 : kind === 'minibus' ? 33 : kind === 'bus' ? 51 : v.seats })
                            }}
                        >
                            {Object.entries(VEHICLE_KIND_LABEL).map(([k, l]) => (
                                <option key={k} value={k}>
                                    {l}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <label className={label}>Seats</label>
                        <Input type="number" min={1} max={90} value={v.seats} onChange={(e) => setV({ ...v, seats: Number(e.target.value) })} />
                    </div>
                    <div>
                        <label className={label}>Name painted on it (optional)</label>
                        <Input value={v.nickname ?? ''} onChange={set('nickname')} />
                    </div>
                    <div>
                        <label className={label}>Usual route</label>
                        <Select value={v.defaultRouteId ?? ''} onChange={set('defaultRouteId')}>
                            <option value="">None</option>
                            {routes.map((r) => (
                                <option key={r.id} value={r.id}>
                                    {r.code ? `${r.code} · ` : ''}
                                    {r.name}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <label className={label}>Owner (sacco member, optional)</label>
                        <Input value={v.ownerName ?? ''} onChange={set('ownerName')} />
                    </div>
                    <div>
                        <label className={label}>Owner&apos;s phone (optional)</label>
                        <Input value={v.ownerPhone ?? ''} onChange={set('ownerPhone')} />
                    </div>
                    <div className="sm:col-span-2">
                        <label className={label}>Owner&apos;s Kastaem account (optional)</label>
                        <Input
                            value={ownerAccount ?? ''}
                            onChange={(e) => setOwnerAccount(e.target.value)}
                            placeholder={vehicle?.ownerAccount ?? 'Phone number or @username'}
                        />
                        <p className="mt-1 text-xs text-ink-faint">
                            {vehicle?.ownerAccount ? `Linked to ${vehicle.ownerAccount}. Type another to change it. ` : ''}
                            The owner follows this vehicle&apos;s takings, shifts, cash and expenses in the Work tab of the Spreang app. They can&apos;t change anything.
                        </p>
                        {vehicle?.ownerAccount && (
                            <Button plain className="mt-1" onClick={() => setOwnerAccount('')}>
                                Unlink the owner
                            </Button>
                        )}
                    </div>
                    <div>
                        <label className={label}>Inspection expires</label>
                        <Input type="date" value={v.inspectionExpiresOn ?? ''} onChange={set('inspectionExpiresOn')} />
                    </div>
                    <div>
                        <label className={label}>Insurance expires</label>
                        <Input type="date" value={v.insuranceExpiresOn ?? ''} onChange={set('insuranceExpiresOn')} />
                    </div>
                </div>
                {error && <Notice tone="error" className="mt-4">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={save.isPending || !v.plate.trim()} onClick={() => save.mutate()}>
                    Save
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function QrDialog({ vehicle, canReplace, onClose }: { vehicle: Vehicle; canReplace: boolean; onClose: () => void }) {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: ['transport', 'qr', vehicle.id], queryFn: () => transportApi.qr(vehicle.id), staleTime: 0 })
    const [replaced, setReplaced] = useState(false)
    const replace = useMutation({
        mutationFn: () => transportApi.replaceQr(vehicle.id),
        onSuccess: (next) => {
            qc.setQueryData(['transport', 'qr', vehicle.id], next)
            setReplaced(true)
        },
    })
    const qr = q.data
    // An image, not inline markup: the SVG is shown, never run
    const src = qr ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}` : ''
    return (
        <Dialog open onClose={onClose} size="lg">
            <DialogTitle>Code for {vehicle.plateShown}</DialogTitle>
            <DialogBody className="space-y-4 text-center">
                {q.isLoading && <LoadingRows rows={2} />}
                {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
                {replace.error && <Notice tone="error">{msg(replace.error)}</Notice>}
                {qr && (
                    <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt={`Fare code for ${qr.plateShown}`} className="mx-auto size-56 rounded-lg ring-1 ring-line" />
                        <p className="text-sm text-ink-muted">
                            Passengers scan it with the Spreang app and see <strong className="text-ink">{qr.plateShown}</strong> and {qr.operatorName} before they pay.
                        </p>
                        {!qr.worksNow && <Notice tone="attention">It starts working once Kastaem switches on public transport for you.</Notice>}
                        {replaced && <Notice tone="success">New code ready. Print it and take down the old sticker: it no longer works.</Notice>}
                    </>
                )}
            </DialogBody>
            <DialogActions>
                {canReplace && (
                    <Button
                        plain
                        disabled={replace.isPending}
                        onClick={() => confirm(`Replace the code for ${vehicle.plateShown}? The sticker in the vehicle stops working straight away.`) && replace.mutate()}
                    >
                        <ArrowPathIcon data-slot="icon" />
                        Replace the code
                    </Button>
                )}
                <Button outline disabled={!qr} onClick={() => qr && printSticker(qr, src)}>
                    <PrinterIcon data-slot="icon" />
                    Print sticker
                </Button>
                <Button color="dark/zinc" onClick={onClose}>
                    Done
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function printSticker(qr: VehicleQr, src: string) {
    const w = window.open('', '_blank', 'width=600,height=800')
    if (!w) return
    const doc = w.document
    doc.title = `${qr.plateShown}: pay your fare`
    const wrap = doc.createElement('div')
    wrap.style.cssText = 'font-family:system-ui,sans-serif;text-align:center;padding:40px;border:3px solid #111;border-radius:24px;max-width:420px;margin:24px auto'
    const h = doc.createElement('h1')
    h.textContent = 'Pay your fare here'
    h.style.cssText = 'margin:0 0 4px;font-size:28px'
    const sub = doc.createElement('p')
    sub.textContent = 'Scan with the Spreang app: M-Pesa or card'
    sub.style.cssText = 'margin:0;color:#444'
    const img = doc.createElement('img')
    img.src = src
    img.style.cssText = 'width:300px;height:300px;margin:20px auto;display:block'
    const plate = doc.createElement('p')
    plate.textContent = qr.plateShown
    plate.style.cssText = 'font-size:34px;font-weight:700;letter-spacing:2px;margin:0'
    const op = doc.createElement('p')
    op.textContent = [qr.operatorName, qr.fleetNumber ? `#${qr.fleetNumber}` : null].filter(Boolean).join(' · ')
    op.style.cssText = 'margin:6px 0 0;color:#444'
    const check = doc.createElement('p')
    check.textContent = 'Check the app shows this plate before you pay.'
    check.style.cssText = 'margin:14px 0 0;font-size:13px;color:#666'
    wrap.append(h, sub, img, plate, op, check)
    doc.body.append(wrap)
    img.onload = () => w.print()
}

// ---------------------------------------------------------------------------------
// Routes, stages and fares
// ---------------------------------------------------------------------------------

function Routes({ status }: { status: TransportStatus }) {
    const routes = useQuery({ queryKey: ['transport', 'routes'], queryFn: transportApi.routes, ...FRESH })
    const [open, setOpen] = useState<string | 'new' | null>(null)
    const canManage = status.permissions.manage
    return (
        <Panel
            title="Routes and fares"
            actions={
                canManage && (
                    <Button color="dark/zinc" onClick={() => setOpen('new')}>
                        <PlusIcon data-slot="icon" />
                        Add a route
                    </Button>
                )
            }
        >
            <p className="mb-4 text-sm text-ink-muted">
                A route is its stages in order. Set the fare between stages (either direction), and a peak fare for busy hours if you charge more then. Passengers pick
                where they got on and where they&apos;re going, and pay that fare.
            </p>
            {routes.isLoading && <LoadingRows />}
            {routes.data?.length === 0 && <EmptyState title="No routes yet" text="Add a route with its stages, e.g. Town – Rongai: Ambassadeur, Nyayo Stadium, Galleria, Rongai." />}
            <ul className="divide-y divide-line">
                {routes.data?.map((r) => (
                    <li key={r.id}>
                        <button className="flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left" onClick={() => setOpen(r.id)}>
                            <span>
                                {r.code && <span className="mr-2 rounded bg-navy-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-ink">{r.code}</span>}
                                <span className="font-medium text-ink">{r.name}</span>
                                <span className="ml-2 text-sm text-ink-muted">
                                    {r.stages} stages · {r.fares} of {r.pairs} fares set
                                </span>
                            </span>
                            <span className="flex gap-2">
                                {r.adjusting && <Badge color="amber">{r.adjustKes > 0 ? `+${r.adjustKes}` : r.adjustKes} now</Badge>}
                                {r.fares < r.pairs && <Badge color="sky">Fares missing</Badge>}
                                {!r.active && <Badge color="zinc">Not in use</Badge>}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
            {open && <RouteDialog id={open === 'new' ? null : open} canManage={canManage} enabled={status.enabled} onClose={() => setOpen(null)} />}
        </Panel>
    )
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function RouteDialog({ id, canManage, enabled, onClose }: { id: string | null; canManage: boolean; enabled: boolean; onClose: () => void }) {
    const qc = useQueryClient()
    const route = useQuery({ queryKey: ['transport', 'route', id], queryFn: () => transportApi.route(id!), enabled: !!id, staleTime: 0 })
    const [tab, setTab] = useState<'fares' | 'stages' | 'now'>(id ? 'fares' : 'stages')
    const r = route.data
    return (
        <Dialog open onClose={onClose} size="5xl">
            <DialogTitle>{id ? (r ? `${r.code ? r.code + ' · ' : ''}${r.name}` : 'Route') : 'Add a route'}</DialogTitle>
            <DialogBody className="space-y-4">
                {id && (
                    <Tabs<'fares' | 'stages' | 'now'>
                        tabs={[{ id: 'fares', label: 'Fares' }, { id: 'stages', label: 'Stages and peak hours' }, ...(enabled ? [{ id: 'now' as const, label: 'Change fares for now' }] : [])]}
                        value={tab}
                        onChange={setTab}
                    />
                )}
                {route.isLoading && <LoadingRows />}
                {route.error && <Notice tone="error">{msg(route.error)}</Notice>}
                {(!id || r) && tab === 'stages' && (
                    <RouteForm
                        route={r ?? null}
                        canManage={canManage}
                        onSaved={(next) => {
                            qc.invalidateQueries({ queryKey: ['transport', 'routes'] })
                            qc.setQueryData(['transport', 'route', next.id], next)
                            if (!id) onClose()
                            else setTab('fares')
                        }}
                    />
                )}
                {r && tab === 'fares' && <FareTable route={r} canManage={canManage} />}
                {r && tab === 'now' && <AdjustNow route={r} canManage={canManage} />}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Close
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function RouteForm({ route, canManage, onSaved }: { route: Route | null; canManage: boolean; onSaved: (r: Route) => void }) {
    const [code, setCode] = useState(route?.code ?? '')
    const [name, setName] = useState(route?.name ?? '')
    const [active, setActive] = useState(route?.active ?? true)
    // minutes: how long after leaving the first stage the vehicle reaches this one, for booked
    // trips' times (blank: not timed)
    const [stages, setStages] = useState<{ id?: string; name: string; minutes?: string }[]>(
        route?.stages.map((s) => ({ id: s.id, name: s.name, minutes: s.minutesFromStart == null ? '' : String(s.minutesFromStart) })) ?? [{ name: '' }, { name: '' }],
    )
    const [peaks, setPeaks] = useState<PeakWindow[]>(route?.peakWindows ?? [])
    const [defaultFare, setDefaultFare] = useState('')
    const [error, setError] = useState<string | null>(null)
    const save = useMutation({
        mutationFn: () => {
            const body: RouteInput = {
                code: code || null,
                name,
                active,
                peakWindows: peaks,
                stages: stages
                    .filter((s) => s.name.trim())
                    .map((s, i) => ({ id: s.id, name: s.name.trim(), minutesFromStart: i === 0 ? 0 : s.minutes?.trim() ? Number(s.minutes) : null })),
                defaultFareKes: defaultFare ? Number(defaultFare) : null,
            }
            return route ? transportApi.editRoute(route.id, body) : transportApi.addRoute(body)
        },
        onMutate: () => setError(null),
        onSuccess: onSaved,
        onError: (e) => setError(msg(e)),
    })
    const move = (i: number, d: -1 | 1) => {
        const next = [...stages]
        const j = i + d
        if (j < 0 || j >= next.length) return
        ;[next[i], next[j]] = [next[j], next[i]]
        setStages(next)
    }
    const removed = route ? route.stages.filter((s) => !stages.some((x) => x.id === s.id)).length : 0
    return (
        <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
                <div>
                    <label className={label}>Number (optional)</label>
                    <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="125" disabled={!canManage} />
                </div>
                <div>
                    <label className={label}>Name</label>
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Town – Rongai" disabled={!canManage} />
                </div>
            </div>
            <div>
                <p className={label}>Stages, in order from one end</p>
                <p className="mb-2 text-xs text-ink-faint">For booked trips, give each stop's time from the start in minutes (e.g. Voi 330 = 5h 30m): passengers see when they board and arrive.</p>
                <ol className="space-y-2">
                    {stages.map((s, i) => (
                        <li key={s.id ?? `new-${i}`} className="flex items-center gap-2">
                            <span className="w-6 text-right text-sm tabular-nums text-ink-faint">{i + 1}</span>
                            <Input
                                value={s.name}
                                disabled={!canManage}
                                onChange={(e) => setStages(stages.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))}
                                placeholder={i === 0 ? 'Where it starts' : i === stages.length - 1 ? 'Where it ends' : 'Stage'}
                            />
                            {i > 0 && (
                                <span className="flex shrink-0 items-center gap-1">
                                    <Input
                                        className="w-24"
                                        type="number"
                                        min={0}
                                        max={4320}
                                        aria-label="Minutes from the start"
                                        title="Minutes after leaving the first stage, for booked trips"
                                        value={s.minutes ?? ''}
                                        disabled={!canManage}
                                        onChange={(e) => setStages(stages.map((x, k) => (k === i ? { ...x, minutes: e.target.value } : x)))}
                                        placeholder="min"
                                    />
                                    <span className="w-14 text-xs text-ink-faint">
                                        {s.minutes?.trim() ? `${Math.floor(Number(s.minutes) / 60)}h ${Number(s.minutes) % 60}m` : ''}
                                    </span>
                                </span>
                            )}
                            {canManage && (
                                <>
                                    <Button plain aria-label="Up" onClick={() => move(i, -1)} disabled={i === 0}>
                                        ↑
                                    </Button>
                                    <Button plain aria-label="Down" onClick={() => move(i, 1)} disabled={i === stages.length - 1}>
                                        ↓
                                    </Button>
                                    <Button plain aria-label="Remove" onClick={() => setStages(stages.filter((_, k) => k !== i))} disabled={stages.length <= 2}>
                                        ✕
                                    </Button>
                                </>
                            )}
                        </li>
                    ))}
                </ol>
                {canManage && (
                    <Button plain className="mt-2" onClick={() => setStages([...stages, { name: '' }])}>
                        <PlusIcon data-slot="icon" />
                        Add a stage
                    </Button>
                )}
                {removed > 0 && <Notice tone="attention" className="mt-2">{removed} stage{removed === 1 ? '' : 's'} will be removed, with their fares.</Notice>}
            </div>
            <div>
                <p className={label}>Peak hours (Kenyan time)</p>
                <p className="mb-2 text-sm text-ink-muted">When the peak fare applies. Leave empty if you charge the same all day.</p>
                {peaks.map((p, i) => (
                    <div key={i} className="mb-2 flex flex-wrap items-center gap-2">
                        {DAYS.map((d, k) => (
                            <label key={d} className="flex items-center gap-1 text-sm text-ink">
                                <input
                                    type="checkbox"
                                    disabled={!canManage}
                                    checked={p.days.includes(k + 1)}
                                    onChange={(e) =>
                                        setPeaks(peaks.map((x, j) => (j === i ? { ...x, days: e.target.checked ? [...x.days, k + 1].sort() : x.days.filter((y) => y !== k + 1) } : x)))
                                    }
                                />
                                {d}
                            </label>
                        ))}
                        <Input type="time" className="w-32" value={p.from} disabled={!canManage} onChange={(e) => setPeaks(peaks.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
                        <span className="text-ink-muted">to</span>
                        <Input type="time" className="w-32" value={p.to} disabled={!canManage} onChange={(e) => setPeaks(peaks.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
                        {canManage && (
                            <Button plain onClick={() => setPeaks(peaks.filter((_, j) => j !== i))}>
                                Remove
                            </Button>
                        )}
                    </div>
                ))}
                {canManage && (
                    <div className="flex gap-2">
                        <Button plain onClick={() => setPeaks([...peaks, { days: [1, 2, 3, 4, 5], from: '06:00', to: '09:00' }])}>
                            Add morning peak
                        </Button>
                        <Button plain onClick={() => setPeaks([...peaks, { days: [1, 2, 3, 4, 5], from: '16:30', to: '20:00' }])}>
                            Add evening peak
                        </Button>
                    </div>
                )}
            </div>
            {!route && (
                <div className="max-w-xs">
                    <label className={label}>Start every fare at (optional, KES)</label>
                    <Input type="number" min={1} value={defaultFare} onChange={(e) => setDefaultFare(e.target.value)} placeholder="e.g. 50" />
                    <p className="mt-1 text-xs text-ink-faint">Then change the ones that differ.</p>
                </div>
            )}
            {route && (
                <label className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={active} disabled={!canManage} onChange={(e) => setActive(e.target.checked)} />
                    In use (passengers can pick it)
                </label>
            )}
            {error && <Notice tone="error">{error}</Notice>}
            {canManage && (
                <Button color="dark/zinc" disabled={save.isPending || !name.trim()} onClick={() => save.mutate()}>
                    {route ? 'Save route' : 'Add route'}
                </Button>
            )}
        </div>
    )
}

function FareTable({ route, canManage }: { route: Route; canManage: boolean }) {
    const qc = useQueryClient()
    const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
    const initial = useMemo(() => {
        const m: Record<string, { fare: string; peak: string }> = {}
        for (const f of route.fares) m[key(f.fromStageId, f.toStageId)] = { fare: String(Number(f.fareKes)), peak: f.peakFareKes ? String(Number(f.peakFareKes)) : '' }
        return m
    }, [route])
    const [cells, setCells] = useState(initial)
    const [error, setError] = useState<string | null>(null)
    const [saved, setSaved] = useState(false)
    const hasPeak = route.peakWindows.length > 0
    const st = route.stages
    const save = useMutation({
        mutationFn: () =>
            transportApi.saveFares(
                route.id,
                Object.entries(cells)
                    .filter(([, c]) => c.fare.trim())
                    .map(([k, c]) => {
                        const [a, b] = k.split('|')
                        return { fromStageId: a, toStageId: b, fareKes: Number(c.fare), peakFareKes: c.peak.trim() ? Number(c.peak) : null }
                    }),
            ),
        onMutate: () => {
            setError(null)
            setSaved(false)
        },
        onSuccess: (next) => {
            qc.setQueryData(['transport', 'route', route.id], next)
            qc.invalidateQueries({ queryKey: ['transport', 'routes'] })
            setSaved(true)
        },
        onError: (e) => setError(msg(e)),
    })
    // Fill: each fare from the one before it along the route plus a step
    const fillBlanks = () => {
        const next = { ...cells }
        for (let i = 0; i < st.length; i++)
            for (let j = i + 1; j < st.length; j++) {
                const k = key(st[i].id, st[j].id)
                if (!next[k]?.fare) {
                    const prev = j - 1 > i ? next[key(st[i].id, st[j - 1].id)]?.fare : ''
                    next[k] = { fare: prev ? String(Number(prev) + 10) : '', peak: next[k]?.peak ?? '' }
                }
            }
        setCells(next)
    }
    if (st.length < 2) return <Notice>Add at least two stages first.</Notice>
    return (
        <div className="space-y-4">
            <p className="text-sm text-ink-muted">
                The fare from a stage (row) to a later stage (column); the same the other way.{' '}
                {hasPeak ? 'The second box is the peak fare; leave it empty to charge the same.' : 'Add peak hours under Stages to set peak fares.'}
            </p>
            <div className="max-h-[55vh] overflow-auto rounded-lg ring-1 ring-line">
                <table className="text-sm">
                    <thead className="sticky top-0 bg-surface">
                        <tr>
                            <th className="sticky left-0 bg-surface px-3 py-2 text-left font-medium text-ink-muted">From \ to</th>
                            {st.slice(1).map((s) => (
                                <th key={s.id} className="min-w-28 px-2 py-2 text-left font-medium text-ink">
                                    {s.name}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {st.slice(0, -1).map((a, i) => (
                            <tr key={a.id} className="border-t border-line">
                                <th className="sticky left-0 bg-surface px-3 py-2 text-left font-medium text-ink">{a.name}</th>
                                {st.slice(1).map((b, j0) => {
                                    const j = j0 + 1
                                    if (j <= i) return <td key={b.id} className="bg-line-soft/40" />
                                    const k = key(a.id, b.id)
                                    const c = cells[k] ?? { fare: '', peak: '' }
                                    return (
                                        <td key={b.id} className="px-2 py-1.5 align-top">
                                            <input
                                                aria-label={`${a.name} to ${b.name}`}
                                                className="w-20 rounded-md border border-line bg-transparent px-2 py-1 tabular-nums"
                                                inputMode="numeric"
                                                value={c.fare}
                                                disabled={!canManage}
                                                onChange={(e) => setCells({ ...cells, [k]: { ...c, fare: e.target.value.replace(/\D/g, '') } })}
                                            />
                                            {hasPeak && (
                                                <input
                                                    aria-label={`${a.name} to ${b.name}, peak`}
                                                    placeholder="peak"
                                                    className="mt-1 block w-20 rounded-md border border-dashed border-line bg-transparent px-2 py-1 text-xs tabular-nums"
                                                    inputMode="numeric"
                                                    value={c.peak}
                                                    disabled={!canManage}
                                                    onChange={(e) => setCells({ ...cells, [k]: { ...c, peak: e.target.value.replace(/\D/g, '') } })}
                                                />
                                            )}
                                        </td>
                                    )
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            {saved && <Notice tone="success">Fares saved. Passengers pay these from now.</Notice>}
            {canManage && (
                <div className="flex gap-2">
                    <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                        Save fares
                    </Button>
                    <Button plain onClick={fillBlanks}>
                        Fill empty boxes (+10 a stage)
                    </Button>
                </div>
            )}
        </div>
    )
}

function AdjustNow({ route, canManage }: { route: Route; canManage: boolean }) {
    const qc = useQueryClient()
    const [amount, setAmount] = useState(20)
    const [hours, setHours] = useState(3)
    const [reason, setReason] = useState('')
    const [error, setError] = useState<string | null>(null)
    const act = useMutation({
        mutationFn: (a: number) => transportApi.adjust(route.id, a, hours, reason || undefined),
        onMutate: () => setError(null),
        onSuccess: (next) => {
            qc.setQueryData(['transport', 'route', route.id], next)
            qc.invalidateQueries({ queryKey: ['transport', 'routes'] })
        },
        onError: (e) => setError(msg(e)),
    })
    return (
        <div className="space-y-4">
            {route.adjustKes !== 0 ? (
                <Notice tone="attention">
                    Every fare on this route is {route.adjustKes > 0 ? `KES ${route.adjustKes} higher` : `KES ${-route.adjustKes} lower`} until {when(route.adjustUntil)}
                    {route.adjustReason ? ` (${route.adjustReason})` : ''}. Passengers see why.
                </Notice>
            ) : (
                <p className="text-sm text-ink-muted">
                    Raise or lower every fare on this route for a few hours: rain, a holiday rush, a quiet afternoon. It goes back by itself. Passengers see the reason.
                    {route.peakNow && ' Peak fares apply right now.'}
                </p>
            )}
            {canManage && (
                <div className="flex flex-wrap items-end gap-3">
                    <div>
                        <label className={label}>Change (KES, minus to lower)</label>
                        <Input type="number" className="w-32" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
                    </div>
                    <div>
                        <label className={label}>For</label>
                        <Select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                            {[1, 2, 3, 4, 6, 8, 12, 24, 48, 72].map((h) => (
                                <option key={h} value={h}>
                                    {h} hour{h === 1 ? '' : 's'}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div className="min-w-60 flex-1">
                        <label className={label}>Why</label>
                        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Rain" />
                    </div>
                    <Button color="dark/zinc" disabled={act.isPending || !amount} onClick={() => act.mutate(amount)}>
                        Apply
                    </Button>
                    {route.adjustKes !== 0 && (
                        <Button outline disabled={act.isPending} onClick={() => act.mutate(0)}>
                            Back to normal now
                        </Button>
                    )}
                </div>
            )}
            {error && <Notice tone="error">{error}</Notice>}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Crew
// ---------------------------------------------------------------------------------

function Crew({ status }: { status: TransportStatus }) {
    const qc = useQueryClient()
    const crew = useQuery({ queryKey: ['transport', 'crew'], queryFn: transportApi.crew, ...FRESH })
    const [inviting, setInviting] = useState(false)
    const [editing, setEditing] = useState<CrewMember | null>(null)
    const [error, setError] = useState<string | null>(null)
    const act = useMutation({
        mutationFn: (fn: () => Promise<unknown>) => fn(),
        onMutate: () => setError(null),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['transport'] }),
        onError: (e) => setError(msg(e)),
    })
    const canManage = status.permissions.manage
    const STATUS = { invited: ['sky', 'Invited'], active: ['green', 'Active'], suspended: ['amber', 'Paused'] } as const
    return (
        <Panel
            title="Crew"
            actions={
                canManage && (
                    <Button color="dark/zinc" onClick={() => setInviting(true)}>
                        <PlusIcon data-slot="icon" />
                        Invite a driver or conductor
                    </Button>
                )
            }
        >
            <p className="mb-4 text-sm text-ink-muted">
                Drivers and conductors join with their own Spreang account. They accept your invitation in the app, then start their shift and see each fare as it&apos;s
                paid. {status.operator && !status.operator.crewCanStartShifts && 'Only the office starts shifts (Settings).'}
            </p>
            {error && <Notice tone="error" className="mb-4">{error}</Notice>}
            {crew.isLoading && <LoadingRows />}
            {crew.data?.length === 0 && <EmptyState title="No crew yet" text="Invite them by their phone number or Spreang username." />}
            <ul className="divide-y divide-line">
                {crew.data?.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <span>
                            <span className="font-medium text-ink">
                                {c.firstName} {c.lastName}
                            </span>
                            <span className="ml-2 text-sm capitalize text-ink-muted">{c.role}</span>
                            <span className="ml-2 text-sm text-ink-muted">
                                {c.badgeNo ? `PSV badge ${c.badgeNo}` : 'No badge recorded'}
                                {c.onPlate && ` · on ${c.onPlate} now`}
                            </span>
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                            {c.papersDue && <Badge color="amber">Papers due</Badge>}
                            <Badge color={STATUS[c.status][0]}>{STATUS[c.status][1]}</Badge>
                            {canManage && (
                                <>
                                    <Button plain onClick={() => setEditing(c)}>
                                        Edit
                                    </Button>
                                    {c.status !== 'invited' && (
                                        <Button plain disabled={act.isPending} onClick={() => act.mutate(() => transportApi.crewStatus(c.id, c.status === 'active' ? 'suspended' : 'active'))}>
                                            {c.status === 'active' ? 'Pause' : 'Resume'}
                                        </Button>
                                    )}
                                    <Button
                                        plain
                                        disabled={act.isPending}
                                        onClick={() =>
                                            confirm(c.status === 'invited' ? `Withdraw ${c.firstName}'s invitation?` : `Remove ${c.firstName} from your crew?`) &&
                                            act.mutate(() => transportApi.crewStatus(c.id, 'removed'))
                                        }
                                    >
                                        {c.status === 'invited' ? 'Withdraw' : 'Remove'}
                                    </Button>
                                </>
                            )}
                        </span>
                    </li>
                ))}
            </ul>
            {inviting && <CrewDialog member={null} onClose={() => setInviting(false)} />}
            {editing && <CrewDialog member={editing} onClose={() => setEditing(null)} />}
        </Panel>
    )
}

function CrewDialog({ member, onClose }: { member: CrewMember | null; onClose: () => void }) {
    const qc = useQueryClient()
    const [who, setWho] = useState('')
    const [f, setF] = useState({
        role: member?.role ?? ('conductor' as 'driver' | 'conductor'),
        badgeNo: member?.badgeNo ?? '',
        badgeExpiresOn: member?.badgeExpiresOn ?? '',
        licenceNo: member?.licenceNo ?? '',
        licenceExpiresOn: member?.licenceExpiresOn ?? '',
    })
    const [error, setError] = useState<string | null>(null)
    const save = useMutation({
        mutationFn: () => {
            const body = { ...f, badgeExpiresOn: f.badgeExpiresOn || null, licenceExpiresOn: f.licenceExpiresOn || null }
            return member ? transportApi.editCrew(member.id, body) : transportApi.invite({ ...body, phoneOrUsername: who })
        },
        onMutate: () => setError(null),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['transport'] })
            onClose()
        },
        onError: (e) => setError(msg(e)),
    })
    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>{member ? `${member.firstName} ${member.lastName}` : 'Invite a driver or conductor'}</DialogTitle>
            <DialogBody>
                <div className="grid gap-4 sm:grid-cols-2">
                    {!member && (
                        <div className="sm:col-span-2">
                            <label className={label}>Phone number or Spreang username</label>
                            <Input value={who} onChange={(e) => setWho(e.target.value)} placeholder="0712 345 678 or @username" />
                        </div>
                    )}
                    <div>
                        <label className={label}>Role</label>
                        <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as 'driver' | 'conductor' })}>
                            <option value="conductor">Conductor</option>
                            <option value="driver">Driver</option>
                        </Select>
                    </div>
                    <div />
                    <div>
                        <label className={label}>NTSA PSV badge number</label>
                        <Input value={f.badgeNo} onChange={(e) => setF({ ...f, badgeNo: e.target.value })} />
                    </div>
                    <div>
                        <label className={label}>Badge expires</label>
                        <Input type="date" value={f.badgeExpiresOn} onChange={(e) => setF({ ...f, badgeExpiresOn: e.target.value })} />
                    </div>
                    {f.role === 'driver' && (
                        <>
                            <div>
                                <label className={label}>Driving licence number</label>
                                <Input value={f.licenceNo} onChange={(e) => setF({ ...f, licenceNo: e.target.value })} />
                            </div>
                            <div>
                                <label className={label}>Licence expires</label>
                                <Input type="date" value={f.licenceExpiresOn} onChange={(e) => setF({ ...f, licenceExpiresOn: e.target.value })} />
                            </div>
                        </>
                    )}
                </div>
                {error && <Notice tone="error" className="mt-4">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={save.isPending || (!member && !who.trim())} onClick={() => save.mutate()}>
                    {member ? 'Save' : 'Send invitation'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Shifts and cash
// ---------------------------------------------------------------------------------

const SHIFT_COLOR = { open: 'green', closed: 'amber', confirmed: 'zinc' } as const
const SHIFT_LABEL = { open: 'Working', closed: 'Cash to confirm', confirmed: 'Confirmed' }

function Shifts({ status }: { status: TransportStatus }) {
    const [filter, setFilter] = useState<'open' | 'closed' | 'confirmed' | 'all'>(status.counts.toConfirm ? 'closed' : 'open')
    const shifts = useQuery({ queryKey: ['transport', 'shifts', filter], queryFn: () => transportApi.shifts(filter === 'all' ? undefined : filter), ...FRESH, refetchInterval: 30_000 })
    const [opened, setOpened] = useState<string | null>(null)
    const [dispatching, setDispatching] = useState(false)
    return (
        <Panel
            title="Shifts"
            actions={
                <Button color="dark/zinc" onClick={() => setDispatching(true)}>
                    <PlusIcon data-slot="icon" />
                    Start a shift
                </Button>
            }
        >
            <Tabs<typeof filter>
                tabs={[
                    { id: 'open', label: 'Working' },
                    { id: 'closed', label: 'Cash to confirm', count: status.counts.toConfirm || undefined },
                    { id: 'confirmed', label: 'Confirmed' },
                    { id: 'all', label: 'All' },
                ]}
                value={filter}
                onChange={setFilter}
            />
            <div className="mt-4">
                {shifts.isLoading && <LoadingRows />}
                {shifts.data?.length === 0 && <p className="text-sm text-ink-muted">None.</p>}
                {!!shifts.data?.length && <ShiftTable rows={shifts.data} onOpen={setOpened} />}
            </div>
            {opened && <ShiftDialog id={opened} status={status} onClose={() => setOpened(null)} />}
            {dispatching && <DispatchDialog onClose={() => setDispatching(false)} />}
        </Panel>
    )
}

function ShiftTable({ rows, onOpen }: { rows: ShiftRow[]; onOpen: (id: string) => void }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
                <thead className="text-ink-muted">
                    <tr>
                        <th className="py-2 pr-4 font-medium">Vehicle</th>
                        <th className="py-2 pr-4 font-medium">Crew</th>
                        <th className="py-2 pr-4 font-medium">Started</th>
                        <th className="py-2 pr-4 text-right font-medium">In the app</th>
                        <th className="py-2 pr-4 text-right font-medium">Cash − expenses</th>
                        <th className="py-2 pr-4 font-medium">Status</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-line">
                    {rows.map((s) => (
                        <tr key={s.id} className="cursor-pointer hover:bg-line-soft/40" onClick={() => onOpen(s.id)}>
                            <td className="py-2.5 pr-4">
                                <span className="font-semibold text-ink">{s.plateShown}</span>
                                <span className="ml-2 text-ink-muted">{s.routeName ?? ''}</span>
                            </td>
                            <td className="py-2.5 pr-4 text-ink-muted">{[s.driver, s.conductor].filter(Boolean).join(', ')}</td>
                            <td className="py-2.5 pr-4 text-ink-muted">{when(s.startedAt)}</td>
                            <td className="py-2.5 pr-4 text-right tabular-nums">{kes(s.appKes)}</td>
                            <td className="py-2.5 pr-4 text-right tabular-nums">{s.status === 'open' ? '—' : kes(s.cashDueKes)}</td>
                            <td className="py-2.5 pr-4">
                                <Badge color={SHIFT_COLOR[s.status]}>{SHIFT_LABEL[s.status]}</Badge>
                                {s.closedBy === 'system' && <span className="ml-2 text-xs text-ink-faint">closed by Kastaem</span>}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

function DispatchDialog({ onClose }: { onClose: () => void }) {
    const qc = useQueryClient()
    const vehicles = useQuery({ queryKey: ['transport', 'vehicles'], queryFn: transportApi.vehicles })
    const routes = useQuery({ queryKey: ['transport', 'routes'], queryFn: transportApi.routes })
    const crew = useQuery({ queryKey: ['transport', 'crew'], queryFn: transportApi.crew })
    const [f, setF] = useState({ vehicleId: '', routeId: '', driverId: '', conductorId: '' })
    const [error, setError] = useState<string | null>(null)
    const free = (vehicles.data ?? []).filter((v) => v.status === 'active' && !v.openShiftId)
    const people = (role: string) => (crew.data ?? []).filter((c) => c.status === 'active' && c.role === role && !c.openShiftId)
    const go = useMutation({
        mutationFn: () => transportApi.dispatch({ vehicleId: f.vehicleId, routeId: f.routeId || null, driverId: f.driverId || null, conductorId: f.conductorId || null }),
        onMutate: () => setError(null),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['transport'] })
            onClose()
        },
        onError: (e) => setError(msg(e)),
    })
    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>Start a shift</DialogTitle>
            <DialogBody className="space-y-4">
                <div>
                    <label className={label}>Vehicle</label>
                    <Select
                        value={f.vehicleId}
                        onChange={(e) => setF({ ...f, vehicleId: e.target.value, routeId: free.find((v) => v.id === e.target.value)?.defaultRouteId ?? f.routeId })}
                    >
                        <option value="">Pick one</option>
                        {free.map((v) => (
                            <option key={v.id} value={v.id}>
                                {v.plateShown}
                                {v.fleetNumber ? ` #${v.fleetNumber}` : ''}
                            </option>
                        ))}
                    </Select>
                </div>
                <div>
                    <label className={label}>Route</label>
                    <Select value={f.routeId} onChange={(e) => setF({ ...f, routeId: e.target.value })}>
                        <option value="">None</option>
                        {(routes.data ?? []).filter((r) => r.active).map((r) => (
                            <option key={r.id} value={r.id}>
                                {r.code ? `${r.code} · ` : ''}
                                {r.name}
                            </option>
                        ))}
                    </Select>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    {(['driver', 'conductor'] as const).map((role) => (
                        <div key={role}>
                            <label className={label}>{role === 'driver' ? 'Driver' : 'Conductor'}</label>
                            <Select value={role === 'driver' ? f.driverId : f.conductorId} onChange={(e) => setF({ ...f, [role === 'driver' ? 'driverId' : 'conductorId']: e.target.value })}>
                                <option value="">None</option>
                                {people(role).map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.firstName} {c.lastName}
                                    </option>
                                ))}
                            </Select>
                        </div>
                    ))}
                </div>
                {error && <Notice tone="error">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={go.isPending || !f.vehicleId || (!f.driverId && !f.conductorId)} onClick={() => go.mutate()}>
                    Start
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function ShiftDialog({ id, status, onClose }: { id: string; status: TransportStatus; onClose: () => void }) {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: ['transport', 'shift', id], queryFn: () => transportApi.shift(id), staleTime: 0, refetchInterval: (x) => (x.state.data?.status === 'open' ? 15_000 : false) })
    const s = q.data
    const [cash, setCash] = useState('')
    const [cashPassengers, setCashPassengers] = useState('')
    const [expenses, setExpenses] = useState<Expense[]>([])
    const [note, setNote] = useState('')
    const [received, setReceived] = useState('')
    const [error, setError] = useState<string | null>(null)
    const act = useMutation({
        mutationFn: (fn: () => Promise<unknown>) => fn(),
        onMutate: () => setError(null),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['transport'] })
        },
        onError: (e) => setError(msg(e)),
    })
    const due = s ? Number(s.close.cashKes) - Number(s.close.expensesKes) : 0
    return (
        <Dialog open onClose={onClose} size="3xl">
            <DialogTitle>{s ? `${s.plateShown}${s.route ? ` · ${s.route.name}` : ''}` : 'Shift'}</DialogTitle>
            <DialogBody className="space-y-5">
                {q.isLoading && <LoadingRows />}
                {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
                {s && (
                    <>
                        <p className="text-sm text-ink-muted">
                            {[s.driver && `Driver ${s.driver}`, s.conductor && `Conductor ${s.conductor}`].filter(Boolean).join(' · ')} · {when(s.startedAt)}
                            {s.endedAt && ` to ${time(s.endedAt)}`}
                        </p>
                        <StatGrid
                            items={[
                                { label: 'Paid in the app', value: kes(s.totals.paidKes), hint: `${s.totals.passengers} passengers`, tone: 'primary' },
                                ...(s.status !== 'open'
                                    ? [
                                          { label: 'Cash reported', value: kes(s.close.cashKes), hint: s.close.cashPassengers != null ? `${s.close.cashPassengers} passengers` : undefined },
                                          { label: 'Expenses', value: kes(s.close.expensesKes) },
                                      ]
                                    : []),
                            ]}
                        />
                        {s.status !== 'open' && s.close.expenses.length > 0 && (
                            <ul className="text-sm text-ink-muted">
                                {s.close.expenses.map((e, i) => (
                                    <li key={i}>
                                        <span className="capitalize">{e.kind}</span>: {kes(e.amountKes)}
                                        {e.note ? ` (${e.note})` : ''}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {s.close.note && <p className="text-sm text-ink-muted">Crew&apos;s note: {s.close.note}</p>}
                        {s.status === 'confirmed' && (
                            <Notice tone="success">
                                Confirmed {when(s.confirm.at)}: {kes(s.confirm.cashReceivedKes)} handed in{s.confirm.note ? ` (${s.confirm.note})` : ''}.
                            </Notice>
                        )}
                        <div>
                            <p className="mb-2 text-sm font-medium text-ink">Fares paid in the app</p>
                            <PaymentList rows={s.fares.filter((f) => f.status === 'paid').map((f) => ({ ...f, plateShown: s.plateShown }))} />
                        </div>

                        {s.status === 'open' && (status.permissions.dispatch || status.permissions.manage) && (
                            <div className="space-y-3 border-t border-line pt-4">
                                <p className="text-sm font-medium text-ink">Close the shift</p>
                                <p className="text-sm text-ink-muted">Usually the crew close it in the app. Close it here if they can&apos;t.</p>
                                <div className="flex flex-wrap gap-3">
                                    <div>
                                        <label className={label}>Cash taken (KES)</label>
                                        <Input type="number" min={0} className="w-36" value={cash} onChange={(e) => setCash(e.target.value)} />
                                    </div>
                                    <div>
                                        <label className={label}>Cash passengers</label>
                                        <Input type="number" min={0} className="w-36" value={cashPassengers} onChange={(e) => setCashPassengers(e.target.value)} />
                                    </div>
                                </div>
                                {expenses.map((e, i) => (
                                    <div key={i} className="flex flex-wrap items-center gap-2">
                                        <Select value={e.kind} onChange={(x) => setExpenses(expenses.map((y, j) => (j === i ? { ...y, kind: x.target.value as Expense['kind'] } : y)))}>
                                            {['fuel', 'stage', 'repairs', 'parking', 'other'].map((k) => (
                                                <option key={k} value={k}>
                                                    {k[0].toUpperCase() + k.slice(1)}
                                                </option>
                                            ))}
                                        </Select>
                                        <Input type="number" min={1} className="w-32" value={e.amountKes || ''} onChange={(x) => setExpenses(expenses.map((y, j) => (j === i ? { ...y, amountKes: Number(x.target.value) } : y)))} />
                                        <Input className="w-56" placeholder="Note" value={e.note ?? ''} onChange={(x) => setExpenses(expenses.map((y, j) => (j === i ? { ...y, note: x.target.value } : y)))} />
                                        <Button plain onClick={() => setExpenses(expenses.filter((_, j) => j !== i))}>
                                            Remove
                                        </Button>
                                    </div>
                                ))}
                                <Button plain onClick={() => setExpenses([...expenses, { kind: 'fuel', amountKes: 0 }])}>
                                    <PlusIcon data-slot="icon" />
                                    Add an expense
                                </Button>
                                <Input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                                <Button
                                    color="dark/zinc"
                                    disabled={act.isPending || cash === ''}
                                    onClick={() =>
                                        act.mutate(() =>
                                            transportApi.closeShift(s.id, {
                                                cashKes: Number(cash),
                                                cashPassengers: cashPassengers === '' ? null : Number(cashPassengers),
                                                expenses: expenses.filter((e) => e.amountKes > 0),
                                                note: note || null,
                                            }),
                                        )
                                    }
                                >
                                    Close the shift
                                </Button>
                            </div>
                        )}

                        {s.status === 'closed' && status.permissions.manage && (
                            <div className="space-y-3 border-t border-line pt-4">
                                <p className="text-sm font-medium text-ink">Confirm the cash handed in</p>
                                <p className="text-sm text-ink-muted">The crew should hand in {kes(due)} (cash less expenses).</p>
                                <div className="flex flex-wrap items-end gap-3">
                                    <div>
                                        <label className={label}>Counted (KES)</label>
                                        <Input type="number" min={0} className="w-36" value={received} onChange={(e) => setReceived(e.target.value)} placeholder={String(due)} />
                                    </div>
                                    <div className="min-w-60 flex-1">
                                        <label className={label}>Note {received !== '' && Number(received) < due ? '(needed: it’s short)' : '(optional)'}</label>
                                        <Input value={note} onChange={(e) => setNote(e.target.value)} />
                                    </div>
                                    <Button
                                        color="dark/zinc"
                                        disabled={act.isPending}
                                        onClick={() => act.mutate(() => transportApi.confirmShift(s.id, received === '' ? due : Number(received), note || undefined))}
                                    >
                                        Confirm
                                    </Button>
                                </div>
                            </div>
                        )}
                        {error && <Notice tone="error">{error}</Notice>}
                    </>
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

// ---------------------------------------------------------------------------------
// Payments and refunds
// ---------------------------------------------------------------------------------

function Payments({ status }: { status: TransportStatus }) {
    const qc = useQueryClient()
    const today = new Date()
    const [from, setFrom] = useState(isoDay(new Date(today.getTime() - 6 * 86_400_000)))
    const [to, setTo] = useState(isoDay(today))
    const [search, setSearch] = useState('')
    const [state, setState] = useState('')
    const q = useQuery({ queryKey: ['transport', 'payments', from, to, state, search], queryFn: () => transportApi.payments({ from, to, status: state, q: search.trim() }), ...FRESH })
    const [refunding, setRefunding] = useState<string | null>(null)
    const [reason, setReason] = useState('')
    const [result, setResult] = useState<{ tone: 'success' | 'error' | 'attention'; text: string } | null>(null)
    const refund = useMutation({
        mutationFn: () => transportApi.refund(refunding!, reason),
        onSuccess: (r) => {
            setResult(
                r.status === 'sent'
                    ? { tone: 'success', text: 'Refunded. The passenger has their money back.' }
                    : r.problem
                      ? { tone: 'attention', text: `Refund recorded, but it couldn't be sent yet: ${r.problem} Kastaem support will finish it.` }
                      : { tone: 'success', text: 'Refund on its way back to the passenger the way they paid.' },
            )
            setRefunding(null)
            setReason('')
            qc.invalidateQueries({ queryKey: ['transport'] })
        },
        onError: (e) => setResult({ tone: 'error', text: msg(e) }),
    })
    const d = q.data
    return (
        <div className="space-y-6">
            <StatGrid
                items={[
                    { label: 'Paid in the app', value: kes(d?.totals.paidKes ?? 0), tone: 'primary' },
                    { label: 'Kastaem fees', value: kes(d?.totals.kastaemFeesKes ?? 0) },
                    { label: 'Yours', value: kes(d?.totals.toReceiveKes ?? 0), hint: `Paid out ${status.releaseAfterHours} hours after each fare`, tone: 'success' },
                ]}
                loading={q.isLoading}
            />
            <Panel title="Payments">
                <div className="mb-4 flex flex-wrap items-end gap-3">
                    <div>
                        <label className={label}>From</label>
                        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                    </div>
                    <div>
                        <label className={label}>To</label>
                        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                    </div>
                    <div>
                        <label className={label}>Status</label>
                        <Select value={state} onChange={(e) => setState(e.target.value)}>
                            <option value="">Paid and refunded</option>
                            <option value="paid">Paid</option>
                            <option value="refunded">Refunded</option>
                            <option value="pending">Waiting</option>
                            <option value="failed">Failed</option>
                        </Select>
                    </div>
                    <div>
                        <label className={label}>Code or receipt</label>
                        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="K7PX" />
                    </div>
                </div>
                {result && (
                    <Notice tone={result.tone} onDismiss={() => setResult(null)} className="mb-4">
                        {result.text}
                    </Notice>
                )}
                {q.isLoading && <LoadingRows />}
                {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
                {d && d.payments.length === 0 && <p className="text-sm text-ink-muted">No payments in these days.</p>}
                {d && d.payments.length > 0 && (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="text-ink-muted">
                                <tr>
                                    <th className="py-2 pr-4 font-medium">Code</th>
                                    <th className="py-2 pr-4 font-medium">When</th>
                                    <th className="py-2 pr-4 font-medium">Vehicle and trip</th>
                                    <th className="py-2 pr-4 font-medium">Paid by</th>
                                    <th className="py-2 pr-4 text-right font-medium">Amount</th>
                                    <th className="py-2 pr-4 font-medium">Status</th>
                                    <th />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                {d.payments.map((p) => (
                                    <tr key={p.id}>
                                        <td className="py-2.5 pr-4 font-mono font-semibold tracking-wider text-ink">{p.code}</td>
                                        <td className="py-2.5 pr-4 text-ink-muted">{when(p.paidAt ?? p.createdAt)}</td>
                                        <td className="py-2.5 pr-4">
                                            <span className="font-medium text-ink">{p.plateShown}</span>
                                            <span className="ml-2 text-ink-muted">
                                                {p.fromStage ? `${p.fromStage} → ${p.toStage}` : 'Other amount'}
                                                {p.passengers > 1 && ` · ${p.passengers}`}
                                            </span>
                                        </td>
                                        <td className="py-2.5 pr-4 text-ink-muted">
                                            {p.payerFirstName} · {p.method === 'mpesa' ? 'M-Pesa' : p.method === 'card' ? 'Card' : 'Wallet'}
                                            {p.receipt && <span className="ml-1 font-mono text-xs">{p.receipt}</span>}
                                        </td>
                                        <td className="py-2.5 pr-4 text-right tabular-nums">{kes(p.amountKes)}</td>
                                        <td className="py-2.5 pr-4">
                                            <Badge color={p.status === 'paid' ? 'green' : p.status === 'refunded' ? 'zinc' : p.status === 'pending' ? 'sky' : 'red'}>
                                                {p.status === 'refunded' ? (p.refund === 'due' ? 'Refund on its way' : 'Refunded') : p.status}
                                            </Badge>
                                        </td>
                                        <td className="py-2.5 text-right">
                                            {p.canRefund && (
                                                <Button plain onClick={() => setRefunding(p.id)}>
                                                    Refund
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Panel>
            {refunding && (
                <Dialog open onClose={() => setRefunding(null)} size="lg">
                    <DialogTitle>Refund this fare</DialogTitle>
                    <DialogBody className="space-y-3">
                        <p className="text-sm text-ink-muted">
                            The passenger gets all of it back the way they paid. You can refund for {status.refundWindowHours} hours after paying, while Kastaem still holds the
                            fare.
                        </p>
                        <label className={label}>Why (the passenger sees it)</label>
                        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Paid the wrong vehicle" />
                    </DialogBody>
                    <DialogActions>
                        <Button plain onClick={() => setRefunding(null)}>
                            Cancel
                        </Button>
                        <Button color="red" disabled={refund.isPending || reason.trim().length < 3} onClick={() => refund.mutate()}>
                            Refund
                        </Button>
                    </DialogActions>
                </Dialog>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Parcels
// ---------------------------------------------------------------------------------

const PARCEL_COLOR = { received: 'sky', loaded: 'blue', arrived: 'amber', collected: 'green', returned: 'zinc', cancelled: 'zinc' } as const
const PARCEL_LABEL = { received: 'At the office', loaded: 'On its way', arrived: 'Arrived', collected: 'Collected', returned: 'Returned', cancelled: 'Cancelled' }

function Parcels() {
    const [filter, setFilter] = useState('')
    const [search, setSearch] = useState('')
    const q = useQuery({ queryKey: ['transport', 'parcels', filter, search], queryFn: () => transportApi.parcels(filter, search.trim()), ...FRESH })
    const [adding, setAdding] = useState(false)
    const [opened, setOpened] = useState<string | null>(null)
    const counts = q.data?.counts ?? {}
    return (
        <Panel
            title="Parcels"
            actions={
                q.data?.canHandle && (
                    <Button color="dark/zinc" onClick={() => setAdding(true)}>
                        <PlusIcon data-slot="icon" />
                        Take in a parcel
                    </Button>
                )
            }
        >
            <div className="mb-4 flex flex-wrap items-end gap-3">
                <Tabs<string>
                    tabs={[
                        { id: '', label: 'All' },
                        { id: 'received', label: 'At the office', count: counts.received },
                        { id: 'loaded', label: 'On its way', count: counts.loaded },
                        { id: 'arrived', label: 'Arrived', count: counts.arrived },
                        { id: 'collected', label: 'Collected' },
                    ]}
                    value={filter}
                    onChange={setFilter}
                />
                <Input className="w-64" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tracking code, name or phone" />
            </div>
            {q.isLoading && <LoadingRows />}
            {q.data?.parcels.length === 0 && <p className="text-sm text-ink-muted">No parcels.</p>}
            <ul className="divide-y divide-line">
                {q.data?.parcels.map((p) => (
                    <li key={p.id}>
                        <button className="flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left" onClick={() => setOpened(p.id)}>
                            <span>
                                <span className="font-mono font-semibold tracking-wider text-ink">{p.trackingCode}</span>
                                <span className="ml-2 text-sm text-ink-muted">
                                    {p.origin} → {p.destination} · {p.description} · to {p.receiverName}
                                    {p.plate && ` · ${p.plate}`}
                                </span>
                            </span>
                            <span className="flex items-center gap-2">
                                {p.payment === 'unpaid' && <Badge color="amber">Fee unpaid</Badge>}
                                <Badge color={PARCEL_COLOR[p.status]}>{PARCEL_LABEL[p.status]}</Badge>
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
            {adding && <ParcelForm onClose={() => setAdding(false)} onCreated={(id) => setOpened(id)} />}
            {opened && <ParcelDialog id={opened} onClose={() => setOpened(null)} />}
        </Panel>
    )
}

function ParcelForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
    const qc = useQueryClient()
    const [f, setF] = useState<ParcelInput>({
        senderName: '',
        senderPhone: '',
        receiverName: '',
        receiverPhone: '',
        origin: '',
        destination: '',
        description: '',
        feeKes: 200,
        feePaidBy: 'sender',
        payment: 'cash',
    })
    const [error, setError] = useState<string | null>(null)
    const [created, setCreated] = useState<Parcel | null>(null)
    const save = useMutation({
        mutationFn: () => transportApi.addParcel(f),
        onMutate: () => setError(null),
        onSuccess: (p) => {
            qc.invalidateQueries({ queryKey: ['transport', 'parcels'] })
            setCreated(p)
        },
        onError: (e) => setError(msg(e)),
    })
    const set = (k: keyof ParcelInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
    if (created) {
        return (
            <Dialog open onClose={onClose} size="lg">
                <DialogTitle>Parcel {created.trackingCode}</DialogTitle>
                <DialogBody className="space-y-4">
                    <Notice tone="success">Taken in. Give the sender the tracking code and the receiver&apos;s collection code.</Notice>
                    <p className="text-center">
                        <span className="block text-sm text-ink-muted">Collection code (for the receiver only)</span>
                        <span className="font-mono text-4xl font-semibold tracking-[0.3em] text-ink">{created.collectCode}</span>
                    </p>
                    <p className="text-sm text-ink-muted">
                        It&apos;s shown only now.{' '}
                        {created.receiverNotified ? 'The receiver is on Kastaem, so the app sent it to them too.' : 'Write it on the sender’s receipt.'}
                    </p>
                </DialogBody>
                <DialogActions>
                    <Button
                        color="dark/zinc"
                        onClick={() => {
                            onClose()
                            onCreated(created.id)
                        }}
                    >
                        Done
                    </Button>
                </DialogActions>
            </Dialog>
        )
    }
    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>Take in a parcel</DialogTitle>
            <DialogBody>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label className={label}>Sender&apos;s name</label>
                        <Input value={f.senderName} onChange={set('senderName')} />
                    </div>
                    <div>
                        <label className={label}>Sender&apos;s phone</label>
                        <Input value={f.senderPhone} onChange={set('senderPhone')} />
                    </div>
                    <div>
                        <label className={label}>Receiver&apos;s name</label>
                        <Input value={f.receiverName} onChange={set('receiverName')} />
                    </div>
                    <div>
                        <label className={label}>Receiver&apos;s phone</label>
                        <Input value={f.receiverPhone} onChange={set('receiverPhone')} />
                    </div>
                    <div>
                        <label className={label}>From</label>
                        <Input value={f.origin} onChange={set('origin')} placeholder="Nairobi office" />
                    </div>
                    <div>
                        <label className={label}>To</label>
                        <Input value={f.destination} onChange={set('destination')} placeholder="Nakuru stage" />
                    </div>
                    <div className="sm:col-span-2">
                        <label className={label}>What it is</label>
                        <Input value={f.description} onChange={set('description')} placeholder="Small box, documents" />
                    </div>
                    <div>
                        <label className={label}>Weight (kg, optional)</label>
                        <Input type="number" min={0} value={f.weightKg ?? ''} onChange={(e) => setF({ ...f, weightKg: e.target.value ? Number(e.target.value) : null })} />
                    </div>
                    <div>
                        <label className={label}>Declared value (KES, optional)</label>
                        <Input type="number" min={0} value={f.declaredValueKes ?? ''} onChange={(e) => setF({ ...f, declaredValueKes: e.target.value ? Number(e.target.value) : null })} />
                    </div>
                    <div>
                        <label className={label}>Fee (KES)</label>
                        <Input type="number" min={0} value={f.feeKes} onChange={(e) => setF({ ...f, feeKes: Number(e.target.value) })} />
                    </div>
                    <div>
                        <label className={label}>Paid</label>
                        <Select
                            value={f.feePaidBy === 'receiver' ? 'receiver' : f.payment}
                            onChange={(e) =>
                                setF(e.target.value === 'receiver' ? { ...f, feePaidBy: 'receiver', payment: 'unpaid' } : { ...f, feePaidBy: 'sender', payment: e.target.value as 'cash' | 'mpesa' })
                            }
                        >
                            <option value="cash">By the sender now, in cash</option>
                            <option value="mpesa">By the sender now, M-Pesa prompt</option>
                            <option value="receiver">By the receiver on collection</option>
                        </Select>
                    </div>
                </div>
                {error && <Notice tone="error" className="mt-4">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                    Take in
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function ParcelDialog({ id, onClose }: { id: string; onClose: () => void }) {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: ['transport', 'parcel', id], queryFn: () => transportApi.parcel(id), staleTime: 0, refetchInterval: (x) => (x.state.data?.payment === 'pending' ? 5000 : false) })
    const vehicles = useQuery({ queryKey: ['transport', 'vehicles'], queryFn: transportApi.vehicles })
    const p = q.data
    const [vehicle, setVehicle] = useState('')
    const [code, setCode] = useState('')
    const [who, setWho] = useState('')
    const [error, setError] = useState<string | null>(null)
    const act = useMutation({
        mutationFn: (fn: () => Promise<Parcel>) => fn(),
        onMutate: () => setError(null),
        onSuccess: (next) => {
            qc.setQueryData(['transport', 'parcel', id], next)
            qc.invalidateQueries({ queryKey: ['transport', 'parcels'] })
        },
        onError: (e) => setError(msg(e)),
    })
    const working = (vehicles.data ?? []).filter((v) => v.openShiftId)
    const unpaidReceiver = p && p.feePaidBy === 'receiver' && (p.payment === 'unpaid' || p.payment === 'pending')
    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>{p ? `Parcel ${p.trackingCode}` : 'Parcel'}</DialogTitle>
            <DialogBody className="space-y-4">
                {q.isLoading && <LoadingRows />}
                {p && (
                    <>
                        <div className="flex flex-wrap items-center gap-2">
                            <Badge color={PARCEL_COLOR[p.status]}>{PARCEL_LABEL[p.status]}</Badge>
                            <span className="text-sm text-ink-muted">
                                {p.origin} → {p.destination} · {p.description}
                                {p.plate && ` · ${p.plate}`}
                            </span>
                        </div>
                        <dl className="grid grid-cols-2 gap-3 text-sm">
                            <div>
                                <dt className="text-ink-muted">Sender</dt>
                                <dd className="text-ink">
                                    {p.senderName} · {p.senderPhone}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-ink-muted">Receiver</dt>
                                <dd className="text-ink">
                                    {p.receiverName} · {p.receiverPhone}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-ink-muted">Fee</dt>
                                <dd className="text-ink">
                                    {kes(p.feeKes)} ·{' '}
                                    {p.payment === 'cash' ? 'paid in cash' : p.payment === 'mpesa' ? `paid by M-Pesa ${p.receipt ?? ''}` : p.payment === 'pending' ? 'waiting for M-Pesa' : `unpaid (${p.feePaidBy} pays)`}
                                </dd>
                            </div>
                            {p.collectedByName && (
                                <div>
                                    <dt className="text-ink-muted">Collected by</dt>
                                    <dd className="text-ink">
                                        {p.collectedByName}, {when(p.collectedAt)}
                                    </dd>
                                </div>
                            )}
                        </dl>
                        <ol className="space-y-1 border-l border-line pl-4 text-sm">
                            {p.events.map((e, i) => (
                                <li key={i}>
                                    <span className="font-medium capitalize text-ink">{e.status}</span>
                                    <span className="ml-2 text-ink-muted">
                                        {when(e.at)}
                                        {e.note ? ` · ${e.note}` : ''}
                                    </span>
                                </li>
                            ))}
                        </ol>

                        {(p.status === 'received' || p.status === 'arrived') && working.length > 0 && p.status === 'received' && (
                            <div className="flex flex-wrap items-end gap-2 border-t border-line pt-4">
                                <div>
                                    <label className={label}>Load on</label>
                                    <Select value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
                                        <option value="">A working vehicle</option>
                                        {working.map((v) => (
                                            <option key={v.id} value={v.id}>
                                                {v.plateShown}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                                <Button color="dark/zinc" disabled={!vehicle || act.isPending} onClick={() => act.mutate(() => transportApi.parcelStatus(p.id, 'loaded', vehicle))}>
                                    Loaded
                                </Button>
                            </div>
                        )}
                        {p.status === 'loaded' && (
                            <Button outline disabled={act.isPending} onClick={() => act.mutate(() => transportApi.parcelStatus(p.id, 'arrived'))}>
                                It arrived
                            </Button>
                        )}
                        {unpaidReceiver && p.status !== 'collected' && (
                            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                                <span className="self-center text-sm text-ink-muted">The receiver pays {kes(p.feeKes)}:</span>
                                <Button outline disabled={act.isPending} onClick={() => act.mutate(() => transportApi.payParcel(p.id, 'cash'))}>
                                    Paid in cash
                                </Button>
                                <Button outline disabled={act.isPending || p.payment === 'pending'} onClick={() => act.mutate(() => transportApi.payParcel(p.id, 'mpesa'))}>
                                    {p.payment === 'pending' ? 'Waiting for M-Pesa…' : 'Send M-Pesa prompt'}
                                </Button>
                            </div>
                        )}
                        {['received', 'loaded', 'arrived'].includes(p.status) && (
                            <div className="flex flex-wrap items-end gap-2 border-t border-line pt-4">
                                <div>
                                    <label className={label}>Receiver&apos;s code</label>
                                    <Input className="w-32 font-mono tracking-widest" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                                </div>
                                <div>
                                    <label className={label}>Collected by (if not the receiver)</label>
                                    <Input value={who} onChange={(e) => setWho(e.target.value)} />
                                </div>
                                <Button color="green" disabled={code.length !== 6 || act.isPending} onClick={() => act.mutate(() => transportApi.collectParcel(p.id, code, who || undefined))}>
                                    Hand over
                                </Button>
                            </div>
                        )}
                        {['received', 'loaded', 'arrived'].includes(p.status) && (
                            <div className="flex gap-2">
                                {p.status === 'received' && (
                                    <Button plain disabled={act.isPending} onClick={() => confirm('Cancel this parcel?') && act.mutate(() => transportApi.parcelStatus(p.id, 'cancelled'))}>
                                        Cancel parcel
                                    </Button>
                                )}
                                <Button plain disabled={act.isPending} onClick={() => confirm('Return this parcel to the sender’s office?') && act.mutate(() => transportApi.parcelStatus(p.id, 'returned'))}>
                                    Return to sender
                                </Button>
                            </div>
                        )}
                        {error && <Notice tone="error">{error}</Notice>}
                    </>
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

// ---------------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------------

function Reports() {
    const today = new Date()
    const [from, setFrom] = useState(isoDay(new Date(today.getTime() - 29 * 86_400_000)))
    const [to, setTo] = useState(isoDay(today))
    const q = useQuery({ queryKey: ['transport', 'reports', from, to], queryFn: () => transportApi.reports(from, to) })
    const r = q.data
    const maxDay = Math.max(1, ...(r?.byDay ?? []).map((d) => Number(d.appKes)))
    const maxHour = Math.max(1, ...(r?.byHour ?? []).map((h) => h.passengers))
    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end gap-3">
                <div>
                    <label className={label}>From</label>
                    <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div>
                    <label className={label}>To</label>
                    <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
            </div>
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            <StatGrid
                loading={q.isLoading}
                items={[
                    { label: 'Paid in the app', value: kes(r?.totals.appKes ?? 0), hint: `${r?.totals.appShare ?? 0}% of takings`, tone: 'primary' },
                    { label: 'Cash reported', value: kes(r?.totals.cashKes ?? 0) },
                    { label: 'Expenses', value: kes(r?.totals.expensesKes ?? 0) },
                    { label: 'Net', value: kes(r?.totals.netKes ?? 0), hint: `${r?.totals.passengers ?? 0} app passengers`, tone: 'success' },
                ]}
            />
            {r && (
                <>
                    <Panel title="Paid in the app, by day">
                        {r.byDay.length === 0 ? (
                            <p className="text-sm text-ink-muted">Nothing yet.</p>
                        ) : (
                            <div className="flex h-40 items-end gap-1" role="img" aria-label="Fares by day">
                                {r.byDay.map((d) => (
                                    <div key={d.date} className="group relative flex-1">
                                        <div className="rounded-t bg-primary" style={{ height: `${(Number(d.appKes) / maxDay) * 150}px` }} />
                                        <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-xs text-white group-hover:block">
                                            {dateOnly(d.date)}: {kes(d.appKes)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Panel>
                    <div className="grid gap-6 lg:grid-cols-2">
                        <Panel title="By vehicle">
                            <table className="w-full text-sm">
                                <thead className="text-left text-ink-muted">
                                    <tr>
                                        <th className="py-1.5 font-medium">Vehicle</th>
                                        <th className="py-1.5 text-right font-medium">Shifts</th>
                                        <th className="py-1.5 text-right font-medium">App</th>
                                        <th className="py-1.5 text-right font-medium">Cash</th>
                                        <th className="py-1.5 text-right font-medium">Expenses</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-line">
                                    {r.byVehicle.map((v) => (
                                        <tr key={v.plate}>
                                            <td className="py-1.5 font-medium text-ink">{v.plate}</td>
                                            <td className="py-1.5 text-right tabular-nums">{v.shifts}</td>
                                            <td className="py-1.5 text-right tabular-nums">{kes(v.appKes)}</td>
                                            <td className="py-1.5 text-right tabular-nums">{kes(v.cashKes)}</td>
                                            <td className="py-1.5 text-right tabular-nums">{kes(v.expensesKes)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Panel>
                        <Panel title="By route">
                            <ul className="divide-y divide-line text-sm">
                                {r.byRoute.map((x) => (
                                    <li key={x.route} className="flex justify-between py-1.5">
                                        <span className="text-ink">{x.route}</span>
                                        <span className="tabular-nums text-ink-muted">
                                            {kes(x.appKes)} · {x.passengers} passengers
                                        </span>
                                    </li>
                                ))}
                                {r.byRoute.length === 0 && <li className="text-ink-muted">Nothing yet.</li>}
                            </ul>
                        </Panel>
                        <Panel title="Busy hours (app passengers)">
                            <div className="flex h-28 items-end gap-0.5">
                                {Array.from({ length: 24 }, (_, h) => {
                                    const n = r.byHour.find((x) => x.hour === h)?.passengers ?? 0
                                    return (
                                        <div key={h} className="flex flex-1 flex-col items-center" title={`${h}:00 – ${n}`}>
                                            <div className="w-full rounded-t bg-navy-300" style={{ height: `${(n / maxHour) * 90}px` }} />
                                            {h % 3 === 0 && <span className="mt-1 text-[10px] text-ink-faint">{h}</span>}
                                        </div>
                                    )
                                })}
                            </div>
                        </Panel>
                        <Panel title="Kastaem">
                            <dl className="space-y-2 text-sm">
                                <div className="flex justify-between">
                                    <dt className="text-ink-muted">Held (refunds still possible)</dt>
                                    <dd className="tabular-nums">{kes(r.kastaem.waitingKes)}</dd>
                                </div>
                                <div className="flex justify-between">
                                    <dt className="text-ink-muted">In the next payout</dt>
                                    <dd className="tabular-nums">{kes(r.kastaem.dueKes)}</dd>
                                </div>
                                <div className="flex justify-between">
                                    <dt className="text-ink-muted">Paid out to you</dt>
                                    <dd className="tabular-nums">{kes(r.kastaem.paidOutKes)}</dd>
                                </div>
                            </dl>
                            {r.expenses.length > 0 && (
                                <>
                                    <p className="mt-4 mb-1 text-sm font-medium text-ink">Expenses</p>
                                    <ul className="text-sm text-ink-muted">
                                        {r.expenses.map((e) => (
                                            <li key={e.kind} className="flex justify-between capitalize">
                                                <span>{e.kind}</span>
                                                <span className="tabular-nums">{kes(e.amountKes)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                        </Panel>
                    </div>
                </>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------

function Settings({ status }: { status: TransportStatus }) {
    const qc = useQueryClient()
    const o = status.operator
    const [f, setF] = useState({
        displayName: o?.displayName ?? status.businessName,
        supportPhone: o?.supportPhone ?? '',
        parcelsEnabled: o?.parcelsEnabled ?? false,
        crewCanStartShifts: o?.crewCanStartShifts ?? true,
        allowOtherAmount: o?.allowOtherAmount ?? true,
    })
    const [done, setDone] = useState(false)
    const save = useMutation({
        mutationFn: () => transportApi.profile({ ...f, supportPhone: f.supportPhone || null }),
        onMutate: () => setDone(false),
        onSuccess: (next) => {
            qc.setQueryData(['transport', 'status'], next)
            setDone(true)
        },
    })
    const toggles: { key: 'parcelsEnabled' | 'crewCanStartShifts' | 'allowOtherAmount'; title: string; text: string }[] = [
        { key: 'crewCanStartShifts', title: 'Crew start their own shifts', text: 'Off: only the office starts shifts (Shifts → Start a shift).' },
        { key: 'allowOtherAmount', title: 'Passengers may pay another amount', text: 'For luggage or a fare not on your list. The crew check it.' },
        { key: 'parcelsEnabled', title: 'We carry parcels', text: 'Take parcels in at your offices or stages, load them on a vehicle, and hand them over against a code.' },
    ]
    return (
        <Panel title="Settings">
            <div className="grid max-w-2xl gap-4">
                <div>
                    <label className={label}>Name passengers see</label>
                    <Input value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
                </div>
                <div>
                    <label className={label}>Support phone (shown on receipts)</label>
                    <Input value={f.supportPhone} onChange={(e) => setF({ ...f, supportPhone: e.target.value })} />
                </div>
                {toggles.map((t) => (
                    <label key={t.key} className="flex items-start gap-3">
                        <input type="checkbox" className="mt-1" checked={f[t.key]} onChange={(e) => setF({ ...f, [t.key]: e.target.checked })} />
                        <span>
                            <span className="block text-sm font-medium text-ink">{t.title}</span>
                            <span className="block text-sm text-ink-muted">{t.text}</span>
                        </span>
                    </label>
                ))}
                {o && (
                    <p className="text-sm text-ink-muted">
                        {OPERATOR_KIND_LABEL[o.operatorKind]} · NTSA licence {o.ntsaLicenceNo}
                        {o.registrationNo ? ` · registration ${o.registrationNo}` : ''}. Contact Kastaem support to change these.
                    </p>
                )}
                {save.error && <Notice tone="error">{msg(save.error)}</Notice>}
                {done && <Notice tone="success">Saved.</Notice>}
                <div>
                    <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                        Save
                    </Button>
                </div>
            </div>
        </Panel>
    )
}

