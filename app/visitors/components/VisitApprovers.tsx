'use client';

/**
 * Who approves a department's visit requests.
 *
 * Its manager always does (by role). Anyone else in the department can be allowed to as
 * well (a secretary or deputy), so requests don't wait while the manager is away. They
 * then see the department's requests in Visit requests, its Approved list and History,
 * and are notified when a request arrives.
 *
 * An administrator picks the department; a department manager only ever sees their own.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/app/components/badge';
import { getDepartmentVisitApprovers, setDepartmentVisitApprover, VisitApprover } from '@/lib/visit-approvers-api';

export default function VisitApprovers({ isAdmin }: { isAdmin: boolean }) {
    const qc = useQueryClient();
    const [departmentId, setDepartmentId] = useState<string | undefined>(undefined);
    const [error, setError] = useState<string | null>(null);

    const { data, isLoading, error: loadError } = useQuery({
        queryKey: ['departmentVisitApprovers', departmentId ?? 'default'],
        queryFn: () => getDepartmentVisitApprovers(departmentId),
    });

    const toggle = useMutation({
        mutationFn: ({ staff, canApprove }: { staff: VisitApprover; canApprove: boolean }) =>
            setDepartmentVisitApprover(staff.id, canApprove),
        onSuccess: () => {
            setError(null);
            qc.invalidateQueries({ queryKey: ['departmentVisitApprovers'] });
        },
        onError: (e: Error) => setError(e.message),
    });

    const approvers = data?.staff.filter((s) => s.canApprove) ?? [];

    return (
        <div className="rounded-lg border border-zinc-950/10 bg-white p-6 dark:border-white/10 dark:bg-zinc-900">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">Who approves visit requests</h3>
                    <p className="mt-1 max-w-prose text-sm text-zinc-600 dark:text-zinc-400">
                        The department&apos;s manager always approves its visit requests. Switch someone on to let them approve
                        too, for example a secretary or deputy, so visitors aren&apos;t kept waiting when the manager is away.
                    </p>
                </div>
                {isAdmin && data && data.departments.length > 0 && (
                    <label className="flex flex-col text-xs text-zinc-500">
                        Department
                        <select
                            value={data.departmentId ?? ''}
                            onChange={(e) => setDepartmentId(e.target.value)}
                            className="mt-1 rounded-md border border-zinc-950/10 bg-white px-3 py-1.5 text-sm text-zinc-950 dark:border-white/10 dark:bg-zinc-800 dark:text-white"
                        >
                            {data.departments.map((d) => (
                                <option key={d.departmentId} value={d.departmentId}>
                                    {d.name}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
            </div>

            {(error || loadError) && (
                <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
                    {error ?? (loadError as Error).message}
                </p>
            )}

            {isLoading && <p className="mt-4 text-sm text-zinc-500">Loading…</p>}

            {data && !data.departmentId && (
                <p className="mt-4 text-sm text-zinc-500">Your organisation has no departments yet.</p>
            )}

            {data?.departmentId && (
                <>
                    <p className="mt-4 text-sm text-zinc-700 dark:text-zinc-300">
                        {approvers.length === 0
                            ? `Nobody approves ${data.departmentName}'s visits yet. Requests to it will wait for an administrator.`
                            : `${approvers.length} ${approvers.length === 1 ? 'person approves' : 'people approve'} ${data.departmentName}'s visits.`}
                    </p>
                    <ul className="mt-3 divide-y divide-zinc-950/5 dark:divide-white/5">
                        {data.staff.length === 0 && (
                            <li className="py-3 text-sm text-zinc-500">Nobody is in this department yet.</li>
                        )}
                        {data.staff.map((s) => (
                            <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-zinc-950 dark:text-white">
                                        {s.name}
                                        {s.isManager && <span className="ml-2 text-xs font-normal text-zinc-500">Manager</span>}
                                    </p>
                                    <p className="truncate text-xs text-zinc-500">
                                        {s.isActive ? s.designation || '—' : 'Not activated yet: they must sign in before they can approve'}
                                    </p>
                                </div>
                                {s.isManager ? (
                                    <Badge color="indigo">Approves by role</Badge>
                                ) : (
                                    <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                                        <input
                                            type="checkbox"
                                            checked={s.canApprove}
                                            disabled={toggle.isPending}
                                            onChange={(e) => toggle.mutate({ staff: s, canApprove: e.target.checked })}
                                            className="h-4 w-4"
                                        />
                                        Can approve
                                    </label>
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </div>
    );
}


