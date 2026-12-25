'use client'

/**
 * A day scholar's school bus (backend src/education/transport.rs): the route and stop for the
 * morning and for the evening, and whether they may get off in the evening with no adult
 * there. Boarders don't ride the daily buses.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { gateApi } from '@/lib/gate-api'
import { schoolTransportApi, type Leg, type Run, type StudentTransport } from '@/lib/school-transport-api'
import { Button } from '../../components/button'
import { Select } from '../../components/select'
import { Notice } from '../../components/kastaem-kit'

const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function StudentTransportPanel({ studentId }: { studentId: string }) {
    const qc = useQueryClient()
    // Shared with the gate panel above: boarders don't ride
    const gate = useQuery({ queryKey: ['student-gate', studentId], queryFn: () => gateApi.studentGate(studentId) })
    const isBoarder = gate.data?.isBoarder ?? true
    const [error, setError] = useState<string | null>(null)
    const mine = useQuery({ queryKey: ['student-transport', studentId], queryFn: () => schoolTransportApi.student(studentId), enabled: !isBoarder })
    const office = useQuery({ queryKey: ['school-transport'], queryFn: schoolTransportApi.office, enabled: !isBoarder })
    const save = useMutation({
        mutationFn: (body: Parameters<typeof schoolTransportApi.setStudent>[1]) => schoolTransportApi.setStudent(studentId, body),
        onSuccess: (t: StudentTransport) => {
            qc.setQueryData(['student-transport', studentId], t)
            qc.invalidateQueries({ queryKey: ['school-transport'] })
            setError(null)
        },
        onError: (e) => setError(msg(e, 'Couldn’t save the bus.')),
    })

    if (isBoarder) return null
    // Schools with no routes don't see this
    if (mine.isLoading || office.isLoading || !office.data || office.data.routes.length === 0) return null
    if (mine.error) return <Notice tone="error">{msg(mine.error, 'Couldn’t load the school bus.')}</Notice>
    const t = mine.data!
    const routes = office.data.routes.filter((r) => r.isActive)

    const row = (run: Run, leg: Leg | null) => {
        const route = routes.find((r) => r.id === leg?.routeId)
        return (
            <div className="grid grid-cols-[6rem_1fr_1fr] items-center gap-2" key={run}>
                <span className="text-sm font-medium capitalize text-ink">{run}</span>
                <Select
                    aria-label={`${run} route`}
                    value={leg?.routeId ?? ''}
                    disabled={save.isPending}
                    onChange={(e) => {
                        const r = routes.find((x) => x.id === e.target.value)
                        if (!r) return save.mutate({ [run]: null })
                        const stop = r.stops[0]
                        if (stop) save.mutate({ [run]: { routeId: r.id, stopId: stop.id!, mayWalkAlone: leg?.mayWalkAlone ?? false } })
                    }}
                >
                    <option value="">Doesn’t ride</option>
                    {routes.map((r) => (
                        <option key={r.id} value={r.id} disabled={r.stops.length === 0}>
                            {r.name}
                        </option>
                    ))}
                </Select>
                {route ? (
                    <Select
                        aria-label={`${run} stop`}
                        value={leg?.stopId ?? ''}
                        disabled={save.isPending}
                        onChange={(e) => save.mutate({ [run]: { routeId: route.id, stopId: e.target.value, mayWalkAlone: leg?.mayWalkAlone ?? false } })}
                    >
                        {route.stops.map((s) => (
                            <option key={s.id} value={s.id}>
                                {s.name}
                                {(run === 'morning' ? s.morningTime : s.eveningTime) ? ` · ${run === 'morning' ? s.morningTime : s.eveningTime}` : ''}
                            </option>
                        ))}
                    </Select>
                ) : (
                    <span />
                )}
            </div>
        )
    }

    return (
        <section className="space-y-3 rounded-lg border border-line p-4">
            <h3 className="font-display text-sm font-semibold text-ink">School bus</h3>
            {error && (
                <Notice tone="error" onDismiss={() => setError(null)}>
                    {error}
                </Notice>
            )}
            {row('morning', t.morning)}
            {row('evening', t.evening)}
            {t.evening && (
                <label className="flex items-center gap-2 text-sm">
                    <input
                        type="checkbox"
                        checked={t.evening.mayWalkAlone}
                        disabled={save.isPending}
                        onChange={(e) => save.mutate({ evening: { routeId: t.evening!.routeId, stopId: t.evening!.stopId, mayWalkAlone: e.target.checked } })}
                    />
                    May get off in the evening with no adult there
                </label>
            )}
            {t.evening && !t.evening.mayWalkAlone && t.mustBeCollected && (
                <p className="text-xs text-ink-muted">The attendant hands {t.name.split(' ')[0]} only to a guardian or an authorised pickup person at the stop.</p>
            )}
            {(t.morning || t.evening) && (
                <Button plain onClick={() => save.mutate({ morning: null, evening: null })} disabled={save.isPending}>
                    Take off the bus
                </Button>
            )}
        </section>
    )
}
