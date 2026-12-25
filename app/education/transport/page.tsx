'use client'

/**
 * School transport, for the office (backend src/education/transport.rs, docs/education.md).
 *
 * Today: each route's morning and evening trips as the crew run them. Routes: stops in order
 * with their times, the vehicle, and the crew (a driver and an attendant, found by phone
 * number or Kastaem username: the school's own staff or a hired sacco's). Vehicles: the
 * school's buses and any it hires. Children are put on a route and stop from their
 * Guardians dialog (Students), separately for the morning and evening.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowPathIcon, ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from '@heroicons/react/16/solid'
import { TruckIcon } from '@heroicons/react/24/outline'
import { schoolTransportApi, type Route, type RouteBody, type Run, type Stop, type TripToday, type Vehicle, type VehicleBody } from '@/lib/school-transport-api'
import { isEducationInstitution } from '@/lib/roles'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Field, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../components/kastaem-kit'
import { LiveVehicles } from '../../components/live-vehicles'
import { GpsTrackers } from '../../components/gps-trackers'
import { schoolTrackers } from '@/lib/trackers-api'

type Tab = 'today' | 'routes' | 'vehicles'
const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const KEY = ['school-transport']

export default function SchoolTransportPage() {
    return <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>{() => <Transport />}</DesktopPage>
}

function Transport() {
    const [tab, setTab] = useState<Tab>('today')
    const office = useQuery({ queryKey: KEY, queryFn: schoolTransportApi.office, refetchInterval: 60_000 })
    const o = office.data
    const open = o?.trips.filter((t) => t.status === 'open').length ?? 0

    return (
        <div className="space-y-6">
            <PageHeader
                title="School transport"
                description={o ? `${o.dayText}. Routes, buses and today’s trips.` : 'Routes, buses and today’s trips.'}
                actions={
                    <Button outline onClick={() => office.refetch()}>
                        <ArrowPathIcon data-slot="icon" />
                        Refresh
                    </Button>
                }
            />
            {office.error && <Notice tone="error">{msg(office.error, 'Couldn’t load school transport.')}</Notice>}
            <StatGrid
                loading={office.isLoading}
                items={[
                    { label: 'Routes running', value: o?.routes.filter((r) => r.isActive).length ?? 0 },
                    { label: 'Children on the buses', value: o?.riders ?? 0 },
                    { label: 'Trips on the road now', value: open, tone: open > 0 ? 'primary' : 'default' },
                    { label: 'Vehicles', value: o?.vehicles.filter((v) => v.isActive).length ?? 0 },
                ]}
            />
            <Tabs<Tab>
                tabs={[
                    { id: 'today', label: 'Today', count: open },
                    { id: 'routes', label: 'Routes' },
                    { id: 'vehicles', label: 'Vehicles' },
                ]}
                value={tab}
                onChange={setTab}
            />
            {office.isLoading && <LoadingRows />}
            {o && tab === 'today' && open > 0 && <OnTheRoad />}
            {o && tab === 'today' && <Today routes={o.routes} trips={o.trips} />}
            {o && tab === 'routes' && <Routes routes={o.routes} vehicles={o.vehicles} />}
            {o && tab === 'vehicles' && <Vehicles vehicles={o.vehicles} />}
            {o && tab === 'vehicles' && o.vehicles.length > 0 && (
                <GpsTrackers
                    api={schoolTrackers}
                    queryKey={KEY}
                    canManage
                    vehicles={o.vehicles.filter((v) => v.isActive).map((v) => ({ id: v.id, name: v.label ? `${v.registration} (${v.label})` : v.registration }))}
                />
            )}
        </div>
    )
}

function Today({ routes, trips }: { routes: Route[]; trips: TripToday[] }) {
    const [riders, setRiders] = useState<{ route: Route; run: Run } | null>(null)
    if (routes.length === 0)
        return (
            <Panel>
                <EmptyState icon={TruckIcon} title="No routes yet" text="Add the school’s vehicles, then a route with its stops and crew." />
            </Panel>
        )
    return (
        <Panel title="Today’s trips">
            <Table dense>
                <TableHead>
                    <TableRow>
                        <TableHeader>Route</TableHeader>
                        <TableHeader>Morning</TableHeader>
                        <TableHeader>Evening</TableHeader>
                    </TableRow>
                </TableHead>
                <TableBody>
                    {routes
                        .filter((r) => r.isActive)
                        .map((r) => (
                            <TableRow key={r.id}>
                                <TableCell>
                                    <p className="font-medium text-ink">{r.name}</p>
                                    <p className="text-xs text-ink-muted">
                                        {[r.vehicle, r.attendant ? `Attendant ${r.attendant.name}` : 'No attendant', r.driver ? `Driver ${r.driver.name}` : null]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                </TableCell>
                                {(['morning', 'evening'] as Run[]).map((run) => {
                                    const t = trips.find((x) => x.routeId === r.id && x.run === run)
                                    return (
                                        <TableCell key={run}>
                                            {t ? (
                                                <div className="space-y-1">
                                                    <Badge color={t.status === 'open' ? 'sky' : 'green'}>
                                                        {t.status === 'open' ? `On the road since ${t.startedAt}` : `Finished ${t.endedAt ?? ''}`}
                                                    </Badge>
                                                    <p className="text-xs text-ink-muted">
                                                        {t.boarded} of {t.riders} boarded · {t.onBoard} on board · {t.absent} not riding
                                                    </p>
                                                </div>
                                            ) : (
                                                <span className="text-sm text-ink-muted">
                                                    Not started{r[run === 'morning' ? 'morningDeparts' : 'eveningDeparts'] ? ` (leaves ${r[run === 'morning' ? 'morningDeparts' : 'eveningDeparts']})` : ''}
                                                </span>
                                            )}
                                            <button className="mt-1 block text-xs text-primary hover:underline" onClick={() => setRiders({ route: r, run })}>
                                                {r.riders[run]} children
                                            </button>
                                        </TableCell>
                                    )
                                })}
                            </TableRow>
                        ))}
                </TableBody>
            </Table>
            {riders && <RidersDialog route={riders.route} run={riders.run} onClose={() => setRiders(null)} />}
        </Panel>
    )
}

function OnTheRoad() {
    const live = useQuery({ queryKey: [...KEY, 'live'], queryFn: schoolTransportApi.live, refetchInterval: 15_000 })
    return (
        <Panel title="On the road now">
            {live.error && <Notice tone="error">{msg(live.error, 'Couldn’t load where the buses are.')}</Notice>}
            <LiveVehicles
                empty="No bus is on a trip right now."
                items={(live.data ?? []).map((t) => ({
                    id: t.tripId,
                    title: `${t.route}: ${t.run}`,
                    subtitle: [t.vehicle, `${t.onBoard} on board`, `since ${t.startedAt}`].filter(Boolean).join(' · '),
                    position: t.position,
                    warning: t.overLimit > 0 ? `${t.overLimit} readings over ${t.speedLimitKmh} km/h (top ${t.topSpeedKmh} km/h)` : null,
                }))}
            />
            <p className="mt-2 text-xs text-ink-muted">From the crew’s phone while the trip is open. Parents see only their own child’s bus, during their child’s trip.</p>
        </Panel>
    )
}

function RidersDialog({ route, run, onClose }: { route: Route; run: Run; onClose: () => void }) {
    const list = useQuery({ queryKey: [...KEY, 'riders', route.id, run], queryFn: () => schoolTransportApi.riders(route.id, run) })
    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>
                {route.name}: {run}
            </DialogTitle>
            <DialogDescription>Who rides this bus, stop by stop. Put a child on a route from their Guardians dialog in Students.</DialogDescription>
            <DialogBody>
                {list.isLoading && <LoadingRows />}
                {list.error && <Notice tone="error">{msg(list.error, 'Couldn’t load the riders.')}</Notice>}
                {list.data && list.data.riders.length === 0 && <p className="text-sm text-ink-muted">No children on this run yet.</p>}
                {list.data && list.data.riders.length > 0 && (
                    <Table dense>
                        <TableHead>
                            <TableRow>
                                <TableHeader>Stop</TableHeader>
                                <TableHeader>Child</TableHeader>
                                <TableHeader>Class</TableHeader>
                                {run === 'evening' && <TableHeader>At the stop</TableHeader>}
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {list.data.riders.map((x) => (
                                <TableRow key={x.studentId}>
                                    <TableCell>{x.stop}</TableCell>
                                    <TableCell>
                                        {x.name} <span className="text-xs text-ink-muted">{x.admissionNo}</span>
                                    </TableCell>
                                    <TableCell>{x.class ?? '—'}</TableCell>
                                    {run === 'evening' && <TableCell>{x.mayWalkAlone ? 'May walk home alone' : 'Handed to an adult'}</TableCell>}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </DialogBody>
            <DialogActions>
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    )
}

function Routes({ routes, vehicles }: { routes: Route[]; vehicles: Vehicle[] }) {
    const [editing, setEditing] = useState<Route | 'new' | null>(null)
    return (
        <Panel
            title="Routes"
            actions={
                <Button onClick={() => setEditing('new')} disabled={vehicles.length === 0}>
                    <PlusIcon data-slot="icon" />
                    New route
                </Button>
            }
        >
            {vehicles.length === 0 && <Notice>Add a vehicle first (Vehicles tab).</Notice>}
            {routes.length === 0 ? (
                <p className="py-4 text-sm text-ink-muted">No routes yet.</p>
            ) : (
                <Table dense>
                    <TableHead>
                        <TableRow>
                            <TableHeader>Route</TableHeader>
                            <TableHeader>Stops</TableHeader>
                            <TableHeader>Vehicle</TableHeader>
                            <TableHeader>Crew</TableHeader>
                            <TableHeader>Children</TableHeader>
                            <TableHeader />
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {routes.map((r) => (
                            <TableRow key={r.id}>
                                <TableCell>
                                    <p className="font-medium text-ink">{r.name}</p>
                                    <p className="text-xs text-ink-muted">
                                        {r.morningDeparts ? `Morning ${r.morningDeparts}` : 'Morning —'} · {r.eveningDeparts ? `Evening ${r.eveningDeparts}` : 'Evening —'}
                                    </p>
                                    {!r.isActive && <Badge color="zinc">Not running</Badge>}
                                </TableCell>
                                <TableCell className="max-w-xs whitespace-normal text-sm">{r.stops.map((s) => s.name).join(' → ') || '—'}</TableCell>
                                <TableCell>{r.vehicle ?? '—'}</TableCell>
                                <TableCell className="text-sm">
                                    <p>Driver: {r.driver?.name ?? '—'}</p>
                                    <p>Attendant: {r.attendant?.name ?? '—'}</p>
                                </TableCell>
                                <TableCell>
                                    {r.riders.morning} / {r.riders.evening}
                                </TableCell>
                                <TableCell>
                                    <Button plain onClick={() => setEditing(r)}>
                                        Edit
                                    </Button>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
            {editing && <RouteDialog route={editing === 'new' ? null : editing} vehicles={vehicles} onClose={() => setEditing(null)} />}
        </Panel>
    )
}

const blankStop = (): Stop => ({ name: '', morningTime: '', eveningTime: '' })

function RouteDialog({ route, vehicles, onClose }: { route: Route | null; vehicles: Vehicle[]; onClose: () => void }) {
    const qc = useQueryClient()
    const [name, setName] = useState(route?.name ?? '')
    const [vehicleId, setVehicleId] = useState(route?.vehicleId ?? vehicles.find((v) => v.isActive)?.id ?? '')
    // Typed fresh: a phone number or username. Left empty: unchanged on an existing route
    const [driver, setDriver] = useState('')
    const [attendant, setAttendant] = useState('')
    const [morning, setMorning] = useState(route?.morningDeparts ?? '')
    const [evening, setEvening] = useState(route?.eveningDeparts ?? '')
    const [active, setActive] = useState(route?.isActive ?? true)
    const [stops, setStops] = useState<Stop[]>(route?.stops.length ? route.stops.map((s) => ({ ...s, morningTime: s.morningTime ?? '', eveningTime: s.eveningTime ?? '' })) : [blankStop()])
    const [removeCrew, setRemoveCrew] = useState<{ driver: boolean; attendant: boolean }>({ driver: false, attendant: false })
    const [error, setError] = useState<string | null>(null)

    const save = useMutation({
        mutationFn: () => {
            const body: RouteBody = {
                name: name.trim(),
                vehicleId: vehicleId || null,
                morningDeparts: morning,
                eveningDeparts: evening,
                isActive: active,
                stops: stops.filter((s) => s.name.trim()).map((s) => ({ id: s.id, name: s.name.trim(), morningTime: s.morningTime || null, eveningTime: s.eveningTime || null, latitude: s.latitude ?? null, longitude: s.longitude ?? null })),
            }
            if (driver.trim()) body.driver = driver.trim()
            else if (removeCrew.driver) body.driver = ''
            if (attendant.trim()) body.attendant = attendant.trim()
            else if (removeCrew.attendant) body.attendant = ''
            return route ? schoolTransportApi.editRoute(route.id, body) : schoolTransportApi.newRoute(body)
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: KEY })
            onClose()
        },
        onError: (e) => setError(msg(e, 'Couldn’t save the route.')),
    })

    const setStop = (i: number, patch: Partial<Stop>) => setStops((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)))
    const move = (i: number, d: -1 | 1) =>
        setStops((all) => {
            const next = [...all]
            const j = i + d
            if (j < 0 || j >= next.length) return all
            ;[next[i], next[j]] = [next[j], next[i]]
            return next
        })

    const crewField = (label: string, who: 'driver' | 'attendant', value: string, set: (v: string) => void) => {
        const current = route?.[who]
        return (
            <Field>
                <Label>{label}</Label>
                <Input value={value} onChange={(e) => set(e.target.value)} placeholder={current ? `${current.name} (type a phone number or username to change)` : 'Phone number or Kastaem username'} />
                {current && !value && (
                    <label className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
                        <input type="checkbox" checked={removeCrew[who]} onChange={(e) => setRemoveCrew((r) => ({ ...r, [who]: e.target.checked }))} />
                        Take {current.name} off this route
                    </label>
                )}
            </Field>
        )
    }

    return (
        <Dialog open onClose={onClose} size="3xl">
            <DialogTitle>{route ? `Edit ${route.name}` : 'New route'}</DialogTitle>
            <DialogDescription>
                The crew use their own Kastaem accounts: the attendant boards and drops each child in the app, and the guardians are told. A hired sacco’s crew work the same way.
            </DialogDescription>
            <DialogBody className="space-y-4">
                {error && (
                    <Notice tone="error" onDismiss={() => setError(null)}>
                        {error}
                    </Notice>
                )}
                <div className="grid grid-cols-2 gap-4">
                    <Field>
                        <Label>Name</Label>
                        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kileleshwa – Lavington" />
                    </Field>
                    <Field>
                        <Label>Vehicle</Label>
                        <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                            <option value="">No vehicle yet</option>
                            {vehicles.map((v) => (
                                <option key={v.id} value={v.id} disabled={!v.isActive}>
                                    {v.label ? `${v.label} (${v.registration})` : v.registration} · {v.capacity} seats
                                </option>
                            ))}
                        </Select>
                    </Field>
                    {crewField('Driver', 'driver', driver, setDriver)}
                    {crewField('Attendant', 'attendant', attendant, setAttendant)}
                    <Field>
                        <Label>Morning: leaves the first stop</Label>
                        <Input type="time" value={morning} onChange={(e) => setMorning(e.target.value)} />
                    </Field>
                    <Field>
                        <Label>Evening: leaves school</Label>
                        <Input type="time" value={evening} onChange={(e) => setEvening(e.target.value)} />
                    </Field>
                </div>
                <div>
                    <p className="mb-2 text-sm font-medium text-ink">Stops, in the order the morning bus reaches them</p>
                    <div className="space-y-2">
                        {stops.map((s, i) => (
                            <div key={s.id ?? `new-${i}`} className="flex items-center gap-2">
                                <span className="w-6 text-right text-sm tabular-nums text-ink-muted">{i + 1}</span>
                                <Input className="flex-1" value={s.name} onChange={(e) => setStop(i, { name: e.target.value })} placeholder="Stage or estate gate" aria-label={`Stop ${i + 1} name`} />
                                <Input type="time" className="w-32" value={s.morningTime ?? ''} onChange={(e) => setStop(i, { morningTime: e.target.value })} aria-label="Morning time" title="Morning pick-up" />
                                <Input type="time" className="w-32" value={s.eveningTime ?? ''} onChange={(e) => setStop(i, { eveningTime: e.target.value })} aria-label="Evening time" title="Evening drop-off" />
                                <Input
                                    className="w-44"
                                    value={s.latitude != null && s.longitude != null ? `${s.latitude}, ${s.longitude}` : ''}
                                    onChange={(e) => {
                                        const m = e.target.value.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
                                        setStop(i, m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : { latitude: null, longitude: null })
                                    }}
                                    placeholder="Map pin (optional)"
                                    aria-label="Map pin: latitude, longitude"
                                    title="Paste “latitude, longitude” from a map. Left empty, it’s learnt the first time a child gets on or off here."
                                />
                                <Button plain onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                                    <ArrowUpIcon data-slot="icon" />
                                </Button>
                                <Button plain onClick={() => move(i, 1)} disabled={i === stops.length - 1} aria-label="Move down">
                                    <ArrowDownIcon data-slot="icon" />
                                </Button>
                                <Button plain onClick={() => setStops((all) => all.filter((_, j) => j !== i))} aria-label="Remove stop">
                                    <TrashIcon data-slot="icon" />
                                </Button>
                            </div>
                        ))}
                    </div>
                    <Button outline className="mt-2" onClick={() => setStops((all) => [...all, blankStop()])}>
                        <PlusIcon data-slot="icon" />
                        Add a stop
                    </Button>
                    <p className="mt-1 text-xs text-ink-muted">Times: about when the bus is there in the morning, and in the evening. Map pin: paste “latitude, longitude”, or leave it empty and it’s learnt the first time a child gets on or off there; parents get a “bus is a few minutes away” notification once the stop has one.</p>
                </div>
                {route && (
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                        Running (untick to pause the route; the children stay on it)
                    </label>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button onClick={() => save.mutate()} disabled={save.isPending || name.trim().length < 2}>
                    {save.isPending ? 'Saving…' : 'Save route'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function Vehicles({ vehicles }: { vehicles: Vehicle[] }) {
    const [editing, setEditing] = useState<Vehicle | 'new' | null>(null)
    return (
        <Panel
            title="Vehicles"
            actions={
                <Button onClick={() => setEditing('new')}>
                    <PlusIcon data-slot="icon" />
                    Add a vehicle
                </Button>
            }
        >
            {vehicles.length === 0 ? (
                <p className="py-4 text-sm text-ink-muted">No vehicles yet. Add the school’s own buses and any it hires.</p>
            ) : (
                <Table dense>
                    <TableHead>
                        <TableRow>
                            <TableHeader>Registration</TableHeader>
                            <TableHeader>Name</TableHeader>
                            <TableHeader>Seats</TableHeader>
                            <TableHeader>Hired from</TableHeader>
                            <TableHeader />
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {vehicles.map((v) => (
                            <TableRow key={v.id}>
                                <TableCell className="font-mono">
                                    {v.registration} {!v.isActive && <Badge color="zinc">Not in use</Badge>}
                                </TableCell>
                                <TableCell>{v.label ?? '—'}</TableCell>
                                <TableCell>{v.capacity}</TableCell>
                                <TableCell>{v.operatorName ? `${v.operatorName}${v.operatorPhone ? ` · ${v.operatorPhone}` : ''}` : 'The school’s own'}</TableCell>
                                <TableCell>
                                    <Button plain onClick={() => setEditing(v)}>
                                        Edit
                                    </Button>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
            {editing && <VehicleDialog vehicle={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
        </Panel>
    )
}

function VehicleDialog({ vehicle, onClose }: { vehicle: Vehicle | null; onClose: () => void }) {
    const qc = useQueryClient()
    const [f, setF] = useState<VehicleBody>({
        registration: vehicle?.registration ?? '',
        label: vehicle?.label ?? '',
        capacity: vehicle?.capacity ?? 33,
        operatorName: vehicle?.operatorName ?? '',
        operatorPhone: vehicle?.operatorPhone ?? '',
        isActive: vehicle?.isActive ?? true,
    })
    const [error, setError] = useState<string | null>(null)
    const save = useMutation({
        mutationFn: async (): Promise<unknown> => (vehicle ? schoolTransportApi.editVehicle(vehicle.id, f) : schoolTransportApi.newVehicle(f)),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: KEY })
            onClose()
        },
        onError: (e) => setError(msg(e, 'Couldn’t save the vehicle.')),
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{vehicle ? `Edit ${vehicle.registration}` : 'Add a vehicle'}</DialogTitle>
            <DialogBody className="space-y-4">
                {error && (
                    <Notice tone="error" onDismiss={() => setError(null)}>
                        {error}
                    </Notice>
                )}
                <Field>
                    <Label>Registration</Label>
                    <Input value={f.registration} onChange={(e) => setF({ ...f, registration: e.target.value })} placeholder="KCA 123A" />
                </Field>
                <Field>
                    <Label>Name (optional)</Label>
                    <Input value={f.label ?? ''} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Bus 2" />
                </Field>
                <Field>
                    <Label>Seats for children</Label>
                    <Input type="number" min={1} max={90} value={f.capacity ?? ''} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} />
                </Field>
                <Field>
                    <Label>Hired from (leave empty for the school’s own)</Label>
                    <Input value={f.operatorName ?? ''} onChange={(e) => setF({ ...f, operatorName: e.target.value })} placeholder="Sacco or company" />
                </Field>
                <Field>
                    <Label>Their phone</Label>
                    <Input value={f.operatorPhone ?? ''} onChange={(e) => setF({ ...f, operatorPhone: e.target.value })} />
                </Field>
                {vehicle && (
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />
                        In use
                    </label>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button onClick={() => save.mutate()} disabled={save.isPending}>
                    {save.isPending ? 'Saving…' : 'Save'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
