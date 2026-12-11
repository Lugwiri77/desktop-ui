'use client'

/**
 * Locations and gates.
 *
 *   Administrators            add, edit and remove both
 *   Security department heads gates only (locations are the administrator's)
 *
 * Main, VIP, staff and parking entrances are one per location (the database enforces it
 * too); side gates and back entrances can be many. Codes can't change after creation,
 * because the audit trail refers to them.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/16/solid'
import { LockClosedIcon, MapPinIcon } from '@heroicons/react/24/outline'
import { isAdministrator, isSecurityDepartmentManager, canManageGates, UserInfo } from '@/lib/roles'
import {
  getOrganizationGates,
  getOrganizationLocations,
  createLocation,
  createGate,
  updateLocation,
  updateGate,
  deleteLocation,
  deleteGate,
  type SecurityGate,
  type OrganizationLocation,
} from '@/lib/security-department-api'
import type { GateLocation } from '@/lib/security-department-api'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../components/alert'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { Checkbox, CheckboxField } from '../components/checkbox'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../components/dialog'
import { Description, Field, Label } from '../components/fieldset'
import { Input } from '../components/input'
import { Select } from '../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'
import { Textarea } from '../components/textarea'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, Tabs } from '../components/kastaem-kit'

type Tab = 'locations' | 'gates'

const LOCATION_TYPES = ['main_office', 'branch_office', 'regional_office', 'warehouse', 'retail_store', 'campus', 'factory', 'data_center']

/** One per location; the rest may be many. Order is the order offered. */
const ONE_PER_LOCATION = ['main_gate', 'vip_entrance', 'staff_entrance', 'parking_entrance']
const MANY_PER_LOCATION = ['side_gate', 'back_entrance']
const GATE_HINT: Record<string, string> = {
  main_gate: 'The main visitor entrance. One per location.',
  vip_entrance: 'For executives and guests of honour. One per location.',
  staff_entrance: 'For employees. One per location.',
  parking_entrance: 'Vehicle access. One per location.',
  side_gate: 'A secondary entrance. As many as you need.',
  back_entrance: 'Service and deliveries. As many as you need.',
}

const words = (s: string) => s.toLowerCase().split('_').map((w, i) => (i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w)).join(' ')
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

/** The database's unique-index names, in words. */
function gateError(raw: string): string {
  const rules: [RegExp, string][] = [
    [/one_main_gate_per_location/, 'This location already has a main gate. Choose another type.'],
    [/one_vip_per_location/, 'This location already has a VIP entrance. Choose another type.'],
    [/one_staff_entrance_per_location/, 'This location already has a staff entrance. Choose another type.'],
    [/one_parking_per_location/, 'This location already has a parking entrance. Choose another type.'],
    [/unique_code_per_org/, 'That gate code is already used. Choose another.'],
  ]
  return rules.find(([re]) => re.test(raw))?.[1] ?? raw
}

export default function LocationsPage() {
  return (
      <DesktopPage allow={(u) => isAdministrator(u.userRole) || isSecurityDepartmentManager(u)}>
        {(user) => <Locations user={user} />}
      </DesktopPage>
  )
}

