'use client';

/**
 * Every visit request the signed-in member of staff may look back on.
 *
 * The server decides the reach: administrators the whole organisation, a department
 * manager their department, customer care general reception, security those with a
 * security step, and anybody the requests they host or had a step of.
 */

import {useState} from 'react';
import {keepPreviousData, useQuery} from '@tanstack/react-query';
import {Badge} from '@/app/components/badge';
import {Button} from '@/app/components/button';
import {
    clock,
    day,
    listVisitRequestHistory,
    moment,
    statusColor,
    VisitHistoryStatus,
    VisitRecord,
} from "@/lib/desktop-visit-records-api";

const PAGE = 50;

const STATUS_CHOICES: { value: VisitHistoryStatus; label: string }[] = [
    { value: 'AWAITING_APPROVAL', label: 'Awaiting approval' },
    { value: 'APPROVED', label: 'Approved' },
    { value: 'ARRIVED', label: 'Arrived' },
    { value: 'LEFT', label: 'Left' },
    { value: 'REFUSED', label: 'Refused' },
    { value: 'CANCELLED', label: 'Cancelled' },
    { value: 'EXPIRED', label: 'Expired' },
];

const stepWord = (s?: string | null) =>
    s === 'approved' ? 'approved' : s === 'rejected' ? 'refused' : s === 'pending' ? 'waiting' : s ?? '';

const inputClass =
    'rounded-md border border-zinc-950/10 bg-white px-3 py-1.5 text-sm text-zinc-950 dark:border-white/10 dark:bg-zinc-800 dark:text-white';

