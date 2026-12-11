'use client'

/**
 * Your properties: each building with how full it is, and the way to its units and
 * tenants. Property administrators of real-estate businesses only; staff go to Approvals.
 *
 * The server can add a property but not change or remove one, so that's all this offers.
 *
 * Fixed here:
 *   - Sign-out only cleared the browser's storage and left the session open on the server.
 *   - Every field of a new property was sent, empty ones included (an empty county or
 *     postal code was saved as "").
 *   - Nothing showed how full a building was; each card now shows its occupancy.
 */

import { useState } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { BuildingOffice2Icon, MapPinIcon } from '@heroicons/react/24/outline'
import { createProperty, getMyProperties, getPropertyStatistics } from '@/lib/real-estate-api'
import type { CreatePropertyInput, Property, PropertyType } from '@/types/real-estate'
import { Badge } from '../../../components/badge'
import { Button } from '../../../components/button'
import { Checkbox, CheckboxField } from '../../../components/checkbox'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../components/dialog'
import { Description, Field, FieldGroup, Fieldset, Label, Legend } from '../../../components/fieldset'
import { Input } from '../../../components/input'
import { Select } from '../../../components/select'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, StatGrid } from '../../../components/kastaem-kit'
import { message } from '../../../payments/payments-ui'
import { PROPERTY_TYPES, STAFF_HOME, isPropertyAdmin, propertyTypeLabel } from '../real-estate-ui'

export default function PropertiesPage() {
    return (
        <DesktopPage allow={isPropertyAdmin} elsewhere={STAFF_HOME}>
            {() => <Properties />}
        </DesktopPage>
    )
}

function Properties() {
    const properties = useQuery({ queryKey: ['properties'], queryFn: getMyProperties })
    const list = properties.data ?? []
    const stats = useQueries({
        queries: list.map((p) => ({ queryKey: ['property-stats', p.id], queryFn: () => getPropertyStatistics(p.id) })),
    })
    const [adding, setAdding] = useState(false)
    const [added, setAdded] = useState('')

    const counted = stats.map((s) => s.data).filter((s): s is NonNullable<typeof s> => !!s)
    const units = counted.reduce((n, s) => n + (s.actualUnits || s.totalUnits || 0), 0)
    const occupied = counted.reduce((n, s) => n + (s.occupiedUnits ?? 0), 0)
    const tenants = counted.reduce((n, s) => n + (s.activeTenants ?? 0), 0)

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Property management"
                title="Properties"
                description="Your buildings, how full each one is, and their units and tenants."
                actions={
                    <Button className="btn-primary" onClick={() => setAdding(true)}>
                        <PlusIcon data-slot="icon" className="size-4" />
                        Add a property
                    </Button>
                }
            />

            {added && (
                <Notice tone="success" onDismiss={() => setAdded('')}>
                    {added} is added. Next, add its units.
                </Notice>
            )}
            {properties.error && <Notice tone="error">{message(properties.error, 'Couldn’t load your properties.')}</Notice>}

            {list.length > 0 && (
                <StatGrid
                    loading={stats.some((s) => s.isLoading)}
                    items={[
                        { label: 'Properties', value: list.length },
                        { label: 'Units', value: units, hint: `${units - occupied} vacant` },
                        { label: 'Occupied', value: units ? `${Math.round((occupied / units) * 100)}%` : '—', hint: `${occupied} of ${units} units`, tone: 'primary' },
                        { label: 'Tenants', value: tenants, hint: 'Active', tone: 'success' },
                    ]}
                />
            )}

            {properties.isLoading ? (
                <div className="card p-6">
                    <LoadingRows />
                </div>
            ) : !list.length ? (
                !properties.error && (
                    <div className="card">
                        <EmptyState
                            icon={BuildingOffice2Icon}
                            title="No properties yet"
                            text="Add your first building. Then add its units, and register a tenant in each."
                            action={
                                <Button className="btn-primary" onClick={() => setAdding(true)}>
                                    Add a property
                                </Button>
                            }
                        />
                    </div>
                )
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {list.map((p, i) => (
                        <PropertyCard key={p.id} property={p} stats={stats[i]?.data} failed={!!stats[i]?.error} />
                    ))}
                </div>
            )}

            {adding && (
                <AddPropertyDialog
                    onClose={() => setAdding(false)}
                    onDone={(name) => {
                        setAdding(false)
                        setAdded(name)
                    }}
                />
            )}
        </div>
    )
}

