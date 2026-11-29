'use client';

/**
 * My visitors: visitors sent to me by name, and (for whoever may see them, or the
 * department's manager) visitors sent to my department as a whole.
 *
 * Shown to every member of staff. Being the person a visitor was sent to is enough to
 * take them, finish with them or pass them on; the server checks the same rule.
 *
 *   Take             I'm with them now (status "in service")
 *   Done, may leave  served: the gate checks them out on their way out
 *   Send elsewhere   to another department or person, with a note for them
 */

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/app/components/badge';
import { Button } from '@/app/components/button';
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '@/app/components/dialog';
import {
    completeService,
    getMyAssignedVisitors,
    getRoutingDestinations,
    startService,
    transferVisitor,
    VisitorLog,
} from '@/lib/visitor-management';

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
const clockTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', hour12: true });

const STATUS: Record<string, { label: string; color: 'amber' | 'blue' | 'green' | 'zinc' }> = {
    routed: { label: 'On the way', color: 'amber' },
    transferred: { label: 'Passed to you', color: 'amber' },
    in_service: { label: 'With you', color: 'blue' },
    completed: { label: 'Done, leaving', color: 'green' },
};

const fieldClass =
    'mt-1 w-full rounded-md border border-zinc-950/10 bg-white px-3 py-2 text-sm text-zinc-950 dark:border-white/10 dark:bg-zinc-800 dark:text-white';

