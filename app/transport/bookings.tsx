'use client'

/**
 * Booked seats on buses and shuttles (backend src/transport/booking_office.rs;
 * docs/public-transport.md "Booking seats ahead"). The office sets the rules (how far ahead,
 * when sales close, what comes back on cancelling, within Kastaem's limits), draws each
 * vehicle's seat map, sets the departures that repeat, then runs each day's trips: which
 * vehicle and crew, who's in which seat, selling at the counter, boarding, moving or
 * cancelling a trip (everyone gets their money back), and finding a booking.
 *
 * Who: Manage public transport for the set-up and cancelling trips; Dispatch for each
 * trip's vehicle, crew and status; Sell tickets for the counter, boarding and bookings.
 * Money for booked seats goes to the operator, not through owner settlements.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon, PlusIcon, PrinterIcon } from '@heroicons/react/16/solid'
import {
    type BookingDetail,
    type BookingOverview,
    type BookingSettings,
    type CancelRule,
    type ManifestRow,
    type Schedule,
    type ScheduleInput,
    type SeatLayout,
    type SeatMapVehicle,
    type TripDetail,
    BOOKING_STATUS,
    bookingsApi,
    DAY_LABEL,
    METHOD_LABEL,
    TRIP_STATUS,
} from '@/lib/bookings-api'
import { kes, transportApi } from '@/lib/transport-api'
import { EmptyState, LoadingRows, Notice, Panel, StatGrid, Tabs } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Textarea } from '../components/textarea'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')
const when = (d: string | null | undefined) =>
    d ? new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
const time = (d: string | null | undefined) => (d ? new Date(d).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) : '')
const isoDay = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
const FRESH = { staleTime: 0, refetchOnMount: 'always' as const }
const label = 'mb-1 block text-sm font-medium text-ink'
const KEY = ['transport', 'bookings']
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

type View = 'trips' | 'find' | 'departures' | 'seatmaps' | 'rules' | 'reports'

export function Bookings() {
    const q = useQuery({ queryKey: [...KEY, 'overview'], queryFn: bookingsApi.overview, ...FRESH })
    const o = q.data
    const [view, setView] = useState<View>('trips')
    const tabs = useMemo(() => {
        if (!o) return []
        const p = o.permissions
        const t: { id: View; label: string; count?: number }[] = []
        if (p.dispatch || p.tickets) t.push({ id: 'trips', label: 'Trips' })
        if (p.tickets) t.push({ id: 'find', label: 'Find a booking', count: o.counts.refundsDue || undefined })
        if (p.manage) t.push({ id: 'departures', label: 'Departures' }, { id: 'seatmaps', label: 'Seat maps' }, { id: 'rules', label: 'Booking rules' }, { id: 'reports', label: 'Reports' })
        return t
    }, [o])
    const current = tabs.some((t) => t.id === view) ? view : tabs[0]?.id

    if (q.isLoading) return <LoadingRows />
    if (q.error) return <Notice tone="error">{msg(q.error)}</Notice>
    if (!o) return null
    return (
        <div className="space-y-6">
            {!o.kastaem.bookingsEnabled && <Notice tone="attention">{o.kastaem.pausedMessage || 'Kastaem has paused booking seats for now. Trips still run; passengers pay on board.'}</Notice>}
            {!o.settings.enabled && (
                <Notice>
                    Booking is off: passengers can&apos;t book seats ahead yet.{' '}
                    {o.permissions.manage ? 'Set the departures and seat maps, then switch it on under Booking rules.' : 'Someone who manages public transport can switch it on.'}
                </Notice>
            )}
            <StatGrid
                items={[
                    { label: 'Trips today', value: o.counts.tripsToday },
                    { label: 'Seats booked, next 7 days', value: o.counts.seatsNext7Days },
                    { label: 'Taken in the last 7 days', value: kes(o.counts.takenLast7DaysKes), hint: 'Paid bookings, before refunds' },
                    { label: 'Refunds on their way', value: o.counts.refundsDue, tone: o.counts.refundsDue ? 'warning' : undefined },
                ]}
            />
            {current && (
                <>
                    <Tabs<View> tabs={tabs} value={current} onChange={setView} />
                    {current === 'trips' && <Trips o={o} />}
                    {current === 'find' && <FindBooking o={o} />}
                    {current === 'departures' && <Departures />}
                    {current === 'seatmaps' && <SeatMaps />}
                    {current === 'rules' && <Rules o={o} />}
                    {current === 'reports' && <Reports />}
                </>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// The seat map
// ---------------------------------------------------------------------------------

type SeatState = { free?: boolean; vip?: boolean; boarded?: boolean; held?: boolean; picked?: boolean; title?: string }

function SeatGrid({ layout, state, onSeat }: { layout: SeatLayout; state: (seat: string) => SeatState; onSeat?: (seat: string) => void }) {
    const widest = Math.max(4, ...layout.rows.map((r) => r.length))
    return (
        <div className="inline-block rounded-t-[2rem] rounded-b-xl border border-line p-4">
            <p className="mb-2 text-right text-xs text-ink-faint">Driver</p>
            <div className="space-y-1.5">
                {layout.rows.map((row, r) => (
                    <div key={r} className="flex gap-1.5">
                        {Array.from({ length: widest }).map((_, i) => {
                            const cell = row[i]
                            if (!cell) return <span key={i} className="size-10" />
                            const s = state(cell)
                            const tone = s.picked
                                ? 'bg-primary text-white'
                                : s.boarded
                                  ? 'bg-emerald-600 text-white'
                                  : s.held
                                    ? 'bg-amber-100 text-amber-900'
                                    : s.free === false
                                      ? 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200'
                                      : 'bg-white text-ink dark:bg-zinc-900'
                            return (
                                <button
                                    key={i}
                                    type="button"
                                    title={s.title}
                                    disabled={!onSeat}
                                    onClick={() => onSeat?.(cell)}
                                    className={`size-10 rounded-t-lg rounded-b-sm text-xs font-semibold ${tone} ${s.vip ? 'border-2 border-amber-500' : 'border border-zinc-400'} ${onSeat ? 'cursor-pointer hover:ring-2 hover:ring-primary/40' : 'cursor-default'}`}
                                >
                                    {cell}
                                </button>
                            )
                        })}
                    </div>
                ))}
            </div>
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Trips by day
// ---------------------------------------------------------------------------------

function Trips({ o }: { o: BookingOverview }) {
    const [date, setDate] = useState(isoDay(new Date()))
    const [days, setDays] = useState(1)
    const [open, setOpen] = useState<string | null>(null)
    const [adding, setAdding] = useState(false)
    const trips = useQuery({ queryKey: [...KEY, 'trips', date, days], queryFn: () => bookingsApi.trips(date, days), ...FRESH, refetchInterval: 30_000 })
    const shift = (n: number) => {
        const d = new Date(date + 'T00:00:00')
        d.setDate(d.getDate() + n)
        setDate(isoDay(d))
    }
    return (
        <Panel
            title="Trips"
            actions={
                <div className="flex flex-wrap items-center gap-2">
                    <Button plain onClick={() => shift(-days)}>←</Button>
                    <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
                    <Button plain onClick={() => shift(days)}>→</Button>
                    <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="w-32">
                        <option value="1">One day</option>
                        <option value="7">A week</option>
                    </Select>
                    {o.permissions.manage && (
                        <Button outline onClick={() => setAdding(true)}>
                            <PlusIcon data-slot="icon" />
                            Extra trip
                        </Button>
                    )}
                </div>
            }
        >
            {trips.isLoading && <LoadingRows />}
            {trips.error && <Notice tone="error">{msg(trips.error)}</Notice>}
            {trips.data && trips.data.length === 0 && (
                <EmptyState title="No trips that day" text="Trips are made from your departures, up to the days ahead you let passengers book. Add an extra trip for a one-off." />
            )}
            {trips.data && trips.data.length > 0 && (
                <table className="w-full text-sm">
                    <thead className="text-left text-ink-faint">
                        <tr>
                            <th className="py-2">Leaves</th>
                            <th>Trip</th>
                            <th>Vehicle</th>
                            <th>Crew</th>
                            <th className="text-right">Booked</th>
                            <th className="text-right">On board</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                        {trips.data.map((t) => (
                            <tr key={t.id} className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40" onClick={() => setOpen(t.id)}>
                                <td className="py-2 font-medium tabular-nums">{days > 1 ? when(t.departsAt) : time(t.departsAt)}</td>
                                <td>
                                    {t.from} → {t.to}
                                    <span className="block text-xs text-ink-faint">{t.routeName}{t.oneOff ? ' · extra trip' : ''}</span>
                                </td>
                                <td>{t.plateShown ?? <span className="text-amber-700">None yet</span>}</td>
                                <td className="text-xs">{[t.driverName, t.conductorName].filter(Boolean).join(', ') || <span className="text-amber-700">None yet</span>}</td>
                                <td className="text-right tabular-nums">
                                    {t.booked} / {t.seatCount}
                                    {t.held > 0 && <span className="block text-xs text-amber-700">{t.held} paying now</span>}
                                </td>
                                <td className="text-right tabular-nums">{t.boarded}</td>
                                <td className="text-right">
                                    <Badge color={TRIP_STATUS[t.status].color}>{TRIP_STATUS[t.status].label}</Badge>
                                    {t.salesClosed && t.status === 'scheduled' && <Badge color="zinc" className="ml-1">Sales closed</Badge>}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {open && <TripDialog id={open} o={o} onClose={() => setOpen(null)} />}
            {adding && <AddTripDialog onClose={() => setAdding(false)} />}
        </Panel>
    )
}

function printManifest(t: TripDetail) {
    const w = window.open('', '_blank', 'width=800,height=900')
    if (!w) return
    const stop = (i: number) => esc(t.stops[i]?.name ?? '')
    const rows = [...t.passengers]
        .sort((a, b) => a.fromPos - b.fromPos || Number(a.seat) - Number(b.seat) || a.seat.localeCompare(b.seat))
        .map(
            (p) =>
                `<tr><td>${esc(p.seat)}${p.vip ? ' VIP' : ''}</td><td>${esc(p.passengerName)}</td><td>${esc(p.passengerPhone ?? '')}</td><td>${stop(p.fromPos)}</td><td>${stop(p.toPos)}</td><td>${esc(p.code ?? '')}</td><td>${p.boardedAt ? '✓' : ''}</td></tr>`,
        )
        .join('')
    w.document.write(`<!doctype html><html><head><title>Manifest</title><style>
        body{font:12px system-ui,sans-serif;margin:24px}h1{font-size:18px;margin:0}p{margin:4px 0 12px}
        table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:4px 6px;text-align:left}</style></head><body>
        <h1>${esc(t.operatorName ?? '')} · ${esc(t.stops[0]?.name ?? '')} → ${esc(t.stops[t.stops.length - 1]?.name ?? '')}</h1>
        <p>${esc(when(t.departsAt))} · ${esc(t.vehicle?.plateShown ?? 'No vehicle')} · Driver: ${esc(t.driverName ?? '—')} · Conductor: ${esc(t.conductorName ?? '—')} · ${t.passengers.length} of ${t.seatCount} seats booked</p>
        <table><thead><tr><th>Seat</th><th>Passenger</th><th>Phone</th><th>Boards</th><th>Alights</th><th>Code</th><th>On</th></tr></thead><tbody>${rows}</tbody></table>
        <script>window.onload=()=>window.print()</script></body></html>`)
    w.document.close()
}

function TripDialog({ id, o, onClose }: { id: string; o: BookingOverview; onClose: () => void }) {
    const qc = useQueryClient()
    const trip = useQuery({ queryKey: [...KEY, 'trip', id], queryFn: () => bookingsApi.trip(id), ...FRESH, refetchInterval: 20_000 })
    const vehicles = useQuery({ queryKey: ['transport', 'vehicles'], queryFn: transportApi.vehicles, enabled: o.permissions.dispatch })
    const crew = useQuery({ queryKey: ['transport', 'crew'], queryFn: transportApi.crew, enabled: o.permissions.dispatch })
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [code, setCode] = useState('')
    const [selling, setSelling] = useState<string[] | null>(null)
    const [cancelling, setCancelling] = useState(false)
    const [moving, setMoving] = useState<string | null>(null)
    const [passenger, setPassenger] = useState<ManifestRow | null>(null)
    const t = trip.data
    const done = (v: TripDetail, text?: string) => {
        qc.setQueryData([...KEY, 'trip', id], v)
        qc.invalidateQueries({ queryKey: [...KEY, 'trips'] })
        setError(null)
        setNotice(text ?? null)
    }
    const edit = useMutation({ mutationFn: (b: Parameters<typeof bookingsApi.editTrip>[1]) => bookingsApi.editTrip(id, b), onSuccess: (v) => done(v, 'Saved'), onError: (e) => setError(msg(e)) })
    const status = useMutation({ mutationFn: (s: 'departed' | 'arrived') => bookingsApi.tripStatus(id, s), onSuccess: (v) => done(v), onError: (e) => setError(msg(e)) })
    const board = useMutation({
        mutationFn: () => bookingsApi.board(id, code.trim()),
        onSuccess: (b) => {
            setCode('')
            setNotice(b.alreadyBoardedAt ? `Already on board since ${time(b.alreadyBoardedAt)}: ${b.seats.map((s) => s.seat).join(', ')}` : `On board: seat ${b.seats.map((s) => `${s.seat} ${s.passengerName}`).join(', ')}`)
            setError(null)
            trip.refetch()
        },
        onError: (e) => setError(msg(e)),
    })
    const [picked, setPicked] = useState<string[]>([])
    const bySeat = useMemo(() => {
        const m = new Map<string, ManifestRow[]>()
        t?.passengers.forEach((p) => m.set(p.seat, [...(m.get(p.seat) ?? []), p]))
        return m
    }, [t])
    const heldSeats = useMemo(() => new Set(t?.held.map((h) => h.seat)), [t])
    const vip = useMemo(() => new Set(t?.layout.vip), [t])
    const drivers = crew.data?.filter((c) => c.status === 'active' && c.role === 'driver') ?? []
    const conductors = crew.data?.filter((c) => c.status === 'active' && c.role === 'conductor') ?? []
    const scheduled = t?.status === 'scheduled'

    return (
        <Dialog open onClose={onClose} size="5xl">
            <DialogTitle>{t ? `${t.stops[0]?.name} → ${t.stops[t.stops.length - 1]?.name} · ${when(t.departsAt)}` : 'Trip'}</DialogTitle>
            <DialogBody>
                {trip.isLoading && <LoadingRows />}
                {trip.error && <Notice tone="error">{msg(trip.error)}</Notice>}
                {error && <Notice tone="error" className="mb-3">{error}</Notice>}
                {notice && <Notice tone="success" className="mb-3" onDismiss={() => setNotice(null)}>{notice}</Notice>}
                {t && (
                    <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
                        <div className="space-y-3">
                            <SeatGrid
                                layout={t.layout}
                                state={(s) => {
                                    const ps = bySeat.get(s) ?? []
                                    return {
                                        free: ps.length === 0 && !heldSeats.has(s),
                                        vip: vip.has(s),
                                        boarded: ps.some((p) => p.boardedAt),
                                        held: heldSeats.has(s),
                                        picked: picked.includes(s),
                                        title: ps.map((p) => `${p.passengerName}: ${t.stops[p.fromPos]?.name} → ${t.stops[p.toPos]?.name}`).join('\n') || (heldSeats.has(s) ? 'Someone is paying for it' : 'Free'),
                                    }
                                }}
                                onSeat={(s) => {
                                    const ps = bySeat.get(s)
                                    if (ps?.length === 1) setPassenger(ps[0])
                                    else if (!ps && !heldSeats.has(s) && scheduled && o.permissions.tickets) setPicked(picked.includes(s) ? picked.filter((x) => x !== s) : [...picked, s])
                                }}
                            />
                            <p className="max-w-xs text-xs text-ink-faint">
                                Grey: booked for some or all of the trip (hover for the stretch). Green: on board. Amber: someone is paying. Gold border: VIP. Tap free seats to sell them at the counter; tap a booked seat for its passenger.
                            </p>
                            {o.permissions.tickets && scheduled && (
                                <Button color="dark/zinc" onClick={() => setSelling(picked)} disabled={!t.bookingOpen && !t.salesClosed}>
                                    {picked.length ? `Sell seat${picked.length > 1 ? 's' : ''} ${picked.join(', ')}` : 'Sell at the counter'}
                                </Button>
                            )}
                        </div>
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge color={TRIP_STATUS[t.status].color}>{TRIP_STATUS[t.status].label}</Badge>
                                <span className="text-sm text-ink-soft">{t.routeName} · {t.passengers.length} of {t.seatCount} booked · {t.passengers.filter((p) => p.boardedAt).length} on board</span>
                            </div>
                            {t.cancelReason && <Notice tone="attention">Cancelled: {t.cancelReason}</Notice>}
                            {o.permissions.dispatch && t.status !== 'cancelled' && t.status !== 'arrived' && (
                                <div className="grid gap-3 sm:grid-cols-3">
                                    <div>
                                        <label className={label}>Vehicle</label>
                                        <Select value={t.vehicleId ?? ''} onChange={(e) => edit.mutate({ vehicleId: e.target.value || null })}>
                                            <option value="">None yet</option>
                                            {vehicles.data?.filter((v) => v.status === 'active').map((v) => <option key={v.id} value={v.id}>{v.plateShown} · {v.seats} seats</option>)}
                                        </Select>
                                    </div>
                                    <div>
                                        <label className={label}>Driver</label>
                                        <Select value={t.driverId ?? ''} onChange={(e) => edit.mutate({ driverId: e.target.value || null })}>
                                            <option value="">None yet</option>
                                            {drivers.map((c) => <option key={c.id} value={c.id}>{c.firstName} {c.lastName}</option>)}
                                        </Select>
                                    </div>
                                    <div>
                                        <label className={label}>Conductor</label>
                                        <Select value={t.conductorId ?? ''} onChange={(e) => edit.mutate({ conductorId: e.target.value || null })}>
                                            <option value="">None yet</option>
                                            {conductors.map((c) => <option key={c.id} value={c.id}>{c.firstName} {c.lastName}</option>)}
                                        </Select>
                                    </div>
                                </div>
                            )}
                            {o.permissions.tickets && t.status !== 'cancelled' && (
                                <div className="flex items-end gap-2">
                                    <div className="flex-1">
                                        <label className={label}>Board a passenger: their ticket&apos;s 6-letter code</label>
                                        <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))} placeholder="e.g. K7M2QX" onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && board.mutate()} />
                                    </div>
                                    <Button outline disabled={code.length !== 6 || board.isPending} onClick={() => board.mutate()}>Board</Button>
                                </div>
                            )}
                            <div className="max-h-96 overflow-y-auto">
                                <table className="w-full text-sm">
                                    <thead className="text-left text-ink-faint">
                                        <tr><th className="py-1">Seat</th><th>Passenger</th><th>Stretch</th><th>Paid</th><th /></tr>
                                    </thead>
                                    <tbody className="divide-y divide-line">
                                        {[...t.passengers]
                                            .sort((a, b) => a.fromPos - b.fromPos || a.seat.localeCompare(b.seat, undefined, { numeric: true }))
                                            .map((p) => (
                                                <tr key={p.bookingId + p.seat} className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40" onClick={() => setPassenger(p)}>
                                                    <td className="py-1.5 font-semibold">{p.seat}{p.vip && <span className="ml-1 text-xs text-amber-600">VIP</span>}</td>
                                                    <td>{p.passengerName}<span className="block text-xs text-ink-faint">{p.passengerPhone}</span></td>
                                                    <td className="text-xs">{t.stops[p.fromPos]?.name} → {t.stops[p.toPos]?.name}</td>
                                                    <td className="text-xs">{kes(p.priceKes)} · {METHOD_LABEL[p.method] ?? p.method}{p.soldAtOffice ? ' · counter' : ''}</td>
                                                    <td className="text-right">{p.boardedAt ? <Badge color="green">On board</Badge> : null}</td>
                                                </tr>
                                            ))}
                                    </tbody>
                                </table>
                                {t.passengers.length === 0 && <p className="py-4 text-sm text-ink-faint">Nobody has booked yet.</p>}
                            </div>
                        </div>
                    </div>
                )}
            </DialogBody>
            <DialogActions>
                {t && (
                    <Button plain onClick={() => printManifest(t)}>
                        <PrinterIcon data-slot="icon" />
                        Print the manifest
                    </Button>
                )}
                {t && o.permissions.dispatch && scheduled && (
                    <>
                        <Button plain onClick={() => edit.mutate({ salesClosed: !t.salesClosed })}>{t.salesClosed ? 'Open sales again' : 'Close sales'}</Button>
                        <Button plain onClick={() => setMoving(t.departsAt)}>Move the time</Button>
                        <Button outline onClick={() => status.mutate('departed')}>It has left</Button>
                    </>
                )}
                {t && o.permissions.dispatch && t.status === 'departed' && <Button outline onClick={() => status.mutate('arrived')}>It has arrived</Button>}
                {t && o.permissions.manage && scheduled && <Button plain className="text-red-700" onClick={() => setCancelling(true)}>Cancel the trip</Button>}
                <Button color="dark/zinc" onClick={onClose}>Done</Button>
            </DialogActions>
            {t && selling && <SellDialog trip={t} seats={selling} onClose={(sold) => { setSelling(null); if (sold) { setPicked([]); trip.refetch(); qc.invalidateQueries({ queryKey: KEY }) } }} />}
            {t && cancelling && <CancelTripDialog trip={t} onClose={(v) => { setCancelling(false); if (v) done(v, 'Trip cancelled. Everyone who paid gets it all back.') }} />}
            {t && moving && <MoveDialog trip={t} onClose={(v) => { setMoving(null); if (v) done(v, 'Moved. Passengers were told and can cancel for a full refund.') }} />}
            {passenger && <BookingDialog id={passenger.bookingId} canAct={o.permissions.tickets} onClose={() => { setPassenger(null); trip.refetch() }} />}
        </Dialog>
    )
}

function SellDialog({ trip, seats, onClose }: { trip: TripDetail; seats: string[]; onClose: (sold: boolean) => void }) {
    const [from, setFrom] = useState(trip.stops[0]?.stageId ?? '')
    const [to, setTo] = useState(trip.stops[trip.stops.length - 1]?.stageId ?? '')
    const count = Math.max(1, seats.length)
    const [names, setNames] = useState<string[]>(Array(count).fill(''))
    const [many, setMany] = useState(count)
    const [method, setMethod] = useState<'cash' | 'mpesa'>('cash')
    const [phone, setPhone] = useState('')
    const [error, setError] = useState<string | null>(null)
    const [sold, setSold] = useState<BookingDetail | null>(null)
    const n = seats.length || many
    const sell = useMutation({
        mutationFn: () =>
            bookingsApi.sell(trip.id, {
                fromStageId: from,
                toStageId: to,
                method,
                phoneNumber: method === 'mpesa' ? phone : undefined,
                contactPhone: phone || undefined,
                seats: Array.from({ length: n }).map((_, i) => ({ seat: seats[i], name: (names[i] ?? '').trim() })),
            }),
        onSuccess: (b) => { setSold(b); setError(null) },
        onError: (e) => setError(msg(e)),
    })
    const fi = trip.stops.findIndex((s) => s.stageId === from)
    const ti = trip.stops.findIndex((s) => s.stageId === to)
    return (
        <Dialog open onClose={() => onClose(!!sold)} size="lg">
            <DialogTitle>{sold ? `Ticket ${sold.code}` : seats.length ? `Sell seat${seats.length > 1 ? 's' : ''} ${seats.join(', ')}` : 'Sell at the counter'}</DialogTitle>
            <DialogBody className="space-y-3">
                {error && <Notice tone="error">{error}</Notice>}
                {sold ? (
                    <>
                        <Notice tone={sold.status === 'paid' ? 'success' : 'attention'}>
                            {sold.status === 'paid' ? `Paid ${kes(sold.totalKes)}.` : 'The M-Pesa prompt went to their phone; the seats are held while they pay.'} The ticket is texted to {sold.contactPhone || 'them'}.
                        </Notice>
                        <p className="text-3xl font-bold tracking-[0.3em]">{sold.code}</p>
                        <p className="text-sm">{sold.seats.map((s) => `Seat ${s.seat}: ${s.passengerName}`).join(' · ')}</p>
                    </>
                ) : (
                    <>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className={label}>Boards at</label>
                                <Select value={from} onChange={(e) => setFrom(e.target.value)}>
                                    {trip.stops.slice(0, -1).map((s) => <option key={s.stageId} value={s.stageId}>{s.name} {time(s.at)}</option>)}
                                </Select>
                            </div>
                            <div>
                                <label className={label}>Gets off at</label>
                                <Select value={to} onChange={(e) => setTo(e.target.value)}>
                                    {trip.stops.slice(1).map((s) => <option key={s.stageId} value={s.stageId}>{s.name} {time(s.at)}</option>)}
                                </Select>
                            </div>
                        </div>
                        {fi >= ti && <Notice tone="attention">They must get off after where they board.</Notice>}
                        {!seats.length && (
                            <div>
                                <label className={label}>How many seats (given in order)</label>
                                <Input type="number" min={1} max={10} value={many} onChange={(e) => { const v = Math.max(1, Math.min(10, Number(e.target.value) || 1)); setMany(v); setNames(Array.from({ length: v }, (_, i) => names[i] ?? '')) }} />
                            </div>
                        )}
                        {Array.from({ length: n }).map((_, i) => (
                            <div key={i}>
                                <label className={label}>{seats[i] ? `Seat ${seats[i]}` : `Passenger ${i + 1}`}: name as on their ID</label>
                                <Input value={names[i] ?? ''} onChange={(e) => setNames(Array.from({ length: n }, (_, k) => (k === i ? e.target.value : names[k] ?? '')))} />
                            </div>
                        ))}
                        <div>
                            <label className={label}>They pay</label>
                            <Select value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'mpesa')}>
                                <option value="cash">Cash at the counter</option>
                                <option value="mpesa">M-Pesa prompt to their phone</option>
                            </Select>
                        </div>
                        <div>
                            <label className={label}>{method === 'mpesa' ? 'Their M-Pesa number' : 'Their phone, for the ticket by SMS'}</label>
                            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" />
                        </div>
                        {method === 'cash' && <p className="text-xs text-ink-faint">Cash never passes through Kastaem: no fee, and it isn&apos;t in your Kastaem earnings.</p>}
                    </>
                )}
            </DialogBody>
            <DialogActions>
                {sold ? (
                    <Button color="dark/zinc" onClick={() => onClose(true)}>Done</Button>
                ) : (
                    <>
                        <Button plain onClick={() => onClose(false)}>Cancel</Button>
                        <Button color="dark/zinc" disabled={sell.isPending || fi >= ti || names.slice(0, n).some((x) => (x ?? '').trim().length < 2) || (method === 'mpesa' && phone.replace(/\D/g, '').length < 9)} onClick={() => sell.mutate()}>
                            {method === 'cash' ? 'Take the cash and issue the ticket' : 'Send the M-Pesa prompt'}
                        </Button>
                    </>
                )}
            </DialogActions>
        </Dialog>
    )
}

function CancelTripDialog({ trip, onClose }: { trip: TripDetail; onClose: (v?: TripDetail) => void }) {
    const [reason, setReason] = useState('')
    const [error, setError] = useState<string | null>(null)
    const cancel = useMutation({ mutationFn: () => bookingsApi.cancelTrip(trip.id, reason.trim()), onSuccess: (v) => onClose(v), onError: (e) => setError(msg(e)) })
    return (
        <Dialog open onClose={() => onClose()}>
            <DialogTitle>Cancel this trip?</DialogTitle>
            <DialogBody className="space-y-3">
                {error && <Notice tone="error">{error}</Notice>}
                <p className="text-sm">All {trip.passengers.length} booked passengers get everything back, Kastaem&apos;s fee included, the way they paid (cash sales are marked to repay at the counter). They are told by the app or SMS.</p>
                <label className={label}>Why (passengers see this)</label>
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. The bus broke down" />
            </DialogBody>
            <DialogActions>
                <Button plain onClick={() => onClose()}>Keep it</Button>
                <Button color="red" disabled={reason.trim().length < 3 || cancel.isPending} onClick={() => cancel.mutate()}>Cancel the trip and refund</Button>
            </DialogActions>
        </Dialog>
    )
}

function MoveDialog({ trip, onClose }: { trip: TripDetail; onClose: (v?: TripDetail) => void }) {
    const local = (d: string) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) }
    const [at, setAt] = useState(local(trip.departsAt))
    const [error, setError] = useState<string | null>(null)
    const move = useMutation({ mutationFn: () => bookingsApi.editTrip(trip.id, { departsAt: new Date(at).toISOString() }), onSuccess: (v) => onClose(v), onError: (e) => setError(msg(e)) })
    return (
        <Dialog open onClose={() => onClose()}>
            <DialogTitle>Move the departure</DialogTitle>
            <DialogBody className="space-y-3">
                {error && <Notice tone="error">{error}</Notice>}
                <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
                <p className="text-sm text-ink-soft">Passengers are told. Because you moved it, any of them may cancel for a full refund, whatever your rules.</p>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={() => onClose()}>Cancel</Button>
                <Button color="dark/zinc" disabled={move.isPending} onClick={() => move.mutate()}>Move it</Button>
            </DialogActions>
        </Dialog>
    )
}

function AddTripDialog({ onClose }: { onClose: () => void }) {
    const qc = useQueryClient()
    const routes = useQuery({ queryKey: ['transport', 'routes'], queryFn: transportApi.routes })
    const vehicles = useQuery({ queryKey: ['transport', 'vehicles'], queryFn: transportApi.vehicles })
    const [b, setB] = useState({ routeId: '', direction: 'forward', at: '', vehicleId: '', extraKes: 0, vipExtraKes: 0 })
    const [error, setError] = useState<string | null>(null)
    const add = useMutation({
        mutationFn: () => bookingsApi.addTrip({ routeId: b.routeId, direction: b.direction, departsAt: new Date(b.at).toISOString(), vehicleId: b.vehicleId || null, extraKes: b.extraKes, vipExtraKes: b.vipExtraKes }),
        onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); onClose() },
        onError: (e) => setError(msg(e)),
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>An extra trip</DialogTitle>
            <DialogBody className="space-y-3">
                {error && <Notice tone="error">{error}</Notice>}
                <RouteDirection routes={routes.data ?? []} routeId={b.routeId} direction={b.direction} onChange={(routeId, direction) => setB({ ...b, routeId, direction })} />
                <div>
                    <label className={label}>Leaves</label>
                    <Input type="datetime-local" value={b.at} onChange={(e) => setB({ ...b, at: e.target.value })} />
                </div>
                <div>
                    <label className={label}>Vehicle</label>
                    <Select value={b.vehicleId} onChange={(e) => setB({ ...b, vehicleId: e.target.value })}>
                        <option value="">Pick later</option>
                        {vehicles.data?.filter((v) => v.status === 'active').map((v) => <option key={v.id} value={v.id}>{v.plateShown} · {v.seats} seats</option>)}
                    </Select>
                </div>
                <Extras extraKes={b.extraKes} vipExtraKes={b.vipExtraKes} onChange={(extraKes, vipExtraKes) => setB({ ...b, extraKes, vipExtraKes })} />
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>Cancel</Button>
                <Button color="dark/zinc" disabled={!b.routeId || !b.at || add.isPending} onClick={() => add.mutate()}>Add the trip</Button>
            </DialogActions>
        </Dialog>
    )
}

function RouteDirection({ routes, routeId, direction, onChange }: { routes: { id: string; name: string; from?: string | null; to?: string | null }[]; routeId: string; direction: string; onChange: (r: string, d: 'forward' | 'reverse') => void }) {
    return (
        <div className="grid grid-cols-2 gap-3">
            <div>
                <label className={label}>Route</label>
                <Select value={routeId} onChange={(e) => onChange(e.target.value, direction as 'forward' | 'reverse')}>
                    <option value="">Pick a route</option>
                    {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
            </div>
            <div>
                <label className={label}>Direction</label>
                <Select value={direction} onChange={(e) => onChange(routeId, e.target.value as 'forward' | 'reverse')}>
                    <option value="forward">From the first stage</option>
                    <option value="reverse">From the last stage (the way back)</option>
                </Select>
            </div>
        </div>
    )
}

function Extras({ extraKes, vipExtraKes, onChange }: { extraKes: number; vipExtraKes: number; onChange: (e: number, v: number) => void }) {
    return (
        <div className="grid grid-cols-2 gap-3">
            <div>
                <label className={label}>On top of the fare (KES, may be negative)</label>
                <Input type="number" value={extraKes} onChange={(e) => onChange(Number(e.target.value) || 0, vipExtraKes)} />
            </div>
            <div>
                <label className={label}>Extra for VIP seats (KES)</label>
                <Input type="number" min={0} value={vipExtraKes} onChange={(e) => onChange(extraKes, Number(e.target.value) || 0)} />
            </div>
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Finding a booking
// ---------------------------------------------------------------------------------

function FindBooking({ o }: { o: BookingOverview }) {
    const [term, setTerm] = useState('')
    const [status, setStatus] = useState('')
    const [open, setOpen] = useState<string | null>(null)
    const list = useQuery({ queryKey: [...KEY, 'list', term, status], queryFn: () => bookingsApi.list({ q: term.trim().length >= 2 ? term.trim() : undefined, status: status || undefined }), ...FRESH })
    return (
        <Panel
            title="Bookings"
            actions={
                <div className="flex gap-2">
                    <div className="relative">
                        <MagnifyingGlassIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-ink-faint" />
                        <Input className="w-72 pl-8" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Code, name or phone" />
                    </div>
                    <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
                        <option value="">Any status</option>
                        {Object.entries(BOOKING_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </Select>
                </div>
            }
        >
            {list.isLoading && <LoadingRows />}
            {list.error && <Notice tone="error">{msg(list.error)}</Notice>}
            {list.data && list.data.length === 0 && <EmptyState title="No bookings found" />}
            {list.data && list.data.length > 0 && (
                <table className="w-full text-sm">
                    <thead className="text-left text-ink-faint">
                        <tr><th className="py-2">Code</th><th>Who</th><th>Trip</th><th>Seats</th><th className="text-right">Paid</th><th /></tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                        {list.data.map((b) => (
                            <tr key={b.id} className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40" onClick={() => setOpen(b.id)}>
                                <td className="py-2 font-mono font-semibold">{b.code}</td>
                                <td>{b.contactName}<span className="block text-xs text-ink-faint">{b.contactPhone}{b.soldAtOffice ? ' · counter' : ''}</span></td>
                                <td>{b.from} → {b.to}<span className="block text-xs text-ink-faint">{when(b.tripDepartsAt)}</span></td>
                                <td>{b.seats}</td>
                                <td className="text-right tabular-nums">{kes(b.amountKes)}<span className="block text-xs text-ink-faint">{METHOD_LABEL[b.method] ?? b.method}{Number(b.refundedKes) > 0 ? ` · ${kes(b.refundedKes)} back` : ''}</span></td>
                                <td className="text-right"><Badge color={BOOKING_STATUS[b.status].color}>{BOOKING_STATUS[b.status].label}</Badge></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {open && <BookingDialog id={open} canAct={o.permissions.tickets} onClose={() => { setOpen(null); list.refetch() }} />}
        </Panel>
    )
}

function BookingDialog({ id, canAct, onClose }: { id: string; canAct: boolean; onClose: () => void }) {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: [...KEY, 'booking', id], queryFn: () => bookingsApi.booking(id), ...FRESH })
    const [cancelling, setCancelling] = useState(false)
    const [reason, setReason] = useState('')
    const [percent, setPercent] = useState(100)
    const [moving, setMoving] = useState<string | null>(null)
    const [to, setTo] = useState('')
    const [error, setError] = useState<string | null>(null)
    const b = q.data
    const cancel = useMutation({
        mutationFn: () => bookingsApi.cancel(id, reason.trim(), percent),
        onSuccess: (v) => { qc.setQueryData([...KEY, 'booking', id], v); qc.invalidateQueries({ queryKey: KEY }); setCancelling(false); setError(null) },
        onError: (e) => setError(msg(e)),
    })
    const seat = useMutation({
        mutationFn: () => bookingsApi.changeSeat(id, moving!, to.trim()),
        onSuccess: (v) => { qc.setQueryData([...KEY, 'booking', id], v); qc.invalidateQueries({ queryKey: KEY }); setMoving(null); setTo(''); setError(null) },
        onError: (e) => setError(msg(e)),
    })
    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>{b ? `Ticket ${b.code}` : 'Booking'}</DialogTitle>
            <DialogBody className="space-y-3 text-sm">
                {q.isLoading && <LoadingRows />}
                {error && <Notice tone="error">{error}</Notice>}
                {b && (
                    <>
                        <div className="flex items-center gap-2">
                            <Badge color={BOOKING_STATUS[b.status].color}>{BOOKING_STATUS[b.status].label}</Badge>
                            {b.tripStatus === 'cancelled' && <Badge color="red">Trip cancelled</Badge>}
                        </div>
                        <dl className="grid grid-cols-[10rem_1fr] gap-y-1.5">
                            <dt className="text-ink-faint">Trip</dt><dd>{b.from.name} → {b.to.name} · {when(b.from.at ?? b.tripDepartsAt)}</dd>
                            <dt className="text-ink-faint">Vehicle</dt><dd>{b.plateShown ?? '—'}</dd>
                            {b.seats.map((s) => (
                                <div key={s.seat} className="contents">
                                    <dt className="text-ink-faint">Seat {s.seat}{s.vip ? ' · VIP' : ''}</dt>
                                    <dd>
                                        {s.passengerName} · {kes(s.priceKes)}{s.boardedAt ? ` · on board ${time(s.boardedAt)}` : ''}
                                        {canAct && b.status === 'paid' && b.tripStatus === 'scheduled' && !s.boardedAt && <Button plain className="ml-2" onClick={() => setMoving(s.seat)}>Move</Button>}
                                    </dd>
                                </div>
                            ))}
                            <dt className="text-ink-faint">Paid</dt><dd>{kes(b.totalKes)} · {METHOD_LABEL[b.method] ?? b.method}{b.paidAt ? ` · ${when(b.paidAt)}` : ''}</dd>
                            {b.contactPhone && (<><dt className="text-ink-faint">Contact</dt><dd>{b.contactName} · {b.contactPhone}</dd></>)}
                            {b.cancelReason && (<><dt className="text-ink-faint">Cancelled</dt><dd>{b.cancelReason} ({b.cancelledBy})</dd></>)}
                            {b.refund && (<><dt className="text-ink-faint">Refund</dt><dd>{kes(b.refund.amountKes)} ({b.refund.percent}%) · {b.refund.status === 'sent' ? `sent${b.refund.method ? ` by ${METHOD_LABEL[b.refund.method] ?? b.refund.method}` : ''}` : 'on its way'}</dd></>)}
                            {b.failure && (<><dt className="text-ink-faint">Why it failed</dt><dd>{b.failure}</dd></>)}
                        </dl>
                        {moving && (
                            <div className="flex items-end gap-2 rounded-lg border border-line p-3">
                                <div className="flex-1">
                                    <label className={label}>Move seat {moving} to</label>
                                    <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Seat number, same class" />
                                </div>
                                <Button plain onClick={() => setMoving(null)}>Cancel</Button>
                                <Button color="dark/zinc" disabled={!to.trim() || seat.isPending} onClick={() => seat.mutate()}>Move</Button>
                            </div>
                        )}
                        {cancelling && (
                            <div className="space-y-2 rounded-lg border border-line p-3">
                                <label className={label}>Why (the passenger sees this)</label>
                                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
                                <label className={label}>What comes back</label>
                                <Select value={String(percent)} onChange={(e) => setPercent(Number(e.target.value))}>
                                    {[100, 75, 50, 25, 0].map((p) => <option key={p} value={p}>{p}% {p === 100 ? '(everything, Kastaem’s fee included)' : ''}</option>)}
                                </Select>
                                <p className="text-xs text-ink-faint">It goes back the way they paid. Your share comes out of your earnings for this booking, or your wallet once it has been paid out.</p>
                            </div>
                        )}
                    </>
                )}
            </DialogBody>
            <DialogActions>
                {b && canAct && (b.status === 'paid' || b.status === 'held') && !cancelling && <Button plain className="text-red-700" onClick={() => setCancelling(true)}>Cancel the booking</Button>}
                {cancelling && <Button color="red" disabled={reason.trim().length < 3 || cancel.isPending} onClick={() => cancel.mutate()}>Cancel and refund {percent}%</Button>}
                <Button color="dark/zinc" onClick={onClose}>Done</Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Departures that repeat
// ---------------------------------------------------------------------------------

function Departures() {
    const q = useQuery({ queryKey: [...KEY, 'schedules'], queryFn: bookingsApi.schedules, ...FRESH })
    const [editing, setEditing] = useState<Schedule | 'new' | null>(null)
    return (
        <Panel
            title="Departures"
            actions={<Button color="dark/zinc" onClick={() => setEditing('new')}><PlusIcon data-slot="icon" />Add a departure</Button>}
        >
            <p className="mb-3 text-sm text-ink-soft">Each departure makes a trip on the days it runs, as far ahead as passengers may book. Give each stop a time on the route (Routes and fares) so passengers see when they board.</p>
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {q.data && q.data.length === 0 && <EmptyState title="No departures yet" text="For example: Nairobi to Mombasa daily at 08:00, and Mombasa to Nairobi at 21:00." />}
            {q.data && q.data.length > 0 && (
                <table className="w-full text-sm">
                    <thead className="text-left text-ink-faint"><tr><th className="py-2">Leaves</th><th>Trip</th><th>Days</th><th>Vehicle</th><th>Price</th><th /></tr></thead>
                    <tbody className="divide-y divide-line">
                        {q.data.map((s) => (
                            <tr key={s.id} className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40" onClick={() => setEditing(s)}>
                                <td className="py-2 font-semibold tabular-nums">{s.departsTime}</td>
                                <td>{s.from} → {s.to}<span className="block text-xs text-ink-faint">{s.routeName}</span></td>
                                <td className="text-xs">{s.days.length === 7 ? 'Every day' : s.days.map((d) => DAY_LABEL[d - 1]).join(', ')}</td>
                                <td>{s.plateShown ?? (s.seats ? `${s.seats} seats` : '—')}</td>
                                <td className="text-xs">{s.extraKes ? `Fare ${s.extraKes > 0 ? '+' : ''}${s.extraKes}` : 'Route fare'}{s.vipExtraKes ? ` · VIP +${s.vipExtraKes}` : ''}</td>
                                <td className="text-right">
                                    {!s.active && <Badge color="zinc">Paused</Badge>}
                                    {s.missingFares > 0 && <Badge color="amber" className="ml-1">{s.missingFares} stretches with no fare</Badge>}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {editing && <ScheduleDialog schedule={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
        </Panel>
    )
}

function ScheduleDialog({ schedule, onClose }: { schedule: Schedule | null; onClose: () => void }) {
    const qc = useQueryClient()
    const routes = useQuery({ queryKey: ['transport', 'routes'], queryFn: transportApi.routes })
    const vehicles = useQuery({ queryKey: ['transport', 'vehicles'], queryFn: transportApi.vehicles })
    const [s, setS] = useState<ScheduleInput>({
        routeId: schedule?.routeId ?? '',
        direction: schedule?.direction ?? 'forward',
        departsTime: schedule?.departsTime ?? '08:00',
        days: schedule?.days ?? [1, 2, 3, 4, 5, 6, 7],
        vehicleId: schedule?.vehicleId ?? null,
        seats: schedule?.seats ?? null,
        extraKes: schedule?.extraKes ?? 0,
        vipExtraKes: schedule?.vipExtraKes ?? 0,
        startsOn: schedule?.startsOn ?? null,
        endsOn: schedule?.endsOn ?? null,
        active: schedule?.active ?? true,
    })
    const [error, setError] = useState<string | null>(null)
    const save = useMutation({
        mutationFn: () => (schedule ? bookingsApi.editSchedule(schedule.id, s) : bookingsApi.addSchedule(s)),
        onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); onClose() },
        onError: (e) => setError(msg(e)),
    })
    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>{schedule ? 'Change the departure' : 'A departure'}</DialogTitle>
            <DialogBody className="space-y-3">
                {error && <Notice tone="error">{error}</Notice>}
                <RouteDirection routes={routes.data ?? []} routeId={s.routeId} direction={s.direction} onChange={(routeId, direction) => setS({ ...s, routeId, direction })} />
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className={label}>Leaves at (Kenyan time)</label>
                        <Input type="time" value={s.departsTime} onChange={(e) => setS({ ...s, departsTime: e.target.value })} />
                    </div>
                    <div>
                        <label className={label}>Vehicle (its seat map)</label>
                        <Select value={s.vehicleId ?? ''} onChange={(e) => setS({ ...s, vehicleId: e.target.value || null })}>
                            <option value="">Pick on the day</option>
                            {vehicles.data?.filter((v) => v.status !== 'retired').map((v) => <option key={v.id} value={v.id}>{v.plateShown} · {v.seats} seats</option>)}
                        </Select>
                    </div>
                </div>
                {!s.vehicleId && (
                    <div>
                        <label className={label}>Seats to sell until a vehicle is picked</label>
                        <Input type="number" min={1} max={90} value={s.seats ?? ''} onChange={(e) => setS({ ...s, seats: e.target.value ? Number(e.target.value) : null })} placeholder="e.g. 49" />
                    </div>
                )}
                <div>
                    <label className={label}>Runs on</label>
                    <div className="flex flex-wrap gap-1.5">
                        {DAY_LABEL.map((d, i) => {
                            const on = s.days.includes(i + 1)
                            return (
                                <button key={d} type="button" onClick={() => setS({ ...s, days: on ? s.days.filter((x) => x !== i + 1) : [...s.days, i + 1].sort() })}
                                    className={`rounded-full px-3 py-1 text-sm ring-1 ${on ? 'bg-primary text-white ring-primary' : 'ring-line'}`}>
                                    {d}
                                </button>
                            )
                        })}
                    </div>
                </div>
                <Extras extraKes={s.extraKes} vipExtraKes={s.vipExtraKes} onChange={(extraKes, vipExtraKes) => setS({ ...s, extraKes, vipExtraKes })} />
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className={label}>From (optional)</label>
                        <Input type="date" value={s.startsOn ?? ''} onChange={(e) => setS({ ...s, startsOn: e.target.value || null })} />
                    </div>
                    <div>
                        <label className={label}>Until (optional)</label>
                        <Input type="date" value={s.endsOn ?? ''} onChange={(e) => setS({ ...s, endsOn: e.target.value || null })} />
                    </div>
                </div>
                {schedule && (
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={s.active} onChange={(e) => setS({ ...s, active: e.target.checked })} />
                        Running (untick to pause: trips nobody has booked are taken down)
                    </label>
                )}
                {schedule && <p className="text-xs text-ink-faint">Saving remakes the trips ahead that nobody has booked yet. Trips with bookings keep their time; move them one by one under Trips.</p>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>Cancel</Button>
                <Button color="dark/zinc" disabled={!s.routeId || !s.days.length || save.isPending} onClick={() => save.mutate()}>Save</Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Seat maps
// ---------------------------------------------------------------------------------

function SeatMaps() {
    const q = useQuery({ queryKey: [...KEY, 'seatmaps'], queryFn: bookingsApi.seatMaps, ...FRESH })
    const [editing, setEditing] = useState<SeatMapVehicle | null>(null)
    return (
        <Panel title="Seat maps">
            <p className="mb-3 text-sm text-ink-soft">How each vehicle&apos;s seats are laid out and numbered, as passengers see it when they pick a seat. Without one, seats are numbered 2 + 2 in order.</p>
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {q.data && q.data.vehicles.length === 0 && <EmptyState title="No vehicles yet" text="Add vehicles under Fleet first." />}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {q.data?.vehicles.map((v) => (
                    <button key={v.id} type="button" onClick={() => setEditing(v)} className="rounded-xl border border-line p-4 text-left hover:border-primary">
                        <p className="font-semibold">{v.plateShown}</p>
                        <p className="text-sm text-ink-soft">{v.seatCount} seats{v.layout.vip.length ? ` · ${v.layout.vip.length} VIP` : ''} · {v.hasSeatMap ? 'Seat map set' : 'Numbered in order'}</p>
                    </button>
                ))}
            </div>
            {editing && q.data && <SeatMapDialog vehicle={editing} templates={q.data.templates} onClose={() => { setEditing(null); q.refetch() }} />}
        </Panel>
    )
}

function SeatMapDialog({ vehicle, templates, onClose }: { vehicle: SeatMapVehicle; templates: { key: string; name: string; layout: SeatLayout }[]; onClose: () => void }) {
    const [layout, setLayout] = useState<SeatLayout>(vehicle.layout)
    const [mode, setMode] = useState<'vip' | 'rename' | 'gap'>('vip')
    const [error, setError] = useState<string | null>(null)
    const count = layout.rows.flat().filter(Boolean).length
    const save = useMutation({ mutationFn: () => bookingsApi.saveSeatMap(vehicle.id, layout), onSuccess: onClose, onError: (e) => setError(msg(e)) })
    const reset = useMutation({ mutationFn: () => bookingsApi.deleteSeatMap(vehicle.id), onSuccess: onClose, onError: (e) => setError(msg(e)) })
    const renumber = (l: SeatLayout): SeatLayout => {
        let k = 0
        const map = new Map<string, string>()
        const r = l.rows.map((row) => row.map((c) => { if (!c) return null; k += 1; map.set(c, String(k)); return String(k) }))
        return { rows: r, vip: l.vip.map((v) => map.get(v)).filter((x): x is string => !!x) }
    }
    const onSeat = (seat: string) => {
        if (mode === 'vip') setLayout({ ...layout, vip: layout.vip.includes(seat) ? layout.vip.filter((v) => v !== seat) : [...layout.vip, seat] })
        else if (mode === 'gap') setLayout({ rows: layout.rows.map((r) => r.map((c) => (c === seat ? null : c))), vip: layout.vip.filter((v) => v !== seat) })
        else {
            const name = window.prompt(`Rename seat ${seat}`, seat)?.trim()
            if (!name || name === seat) return
            if (layout.rows.flat().includes(name)) { setError(`There is already a seat ${name}`); return }
            setLayout({ rows: layout.rows.map((r) => r.map((c) => (c === seat ? name.slice(0, 4) : c))), vip: layout.vip.map((v) => (v === seat ? name.slice(0, 4) : v)) })
        }
    }
    // A new row like the last one (same aisle), numbered on from the rest
    const addRow = () => {
        const last = layout.rows[layout.rows.length - 1] ?? ['x', 'x', null, 'x', 'x']
        const taken = new Set(layout.rows.flat().filter(Boolean))
        let k = Math.max(0, ...[...taken].map((c) => Number(c)).filter(Number.isFinite))
        const next = () => { do { k += 1 } while (taken.has(String(k))); return String(k) }
        setLayout({ rows: [...layout.rows, last.map((c) => (c ? next() : null))], vip: layout.vip })
    }
    return (
        <Dialog open onClose={onClose} size="3xl">
            <DialogTitle>{vehicle.plateShown}: seat map</DialogTitle>
            <DialogBody className="space-y-4">
                {error && <Notice tone="error">{error}</Notice>}
                <div className="flex flex-wrap items-end gap-3">
                    <div>
                        <label className={label}>Start from</label>
                        <Select value="" onChange={(e) => { const t = templates.find((x) => x.key === e.target.value); if (t) setLayout(t.layout) }} className="w-80">
                            <option value="">Pick a layout…</option>
                            {templates.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
                        </Select>
                    </div>
                    <div>
                        <label className={label}>Tapping a seat</label>
                        <Select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="w-64">
                            <option value="vip">Makes it VIP (or not)</option>
                            <option value="rename">Renames it (e.g. 1A)</option>
                            <option value="gap">Removes it (a door or gap)</option>
                        </Select>
                    </div>
                    <Button plain onClick={addRow}>Add a row</Button>
                    <Button plain onClick={() => setLayout(renumber(layout))}>Number 1, 2, 3… again</Button>
                    <Button plain onClick={() => { const rows = layout.rows.slice(0, -1); const left = new Set(rows.flat()); setLayout({ rows, vip: layout.vip.filter((v) => left.has(v)) }) }} disabled={layout.rows.length <= 1}>Remove the last row</Button>
                </div>
                <div className="flex flex-wrap items-start gap-6">
                    <SeatGrid layout={layout} state={(s) => ({ vip: layout.vip.includes(s) })} onSeat={onSeat} />
                    <div className="text-sm">
                        <p><strong>{count}</strong> seats{layout.vip.length ? `, ${layout.vip.length} VIP` : ''}.</p>
                        <p className="text-ink-soft">The vehicle is registered for {vehicle.seats}.</p>
                        {count > vehicle.seats && <Notice tone="attention" className="mt-2">More seats than the vehicle is registered for.</Notice>}
                        <p className="mt-3 max-w-xs text-xs text-ink-faint">Saving updates trips ahead that nobody has booked. VIP seats cost the departure&apos;s VIP extra on top.</p>
                    </div>
                </div>
            </DialogBody>
            <DialogActions>
                {vehicle.hasSeatMap && <Button plain onClick={() => reset.mutate()}>Number in order instead</Button>}
                <Button plain onClick={onClose}>Cancel</Button>
                <Button color="dark/zinc" disabled={save.isPending || count === 0 || count > vehicle.seats} onClick={() => save.mutate()}>Save the seat map</Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Booking rules
// ---------------------------------------------------------------------------------

function Rules({ o }: { o: BookingOverview }) {
    const qc = useQueryClient()
    const [s, setS] = useState<BookingSettings>(o.settings)
    const [error, setError] = useState<string | null>(null)
    const [saved, setSaved] = useState(false)
    const rules = s.cancelRules.filter((r) => !r.kastaem)
    const setRules = (r: CancelRule[]) => setS({ ...s, cancelRules: r })
    const save = useMutation({
        mutationFn: () => bookingsApi.saveSettings({ ...s, cancelRules: rules.map(({ hoursBefore, refundPercent }) => ({ hoursBefore, refundPercent })) }),
        onSuccess: (v) => { setS(v); setSaved(true); setError(null); qc.invalidateQueries({ queryKey: KEY }) },
        onError: (e) => { setError(msg(e)); setSaved(false) },
    })
    return (
        <Panel title="Booking rules">
            <div className="max-w-2xl space-y-4">
                {error && <Notice tone="error">{error}</Notice>}
                {saved && <Notice tone="success" onDismiss={() => setSaved(false)}>Saved.</Notice>}
                <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
                    Passengers can book seats ahead on Kastaem
                </label>
                <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={s.seatSelection} onChange={(e) => setS({ ...s, seatSelection: e.target.checked })} />
                    They pick their own seats on the seat map (otherwise seats are given in order)
                </label>
                <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={s.allowSeatChange} onChange={(e) => setS({ ...s, allowSeatChange: e.target.checked })} />
                    They may change seat themselves before the trip (same class only)
                </label>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className={label}>Book up to (days ahead)</label>
                        <Input type="number" min={1} max={90} value={s.bookAheadDays} onChange={(e) => setS({ ...s, bookAheadDays: Number(e.target.value) || 1 })} />
                    </div>
                    <div>
                        <label className={label}>Online sales close (minutes before)</label>
                        <Input type="number" min={0} max={720} value={s.closesMinutesBefore} onChange={(e) => setS({ ...s, closesMinutesBefore: Number(e.target.value) || 0 })} />
                    </div>
                </div>
                <div>
                    <p className={label}>If the passenger cancels</p>
                    <p className="mb-2 text-xs text-ink-faint">
                        Kastaem&apos;s rule comes first: {o.kastaem.fullRefundHours} hours or more before departure, everything comes back. Closer than that, your rules apply; later than all of them, nothing comes back. If you cancel or move the trip, they get everything back.
                    </p>
                    <div className="space-y-2">
                        {rules.map((r, i) => (
                            <div key={i} className="flex items-center gap-2 text-sm">
                                <Input type="number" className="w-24" min={0} max={720} value={r.hoursBefore} onChange={(e) => setRules(rules.map((x, k) => (k === i ? { ...x, hoursBefore: Number(e.target.value) || 0 } : x)))} />
                                <span>hours or more before:</span>
                                <Input type="number" className="w-24" min={0} max={100} value={r.refundPercent} onChange={(e) => setRules(rules.map((x, k) => (k === i ? { ...x, refundPercent: Number(e.target.value) || 0 } : x)))} />
                                <span>% back</span>
                                <Button plain onClick={() => setRules(rules.filter((_, k) => k !== i))}>✕</Button>
                            </div>
                        ))}
                        {rules.length < 6 && <Button plain onClick={() => setRules([...rules, { hoursBefore: 2, refundPercent: 50 }])}><PlusIcon data-slot="icon" />Add a rule</Button>}
                    </div>
                </div>
                <div>
                    <label className={label}>Terms passengers see (luggage, boarding, ID)</label>
                    <Textarea value={s.terms ?? ''} onChange={(e) => setS({ ...s, terms: e.target.value })} placeholder="e.g. 20 kg of luggage free. Be at the office 30 minutes before departure with your ID." />
                </div>
                <p className="text-xs text-ink-faint">Seats are held {o.kastaem.holdMinutes} minutes while a passenger pays. Booked-seat money is paid to you {o.kastaem.releaseAfterHours} hours after each trip leaves; it goes to the operator, not through owner settlements.</p>
                <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>Save the rules</Button>
            </div>
        </Panel>
    )
}

// ---------------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------------

function Reports() {
    const today = new Date()
    const [from, setFrom] = useState(isoDay(new Date(today.getTime() - 29 * 86_400_000)))
    const [to, setTo] = useState(isoDay(today))
    const q = useQuery({ queryKey: [...KEY, 'reports', from, to], queryFn: () => bookingsApi.reports(from, to), ...FRESH })
    const r = q.data
    return (
        <Panel
            title="Bookings by departure day"
            actions={
                <div className="flex gap-2">
                    <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                    <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
            }
        >
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {r && (
                <div className="space-y-6">
                    <StatGrid items={[{ label: 'Trips', value: r.trips }, { label: 'Trips cancelled', value: r.cancelledTrips }, { label: 'Passengers boarded', value: r.boarded }]} />
                    <table className="w-full text-sm">
                        <thead className="text-left text-ink-faint"><tr><th className="py-2">Route</th><th className="text-right">Trips</th><th className="text-right">Seats sold</th><th className="text-right">Full</th><th className="text-right">After refunds</th></tr></thead>
                        <tbody className="divide-y divide-line">
                            {r.byRoute.map((x) => (
                                <tr key={x.routeName}><td className="py-2">{x.routeName}</td><td className="text-right">{x.trips}</td><td className="text-right">{x.seatsSold} / {x.seatsOffered}</td><td className="text-right">{x.occupancyPercent}%</td><td className="text-right">{kes(x.netKes)}</td></tr>
                            ))}
                        </tbody>
                    </table>
                    <table className="w-full text-sm">
                        <thead className="text-left text-ink-faint"><tr><th className="py-2">Paid by</th><th className="text-right">Bookings</th><th className="text-right">Seats</th><th className="text-right">Taken</th><th className="text-right">Refunded</th></tr></thead>
                        <tbody className="divide-y divide-line">
                            {r.byMethod.map((x) => (
                                <tr key={x.method}><td className="py-2">{METHOD_LABEL[x.method] ?? x.method}</td><td className="text-right">{x.bookings}</td><td className="text-right">{x.seats}</td><td className="text-right">{kes(x.amountKes)}</td><td className="text-right">{kes(x.refundedKes)}</td></tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </Panel>
    )
}