function PropertyCard({
    property: p,
    stats,
    failed,
}: {
    property: Property
    stats?: { actualUnits?: number; totalUnits: number; occupiedUnits?: number; activeTenants?: number }
    failed: boolean
}) {
    const total = stats ? stats.actualUnits || stats.totalUnits : p.totalUnits
    const occupied = stats?.occupiedUnits ?? 0
    const pct = total ? Math.round((occupied / total) * 100) : 0
    const q = `?property=${p.id}`

    return (
        <div className="card flex flex-col p-5">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="eyebrow">{propertyTypeLabel(p.propertyType)}</p>
                    <h3 className="mt-1 truncate text-lg font-semibold text-ink">{p.propertyName}</h3>
                    <p className="mt-1 flex items-center gap-1 text-sm text-ink-muted">
                        <MapPinIcon className="size-4 shrink-0" />
                        <span className="truncate">{[p.address, p.city, p.county].filter(Boolean).join(', ')}</span>
                    </p>
                </div>
                <Badge color="zinc" className="shrink-0 font-mono">
                    {p.propertyCode}
                </Badge>
            </div>

            <div className="mt-5">
                {failed ? (
                    <p className="text-sm text-ink-faint">Occupancy didn’t load.</p>
                ) : !stats ? (
                    <div className="h-2 animate-pulse rounded-full bg-line-soft" />
                ) : total === 0 ? (
                    <p className="text-sm text-ink-muted">No units yet.</p>
                ) : (
                    <>
                        <div className="flex items-baseline justify-between text-sm">
                            <span className="text-ink-muted">
                                {occupied} of {total} units occupied
                            </span>
                            <span className="font-semibold tabular-nums text-ink">{pct}%</span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-line-soft">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                        </div>
                    </>
                )}
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
                <div>
                    <dt className="text-ink-faint">Floors</dt>
                    <dd className="font-medium text-ink">{p.totalFloors}</dd>
                </div>
                <div>
                    <dt className="text-ink-faint">Parking</dt>
                    <dd className="font-medium text-ink">{p.hasParking ? p.totalParkingSpaces : 'None'}</dd>
                </div>
                <div>
                    <dt className="text-ink-faint">Tenants</dt>
                    <dd className="font-medium text-ink">{stats?.activeTenants ?? '—'}</dd>
                </div>
            </dl>

            <div className="mt-auto flex flex-wrap gap-2 pt-5">
                <Button outline href={`/dashboard/real-estate/units${q}`}>
                    Units
                </Button>
                <Button outline href={`/dashboard/real-estate/tenants${q}`}>
                    Tenants
                </Button>
                {p.hasParking && (
                    <Button plain href={`/dashboard/real-estate/parking${q}`}>
                        Parking
                    </Button>
                )}
            </div>
        </div>
    )
}

// ---------- Add a property ----------

const BLANK = {
    propertyName: '',
    propertyType: 'residential_apartment' as PropertyType,
    propertyCode: '',
    address: '',
    city: '',
    county: '',
    postalCode: '',
    totalFloors: '1',
    hasElevator: false,
    hasParking: true,
    totalParkingSpaces: '0',
    managerName: '',
    managerPhone: '',
    requireVisitorApproval: true,
    allowPreRegistration: true,
}

