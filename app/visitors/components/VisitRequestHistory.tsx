/**
 * Every visit request the signed-in member of staff may look back on, newest visit first.
 *
 * The server decides the reach: administrators the whole organisation, a department
 * manager their department, customer care general reception, security those with a
 * security step, and anybody the requests they host or had a step in.
 *
 * No 'use client': only the Visitors page imports it.
 */

import { Fragment, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ChevronDownIcon, MagnifyingGlassIcon } from '@heroicons/react/16/solid'
import { clock, day, listVisitRequestHistory, moment, statusColor, VisitHistoryStatus, VisitRecord } from '@/lib/desktop-visit-records-api'
import { Notice, Panel, LoadingRows } from '../../components/kastaem-kit'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Field, Label } from '../../components/fieldset'
import { Input, InputGroup } from '../../components/input'

const PAGE = 50

const STATUSES: { value: VisitHistoryStatus; label: string }[] = [
    { value: 'AWAITING_APPROVAL', label: 'Awaiting approval' },
    { value: 'APPROVED', label: 'Approved' },
    { value: 'ARRIVED', label: 'Arrived' },
    { value: 'LEFT', label: 'Left' },
    { value: 'REFUSED', label: 'Refused' },
    { value: 'CANCELLED', label: 'Cancelled' },
    { value: 'EXPIRED', label: 'Expired' },
]

const stepWord = (s?: string | null) => (s === 'approved' ? 'Approved' : s === 'rejected' ? 'Refused' : s === 'pending' ? 'Waiting' : s ?? '')

