'use client';

/**
 * Approved visits waiting for the visitor to arrive.
 *
 * Where a request goes once it's approved: it leaves "Visit requests" (nothing left to
 * decide) and stays here until the visitor checks in at the gate. `todayOnly` is the
 * dashboard's "Expected today" card; the tab shows today and every later day.
 */

import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/app/components/badge';
import { TruckIcon, UserGroupIcon, ShieldExclamationIcon, QrCodeIcon } from '@heroicons/react/24/outline';
import { listApprovedVisitsAwaitingArrival, clock, day, moment, VisitRecord } from '@/lib/desktop-visit-records-api';

export const APPROVED_VISITS_KEY = ['approvedVisitsAwaitingArrival'];

export default function ApprovedVisits({ todayOnly = false }: { todayOnly?: boolean }) {
    const { data = [], isLoading, isError, error } = useQuery({
        queryKey: APPROVED_VISITS_KEY,
        queryFn: listApprovedVisitsAwaitingArrival,
        refetchInterval: 30_000,
    });

    // "Today" is the organisation's, from the server, not this computer's
    const visits = todayOnly ? data.filter((v) => v.isToday) : data;

    // Grouped by day, in order
    const byDay = visits.reduce<Record<string, VisitRecord[]>>((acc, v) => {
        (acc[v.scheduledDate] ??= []).push(v);
        return acc;
    }, {});

    return (
        <div className="rounded-lg border border-zinc-950/10 bg-white p-6 dark:border-white/10 dark:bg-zinc-900">
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {todayOnly ? 'Expected today' : 'Approved, awaiting arrival'}
                {visits.length > 0 && (
                    <span className="ml-2 text-sm font-normal text-zinc-500">({visits.length})</span>
                )}
            </h3>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {todayOnly
                    ? 'Approved visitors due today who have not reached the gate yet.'
                    : 'Approved visit requests whose visitor has not arrived yet. A visit leaves this list when the visitor checks in at the gate.'}
            </p>

            {isLoading && <p className="mt-4 text-sm text-zinc-500">Loading…</p>}
            {isError && (
                <p className="mt-4 text-sm text-red-600">
                    {(error as Error)?.message || 'Could not load approved visits'}
                </p>
            )}
            {!isLoading && !isError && visits.length === 0 && (
                <p className="mt-4 text-sm text-zinc-500">
                    {todayOnly ? 'Nobody else is expected today.' : 'No approved visits are waiting.'}
                </p>
            )}

            <div className="mt-4 space-y-6">
                {Object.entries(byDay).map(([date, list]) => (
                    <div key={date}>
                        {!todayOnly && (
                            <h4 className="mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                                {list[0].isToday ? `Today · ${day(date)}` : day(date)}
                            </h4>
                        )}
                        <ul className="divide-y divide-zinc-950/5 dark:divide-white/5">
                            {list.map((v) => (
                                <li key={v.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-medium text-zinc-950 dark:text-white">{v.visitorName}</span>
                                            {v.visitorOrganization && (
                                                <span className="text-sm text-zinc-500">· {v.visitorOrganization}</span>
                                            )}
                                            {v.runningLate ? (
                                                <Badge color="amber">Running late</Badge>
                                            ) : (
                                                <Badge color="green">{v.statusLabel}</Badge>
                                            )}
                                        </div>
                                        <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">{v.purposeOfVisit}</p>
                                        <p className="mt-0.5 text-xs text-zinc-500">
                                            {[v.departmentName, v.hostName && `host ${v.hostName}`].filter(Boolean).join(' · ') ||
                                                'General reception'}
                                            {v.decidedAt &&
                                                ` · approved ${moment(v.decidedAt)}${v.decidedByName ? ` by ${v.decidedByName}` : ''}`}
                                        </p>
                                    </div>
                                    <div className="flex flex-col items-end gap-1 text-sm">
                    <span className="font-medium text-zinc-950 dark:text-white">
                      {clock(v.scheduledTimeStart)} – {clock(v.scheduledTimeEnd)}
                    </span>
                                        <div className="flex items-center gap-3 text-xs text-zinc-500">
                                            {v.numberOfVisitors > 1 && (
                                                <span className="inline-flex items-center gap-1">
                          <UserGroupIcon className="h-4 w-4" />
                                                    {v.numberOfVisitors}
                        </span>
                                            )}
                                            {v.hasVehicle && (
                                                <span className="inline-flex items-center gap-1">
                          <TruckIcon className="h-4 w-4" />
                                                    {v.vehicleRegistration || 'Vehicle'}
                        </span>
                                            )}
                                            {v.requiresEscort && (
                                                <span className="inline-flex items-center gap-1">
                          <ShieldExclamationIcon className="h-4 w-4" />
                          Escort
                        </span>
                                            )}
                                            {v.visitorHasAccount && (
                                                <span className="inline-flex items-center gap-1" title="Their own QR code admits them">
                          <QrCodeIcon className="h-4 w-4" />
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
        </div>
    );
}