function AddPropertyDialog({ onClose, onDone }: { onClose: () => void; onDone: (name: string) => void }) {
    const qc = useQueryClient()
    const [f, setF] = useState(BLANK)
    const text = (k: keyof typeof BLANK) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
    const flag = (k: keyof typeof BLANK) => (on: boolean) => setF((x) => ({ ...x, [k]: on }))

    const save = useMutation({
        mutationFn: async () => {
            const name = f.propertyName.trim()
            if (!name) throw new Error('Give the property a name.')
            if (!f.propertyCode.trim()) throw new Error('Give it a short code, like SA-01. It appears on units and invoices.')
            if (!f.address.trim() || !f.city.trim()) throw new Error('Enter the street address and the town or city.')
            const floors = Number(f.totalFloors)
            if (!(Number.isInteger(floors) && floors >= 1)) throw new Error('Floors must be a whole number, 1 or more.')
            const spaces = f.hasParking ? Number(f.totalParkingSpaces) : 0
            if (!(Number.isInteger(spaces) && spaces >= 0)) throw new Error('Parking spaces must be a whole number.')

            const optional = (v: string) => v.trim() || undefined
            const input: CreatePropertyInput = {
                propertyName: name,
                propertyType: f.propertyType,
                propertyCode: f.propertyCode.trim().toUpperCase(),
                address: f.address.trim(),
                city: f.city.trim(),
                county: optional(f.county),
                postalCode: optional(f.postalCode),
                country: 'Kenya',
                totalFloors: floors,
                hasElevator: f.hasElevator,
                hasParking: f.hasParking,
                totalParkingSpaces: spaces,
                managerName: optional(f.managerName),
                managerPhone: optional(f.managerPhone),
                requireVisitorApproval: f.requireVisitorApproval,
                allowPreRegistration: f.allowPreRegistration,
            }
            await createProperty(input)
            return name
        },
        onSuccess: (name) => {
            qc.invalidateQueries({ queryKey: ['properties'] })
            onDone(name)
        },
    })

    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>Add a property</DialogTitle>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t add the property.')}
                    </Notice>
                )}
                <FieldGroup>
                    <div className="grid gap-6 sm:grid-cols-[2fr_1fr]">
                        <Field>
                            <Label>Name</Label>
                            <Input value={f.propertyName} onChange={text('propertyName')} placeholder="e.g. Sunset Apartments" autoFocus />
                        </Field>
                        <Field>
                            <Label>Code</Label>
                            <Input value={f.propertyCode} onChange={text('propertyCode')} placeholder="e.g. SA-01" maxLength={20} />
                        </Field>
                    </div>
                    <Field>
                        <Label>Kind of property</Label>
                        <Select value={f.propertyType} onChange={text('propertyType')}>
                            {['Residential', 'Commercial', 'Industrial'].map((group) => (
                                <optgroup key={group} label={group}>
                                    {PROPERTY_TYPES.filter((t) => t.group === group).map((t) => (
                                        <option key={t.value} value={t.value}>
                                            {t.label}
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                        </Select>
                    </Field>
                    <Field>
                        <Label>Street address</Label>
                        <Input value={f.address} onChange={text('address')} />
                    </Field>
                    <div className="grid gap-6 sm:grid-cols-3">
                        <Field>
                            <Label>Town or city</Label>
                            <Input value={f.city} onChange={text('city')} />
                        </Field>
                        <Field>
                            <Label>County (optional)</Label>
                            <Input value={f.county} onChange={text('county')} />
                        </Field>
                        <Field>
                            <Label>Postal code (optional)</Label>
                            <Input value={f.postalCode} onChange={text('postalCode')} />
                        </Field>
                    </div>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Floors</Label>
                            <Input type="number" min="1" value={f.totalFloors} onChange={text('totalFloors')} />
                        </Field>
                        <Field disabled={!f.hasParking}>
                            <Label>Parking spaces</Label>
                            <Input type="number" min="0" value={f.hasParking ? f.totalParkingSpaces : '0'} onChange={text('totalParkingSpaces')} />
                        </Field>
                    </div>
                    <div className="flex flex-wrap gap-x-8 gap-y-3">
                        <CheckboxField>
                            <Checkbox checked={f.hasElevator} onChange={flag('hasElevator')} />
                            <Label>Has a lift</Label>
                        </CheckboxField>
                        <CheckboxField>
                            <Checkbox checked={f.hasParking} onChange={flag('hasParking')} />
                            <Label>Has parking</Label>
                        </CheckboxField>
                    </div>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Caretaker or manager (optional)</Label>
                            <Input value={f.managerName} onChange={text('managerName')} />
                        </Field>
                        <Field>
                            <Label>Their phone (optional)</Label>
                            <Input type="tel" value={f.managerPhone} onChange={text('managerPhone')} placeholder="07…" />
                        </Field>
                    </div>
                </FieldGroup>

                <Fieldset className="mt-8">
                    <Legend>Visitors</Legend>
                    <FieldGroup>
                        <CheckboxField>
                            <Checkbox checked={f.requireVisitorApproval} onChange={flag('requireVisitorApproval')} />
                            <Label>Tenants approve their visitors at the gate</Label>
                            <Description>The gate asks the tenant before letting a visitor in.</Description>
                        </CheckboxField>
                        <CheckboxField>
                            <Checkbox checked={f.allowPreRegistration} onChange={flag('allowPreRegistration')} />
                            <Label>Tenants can register visitors in advance</Label>
                            <Description>An expected visitor gets a code to show at the gate.</Description>
                        </CheckboxField>
                    </FieldGroup>
                </Fieldset>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
                    {save.isPending ? 'Adding…' : 'Add property'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