export default function VisitRequestHistory() {
    const [statuses, setStatuses] = useState<VisitHistoryStatus[]>([])
    const [fromDate, setFromDate] = useState('')
    const [toDate, setToDate] = useState('')
    const [searchText, setSearchText] = useState('')
    const [search, setSearch] = useState('')
    const [page, setPage] = useState(0)
    const [open, setOpen] = useState<string | null>(null)

    const filter = {
        statuses: statuses.length ? statuses : undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search || undefined,
        limit: PAGE,
        offset: page * PAGE,
    }

    const { data, isLoading, isError, error, isFetching } = useQuery({
        queryKey: ['visitRequestHistory', filter],
        queryFn: () => listVisitRequestHistory(filter),
        placeholderData: keepPreviousData,
    })
    const items = data?.items ?? []
    const filtered = statuses.length > 0 || fromDate || toDate || search

    const toggleStatus = (s: VisitHistoryStatus) => {
        setPage(0)
        setStatuses((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))
    }

    const clear = () => {
        setStatuses([])
        setFromDate('')
        setToDate('')
        setSearch('')
        setSearchText('')
        setPage(0)
    }

    return (
        <Panel title="History">
            <p className="-mt-3 mb-5 text-sm text-ink-muted">Who asked, who decided, and whether the visitor came.</p>

            <div className="flex flex-wrap items-end gap-3">
                <form
                    onSubmit={(e) => {
                        e.preventDefault()
                        setPage(0)
                        setSearch(searchText.trim())
                    }}
                    className="w-72"
                >
                    <InputGroup>
                        <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                        <Input type="search" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Visitor, host, purpose, vehicle…" aria-label="Search" />
                    </InputGroup>
                </form>
                <Field>
                    <Label className="text-xs!">From</Label>
                    <Input
                        type="date"
                        value={fromDate}
                        onChange={(e) => {
                            setPage(0)
                            setFromDate(e.target.value)
                        }}
                    />
                </Field>
                <Field>
                    <Label className="text-xs!">To</Label>
                    <Input
                        type="date"
                        value={toDate}
                        onChange={(e) => {
                            setPage(0)
                            setToDate(e.target.value)
                        }}
                    />
                </Field>
                {filtered && (
                    <Button plain onClick={clear}>
                        Clear filters
                    </Button>
                )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
                {STATUSES.map((c) => (
                    <button
                        key={c.value}
                        type="button"
                        aria-pressed={statuses.includes(c.value)}
                        onClick={() => toggleStatus(c.value)}
                        className={clsx(
                            'rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors',
                            statuses.includes(c.value) ? 'bg-primary text-white ring-primary' : 'text-ink-muted ring-line hover:bg-primary-soft hover:text-primary',
                        )}
                    >
                        {c.label}
                    </button>
                ))}
            </div>

            <div className="mt-5">
                {isLoading ? (
                    <LoadingRows rows={4} />
                ) : isError ? (
                    <Notice tone="error">{(error as Error)?.message || 'Could not load the history.'}</Notice>
                ) : items.length === 0 ? (
                    <p className="py-8 text-center text-sm text-ink-faint">{filtered ? 'No visit requests match.' : 'No visit requests yet.'}</p>
                ) : (
                    <div className={clsx('overflow-x-auto transition-opacity', isFetching && 'opacity-70')}>
                        <table className="min-w-full text-left text-sm">
                            <thead className="border-b border-line text-xs text-ink-faint">
                            <tr>
                                <th className="py-2 pr-4 font-medium">Visit</th>
                                <th className="py-2 pr-4 font-medium">Visitor</th>
                                <th className="py-2 pr-4 font-medium">Department / host</th>
                                <th className="py-2 pr-4 font-medium">Status</th>
                                <th className="py-2 pr-4 font-medium">Decided</th>
                                <th className="w-6" />
                            </tr>
                            </thead>
                            <tbody className="divide-y divide-line-soft">
                            {items.map((v) => (
                                <HistoryRow key={v.id} v={v} open={open === v.id} onToggle={() => setOpen(open === v.id ? null : v.id)} />
                            ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {(page > 0 || data?.hasMore) && (
                <div className="mt-4 flex items-center justify-between">
                    <Button outline disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                        Newer
                    </Button>
                    <span className="text-xs text-ink-faint">Page {page + 1}</span>
                    <Button outline disabled={!data?.hasMore} onClick={() => setPage((p) => p + 1)}>
                        Older
                    </Button>
                </div>
            )}
        </Panel>
    )
}

function HistoryRow({ v, open, onToggle }: { v: VisitRecord; open: boolean; onToggle: () => void }) {
    return (
        <Fragment>
            <tr onClick={onToggle} className="cursor-pointer align-top hover:bg-canvas" aria-expanded={open}>
                <td className="py-3 pr-4 whitespace-nowrap">
                    <div className="font-medium text-ink">{day(v.scheduledDate)}</div>
                    <div className="text-xs text-ink-faint tabular-nums">
                        {clock(v.scheduledTimeStart)} – {clock(v.scheduledTimeEnd)}
                    </div>
                </td>
                <td className="py-3 pr-4">
                    <div className="text-ink">{v.visitorName}</div>
                    <div className="max-w-xs truncate text-xs text-ink-faint">{v.purposeOfVisit}</div>
                </td>
                <td className="py-3 pr-4 text-ink-muted">
                    <div>{v.departmentName || 'General reception'}</div>
                    {v.hostName && <div className="text-xs text-ink-faint">{v.hostName}</div>}
                </td>
                <td className="py-3 pr-4">
                    <Badge color={v.runningLate ? 'amber' : statusColor(v.status)}>{v.runningLate ? 'Running late' : v.statusLabel}</Badge>
                </td>
                <td className="py-3 pr-4 text-xs whitespace-nowrap text-ink-faint">
                    {v.decidedAt ? (
                        <>
                            <div>{moment(v.decidedAt)}</div>
                            <div>{v.decidedByMe ? 'by you' : v.decidedByName ? `by ${v.decidedByName}` : ''}</div>
                        </>
                    ) : (
                        '—'
                    )}
                </td>
                <td className="py-3">
                    <ChevronDownIcon className={clsx('size-4 text-ink-faint transition-transform', open && 'rotate-180')} />
                </td>
            </tr>
            {open && (
                <tr className="bg-canvas">
                    <td colSpan={6} className="px-4 py-3 text-sm text-ink-muted">
                        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                            <Detail label="Requested by" value={v.requesterName} />
                            <Detail label="Requested on" value={moment(v.createdAt)} />
                            {v.visitorOrganization && <Detail label="Visitor’s organisation" value={v.visitorOrganization} />}
                            <Detail label="Visitors" value={String(v.numberOfVisitors)} />
                            {v.hasVehicle && <Detail label="Vehicle" value={v.vehicleRegistration || 'Yes'} />}
                            {v.requiresEscort && <Detail label="Escort" value="Required" />}
                            {v.hostStep && <Detail label="Host step" value={stepWord(v.hostStep)} />}
                            {v.securityStep && <Detail label="Security step" value={stepWord(v.securityStep)} />}
                            {v.checkedInAt && <Detail label="Arrived" value={moment(v.checkedInAt)} />}
                            {v.checkedOutAt && <Detail label="Left" value={moment(v.checkedOutAt)} />}
                            {v.rejectionReason && <Detail label="Reason refused" value={v.rejectionReason} />}
                            {v.cancellationReason && <Detail label="Reason cancelled" value={v.cancellationReason} />}
                        </dl>
                    </td>
                </tr>
            )}
        </Fragment>
    )
}

function Detail({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="inline text-ink-faint">{label}: </dt>
            <dd className="inline text-ink">{value}</dd>
        </div>
    )
}


