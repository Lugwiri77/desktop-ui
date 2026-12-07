/**
 * Who approves a department's visit requests.
 *
 * Its manager always does, by role. Anyone else in the department can be allowed to as
 * well (a secretary or deputy), so requests don't wait while the manager is away. They
 * then see the department's requests, its approved visits and history, and are notified
 * when a request arrives.
 *
 * An administrator picks the department; a department manager only sees their own.
 *
 * No 'use client': only the Visitors page imports it.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getDepartmentVisitApprovers, setDepartmentVisitApprover, VisitApprover } from '@/lib/visit-approvers-api'
import { LoadingRows, Notice, Panel } from '../../components/kastaem-kit'
import { Badge } from '../../components/badge'
import { Select } from '../../components/select'
import { Switch } from '../../components/switch'

export default function VisitApprovers({ isAdmin }: { isAdmin: boolean }) {
    const qc = useQueryClient()
    const [departmentId, setDepartmentId] = useState<string | undefined>(undefined)

    const { data, isLoading, error: loadError } = useQuery({
        queryKey: ['departmentVisitApprovers', departmentId ?? 'default'],
        queryFn: () => getDepartmentVisitApprovers(departmentId),
    })

    const toggle = useMutation({
        mutationFn: ({ staff, canApprove }: { staff: VisitApprover; canApprove: boolean }) => setDepartmentVisitApprover(staff.id, canApprove),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['departmentVisitApprovers'] }),
    })

    const approvers = data?.staff.filter((s) => s.canApprove) ?? []
    const failure = (toggle.error ?? loadError) as Error | null

    return (
        <Panel
            title="Who approves visit requests"
            actions={
                isAdmin &&
                data &&
                data.departments.length > 0 && (
                    <Select value={data.departmentId ?? ''} onChange={(e) => setDepartmentId(e.target.value)} aria-label="Department">
                        {data.departments.map((d) => (
                            <option key={d.departmentId} value={d.departmentId}>
                                {d.name}
                            </option>
                        ))}
                    </Select>
                )
            }
        >
            <p className="-mt-3 mb-5 max-w-prose text-sm text-ink-muted">
                A department’s manager always approves its visit requests. Switch someone on to let them approve too, such as a secretary or deputy, so
                visitors aren’t kept waiting while the manager is away.
            </p>

            {failure && <Notice tone="error" className="mb-4">{failure.message}</Notice>}
            {isLoading && <LoadingRows rows={3} />}
            {data && !data.departmentId && <p className="text-sm text-ink-faint">Your organisation has no departments yet.</p>}

            {data?.departmentId && (
                <>
                    <Notice tone={approvers.length === 0 ? 'attention' : 'info'} className="mb-2">
                        {approvers.length === 0
                            ? `Nobody approves ${data.departmentName}’s visits yet. Requests to it wait for an administrator.`
                            : `${approvers.length} ${approvers.length === 1 ? 'person approves' : 'people approve'} ${data.departmentName}’s visits.`}
                    </Notice>
                    <ul className="divide-y divide-line-soft">
                        {data.staff.length === 0 && <li className="py-3 text-sm text-ink-faint">Nobody is in this department yet.</li>}
                        {data.staff.map((s) => (
                            <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-ink">{s.name}</p>
                                    <p className="truncate text-xs text-ink-faint">
                                        {s.isActive ? s.designation || '—' : 'Not signed in yet: they must sign in before they can approve'}
                                    </p>
                                </div>
                                {s.isManager ? (
                                    <Badge color="blue">Manager, approves by role</Badge>
                                ) : (
                                    <Switch
                                        color="blue"
                                        checked={s.canApprove}
                                        disabled={toggle.isPending}
                                        onChange={(on) => toggle.mutate({ staff: s, canApprove: on })}
                                        aria-label={`${s.name} can approve`}
                                    />
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </Panel>
    )
}