function Locations({ user }: { user: UserInfo }) {
  const qc = useQueryClient()
  const isAdmin = isAdministrator(user.userRole)
  const canGates = canManageGates(user)
  const [tab, setTab] = useState<Tab>(isAdmin ? 'locations' : 'gates')
  const [editLocation, setEditLocation] = useState<OrganizationLocation | 'new' | null>(null)
  const [editGate, setEditGate] = useState<SecurityGate | 'new' | null>(null)
  const [removing, setRemoving] = useState<{ kind: 'location'; item: OrganizationLocation } | { kind: 'gate'; item: SecurityGate } | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const { data: locations = [], isLoading: loadingLocations } = useQuery<OrganizationLocation[]>({ queryKey: ['organizationLocations'], queryFn: getOrganizationLocations })
  const { data: gates = [], isLoading: loadingGates } = useQuery<SecurityGate[]>({ queryKey: ['organizationGates'], queryFn: getOrganizationGates })

  const locationName = (id: string) => locations.find((l) => l.id === id)?.locationName ?? 'Unknown'

  const ok = (text: string, key: string) => {
    qc.invalidateQueries({ queryKey: [key] })
    setNotice({ ok: true, text })
  }

  const remove = useMutation({
    mutationFn: () => (removing!.kind === 'location' ? deleteLocation(removing!.item.id) : deleteGate(removing!.item.id)),
    onSuccess: () =>
        removing!.kind === 'location' ? ok('Location removed.', 'organizationLocations') : ok('Gate removed.', 'organizationGates'),
    onError: (e) => setNotice({ ok: false, text: message(e, 'It wasn’t removed.') }),
    onSettled: () => setRemoving(null),
  })

  return (
      <div className="space-y-6">
        <PageHeader
            title="Locations and gates"
            description="Your sites, and the gates where security checks visitors in."
            actions={
              tab === 'locations'
                  ? isAdmin && (
                  <Button className="btn-primary" onClick={() => setEditLocation('new')}>
                    <PlusIcon data-slot="icon" className="size-4" />
                    New location
                  </Button>
              )
                  : canGates &&
                  locations.length > 0 && (
                      <Button className="btn-primary" onClick={() => setEditGate('new')}>
                        <PlusIcon data-slot="icon" className="size-4" />
                        New gate
                      </Button>
                  )
            }
        />

        {notice && (
            <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
              {notice.text}
            </Notice>
        )}

        <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'locations', label: 'Locations', count: locations.length },
              { id: 'gates', label: 'Gates', count: gates.length },
            ]}
        />

        {tab === 'locations' && (
            <Panel>
              {loadingLocations ? (
                  <LoadingRows />
              ) : locations.length === 0 ? (
                  <EmptyState
                      icon={MapPinIcon}
                      title="No locations yet"
                      text={isAdmin ? 'Add your first site: an office, branch or campus.' : 'An administrator adds locations; then you can add their gates.'}
                      action={
                          isAdmin && (
                              <Button className="btn-primary" onClick={() => setEditLocation('new')}>
                                New location
                              </Button>
                          )
                      }
                  />
              ) : (
                  <Table className="[--gutter:--spacing(6)]" bleed>
                    <TableHead>
                      <TableRow>
                        <TableHeader>Location</TableHeader>
                        <TableHeader>Type</TableHeader>
                        <TableHeader>Address</TableHeader>
                        <TableHeader>Phone</TableHeader>
                        <TableHeader>Status</TableHeader>
                        <TableHeader />
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {locations.map((l) => (
                          <TableRow key={l.id}>
                            <TableCell>
                              <p className="font-medium text-ink">{l.locationName}</p>
                              <p className="font-mono text-xs text-ink-faint">{l.locationCode}</p>
                            </TableCell>
                            <TableCell>{words(l.locationType)}</TableCell>
                            <TableCell className="max-w-xs whitespace-normal">
                              {[l.addressLine1, l.city, l.country].filter(Boolean).join(', ') || <span className="text-ink-faint">—</span>}
                            </TableCell>
                            <TableCell className="font-mono text-xs">{l.phoneNumber || <span className="text-ink-faint">—</span>}</TableCell>
                            <TableCell>{l.isActive ? <Badge color="green">Active</Badge> : <Badge color="zinc">Inactive</Badge>}</TableCell>
                            <TableCell>
                              {isAdmin && (
                                  <div className="flex justify-end gap-1">
                                    <Button plain onClick={() => setEditLocation(l)} aria-label={`Edit ${l.locationName}`}>
                                      <PencilSquareIcon data-slot="icon" className="size-4" />
                                    </Button>
                                    <Button plain onClick={() => setRemoving({ kind: 'location', item: l })} aria-label={`Remove ${l.locationName}`}>
                                      <TrashIcon data-slot="icon" className="size-4 !text-danger" />
                                    </Button>
                                  </div>
                              )}
                            </TableCell>
                          </TableRow>
                      ))}
                    </TableBody>
                  </Table>
              )}
            </Panel>
        )}

        {tab === 'gates' && (
            <Panel>
              {loadingGates ? (
                  <LoadingRows />
              ) : gates.length === 0 ? (
                  <EmptyState
                      icon={LockClosedIcon}
                      title="No gates yet"
                      text={locations.length > 0 ? 'Add the entrances where security checks visitors in.' : 'Add a location first, then its gates.'}
                      action={
                          canGates &&
                          (locations.length > 0 ? (
                              <Button className="btn-primary" onClick={() => setEditGate('new')}>
                                New gate
                              </Button>
                          ) : (
                              isAdmin && (
                                  <Button outline onClick={() => setTab('locations')}>
                                    Go to locations
                                  </Button>
                              )
                          ))
                      }
                  />
              ) : (
                  <Table className="[--gutter:--spacing(6)]" bleed>
                    <TableHead>
                      <TableRow>
                        <TableHeader>Gate</TableHeader>
                        <TableHeader>Type</TableHeader>
                        <TableHeader>Location</TableHeader>
                        <TableHeader>Monitored</TableHeader>
                        <TableHeader>Status</TableHeader>
                        <TableHeader />
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {gates.map((g) => (
                          <TableRow key={g.id}>
                            <TableCell className="max-w-xs whitespace-normal">
                              <p className="font-medium text-ink">{g.gateName}</p>
                              <p className="font-mono text-xs text-ink-faint">{g.gateCode}</p>
                              {g.description && <p className="mt-0.5 line-clamp-1 text-xs text-ink-faint">{g.description}</p>}
                            </TableCell>
                            <TableCell>{words(g.gateType)}</TableCell>
                            <TableCell>{locationName(g.locationId)}</TableCell>
                            <TableCell>{g.isMonitored ? <Badge color="blue">Yes</Badge> : <span className="text-ink-faint">No</span>}</TableCell>
                            <TableCell>{g.isActive ? <Badge color="green">Active</Badge> : <Badge color="zinc">Inactive</Badge>}</TableCell>
                            <TableCell>
                              {canGates && (
                                  <div className="flex justify-end gap-1">
                                    <Button plain onClick={() => setEditGate(g)} aria-label={`Edit ${g.gateName}`}>
                                      <PencilSquareIcon data-slot="icon" className="size-4" />
                                    </Button>
                                    <Button plain onClick={() => setRemoving({ kind: 'gate', item: g })} aria-label={`Remove ${g.gateName}`}>
                                      <TrashIcon data-slot="icon" className="size-4 !text-danger" />
                                    </Button>
                                  </div>
                              )}
                            </TableCell>
                          </TableRow>
                      ))}
                    </TableBody>
                  </Table>
              )}
            </Panel>
        )}

        {editLocation && (
            <LocationDialog
                location={editLocation === 'new' ? null : editLocation}
                onClose={() => setEditLocation(null)}
                onSaved={(text) => {
                  setEditLocation(null)
                  ok(text, 'organizationLocations')
                }}
            />
        )}

        {editGate && (
            <GateDialog
                gate={editGate === 'new' ? null : editGate}
                locations={locations}
                gates={gates}
                onClose={() => setEditGate(null)}
                onSaved={(text) => {
                  setEditGate(null)
                  ok(text, 'organizationGates')
                }}
            />
        )}

        <Alert open={!!removing} onClose={() => setRemoving(null)}>
          <AlertTitle>Remove {removing?.kind === 'location' ? removing.item.locationName : removing?.item.gateName}?</AlertTitle>
          <AlertDescription>
            {removing?.kind === 'location'
                ? 'It’s marked inactive. A location with active gates can’t be removed: remove its gates first.'
                : 'It’s marked inactive and can no longer be used to check visitors in.'}
          </AlertDescription>
          <AlertActions>
            <Button plain onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button className="btn-danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
              {remove.isPending ? 'Removing…' : 'Remove'}
            </Button>
          </AlertActions>
        </Alert>
      </div>
  )
}

