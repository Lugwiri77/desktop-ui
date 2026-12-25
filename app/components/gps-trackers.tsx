'use client'

/**
 * GPS trackers on a fleet (school buses or PSVs): which vehicle has one, whether it's
 * reporting, fitting and removing them. Backend src/tracking.rs; positions reach Kastaem
 * through Traccar and are kept only while the vehicle's trip or shift is open.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import type { TrackerBody, TrackersApi } from '@/lib/trackers-api'
import { Badge } from './badge'
import { Button } from './button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from './dialog'
import { Field, Label } from './fieldset'
import { Input } from './input'
import { Select } from './select'
import { LoadingRows, Notice, Panel } from './kastaem-kit'

const msg = (e: unknown, fallback: string) =>
    ((e instanceof Error && e.message) || fallback).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')

export function GpsTrackers({
    api,
    queryKey,
    vehicles,
    canManage,
}: {
    api: TrackersApi
    queryKey: readonly unknown[]
    vehicles: { id: string; name: string }[]
    canManage: boolean
}) {
    const qc = useQueryClient()
    const key = [...queryKey, 'trackers']
    const q = useQuery({ queryKey: key, queryFn: api.list, refetchInterval: 60_000 })
    const [fitting, setFitting] = useState<string | 'any' | null>(null)
    const [error, setError] = useState<string | null>(null)
    const remove = useMutation({
        mutationFn: (id: string) => api.remove(id),
        onMutate: () => setError(null),
        onSuccess: () => qc.invalidateQueries({ queryKey: key }),
        onError: (e) => setError(msg(e, 'Couldn’t remove the tracker.')),
    })
    const byVehicle = new Map((q.data?.trackers ?? []).map((t) => [t.vehicleId, t]))
    return (
        <Panel
            title="GPS trackers"
            actions={
                canManage &&
                vehicles.length > 0 && (
                    <Button onClick={() => setFitting('any')}>
                        <PlusIcon data-slot="icon" />
                        Fit a tracker
                    </Button>
                )
            }
        >
            <p className="mb-3 text-sm text-ink-muted">
                A tracker fitted to a vehicle shows where it is even when the crew’s phone is off. Like the phone, its position is kept only while the vehicle is on a
                trip or shift. Point the tracker at Kastaem’s tracking server (your Kastaem contact has the address and port for your model) and type its IMEI here.
            </p>
            {error && (
                <Notice tone="error" className="mb-3" onDismiss={() => setError(null)}>
                    {error}
                </Notice>
            )}
            {q.error && <Notice tone="error">{msg(q.error, 'Couldn’t load the trackers.')}</Notice>}
            {q.isLoading && <LoadingRows />}
            {q.data && (
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="text-ink-muted">
                            <tr>
                                <th className="py-2 pr-4 font-medium">Vehicle</th>
                                <th className="py-2 pr-4 font-medium">Tracker</th>
                                <th className="py-2 pr-4 font-medium">Last heard from</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                            {vehicles.map((v) => {
                                const t = byVehicle.get(v.id)
                                return (
                                    <tr key={v.id}>
                                        <td className="py-2.5 pr-4 font-medium text-ink">{v.name}</td>
                                        <td className="py-2.5 pr-4">
                                            {t ? (
                                                <>
                                                    <span className="font-mono">{t.uniqueId}</span>
                                                    <span className="text-ink-muted">
                                                        {t.model ? ` · ${t.model}` : ''}
                                                        {t.simPhone ? ` · SIM ${t.simPhone}` : ''}
                                                    </span>
                                                </>
                                            ) : (
                                                <span className="text-ink-muted">None (the crew’s phone only)</span>
                                            )}
                                        </td>
                                        <td className="py-2.5 pr-4">
                                            {t &&
                                                (t.reporting ? (
                                                    <Badge color="green">Reporting · {t.lastSeenShown}</Badge>
                                                ) : t.lastSeenShown ? (
                                                    <Badge color="amber">Quiet since {t.lastSeenShown}</Badge>
                                                ) : (
                                                    <Badge color="zinc">Not heard from yet</Badge>
                                                ))}
                                        </td>
                                        <td className="py-2.5 text-right whitespace-nowrap">
                                            {canManage &&
                                                (t ? (
                                                    <Button
                                                        plain
                                                        disabled={remove.isPending}
                                                        onClick={() => confirm(`Remove tracker ${t.uniqueId} from ${v.name}?`) && remove.mutate(t.id)}
                                                    >
                                                        Remove
                                                    </Button>
                                                ) : (
                                                    <Button plain onClick={() => setFitting(v.id)}>
                                                        Fit one
                                                    </Button>
                                                ))}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            )}
            {q.data && !q.data.traccarLinked && (
                <p className="mt-3 text-xs text-ink-muted">The tracking server isn’t linked yet: Kastaem adds your trackers there by hand for now.</p>
            )}
            {fitting && (
                <FitDialog
                    api={api}
                    vehicles={vehicles}
                    vehicleId={fitting === 'any' ? (vehicles.find((v) => !byVehicle.has(v.id)) ?? vehicles[0]).id : fitting}
                    onDone={() => {
                        qc.invalidateQueries({ queryKey: key })
                        setFitting(null)
                    }}
                    onClose={() => setFitting(null)}
                />
            )}
        </Panel>
    )
}

function FitDialog({
    api,
    vehicles,
    vehicleId,
    onDone,
    onClose,
}: {
    api: TrackersApi
    vehicles: { id: string; name: string }[]
    vehicleId: string
    onDone: () => void
    onClose: () => void
}) {
    const [f, setF] = useState<TrackerBody>({ vehicleId, uniqueId: '', model: '', simPhone: '' })
    const [error, setError] = useState<string | null>(null)
    const save = useMutation({
        mutationFn: () => api.fit({ ...f, model: f.model || null, simPhone: f.simPhone || null }),
        onSuccess: onDone,
        onError: (e) => setError(msg(e, 'Couldn’t fit the tracker.')),
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Fit a GPS tracker</DialogTitle>
            <DialogDescription>A vehicle has one tracker: fitting a new one replaces the old.</DialogDescription>
            <DialogBody className="space-y-4">
                {error && (
                    <Notice tone="error" onDismiss={() => setError(null)}>
                        {error}
                    </Notice>
                )}
                <Field>
                    <Label>Vehicle</Label>
                    <Select value={f.vehicleId} onChange={(e) => setF({ ...f, vehicleId: e.target.value })}>
                        {vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                                {v.name}
                            </option>
                        ))}
                    </Select>
                </Field>
                <Field>
                    <Label>IMEI (on the tracker’s label)</Label>
                    <Input value={f.uniqueId} onChange={(e) => setF({ ...f, uniqueId: e.target.value })} placeholder="356307042441013" inputMode="numeric" />
                </Field>
                <Field>
                    <Label>Model (optional)</Label>
                    <Input value={f.model ?? ''} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="Teltonika FMB920, Concox GT06N…" />
                </Field>
                <Field>
                    <Label>The tracker’s SIM number (optional)</Label>
                    <Input value={f.simPhone ?? ''} onChange={(e) => setF({ ...f, simPhone: e.target.value })} placeholder="For topping up its data" />
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button disabled={!f.uniqueId.trim() || save.isPending} onClick={() => save.mutate()}>
                    Fit the tracker
                </Button>
            </DialogActions>
        </Dialog>
    )
}