export default function VisitRequestHistory() {
    const [statuses, setStatuses] = useState<VisitHistoryStatus[]>([]);
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [searchText, setSearchText] = useState('');
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const [open, setOpen] = useState<string | null>(null);

    const filter = {
        statuses: statuses.length ? statuses : undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search || undefined,
        limit: PAGE,
        offset: page * PAGE,
    };

    const { data, isLoading, isError, error, isFetching } = useQuery({
        queryKey: ['visitRequestHistory', filter],
        queryFn: () => listVisitRequestHistory(filter),
        placeholderData: keepPreviousData,
    });
    const items = data?.items ?? [];

    const toggleStatus = (s: VisitHistoryStatus) => {
        setPage(0);
        setStatuses((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
    };

    return (
        <div className="rounded-lg border border-zinc-950/10 bg-white p-6 dark:border-white/10 dark:bg-zinc-900">
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">Visit request history</h3>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Every request you can see, newest visit first: who asked, who decided, and whether the visitor came.
            </p>

            {/* Filters */}
            <div className="mt-4 flex flex-wrap items-end gap-3">
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        setPage(0);
                        setSearch(searchText.trim());
                    }}
                    className="flex gap-2"
                >
                    <input
                        type="search"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder="Visitor, host, purpose, vehicle…"
                        className={`${inputClass} w-64`}
                    />
                    <Button type="submit" outline>
                        Search
                    </Button>
                </form>
                <label className="flex flex-col text-xs text-zinc-500">
                    From
                    <input
                        type="date"
                        value={fromDate}
                        onChange={(e) => {
                            setPage(0);
                            setFromDate(e.target.value);
                        }}
                        className={inputClass}
                    />
                </label>
                <label className="flex flex-col text-xs text-zinc-500">
                    To
                    <input
                        type="date"
                        value={toDate}
                        onChange={(e) => {
                            setPage(0);
                            setToDate(e.target.value);
                        }}
                        className={inputClass}
                    />
                </label>
                {(statuses.length > 0 || fromDate || toDate || search) && (
                    <Button
                        plain
                        onClick={() => {
                            setStatuses([]);
                            setFromDate('');
                            setToDate('');
                            setSearch('');
                            setSearchText('');
                            setPage(0);
                        }}
                    >
                        Clear filters
                    </Button>
                )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
                {STATUS_CHOICES.map((c) => (
                    <button
                        key={c.value}
                        type="button"
                        onClick={() => toggleStatus(c.value)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium ${
                            statuses.includes(c.value)
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-zinc-950/10 text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-zinc-800'
                        }`}
                    >
                        {c.label}
                    </button>
                ))}
            </div>

            {isLoading && <p className="mt-4 text-sm text-zinc-500">Loading…</p>}
            {isError && (
                <p className="mt-4 text-sm text-red-600">{(error as Error)?.message || 'Could not load the history'}</p>
            )}
            {!isLoading && !isError && items.length === 0 && (
                <p className="mt-4 text-sm text-zinc-500">No visit requests match.</p>
            )}

            {items.length > 0 && (
                <div className={`mt-4 overflow-x-auto ${isFetching ? 'opacity-70' : ''}`}>
                    <table className="min-w-full text-left text-sm">
                        <thead className="border-b border-zinc-950/10 text-xs uppercase text-zinc-500 dark:border-white/10">
                        <tr>
                            <th className="py-2 pr-4 font-medium">Visit</th>
                            <th className="py-2 pr-4 font-medium">Visitor</th>
                            <th className="py-2 pr-4 font-medium">Department / host</th>
                            <th className="py-2 pr-4 font-medium">Status</th>
                            <th className="py-2 pr-4 font-medium">Decided</th>
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-950/5 dark:divide-white/5">
                        {items.map((v) => (
                            <HistoryRow key={v.id} v={v} open={open === v.id} onToggle={() => setOpen(open === v.id ? null : v.id)} />
                        ))}
                        </tbody>
                    </table>
                </div>
            )}

            {(page > 0 || data?.hasMore) && (
                <div className="mt-4 flex items-center justify-between">
                    <Button outline disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                        Newer
                    </Button>
                    <span className="text-xs text-zinc-500">Page {page + 1}</span>
                    <Button outline disabled={!data?.hasMore} onClick={() => setPage((p) => p + 1)}>
                        Older
                    </Button>
                </div>
            )}
        </div>
    );
}

function HistoryRow({ v, open, onToggle }: { v: VisitRecord; open: boolean; onToggle: () => void }) {
    return (
        <>
            <tr onClick={onToggle} className="cursor-pointer align-top hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                <td className="whitespace-nowrap py-3 pr-4">
                    <div className="font-medium text-zinc-950 dark:text-white">{day(v.scheduledDate)}</div>
                    <div className="text-xs text-zinc-500">
                        {clock(v.scheduledTimeStart)} – {clock(v.scheduledTimeEnd)}
                    </div>
                </td>
                <td className="py-3 pr-4">
                    <div className="text-zinc-950 dark:text-white">{v.visitorName}</div>
                    <div className="max-w-xs truncate text-xs text-zinc-500">{v.purposeOfVisit}</div>
                </td>
                <td className="py-3 pr-4 text-zinc-600 dark:text-zinc-400">
                    <div>{v.departmentName || 'General reception'}</div>
                    {v.hostName && <div className="text-xs text-zinc-500">{v.hostName}</div>}
                </td>
                <td className="py-3 pr-4">
                    <Badge color={v.runningLate ? 'amber' : statusColor(v.status)}>
                        {v.runningLate ? 'Running late' : v.statusLabel}
                    </Badge>
                </td>
                <td className="whitespace-nowrap py-3 pr-4 text-xs text-zinc-500">
                    {v.decidedAt ? (
                        <>
                            <div>{moment(v.decidedAt)}</div>
                            <div>{v.decidedByMe ? 'by you' : v.decidedByName ? `by ${v.decidedByName}` : ''}</div>
                        </>
                    ) : (
                        '—'
                    )}
                </td>
            </tr>
            {open && (
                <tr className="bg-zinc-50 dark:bg-zinc-800/40">
                    <td colSpan={5} className="px-4 py-3 text-sm text-zinc-700 dark:text-zinc-300">
                        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                            <Detail label="Requested by" value={v.requesterName} />
                            <Detail label="Requested on" value={moment(v.createdAt)} />
                            {v.visitorOrganization && <Detail label="Visitor's organisation" value={v.visitorOrganization} />}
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
        </>
    );
}

function Detail({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="inline text-zinc-500">{label}: </dt>
            <dd className="inline">{value}</dd>
        </div>
    );
}

