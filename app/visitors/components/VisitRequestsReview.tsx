/**
 * Visit requests waiting for the signed-in member of staff.
 *
 * The server decides who sees what: the host or department manager for the first step,
 * customer care for general reception, security for the optional second step, and
 * administrators everything. This screen only lists them and sends the decision.
 *
 * No 'use client': only the Visitors page imports it.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckIcon, InboxIcon, ShieldExclamationIcon, TruckIcon, UserGroupIcon, XMarkIcon } from '@heroicons/react/16/solid'
import { listVisitRequestsToReview, reviewVisitRequest, VisitRequestToReview } from '@/lib/visit-requests-api'
import { EmptyState, LoadingRows, Notice, Panel } from '../../components/kastaem-kit'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Textarea } from '../../components/textarea'
import { APPROVED_VISITS_KEY } from './desktop-ApprovedVisits'

/** `14:40:00` → `14:40`. */
const hhmm = (t: string) => t.slice(0, 5)

/** `2026-11-27` → `Fri 27 Nov`, read as a calendar day with no time-zone shift. */
function day(date: string): string {
    const [y, m, d] = date.split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })
}

export default function VisitRequestsReview() {
    const queryClient = useQueryClient()
    const [refusing, setRefusing] = useState<VisitRequestToReview | null>(null)
    const [reason, setReason] = useState('')
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

    const { data: requests = [], isLoading, isError, error } = useQuery({
        queryKey: ['visitRequestsToReview'],
        queryFn: listVisitRequestsToReview,
        refetchInterval: 30_000,
    })

    const review = useMutation({
        mutationFn: reviewVisitRequest,
        onSuccess: (r) => {
            setResult({ ok: r.success, text: r.message })
            if (r.success) {
                setRefusing(null)
                setReason('')
            }
            queryClient.invalidateQueries({ queryKey: ['visitRequestsToReview'] })
            // An approved visit moves to "Approved, awaiting arrival" and "Expected today". This
            // used to refresh a key nothing reads, so those lists lagged by up to 30 seconds.
            queryClient.invalidateQueries({ queryKey: APPROVED_VISITS_KEY })
            queryClient.invalidateQueries({ queryKey: ['visitRequestHistory'] })
        },
        onError: (e: Error) => setResult({ ok: false, text: e.message || 'Could not save the decision.' }),
    })

    return (
        <Panel title="Waiting for you">
            <p className="-mt-3 mb-5 text-sm text-ink-muted">
                Once approved, the visitor is told and appears in the gate’s “Expected today” list. Their own QR code lets them in.
            </p>

            {result && (
                <Notice tone={result.ok ? 'success' : 'error'} className="mb-4" onDismiss={() => setResult(null)}>
                    {result.text}
                </Notice>
            )}

            {isLoading ? (
                <LoadingRows rows={3} />
            ) : isError ? (
                <Notice tone="error">{(error as Error)?.message || 'Could not load visit requests.'}</Notice>
            ) : requests.length === 0 ? (
                <EmptyState icon={InboxIcon} title="Nothing waiting for you" text="New requests appear here, and you’re notified when one arrives." />
            ) : (
                <ul className="divide-y divide-line-soft">
                    {requests.map((r) => (
                        <li key={`${r.id}-${r.approvalLevel}`} className="flex flex-wrap items-start justify-between gap-4 py-4">
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-medium text-ink">{r.visitorName}</p>
                                    <Badge color={r.step === 'security' ? 'red' : 'blue'}>{r.step === 'security' ? 'Security check' : 'Host approval'}</Badge>
                                    {r.assignedToMe && <Badge color="amber">Assigned to you</Badge>}
                                    {!r.visitorHasAccount && <Badge color="zinc">No app: ID or phone at the gate</Badge>}
                                </div>
                                <p className="mt-1 text-sm text-ink">
                                    {day(r.scheduledDate)} · {hhmm(r.scheduledTimeStart)}–{hhmm(r.scheduledTimeEnd)} · {r.departmentName ?? 'General reception'}
                                    {r.hostName && ` · to see ${r.hostName}`}
                                </p>
                                <p className="mt-1 text-sm text-ink-muted">{r.purposeOfVisit}</p>
                                <p className="mt-1 text-xs text-ink-faint">
                                    Requested by {r.requesterName}
                                    {r.visitorOrganization && ` · from ${r.visitorOrganization}`}
                                    {r.visitorIdNumber && ` · ID ending ${r.visitorIdNumber.slice(-4)}`}
                                </p>
                                {(r.hasVehicle || r.requiresEscort || r.numberOfVisitors > 1) && (
                                    <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                                        {r.numberOfVisitors > 1 && (
                                            <span className="inline-flex items-center gap-1">
                        <UserGroupIcon className="size-4" /> Group of {r.numberOfVisitors}
                      </span>
                                        )}
                                        {r.hasVehicle && (
                                            <span className="inline-flex items-center gap-1">
                        <TruckIcon className="size-4" /> {r.vehicleRegistration ?? 'Vehicle'}
                      </span>
                                        )}
                                        {r.requiresEscort && (
                                            <span className="inline-flex items-center gap-1 text-accent-text">
                        <ShieldExclamationIcon className="size-4" /> Escort required
                      </span>
                                        )}
                                    </p>
                                )}
                            </div>

                            <div className="flex shrink-0 gap-2">
                                <Button
                                    className="btn-primary"
                                    disabled={review.isPending}
                                    onClick={() => review.mutate({ preVisitRequestId: r.id, approvalLevel: r.approvalLevel, approved: true })}
                                >
                                    <CheckIcon className="size-4" />
                                    Approve
                                </Button>
                                <Button
                                    outline
                                    disabled={review.isPending}
                                    onClick={() => {
                                        setReason('')
                                        setRefusing(r)
                                    }}
                                >
                                    <XMarkIcon className="size-4" />
                                    Refuse
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            <Dialog open={refusing !== null} onClose={() => setRefusing(null)}>
                <DialogTitle>Refuse this visit</DialogTitle>
                <DialogDescription>{refusing?.visitorName} is told your reason, so they don’t come to the gate to ask.</DialogDescription>
                <DialogBody>
                    <Textarea
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        rows={3}
                        placeholder="e.g. The office is closed that day; please choose another date"
                        aria-label="Reason"
                    />
                </DialogBody>
                <DialogActions>
                    <Button plain onClick={() => setRefusing(null)}>
                        Cancel
                    </Button>
                    <Button
                        className="btn-danger"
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
        </Panel>
    )
}


