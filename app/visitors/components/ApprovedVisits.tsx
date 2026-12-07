/**
 * Approved visits waiting for the visitor to arrive.
 *
 * A request comes here once approved (nothing is left to decide) and leaves when the
 * visitor checks in at the gate. `todayOnly` is the dashboard's "Expected today" card; the
 * tab shows today and every later day.
 *
 * No 'use client': only the Visitors page and its components import it.
 */

import { useQuery } from '@tanstack/react-query'
import { CalendarDaysIcon, QrCodeIcon, ShieldExclamationIcon, TruckIcon, UserGroupIcon } from '@heroicons/react/16/solid'
import { clock, day, listApprovedVisitsAwaitingArrival, moment, VisitRecord } from '@/lib/desktop-visit-records-api'
import { EmptyState, LoadingRows, Notice, Panel } from '../../components/kastaem-kit'
import { Badge } from '../../components/badge'

export const APPROVED_VISITS_KEY = ['approvedVisitsAwaitingArrival']

export default function ApprovedVisits({ todayOnly = false }: { todayOnly?: boolean }) {
    const { data = [], isLoading, isError, error } = useQuery({
        queryKey: APPROVED_VISITS_KEY,
        queryFn: listApprovedVisitsAwaitingArrival,
        refetchInterval: 30_000,
    })

    // "Today" is the organisation's, from the server, not this computer's
    const visits = todayOnly ? data.filter((v) => v.isToday) : data
    const byDay = visits.reduce<Record<string, VisitRecord[]>>((acc, v) => {
        ;(acc[v.scheduledDate] ??= []).push(v)
        return acc
    }, {})

    return (
        <Panel
            title={todayOnly ? 'Expected today' : 'Approved, awaiting arrival'}
            actions={visits.length > 0 && <span className="text-sm text-ink-faint tabular-nums">{visits.length}</span>}
        >
            {isLoading ? (
                <LoadingRows rows={2} />
            ) : isError ? (
                <Notice tone="error">{(error as Error)?.message || 'Could not load approved visits.'}</Notice>
            ) : visits.length === 0 ? (
                todayOnly ? (
                    <p className="text-sm text-ink-faint">Nobody else is expected today.</p>
                ) : (
                    <EmptyState icon={CalendarDaysIcon} title="No approved visits waiting" text="A visit appears here once approved, and leaves when the visitor checks in." />
                )
            ) : (
                <div className="space-y-6">
                    {Object.entries(byDay).map(([date, list]) => (
                        <div key={date}>
                            {!todayOnly && (
                                <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-faint uppercase">{list[0].isToday ? `Today · ${day(date)}` : day(date)}</h3>
                            )}
                            <ul className="divide-y divide-line-soft">
                                {list.map((v) => (
                                    <li key={v.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-medium text-ink">{v.visitorName}</span>
                                                {v.visitorOrganization && <span className="text-sm text-ink-faint">· {v.visitorOrganization}</span>}
                                                {v.runningLate ? <Badge color="amber">Running late</Badge> : <Badge color="green">{v.statusLabel}</Badge>}
                                            </div>
                                            <p className="mt-0.5 text-sm text-ink-muted">{v.purposeOfVisit}</p>
                                            <p className="mt-0.5 text-xs text-ink-faint">
                                                {[v.departmentName, v.hostName && `host ${v.hostName}`].filter(Boolean).join(' · ') || 'General reception'}
                                                {v.decidedAt && ` · approved ${moment(v.decidedAt)}${v.decidedByName ? ` by ${v.decidedByName}` : ''}`}
                                            </p>
                                        </div>
                                        <div className="flex flex-col items-end gap-1">
                      <span className="text-sm font-medium text-primary tabular-nums">
                        {clock(v.scheduledTimeStart)} – {clock(v.scheduledTimeEnd)}
                      </span>
                                            <div className="flex items-center gap-3 text-xs text-ink-faint">
                                                {v.numberOfVisitors > 1 && (
                                                    <span className="inline-flex items-center gap-1" title="Visitors in the group">
                            <UserGroupIcon className="size-4" />
                                                        {v.numberOfVisitors}
                          </span>
                                                )}
                                                {v.hasVehicle && (
                                                    <span className="inline-flex items-center gap-1">
                            <TruckIcon className="size-4" />
                                                        {v.vehicleRegistration || 'Vehicle'}
                          </span>
                                                )}
                                                {v.requiresEscort && (
                                                    <span className="inline-flex items-center gap-1 text-accent-text">
                            <ShieldExclamationIcon className="size-4" />
                            Escort
                          </span>
                                                )}
                                                {v.visitorHasAccount && (
                                                    <span className="inline-flex items-center gap-1" title="Their own QR code lets them in">
                            <QrCodeIcon className="size-4" />
                            App
                          </span>
                                                )}
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            )}
        </Panel>
    )
}



