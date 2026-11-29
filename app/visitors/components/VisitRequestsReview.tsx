'use client';

/**
 * Visit requests waiting for the signed-in member of staff.
 *
 * The server decides who sees what (`visitRequestsToReview`): the host or department
 * manager for the first step, customer care for general reception, security for the
 * optional second step, and administrators everything (to override). This screen only
 * shows the list and sends the decision; the approve button can't be used on a request
 * the server didn't list for this person.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/app/components/button';
import { Badge } from '@/app/components/badge';
import { Textarea } from '@/app/components/textarea';
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '@/app/components/dialog';
import { CheckIcon, XMarkIcon, TruckIcon, UserGroupIcon, ShieldExclamationIcon } from '@heroicons/react/24/outline';
import {
    listVisitRequestsToReview,
    reviewVisitRequest,
    VisitRequestToReview,
} from '@/lib/visit-requests-api';

/** `14:40:00` → `14:40`. */
const hhmm = (t: string) => t.slice(0, 5);

/** `2026-11-27` → `Fri 27 Nov`, read as a calendar day (no timezone shift). */
function day(date: string): string {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-KE', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
}

export default function VisitRequestsReview() {
    const queryClient = useQueryClient();
    const [refusing, setRefusing] = useState<VisitRequestToReview | null>(null);
    const [reason, setReason] = useState('');
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

    const { data: requests = [], isLoading, isError, error } = useQuery({
        queryKey: ['visitRequestsToReview'],
        queryFn: listVisitRequestsToReview,
        refetchInterval: 30_000,
    });

    const review = useMutation({
        mutationFn: reviewVisitRequest,
        onSuccess: (result) => {
            setNotice({ ok: result.success, text: result.message });
            if (result.success) {
                setRefusing(null);
                setReason('');
            }
            queryClient.invalidateQueries({ queryKey: ['visitRequestsToReview'] });
            queryClient.invalidateQueries({ queryKey: ['expectedToday'] });
        },
        onError: (err: any) => setNotice({ ok: false, text: err?.message || 'Could not save the decision' }),
    });

    return (
        <div className="space-y-6">
            <div className="rounded-lg border border-zinc-950/10 bg-white p-6 dark:border-white/10 dark:bg-zinc-900">
                <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">Visit requests</h3>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    Requests waiting for you to approve. Once approved, the visitor is told and appears
                    in the gate&apos;s &ldquo;Expected today&rdquo; list; their own QR code lets them in.
                </p>

                {notice && (
                    <div
                        className={`mt-4 rounded-md p-3 text-sm ${
                            notice.ok
                                ? 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-200'
                                : 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-200'
                        }`}
                    >
                        {notice.text}
                    </div>
                )}

                <div className="mt-6">
                    {isLoading ? (
                        <p className="text-sm text-zinc-500">Loading…</p>
                    ) : isError ? (
                        <p className="text-sm text-red-600">{(error as any)?.message || 'Could not load visit requests.'}</p>
                    ) : requests.length === 0 ? (
                        <div className="rounded-md bg-zinc-50 p-8 text-center dark:bg-zinc-800">
                            <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing waiting for you.</p>
                        </div>
                    ) : (
                        <ul className="space-y-3">
                            {requests.map((r) => (
                                <li
                                    key={`${r.id}-${r.approvalLevel}`}
                                    className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-700"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-4">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="font-medium text-zinc-950 dark:text-white">{r.visitorName}</p>
                                                {r.numberOfVisitors > 1 && (
                                                    <span className="text-xs text-zinc-500">+{r.numberOfVisitors - 1}</span>
                                                )}
                                                <Badge color={r.step === 'security' ? 'red' : 'indigo'}>
                                                    {r.step === 'security' ? 'Security check' : 'Host approval'}
                                                </Badge>
                                                {r.assignedToMe && <Badge color="amber">Assigned to you</Badge>}
                                                {!r.visitorHasAccount && <Badge color="zinc">No app: ID or phone at gate</Badge>}
                                            </div>

                                            <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                                                {day(r.scheduledDate)} · {hhmm(r.scheduledTimeStart)}–{hhmm(r.scheduledTimeEnd)}
                                                {' · '}
                                                {r.departmentName ?? 'General reception'}
                                                {r.hostName && ` · to see ${r.hostName}`}
                                            </p>
                                            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{r.purposeOfVisit}</p>

                                            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                                                Requested by {r.requesterName}
                                                {r.visitorOrganization && ` · from ${r.visitorOrganization}`}
                                                {r.visitorIdNumber && ` · ID ****${r.visitorIdNumber.slice(-4)}`}
                                            </p>

                                            {(r.hasVehicle || r.requiresEscort || r.numberOfVisitors > 1) && (
                                                <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                                                    {r.numberOfVisitors > 1 && (
                                                        <span className="inline-flex items-center gap-1">
                              <UserGroupIcon className="size-4" /> group of {r.numberOfVisitors}
                            </span>
                                                    )}
                                                    {r.hasVehicle && (
                                                        <span className="inline-flex items-center gap-1">
                              <TruckIcon className="size-4" /> {r.vehicleRegistration ?? 'vehicle'}
                            </span>
                                                    )}
                                                    {r.requiresEscort && (
                                                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                              <ShieldExclamationIcon className="size-4" /> escort required
                            </span>
                                                    )}
                                                </p>
                                            )}
                                        </div>

                                        <div className="flex shrink-0 gap-2">
                                            <Button
                                                color="green"
                                                disabled={review.isPending}
                                                onClick={() =>
                                                    review.mutate({
                                                        preVisitRequestId: r.id,
                                                        approvalLevel: r.approvalLevel,
                                                        approved: true,
                                                    })
                                                }
                                            >
                                                <CheckIcon />
                                                Approve
                                            </Button>
                                            <Button
                                                outline
                                                disabled={review.isPending}
                                                onClick={() => {
                                                    setReason('');
                                                    setRefusing(r);
                                                }}
                                            >
                                                <XMarkIcon />
                                                Refuse
                                            </Button>
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            <Dialog open={refusing !== null} onClose={() => setRefusing(null)}>
                <DialogTitle>Refuse this visit</DialogTitle>
                <DialogDescription>
                    {refusing?.visitorName} is told your reason, so they don&apos;t come to the gate to ask.
                </DialogDescription>
                <DialogBody>
                    <Textarea
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        rows={3}
                        placeholder="e.g. The office is closed that day; please choose another date"
                    />
                </DialogBody>
                <DialogActions>
                    <Button plain onClick={() => setRefusing(null)}>
                        Cancel
                    </Button>
                    <Button
                        color="red"
                        disabled={!reason.trim() || review.isPending}
                        onClick={() =>
                            refusing &&
                            review.mutate({
                                preVisitRequestId: refusing.id,
                                approvalLevel: refusing.approvalLevel,
                                approved: false,
                                rejectionReason: reason.trim(),
                            })
                        }
                    >
                        {review.isPending ? 'Saving…' : 'Refuse visit'}
                    </Button>
                </DialogActions>
            </Dialog>
        </div>
    );
}