export default function MyVisitors({ currentUserId }: { currentUserId: string }) {
    const qc = useQueryClient();
    const [error, setError] = useState<string | null>(null);
    const [passing, setPassing] = useState<VisitorLog | null>(null);
    const [finishing, setFinishing] = useState<VisitorLog | null>(null);

    const { data: visitors = [], isLoading } = useQuery({
        queryKey: ['myAssignedVisitors'],
        queryFn: getMyAssignedVisitors,
        refetchInterval: 15_000,
    });

    // Times move without a refetch
    const [, setTick] = useState(0);
    useEffect(() => {
        const t = setInterval(() => setTick((n) => n + 1), 30_000);
        return () => clearInterval(t);
    }, []);

    const refresh = () => {
        setError(null);
        qc.invalidateQueries({ queryKey: ['myAssignedVisitors'] });
        qc.invalidateQueries({ queryKey: ['activeVisitors'] });
        qc.invalidateQueries({ queryKey: ['visitorStats'] });
    };
    const take = useMutation({
        mutationFn: (id: string) => startService(id),
        onSuccess: refresh,
        onError: (e: Error) => setError(e.message),
    });

    // Mine first, then the department's; oldest first within each
    const sorted = [...visitors].sort((a, b) => {
        const mineA = a.destinationStaff?.id === currentUserId ? 0 : 1;
        const mineB = b.destinationStaff?.id === currentUserId ? 0 : 1;
        return mineA - mineB || a.entryTime.localeCompare(b.entryTime);
    });

    return (
        <div className="rounded-lg border border-zinc-950/10 bg-white p-6 dark:border-white/10 dark:bg-zinc-900">
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                My visitors{visitors.length > 0 && <span className="ml-2 text-sm font-normal text-zinc-500">({visitors.length})</span>}
            </h3>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Visitors sent to you (and to your department, if you look after its visitors). Take them when you meet them,
                mark them done when they may leave, or send them on.
            </p>

            {error && (
                <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
                    {error}
                </p>
            )}
            {isLoading && <p className="mt-4 text-sm text-zinc-500">Loading…</p>}
            {!isLoading && visitors.length === 0 && (
                <p className="mt-4 rounded-md bg-zinc-50 p-6 text-center text-sm text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                    Nobody has been sent to you.
                </p>
            )}

            <ul className="mt-4 space-y-3">
                {sorted.map((v) => {
                    const status = STATUS[v.status] ?? { label: v.status.replace('_', ' '), color: 'zinc' as const };
                    const forMe = v.destinationStaff?.id === currentUserId;
                    const since = minutesSince(v.updatedAt ?? v.entryTime);
                    return (
                        <li
                            key={v.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-700"
                        >
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-medium text-zinc-950 dark:text-white">{v.visitorFullName}</span>
                                    <Badge color={status.color}>{status.label}</Badge>
                                    {!forMe && v.destinationDepartment && <Badge color="zinc">For {v.destinationDepartment.name}</Badge>}
                                    {v.preVisitRequestId && <Badge color="indigo">Booked</Badge>}
                                </div>
                                <p className="mt-1 truncate text-sm text-zinc-600 dark:text-zinc-400">
                                    {v.purposeOfVisit || 'Purpose not given'}
                                    {v.destinationOfficeLocation ? ` · ${v.destinationOfficeLocation}` : ''}
                                </p>
                                <p className="mt-0.5 text-xs text-zinc-500">
                                    {v.visitorPhoneNumber} · in at {clockTime(v.entryTime)} · {since} min since last update
                                </p>
                            </div>
                            <div className="flex shrink-0 gap-2">
                                {(v.status === 'routed' || v.status === 'transferred') && (
                                    <Button color="indigo" onClick={() => take.mutate(v.id)} disabled={take.isPending}>
                                        Take
                                    </Button>
                                )}
                                {(v.status === 'routed' || v.status === 'transferred' || v.status === 'in_service') && (
                                    <>
                                        <Button outline onClick={() => setFinishing(v)}>
                                            Done, may leave
                                        </Button>
                                        <Button plain onClick={() => setPassing(v)}>
                                            Send elsewhere
                                        </Button>
                                    </>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>

            {finishing && (
                <FinishDialog
                    visitor={finishing}
                    onClose={() => setFinishing(null)}
                    onDone={() => {
                        setFinishing(null);
                        refresh();
                    }}
                />
            )}
            {passing && (
                <PassOnDialog
                    visitor={passing}
                    onClose={() => setPassing(null)}
                    onDone={() => {
                        setPassing(null);
                        refresh();
                    }}
                />
            )}
        </div>
    );
}

function FinishDialog({ visitor, onClose, onDone }: { visitor: VisitorLog; onClose: () => void; onDone: () => void }) {
    const [notes, setNotes] = useState('');
    const [error, setError] = useState<string | null>(null);
    const finish = useMutation({
        mutationFn: () => completeService(visitor.id, notes.trim() || undefined),
        onSuccess: onDone,
        onError: (e: Error) => setError(e.message),
    });
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{visitor.visitorFullName} is done</DialogTitle>
            <DialogDescription>They may leave; the gate checks them out on their way.</DialogDescription>
            <DialogBody>
                <label className="block text-sm font-medium text-zinc-950 dark:text-white">
                    Note (optional)
                    <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={fieldClass} />
                </label>
                {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="indigo" onClick={() => finish.mutate()} disabled={finish.isPending}>
                    {finish.isPending ? 'Saving…' : 'Done, may leave'}
                </Button>
            </DialogActions>
        </Dialog>
    );
}

function PassOnDialog({ visitor, onClose, onDone }: { visitor: VisitorLog; onClose: () => void; onDone: () => void }) {
    const [departmentId, setDepartmentId] = useState('');
    const [staffId, setStaffId] = useState('');
    const [notes, setNotes] = useState('');
    const [error, setError] = useState<string | null>(null);
    const { data: destinations = [] } = useQuery({
        queryKey: ['routingDestinations'],
        queryFn: getRoutingDestinations,
        staleTime: 60_000,
    });
    const department = destinations.find((d) => d.id === departmentId);

    const pass = useMutation({
        mutationFn: () =>
            transferVisitor({
                visitorLogId: visitor.id,
                toDepartmentId: departmentId || undefined,
                toStaffId: staffId || undefined,
                notes: notes.trim(),
            }),
        onSuccess: onDone,
        onError: (e: Error) => setError(e.message),
    });

    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>Send {visitor.visitorFullName} elsewhere</DialogTitle>
            <DialogDescription>The person or department you choose is told they&apos;re coming.</DialogDescription>
            <DialogBody>
                <div className="space-y-4">
                    <label className="block text-sm font-medium text-zinc-950 dark:text-white">
                        Department
                        <select
                            value={departmentId}
                            onChange={(e) => {
                                setDepartmentId(e.target.value);
                                setStaffId('');
                            }}
                            className={fieldClass}
                        >
                            <option value="">Choose a department…</option>
                            {destinations.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    {department && department.staff.length > 0 && (
                        <label className="block text-sm font-medium text-zinc-950 dark:text-white">
                            Person (optional)
                            <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className={fieldClass}>
                                <option value="">Anyone in {department.name}</option>
                                {department.staff.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name}
                                        {s.isOnline ? ' · online' : ''}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <label className="block text-sm font-medium text-zinc-950 dark:text-white">
                        Note for them
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows={3}
                            placeholder="What they need help with"
                            className={fieldClass}
                        />
                    </label>
                    {error && <p className="text-sm text-red-600">{error}</p>}
                </div>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    color="indigo"
                    onClick={() => pass.mutate()}
                    disabled={pass.isPending || !(departmentId || staffId) || !notes.trim()}
                >
                    {pass.isPending ? 'Sending…' : 'Send'}
                </Button>
            </DialogActions>
        </Dialog>
    );
}