function LocationDialog({ location, onClose, onSaved }: { location: OrganizationLocation | null; onClose: () => void; onSaved: (text: string) => void }) {
  const [form, setForm] = useState({
    code: location?.locationCode ?? '',
    name: location?.locationName ?? '',
    type: location?.locationType ?? 'main_office',
    address: location?.addressLine1 ?? '',
    city: location?.city ?? '',
    country: location?.country ?? '',
    phone: location?.phoneNumber ?? '',
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const opt = (v: string) => v.trim() || undefined

  const save = useMutation({
    mutationFn: () => {
      const details = {
        locationName: form.name.trim(),
        locationType: form.type,
        addressLine1: opt(form.address),
        city: opt(form.city),
        country: opt(form.country),
        phoneNumber: opt(form.phone),
      }
      return location ? updateLocation({ locationId: location.id, ...details }) : createLocation({ locationCode: form.code.trim(), ...details })
    },
    onSuccess: () => onSaved(location ? 'Location updated.' : 'Location added.'),
    onError: (e) => setError(message(e, 'The location wasn’t saved.')),
  })

  const valid = form.name.trim() && (location || form.code.trim())

  return (
      <Dialog open onClose={onClose} size="xl">
        <DialogTitle>{location ? `Edit ${location.locationName}` : 'New location'}</DialogTitle>
        <DialogDescription>An office, branch, campus or other site.</DialogDescription>
        <form
            onSubmit={(e) => {
              e.preventDefault()
              if (valid) save.mutate()
            }}
        >
          <DialogBody className="space-y-5">
            {error && <Notice tone="error">{error}</Notice>}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field disabled={!!location}>
                <Label>Code</Label>
                <Description>{location ? 'Can’t change: the audit trail refers to it.' : 'Short and unique, e.g. HQ-01.'}</Description>
                <Input value={form.code} onChange={set('code')} placeholder="HQ-01" autoFocus={!location} />
              </Field>
              <Field>
                <Label>Name</Label>
                <Description>What staff call it.</Description>
                <Input value={form.name} onChange={set('name')} placeholder="Head office" />
              </Field>
            </div>
            <Field>
              <Label>Type</Label>
              <Select value={form.type} onChange={set('type')}>
                {LOCATION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {words(t)}
                    </option>
                ))}
              </Select>
            </Field>
            <Field>
              <Label>Address</Label>
              <Input value={form.address} onChange={set('address')} placeholder="Street and building" />
            </Field>
            <div className="grid gap-5 sm:grid-cols-3">
              <Field>
                <Label>Town or city</Label>
                <Input value={form.city} onChange={set('city')} />
              </Field>
              <Field>
                <Label>Country</Label>
                <Input value={form.country} onChange={set('country')} placeholder="Kenya" />
              </Field>
              <Field>
                <Label>Phone</Label>
                <Input type="tel" value={form.phone} onChange={set('phone')} placeholder="+254 …" />
              </Field>
            </div>
          </DialogBody>
          <DialogActions>
            <Button plain onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="btn-primary" disabled={!valid || save.isPending}>
              {save.isPending ? 'Saving…' : location ? 'Save' : 'Add location'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
  )
}

function GateDialog({
                      gate,
                      locations,
                      gates,
                      onClose,
                      onSaved,
                    }: {
  gate: SecurityGate | null
  locations: OrganizationLocation[]
  gates: SecurityGate[]
  onClose: () => void
  onSaved: (text: string) => void
}) {
  const [form, setForm] = useState({
    locationId: gate?.locationId ?? (locations.length === 1 ? locations[0]!.id : ''),
    code: gate?.gateCode ?? '',
    name: gate?.gateName ?? '',
    type: gate?.gateType.toLowerCase() ?? '',
    description: gate?.description ?? '',
    monitored: gate?.isMonitored ?? false,
  })
  const [error, setError] = useState('')

  /** A one-per-location type already used here, by another gate. */
  const taken = (type: string) =>
      ONE_PER_LOCATION.includes(type) && gates.some((g) => g.locationId === form.locationId && g.id !== gate?.id && g.gateType.toLowerCase() === type)
  const types = [...ONE_PER_LOCATION, ...MANY_PER_LOCATION]
  // A new gate starts on the first type still free at its location
  const type = form.type || types.find((t) => !taken(t)) || 'side_gate'
  const here = gates.filter((g) => g.locationId === form.locationId && g.id !== gate?.id)

  const save = useMutation({
    mutationFn: () => {
      const details = {
        gateName: form.name.trim(),
        gateType: type.toUpperCase() as GateLocation,
        description: form.description.trim() || undefined,
        isMonitored: form.monitored,
      }
      return gate ? updateGate({ gateId: gate.id, ...details }) : createGate({ locationId: form.locationId, gateCode: form.code.trim(), ...details })
    },
    onSuccess: () => onSaved(gate ? 'Gate updated.' : 'Gate added.'),
    onError: (e) => setError(gateError(message(e, 'The gate wasn’t saved.'))),
  })

  const valid = form.locationId && form.name.trim() && (gate || form.code.trim()) && !taken(type)

  return (
      <Dialog open onClose={onClose} size="xl">
        <DialogTitle>{gate ? `Edit ${gate.gateName}` : 'New gate'}</DialogTitle>
        <DialogDescription>An entrance where security checks visitors in.</DialogDescription>
        <form
            onSubmit={(e) => {
              e.preventDefault()
              if (valid) save.mutate()
            }}
        >
          <DialogBody className="space-y-5">
            {error && <Notice tone="error">{error}</Notice>}
            <Field disabled={!!gate}>
              <Label>Location</Label>
              {gate && <Description>A gate stays at the location it was created at.</Description>}
              <Select value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value, type: '' })}>
                <option value="">Choose a location</option>
                {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.locationName} ({l.locationCode})
                    </option>
                ))}
              </Select>
            </Field>

            {form.locationId && here.length > 0 && (
                <p className="rounded-xl bg-canvas p-3 text-xs text-ink-muted ring-1 ring-line-soft">
                  Already here: {here.map((g) => `${g.gateName} (${words(g.gateType)})`).join(', ')}
                </p>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <Field disabled={!!gate}>
                <Label>Code</Label>
                <Description>{gate ? 'Can’t change: the audit trail refers to it.' : 'Unique across your organisation, e.g. GATE-01.'}</Description>
                <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="GATE-01" />
              </Field>
              <Field>
                <Label>Name</Label>
                <Description>What the guards call it.</Description>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Main entrance" />
              </Field>
            </div>

            <Field>
              <Label>Type</Label>
              <Description>{GATE_HINT[type]}</Description>
              <Select value={type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {types.map((t) => (
                    <option key={t} value={t} disabled={taken(t)}>
                      {words(t)}
                      {taken(t) ? ' (already here)' : ''}
                    </option>
                ))}
              </Select>
            </Field>

            <Field>
              <Label>Notes</Label>
              <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Opening hours, which side of the building, …" />
            </Field>

            <CheckboxField>
              <Checkbox color="blue" checked={form.monitored} onChange={(v) => setForm({ ...form, monitored: v })} />
              <Label>Watched around the clock</Label>
              <Description>Tick if the gate has 24-hour security monitoring.</Description>
            </CheckboxField>
          </DialogBody>
          <DialogActions>
            <Button plain onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="btn-primary" disabled={!valid || save.isPending}>
              {save.isPending ? 'Saving…' : gate ? 'Save' : 'Add gate'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
  )
}

