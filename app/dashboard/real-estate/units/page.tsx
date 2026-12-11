'use client'

/**
 * The units of one property: which are vacant, occupied or under repair, what each rents
 * for, and who's in it. Property administrators only.
 *
 * Whether a unit is occupied follows its tenant (the server sets it when a tenant is
 * registered or moves out), so the only change made here is putting a vacant unit under
 * maintenance and back.
 *
 * Fixed here:
 *   - Size, rent and deposit took any text ("twenty thousand" was sent to the server).
 *   - Bedrooms and bathrooms were sent as 0 for offices and shops.
 *   - Sign-out left the session open on the server.
 */

import { Suspense, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { HomeIcon } from '@heroicons/react/24/outline'
import { createUnit, getTenantsByProperty, getUnitsByProperty, updateUnitStatus } from '@/lib/real-estate-api'
import type { CreateUnitInput, Property, Tenant, Unit, UnitStatus, UnitType } from '@/types/real-estate'
import { Button } from '../../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../../components/fieldset'
import { Input } from '../../../components/input'
import { Select } from '../../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/table'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../../components/kastaem-kit'
import { message } from '../../../payments/payments-ui'
import {
    NoProperty,
    PropertyPicker,
    STAFF_HOME,
    TenantStatusBadge,
    UNIT_TYPES,
    UnitStatusBadge,
    isPropertyAdmin,
    kes,
    unitTypeLabel,
    useChosenProperty,
} from '../real-estate-ui'

export default function UnitsPage() {
    return (
        <DesktopPage allow={isPropertyAdmin} elsewhere={STAFF_HOME}>
            {() => (
                <Suspense>
                    <Units />
                </Suspense>
            )}
        </DesktopPage>
    )
}

type Filter = 'all' | UnitStatus

/** Natural order: A2 before A10 */
const byNumber = (a: Unit, b: Unit) => a.unitNumber.localeCompare(b.unitNumber, undefined, { numeric: true, sensitivity: 'base' })

function Units() {
    const { properties, list, chosen, choose } = useChosenProperty()
    const propertyId = chosen?.id ?? ''
    const units = useQuery({ queryKey: ['units', propertyId], queryFn: () => getUnitsByProperty(propertyId), enabled: !!propertyId })
    const tenants = useQuery({ queryKey: ['tenants', propertyId], queryFn: () => getTenantsByProperty(propertyId), enabled: !!propertyId })
    const [filter, setFilter] = useState<Filter>('all')
    const [adding, setAdding] = useState(false)
    const [repairing, setRepairing] = useState<Unit | null>(null)
    const [viewing, setViewing] = useState<{ unit: Unit; tenant?: Tenant } | null>(null)
    const [done, setDone] = useState('')

    const all = [...(units.data ?? [])].sort(byNumber)
    // The tenant holding each unit: not moved out
    const tenantOf = new Map<string, Tenant>()
    for (const t of tenants.data ?? []) if (t.tenantStatus !== 'terminated') tenantOf.set(t.unitId, t)

    const count = (s: UnitStatus) => all.filter((u) => u.unitStatus === s).length
    const shown = filter === 'all' ? all : all.filter((u) => u.unitStatus === filter)
    const occupied = count('occupied')
    const rentRoll = all.filter((u) => u.unitStatus === 'occupied').reduce((n, u) => n + (Number(u.monthlyRent) || 0), 0)
    const vacantRent = all.filter((u) => u.unitStatus === 'available').reduce((n, u) => n + (Number(u.monthlyRent) || 0), 0)

    if (properties.isLoading) return <LoadingRows />
    if (properties.error) return <Notice tone="error">{message(properties.error, 'Couldn’t load your properties.')}</Notice>
    if (!chosen) return <NoProperty />

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={chosen.propertyName}
                title="Units"
                description="Which units are vacant, occupied or being repaired, and who’s in each."
                actions={
                    <>
                        <PropertyPicker list={list} chosen={chosen} choose={choose} />
                        <Button className="btn-primary" onClick={() => setAdding(true)}>
                            <PlusIcon data-slot="icon" className="size-4" />
                            Add a unit
                        </Button>
                    </>
                }
            />

            {done && (
                <Notice tone="success" onDismiss={() => setDone('')}>
                    {done}
                </Notice>
            )}
            {units.error && <Notice tone="error">{message(units.error, 'Couldn’t load the units.')}</Notice>}

            <StatGrid
                loading={units.isLoading}
                items={[
                    { label: 'Units', value: all.length },
                    { label: 'Occupied', value: all.length ? `${Math.round((occupied / all.length) * 100)}%` : '—', hint: `${occupied} units`, tone: 'primary' },
                    { label: 'Vacant', value: count('available'), hint: vacantRent ? `${kes(vacantRent)} a month unlet` : undefined, tone: count('available') ? 'warning' : undefined },
                    { label: 'Monthly rent', value: kes(rentRoll), hint: 'From occupied units', tone: 'success' },
                ]}
            />

            <Panel>
                <Tabs<Filter>
                    value={filter}
                    onChange={setFilter}
                    tabs={[
                        { id: 'all', label: 'All', count: all.length },
                        { id: 'available', label: 'Vacant', count: count('available') },
                        { id: 'occupied', label: 'Occupied', count: occupied },
                        { id: 'under_maintenance', label: 'Maintenance', count: count('under_maintenance') },
                        ...(count('reserved') ? [{ id: 'reserved' as const, label: 'Reserved', count: count('reserved') }] : []),
                    ]}
                />
                <div className="mt-4">
                    {units.isLoading ? (
                        <LoadingRows />
                    ) : !all.length ? (
                        !units.error && (
                            <EmptyState
                                icon={HomeIcon}
                                title="No units yet"
                                text={`Add the flats, offices or shops in ${chosen.propertyName}. Then register a tenant in each.`}
                                action={
                                    <Button className="btn-primary" onClick={() => setAdding(true)}>
                                        Add a unit
                                    </Button>
                                }
                            />
                        )
                    ) : !shown.length ? (
                        <p className="py-8 text-center text-sm text-ink-muted">No units here.</p>
                    ) : (
                        <Table bleed className="[--gutter:--spacing(6)]">
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Unit</TableHeader>
                                    <TableHeader>Status</TableHeader>
                                    <TableHeader>Tenant</TableHeader>
                                    <TableHeader>Rooms</TableHeader>
                                    <TableHeader className="text-right">Rent</TableHeader>
                                    <TableHeader>
                                        <span className="sr-only">Actions</span>
                                    </TableHeader>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {shown.map((u) => {
                                    const tenant = tenantOf.get(u.id)
                                    return (
                                        <TableRow key={u.id}>
                                            <TableCell>
                                                <p className="font-medium text-ink">{u.unitNumber}</p>
                                                <p className="text-xs text-ink-faint">
                                                    {unitTypeLabel(u.unitType)}
                                                    {u.floorNumber != null && ` · floor ${u.floorNumber}`}
                                                    {u.sizeSqm && ` · ${u.sizeSqm} m²`}
                                                </p>
                                            </TableCell>
                                            <TableCell>
                                                <UnitStatusBadge status={u.unitStatus} />
                                            </TableCell>
                                            <TableCell>
                                                {tenant ? (
                                                    <button type="button" className="text-left hover:underline" onClick={() => setViewing({ unit: u, tenant })}>
                                                        <span className="font-medium text-ink">
                                                            {tenant.firstName} {tenant.lastName}
                                                        </span>
                                                        {tenant.tenantStatus !== 'active' && (
                                                            <span className="ml-2">
                                                                <TenantStatusBadge status={tenant.tenantStatus} />
                                                            </span>
                                                        )}
                                                    </button>
                                                ) : (
                                                    <span className="text-ink-faint">—</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-sm text-ink-muted">
                                                {u.bedrooms || u.bathrooms ? `${u.bedrooms ?? 0} bed · ${u.bathrooms ?? 0} bath` : '—'}
                                                {u.allocatedParkingSpaces > 0 && ` · ${u.allocatedParkingSpaces} parking`}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">{kes(u.monthlyRent)}</TableCell>
                                            <TableCell className="text-right">
                                                {u.unitStatus === 'available' && (
                                                    <div className="flex justify-end gap-2">
                                                        <Button plain href={`/dashboard/real-estate/tenants?property=${chosen.id}&unit=${u.id}`}>
                                                            Add tenant
                                                        </Button>
                                                        <Button plain onClick={() => setRepairing(u)}>
                                                            Maintenance
                                                        </Button>
                                                    </div>
                                                )}
                                                {u.unitStatus === 'under_maintenance' && (
                                                    <Button plain onClick={() => setRepairing(u)}>
                                                        Repairs done
                                                    </Button>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </Panel>

            {adding && (
                <AddUnitDialog
                    property={chosen}
                    taken={all.map((u) => u.unitNumber)}
                    onClose={() => setAdding(false)}
                    onDone={(n) => {
                        setAdding(false)
                        setDone(`Unit ${n} is added. It shows as vacant until you register a tenant.`)
                    }}
                />
            )}
            {repairing && (
                <MaintenanceDialog
                    unit={repairing}
                    onClose={() => setRepairing(null)}
                    onDone={(text) => {
                        setRepairing(null)
                        setDone(text)
                    }}
                />
            )}
            {viewing && <TenantDialog {...viewing} propertyId={chosen.id} onClose={() => setViewing(null)} />}
        </div>
    )
}

// ---------- Add a unit ----------

const HOMES: UnitType[] = ['apartment', 'penthouse', 'townhouse', 'villa']
const money = /^\d+(\.\d{1,2})?$/

function AddUnitDialog({ property, taken, onClose, onDone }: { property: Property; taken: string[]; onClose: () => void; onDone: (unitNumber: string) => void }) {
    const qc = useQueryClient()
    const residential = property.propertyType.startsWith('residential')
    const [f, setF] = useState({
        unitNumber: '',
        unitType: (residential ? 'apartment' : property.propertyType === 'commercial_retail' ? 'shop' : property.propertyType.startsWith('industrial') ? 'warehouse' : 'office') as UnitType,
        floorNumber: '',
        sizeSqm: '',
        bedrooms: '1',
        bathrooms: '1',
        monthlyRent: '',
        securityDeposit: '',
        allocatedParkingSpaces: '0',
    })
    const text = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
    const home = HOMES.includes(f.unitType)

    const save = useMutation({
        mutationFn: async () => {
            const unitNumber = f.unitNumber.trim()
            if (!unitNumber) throw new Error('Enter the unit’s number or name, like A1 or Shop 4.')
            if (taken.some((t) => t.toLowerCase() === unitNumber.toLowerCase())) throw new Error(`${property.propertyName} already has a unit ${unitNumber}.`)
            const whole = (v: string, what: string) => {
                if (v.trim() === '') return undefined
                const n = Number(v)
                if (!Number.isInteger(n) || n < 0) throw new Error(`${what} must be a whole number.`)
                return n
            }
            const amount = (v: string, what: string) => {
                const s = v.trim().replace(/,/g, '')
                if (!s) return undefined
                if (!money.test(s)) throw new Error(`${what} must be an amount in shillings, like 25000.`)
                return s
            }
            const size = f.sizeSqm.trim()
            if (size && !/^\d+(\.\d+)?$/.test(size)) throw new Error('Size must be a number of square metres, like 85.5.')
            const input: CreateUnitInput = {
                propertyId: property.id,
                unitNumber,
                unitType: f.unitType,
                floorNumber: whole(f.floorNumber, 'The floor'),
                sizeSqm: size || undefined,
                bedrooms: home ? whole(f.bedrooms, 'Bedrooms') : undefined,
                bathrooms: home ? whole(f.bathrooms, 'Bathrooms') : undefined,
                monthlyRent: amount(f.monthlyRent, 'The rent'),
                securityDeposit: amount(f.securityDeposit, 'The deposit'),
                allocatedParkingSpaces: whole(f.allocatedParkingSpaces, 'Parking spaces') ?? 0,
            }
            await createUnit(input)
            return unitNumber
        },
        onSuccess: (n) => {
            qc.invalidateQueries({ queryKey: ['units', property.id] })
            qc.invalidateQueries({ queryKey: ['property-stats', property.id] })
            qc.invalidateQueries({ queryKey: ['properties'] })
            onDone(n)
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Add a unit to {property.propertyName}</DialogTitle>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t add the unit.')}
                    </Notice>
                )}
                <FieldGroup>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Unit number</Label>
                            <Input value={f.unitNumber} onChange={text('unitNumber')} placeholder="e.g. A1" autoFocus />
                        </Field>
                        <Field>
                            <Label>Kind</Label>
                            <Select value={f.unitType} onChange={text('unitType')}>
                                {UNIT_TYPES.map((t) => (
                                    <option key={t.value} value={t.value}>
                                        {t.label}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Floor (optional)</Label>
                            <Input type="number" min="0" value={f.floorNumber} onChange={text('floorNumber')} placeholder="0 for ground" />
                        </Field>
                        <Field>
                            <Label>Size in m² (optional)</Label>
                            <Input inputMode="decimal" value={f.sizeSqm} onChange={text('sizeSqm')} />
                        </Field>
                    </div>
                    {home && (
                        <div className="grid gap-6 sm:grid-cols-2">
                            <Field>
                                <Label>Bedrooms</Label>
                                <Input type="number" min="0" value={f.bedrooms} onChange={text('bedrooms')} />
                            </Field>
                            <Field>
                                <Label>Bathrooms</Label>
                                <Input type="number" min="0" value={f.bathrooms} onChange={text('bathrooms')} />
                            </Field>
                        </div>
                    )}
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Monthly rent (KES)</Label>
                            <Input inputMode="decimal" value={f.monthlyRent} onChange={text('monthlyRent')} placeholder="e.g. 25000" />
                            <Description>Rent billing uses this.</Description>
                        </Field>
                        <Field>
                            <Label>Deposit (KES, optional)</Label>
                            <Input inputMode="decimal" value={f.securityDeposit} onChange={text('securityDeposit')} />
                        </Field>
                    </div>
                    {property.hasParking && (
                        <Field>
                            <Label>Parking spaces that come with it</Label>
                            <Input type="number" min="0" value={f.allocatedParkingSpaces} onChange={text('allocatedParkingSpaces')} />
                        </Field>
                    )}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
                    {save.isPending ? 'Adding…' : 'Add unit'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------- Maintenance on and off ----------

function MaintenanceDialog({ unit, onClose, onDone }: { unit: Unit; onClose: () => void; onDone: (text: string) => void }) {
    const qc = useQueryClient()
    const starting = unit.unitStatus === 'available'
    const save = useMutation({
        mutationFn: async () => {
            const r = await updateUnitStatus(unit.id, starting ? 'under_maintenance' : 'available')
            if (!r.success) throw new Error(r.message || 'The server refused the change.')
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['units', unit.propertyId] })
            qc.invalidateQueries({ queryKey: ['property-stats', unit.propertyId] })
            onDone(starting ? `Unit ${unit.unitNumber} is under maintenance.` : `Unit ${unit.unitNumber} is vacant again.`)
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{starting ? `Put unit ${unit.unitNumber} under maintenance?` : `Repairs on unit ${unit.unitNumber} done?`}</DialogTitle>
            <DialogDescription>
                {starting
                    ? 'It won’t be offered to new tenants until you mark the repairs done.'
                    : 'It shows as vacant again, ready for a tenant.'}
            </DialogDescription>
            {save.error && (
                <DialogBody>
                    <Notice tone="error">{message(save.error, 'Couldn’t change the unit.')}</Notice>
                </DialogBody>
            )}
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
                    {save.isPending ? 'Saving…' : starting ? 'Start maintenance' : 'Mark vacant'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------- The tenant in a unit ----------

function TenantDialog({ unit, tenant, propertyId, onClose }: { unit: Unit; tenant?: Tenant; propertyId: string; onClose: () => void }) {
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Unit {unit.unitNumber}</DialogTitle>
            <DialogBody>
                {!tenant ? (
                    <p className="text-sm text-ink-muted">Nobody is registered in this unit.</p>
                ) : (
                    <dl className="grid grid-cols-[8rem_1fr] gap-y-3 text-sm">
                        <dt className="text-ink-faint">Tenant</dt>
                        <dd className="font-medium text-ink">
                            {tenant.firstName} {tenant.lastName}
                        </dd>
                        <dt className="text-ink-faint">Status</dt>
                        <dd>
                            <TenantStatusBadge status={tenant.tenantStatus} />
                        </dd>
                        <dt className="text-ink-faint">Phone</dt>
                        <dd className="text-ink">{tenant.phoneNumber}</dd>
                        {tenant.email && (
                            <>
                                <dt className="text-ink-faint">Email</dt>
                                <dd className="text-ink">{tenant.email}</dd>
                            </>
                        )}
                        <dt className="text-ink-faint">Moved in</dt>
                        <dd className="text-ink">{new Date(`${tenant.moveInDate.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { dateStyle: 'medium' })}</dd>
                        <dt className="text-ink-faint">Rent</dt>
                        <dd className="text-ink">{kes(unit.monthlyRent)} a month</dd>
                        <dt className="text-ink-faint">Kastaem app</dt>
                        <dd className="text-ink">{tenant.personalAccountId ? 'Linked' : 'Not invited yet'}</dd>
                    </dl>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Close
                </Button>
                {tenant && (
                    <Button className="btn-primary" href={`/dashboard/real-estate/tenants?property=${propertyId}`}>
                        Open tenants
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    )
}
