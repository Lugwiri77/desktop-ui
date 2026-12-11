'use client'

/**
 * Parking: a property's spaces, who each belongs to, and which have a car in them now.
 *
 * Administrators add spaces and give them to tenants. The gate frees a space when a
 * visitor's car leaves; a pre-registered visitor's space is marked taken at check-in.
 *
 * Fixed here: units and tenants showed as raw ids, a space could be given to any id typed
 * in, "release" made a tenant's own space look free to everyone (the server now keeps it
 * theirs), and freeing a space asked for no confirmation.
 */

import { Suspense, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/16/solid'
import { TruckIcon } from '@heroicons/react/24/outline'
import { assignParkingSpace, createParkingSpace, getParkingSpaces, getTenantsByProperty, getUnitsByProperty, releaseParkingSpace } from '@/lib/real-estate-api'
import { isAdministrator, type UserInfo } from '@/lib/roles'
import type { ParkingSpace, ParkingSpaceStatus, ParkingSpaceType } from '@/types/real-estate'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../../components/alert'
import { Badge } from '../../../components/badge'
import { Button } from '../../../components/button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../components/dialog'
import { Description, Field, Label } from '../../../components/fieldset'
import { Input, InputGroup } from '../../../components/input'
import { Select } from '../../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/table'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, FullPageSpinner, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../../components/kastaem-kit'
import { message } from '../../../payments/payments-ui'
import { NoProperty, PropertyPicker, useChosenProperty } from '../real-estate-ui'

const canWatch = (u: UserInfo) =>
    !!u.realEstateBusinessSubcategory && (isAdministrator(u.userRole) || u.department?.toLowerCase() === 'security' || u.staffRole === 'Security' || u.staffRole === 'SecurityManager')

export default function ParkingPage() {
    return (
        <DesktopPage allow={canWatch}>
            {(user) => (
                <Suspense>
                    <Parking admin={isAdministrator(user.userRole)} />
                </Suspense>
            )}
        </DesktopPage>
    )
}

const TYPES: { value: ParkingSpaceType; label: string }[] = [
    { value: 'open', label: 'Open' },
    { value: 'covered', label: 'Covered' },
    { value: 'visitor', label: 'Visitor' },
    { value: 'reserved', label: 'Reserved' },
    { value: 'disabled', label: 'Accessible' },
    { value: 'vip', label: 'VIP' },
    { value: 'motorcycle', label: 'Motorcycle' },
    { value: 'loading_bay', label: 'Loading bay' },
]
const typeLabel = (t: string) => TYPES.find((x) => x.value === t)?.label ?? t

const STATUS: Record<ParkingSpaceStatus, { label: string; color: 'lime' | 'red' | 'blue' | 'zinc' }> = {
    available: { label: 'Free', color: 'lime' },
    occupied: { label: 'Car parked', color: 'red' },
    reserved: { label: 'Tenant’s', color: 'blue' },
    under_maintenance: { label: 'Closed', color: 'zinc' },
}

type View = 'all' | 'free' | 'occupied' | 'tenants' | 'visitor'

function Parking({ admin }: { admin: boolean }) {
    const { properties, list, chosen, choose } = useChosenProperty()
    const id = chosen?.id ?? ''
    const [view, setView] = useState<View>('all')
    const [search, setSearch] = useState('')
    const [adding, setAdding] = useState(false)
    const [assigning, setAssigning] = useState<ParkingSpace | null>(null)
    const [freeing, setFreeing] = useState<ParkingSpace | null>(null)

    const spaces = useQuery({ queryKey: ['parking', id], queryFn: () => getParkingSpaces(id), enabled: !!id, refetchInterval: 30_000 })
    const units = useQuery({ queryKey: ['units', id], queryFn: () => getUnitsByProperty(id), enabled: !!id })
    const tenants = useQuery({ queryKey: ['tenants', id], queryFn: () => getTenantsByProperty(id), enabled: !!id })
    const unitNumber = useMemo(() => new Map((units.data ?? []).map((u) => [u.id, u.unitNumber])), [units.data])
    const tenantName = useMemo(() => new Map((tenants.data ?? []).map((t) => [t.id, `${t.firstName} ${t.lastName}`])), [tenants.data])

    if (properties.isLoading) return <FullPageSpinner />
    if (!list.length) {
        return admin ? <NoProperty /> : <EmptyState icon={TruckIcon} title="No properties yet" text="Parking appears here once the business has a property." />
    }

    const all = spaces.data ?? []
    const owned = (s: ParkingSpace) => !!(s.unitId || s.tenantId)
    const owner = (s: ParkingSpace) =>
        [s.unitId && `Unit ${unitNumber.get(s.unitId) ?? '…'}`, s.tenantId && tenantName.get(s.tenantId)].filter(Boolean).join(' · ')
    const match: Record<View, (s: ParkingSpace) => boolean> = {
        all: () => true,
        free: (s) => s.parkingStatus === 'available',
        occupied: (s) => s.parkingStatus === 'occupied',
        tenants: owned,
        visitor: (s) => s.parkingType === 'visitor',
    }
    const q = search.trim().toLowerCase()
    const shown = all
        .filter(match[view])
        .filter((s) => !q || `${s.spaceNumber} ${s.section ?? ''} ${s.floorLevel ?? ''} ${s.currentVehicleRegistration ?? ''} ${owner(s)}`.toLowerCase().includes(q))
        .sort((a, b) => a.spaceNumber.localeCompare(b.spaceNumber, undefined, { numeric: true }))
    const count = (v: View) => all.filter(match[v]).length

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={chosen && list.length > 1 ? chosen.propertyName : 'Property'}
                title="Parking"
                description="Every space, who it belongs to, and which have a car in them now."
                actions={
                    <>
                        <PropertyPicker list={list} chosen={chosen} choose={choose} />
                        {admin && (
                            <Button className="btn-primary" onClick={() => setAdding(true)}>
                                <PlusIcon data-slot="icon" className="size-4" />
                                Add space
                            </Button>
                        )}
                    </>
                }
            />

            {spaces.error && <Notice tone="error">{message(spaces.error, 'Couldn’t load the parking spaces.')}</Notice>}

            <StatGrid
                loading={spaces.isLoading}
                items={[
                    { label: 'Spaces', value: all.length, onClick: () => setView('all') },
                    { label: 'Free now', value: count('free'), tone: 'success', onClick: () => setView('free') },
                    { label: 'Cars parked', value: count('occupied'), onClick: () => setView('occupied') },
                    { label: 'Given to tenants', value: count('tenants'), onClick: () => setView('tenants') },
                ]}
            />

            <Panel>
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <Tabs<View>
                        value={view}
                        onChange={setView}
                        tabs={[
                            { id: 'all', label: 'All', count: all.length },
                            { id: 'free', label: 'Free', count: count('free') },
                            { id: 'occupied', label: 'Car parked', count: count('occupied') },
                            { id: 'tenants', label: 'Tenants’', count: count('tenants') },
                            { id: 'visitor', label: 'Visitor spaces', count: count('visitor') },
                        ]}
                    />
                    <InputGroup className="sm:w-64">
                        <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Space, plate or unit" aria-label="Search" />
                    </InputGroup>
                </div>

                <div className="mt-4">
                    {spaces.isLoading ? (
                        <LoadingRows />
                    ) : !shown.length ? (
                        !spaces.error && (
                            <EmptyState
                                icon={TruckIcon}
                                title={all.length ? 'Nothing here' : 'No parking spaces yet'}
                                text={q ? 'No space matches that search.' : all.length ? 'No spaces in this view.' : admin ? 'Add the property’s spaces to track them.' : 'An administrator adds the spaces.'}
                                action={
                                    !all.length && admin ? (
                                        <Button className="btn-primary" onClick={() => setAdding(true)}>
                                            <PlusIcon data-slot="icon" className="size-4" />
                                            Add space
                                        </Button>
                                    ) : undefined
                                }
                            />
                        )
                    ) : (
                        <Table bleed className="[--gutter:--spacing(6)]">
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Space</TableHeader>
                                    <TableHeader>Kind</TableHeader>
                                    <TableHeader>Belongs to</TableHeader>
                                    <TableHeader>Car</TableHeader>
                                    <TableHeader>Status</TableHeader>
                                    <TableHeader>
                                        <span className="sr-only">Actions</span>
                                    </TableHeader>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {shown.map((s) => (
                                    <TableRow key={s.id}>
                                        <TableCell>
                                            <p className="font-medium text-ink">{s.spaceNumber}</p>
                                            <p className="text-xs text-ink-faint">{[s.floorLevel && `Level ${s.floorLevel}`, s.section].filter(Boolean).join(' · ')}</p>
                                        </TableCell>
                                        <TableCell className="text-ink-muted">{typeLabel(s.parkingType)}</TableCell>
                                        <TableCell className="text-ink">{owned(s) ? owner(s) : <span className="text-ink-faint">Shared</span>}</TableCell>
                                        <TableCell className="font-mono text-sm text-ink">{s.currentVehicleRegistration ?? (s.currentVisitorLogId ? 'Visitor' : '')}</TableCell>
                                        <TableCell>
                                            <Badge color={STATUS[s.parkingStatus]?.color ?? 'zinc'}>{STATUS[s.parkingStatus]?.label ?? s.parkingStatus}</Badge>
                                        </TableCell>
                                        <TableCell className="text-right whitespace-nowrap">
                                            {s.parkingStatus === 'occupied' && (
                                                <Button plain onClick={() => setFreeing(s)}>
                                                    Car left
                                                </Button>
                                            )}
                                            {admin && (
                                                <Button plain onClick={() => setAssigning(s)}>
                                                    {owned(s) ? 'Change' : 'Give to tenant'}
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

            {adding && <AddSpaceDialog propertyId={id} existing={all} onClose={() => setAdding(false)} />}
            {assigning && (
                <AssignDialog
                    space={assigning}
                    tenants={(tenants.data ?? []).filter((t) => t.tenantStatus === 'active')}
                    unitNumber={unitNumber}
                    onClose={() => setAssigning(null)}
                />
            )}
            {freeing && <FreeAlert space={freeing} owned={owned(freeing)} onClose={() => setFreeing(null)} />}
        </div>
    )
}

// ---------- Add a space ----------

function AddSpaceDialog({ propertyId, existing, onClose }: { propertyId: string; existing: ParkingSpace[]; onClose: () => void }) {
    const qc = useQueryClient()
    const [number, setNumber] = useState('')
    const [type, setType] = useState<ParkingSpaceType>('open')
    const [level, setLevel] = useState('')
    const [section, setSection] = useState('')
    const [another, setAnother] = useState(false)

    const add = useMutation({
        mutationFn: async () => {
            const n = number.trim().toUpperCase()
            if (!n) throw new Error('Give the space a number.')
            if (existing.some((s) => s.spaceNumber.toUpperCase() === n)) throw new Error(`There is already a space ${n}.`)
            const r = await createParkingSpace({ propertyId, spaceNumber: n, parkingType: type, floorLevel: level.trim() || undefined, section: section.trim() || undefined })
            if (!r.success) throw new Error(r.message)
            return n
        },
        onSuccess: (n) => {
            qc.invalidateQueries({ queryKey: ['parking', propertyId] })
            if (another) {
                // Ready for the next one: P12 → P13
                setNumber(n.replace(/(\d+)$/, (d) => String(Number(d) + 1).padStart(d.length, '0')))
            } else onClose()
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Add a parking space</DialogTitle>
            <DialogBody className="space-y-4">
                {add.error && <Notice tone="error">{message(add.error, 'Couldn’t add the space.')}</Notice>}
                {add.isSuccess && another && <Notice tone="success">Space {add.data} added.</Notice>}
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                        <Label>Space number</Label>
                        <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="P12" autoFocus />
                    </Field>
                    <Field>
                        <Label>Kind</Label>
                        <Select value={type} onChange={(e) => setType(e.target.value as ParkingSpaceType)}>
                            {TYPES.map((t) => (
                                <option key={t.value} value={t.value}>
                                    {t.label}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field>
                        <Label>Level</Label>
                        <Input value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Basement 1" />
                    </Field>
                    <Field>
                        <Label>Section</Label>
                        <Input value={section} onChange={(e) => setSection(e.target.value)} placeholder="Block A" />
                    </Field>
                </div>
                {type === 'visitor' && <Description>Visitor spaces are for guests; the gate fills them as visitors check in.</Description>}
                <label className="flex items-center gap-2 text-sm text-ink-muted">
                    <input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} />
                    Add another after this one
                </label>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    {another && add.isSuccess ? 'Done' : 'Cancel'}
                </Button>
                <Button className="btn-primary" onClick={() => add.mutate()} disabled={add.isPending}>
                    {add.isPending ? 'Adding…' : 'Add space'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------- Give a space to a tenant ----------

function AssignDialog({
    space,
    tenants,
    unitNumber,
    onClose,
}: {
    space: ParkingSpace
    tenants: { id: string; firstName: string; lastName: string; unitId?: string | null }[]
    unitNumber: Map<string, string>
    onClose: () => void
}) {
    const qc = useQueryClient()
    const [tenantId, setTenantId] = useState(space.tenantId ?? '')
    const sorted = [...tenants].sort((a, b) => (unitNumber.get(a.unitId ?? '') ?? '').localeCompare(unitNumber.get(b.unitId ?? '') ?? '', undefined, { numeric: true }))

    const save = useMutation({
        mutationFn: async (to: string) => {
            const t = tenants.find((x) => x.id === to)
            const r = await assignParkingSpace({ parkingSpaceId: space.id, tenantId: to || undefined, unitId: t?.unitId ?? undefined })
            if (!r.success) throw new Error(r.message)
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['parking', space.propertyId] })
            onClose()
        },
    })
    const owned = !!(space.unitId || space.tenantId)

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Space {space.spaceNumber}</DialogTitle>
            <DialogBody className="space-y-4">
                {save.error && <Notice tone="error">{message(save.error, 'Couldn’t save.')}</Notice>}
                <Field>
                    <Label>Tenant</Label>
                    <Select value={tenantId} onChange={(e) => setTenantId(e.target.value)}>
                        <option value="">Nobody (shared space)</option>
                        {sorted.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.unitId ? `Unit ${unitNumber.get(t.unitId) ?? '…'} · ` : ''}
                                {t.firstName} {t.lastName}
                            </option>
                        ))}
                    </Select>
                    <Description>Only current tenants are listed. The space stays theirs until you change it here.</Description>
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                {owned && (
                    <Button outline onClick={() => save.mutate('')} disabled={save.isPending}>
                        Make shared
                    </Button>
                )}
                <Button className="btn-primary" onClick={() => save.mutate(tenantId)} disabled={save.isPending || !tenantId || tenantId === space.tenantId}>
                    {save.isPending ? 'Saving…' : 'Give to tenant'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------- A car left ----------

function FreeAlert({ space, owned, onClose }: { space: ParkingSpace; owned: boolean; onClose: () => void }) {
    const qc = useQueryClient()
    const free = useMutation({
        mutationFn: async () => {
            const r = await releaseParkingSpace(space.id)
            if (!r.success) throw new Error(r.message)
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['parking', space.propertyId] })
            onClose()
        },
    })
    return (
        <Alert open onClose={onClose}>
            <AlertTitle>
                Has {space.currentVehicleRegistration ?? 'the car'} left space {space.spaceNumber}?
            </AlertTitle>
            <AlertDescription>
                {owned ? 'The space goes back to its tenant.' : 'The space shows as free for the next car.'}
                {free.error && <span className="mt-2 block text-danger">{message(free.error, 'Couldn’t free the space.')}</span>}
            </AlertDescription>
            <AlertActions>
                <Button plain onClick={onClose}>
                    Not yet
                </Button>
                <Button className="btn-primary" onClick={() => free.mutate()} disabled={free.isPending}>
                    Car left
                </Button>
            </AlertActions>
        </Alert>
    )
}
