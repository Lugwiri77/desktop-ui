'use client';

/**
 * Work trips: the organisation's side of staff rides.
 *
 * Staff ride with the Kastaem app on their own personal account, which also has their
 * personal trips. Linking it here lets them take work trips:
 *   - billed to the organisation's wallet (above the limits, an approver says yes first)
 *   - or paid by them and claimed back (approving a claim pays them from the wallet)
 *
 * Who sees what (from the server's permissions, not the role name):
 *   - everyone: link their own app account
 *   - approvers (and administrators): Approvals, only what they may decide
 *   - "View work trip spending" (finance, audit): Trips, Claims, Spending, read only
 *   - "Manage work trips" (administrators, IT administrators, or a transport
 *     administrator in any department, granted in Staff Management): all of that plus
 *     Staff, Approvers & budgets and Settings
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { logout, isAuthenticated } from '@/lib/api';
import { loadUserInfo, isAdministrator, getUserRoleDisplayName, isAllowedUser, UserInfo } from '@/lib/roles';
import { createLayoutUserInfo } from '@/lib/layout-utils';
import { ApplicationLayout } from '@/app/components/application-layout';
import { Heading } from '@/app/components/heading';
import { Text } from '@/app/components/text';
import { Badge } from '@/app/components/badge';
import {
    addApprover, decideClaim, decideTrip, getApprovals, getMe, getSettings, getSpending, inviteStaff,
    kes, linkMyAccount, listApprovers, listBudgets, listClaims, listStaffLinks, listTrips, MONTHS,
    paidWithLabel, removeApprover, removeBudget, revokeStaffLink, saveBudget, saveSettings,
    updateStaffLink, when, workError, getTripReceipt, Claim, StaffLink, TripRequest, WorkSettings,
} from '@/lib/work-trips-api';

/** Opens a work trip's receipt PDF in a viewer, with a download link. */
function useReceiptViewer() {
    const [open, setOpen] = useState<{ filename: string; url: string } | null>(null);
    const [loading, setLoading] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const show = async (rideId: string) => {
        setLoading(rideId);
        setError(null);
        try {
            setOpen(await getTripReceipt(rideId));
        } catch (e) {
            setError(workError(e));
        } finally {
            setLoading(null);
        }
    };
    const close = () => {
        if (open) URL.revokeObjectURL(open.url);
        setOpen(null);
    };
    const viewer = (
        <>
            {error && <Text className="mb-2 text-[#941C3B]">{error}</Text>}
            {open && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="flex h-[90vh] w-full max-w-3xl flex-col rounded-lg bg-white shadow-xl dark:bg-zinc-900">
                        <div className="flex items-center justify-between border-b p-3 dark:border-zinc-700">
                            <span className="font-semibold">{open.filename}</span>
                            <div className="flex gap-2">
                                <a href={open.url} download={open.filename} className={primary}>
                                    Download
                                </a>
                                <button className={secondary} onClick={close}>
                                    Close
                                </button>
                            </div>
                        </div>
                        <iframe src={open.url} title={open.filename} className="w-full flex-1" />
                    </div>
                </div>
            )}
        </>
    );
    return { show, loading, viewer };
}

type Tab = 'approvals' | 'trips' | 'claims' | 'spending' | 'staff' | 'approvers' | 'settings';

const card = 'rounded-lg bg-white p-6 shadow-sm ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10';
const input = 'w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800';
const primary = 'rounded-md bg-[#292E6F] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50';
const secondary = 'rounded-md px-4 py-2 text-sm font-semibold ring-1 ring-zinc-300 hover:bg-zinc-50 disabled:opacity-50 dark:ring-zinc-700 dark:hover:bg-zinc-800';
const danger = 'rounded-md px-3 py-1.5 text-sm font-semibold text-[#941C3B] ring-1 ring-[#941C3B]/40 hover:bg-[#941C3B]/5 disabled:opacity-50';

export default function WorkTripsPage() {
    const router = useRouter();
    const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
    const [tab, setTab] = useState<Tab>('approvals');
    const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
    const qc = useQueryClient();

    useEffect(() => {
        if (!isAuthenticated()) {
            router.push('/login');
            return;
        }
        const info = loadUserInfo();
        if (!info || !isAllowedUser(info.userRole)) {
            router.push('/login');
            return;
        }
        setUserInfo(info);
    }, [router]);

    const { data: me, error: meError } = useQuery({ queryKey: ['workMe'], queryFn: getMe, enabled: !!userInfo });
    const canApprove = !!me && (me.is_admin || me.is_approver);
    const canSee = !!me && (me.can_manage || me.can_view_spending);
    const canManage = !!me?.can_manage;
    const { data: approvals } = useQuery({
        queryKey: ['workApprovals'],
        queryFn: getApprovals,
        enabled: canApprove,
        refetchInterval: 20_000,
    });

    const handleLogout = async () => {
        try {
            await logout();
        } catch {
            localStorage.clear();
        }
        router.push('/login');
    };

    const done = (text: string) => {
        setMessage({ text });
        qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('work') });
    };
    const failed = (e: unknown) => setMessage({ text: workError(e), error: true });

    if (!userInfo) {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <div className="text-gray-600">Loading...</div>
            </div>
        );
    }

    const tabs: { id: Tab; label: string; show: boolean; count?: number }[] = [
        { id: 'approvals', label: 'Approvals', show: canApprove, count: (approvals?.trips.length ?? 0) + (approvals?.claims.length ?? 0) },
        { id: 'trips', label: 'Trips', show: canSee },
        { id: 'claims', label: 'Claims', show: canSee },
        { id: 'spending', label: 'Spending', show: canSee },
        { id: 'staff', label: 'Staff', show: canManage },
        { id: 'approvers', label: canManage ? 'Approvers & budgets' : 'Budgets', show: canSee },
        { id: 'settings', label: 'Settings', show: canManage },
    ];
    const visible = tabs.filter((t) => t.show);
    const current = visible.find((t) => t.id === tab)?.id ?? visible[0]?.id;

    return (
        <ApplicationLayout
            userInfo={createLayoutUserInfo(userInfo)}
            onLogout={handleLogout}
            roleDisplayName={getUserRoleDisplayName(userInfo.userRole)}
            isAdmin={isAdministrator(userInfo.userRole)}
        >
            <div className="mx-auto max-w-7xl space-y-6">
                <div>
                    <Heading>Work trips</Heading>
                    <Text className="mt-2">
                        Staff ride with the Kastaem app. Trips are billed to {me?.organization_name ?? 'your organisation'}, or paid by
                        them and claimed back.
                    </Text>
                </div>

                {meError && <div className={`${card} text-[#941C3B]`}>{workError(meError)}</div>}

                {message && (
                    <div
                        onClick={() => setMessage(null)}
                        className={`cursor-pointer rounded-md p-3 text-sm ${message.error ? 'bg-[#941C3B]/10 text-[#941C3B]' : 'bg-[#9C8A10]/10'}`}
                    >
                        {message.text}
                    </div>
                )}

                {me && !me.is_admin && <MyAccountCard status={me.my_link_status} onDone={done} onError={failed} />}

                {visible.length > 0 && (
                    <div className="border-b border-zinc-200 dark:border-zinc-700">
                        <nav className="-mb-px flex space-x-6 overflow-x-auto">
                            {visible.map((t) => (
                                <button
                                    key={t.id}
                                    onClick={() => setTab(t.id)}
                                    className={`${
                                        current === t.id
                                            ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                                            : 'border-transparent text-zinc-500 hover:text-zinc-700 dark:text-zinc-400'
                                    } whitespace-nowrap border-b-2 px-1 py-4 text-sm font-medium`}
                                >
                                    {t.label}
                                    {!!t.count && (
                                        <span className="ml-2 rounded-full bg-[#941C3B] px-2 py-0.5 text-xs font-bold text-white">{t.count}</span>
                                    )}
                                </button>
                            ))}
                        </nav>
                    </div>
                )}

                {current === 'approvals' && <ApprovalsTab trips={approvals?.trips ?? []} claims={approvals?.claims ?? []} onDone={done} onError={failed} />}
                {current === 'trips' && <TripsTab />}
                {current === 'claims' && <ClaimsTab />}
                {current === 'spending' && <SpendingTab />}
                {current === 'staff' && <StaffTab onDone={done} onError={failed} />}
                {current === 'approvers' && <ApproversTab canManage={canManage} onDone={done} onError={failed} />}
                {current === 'settings' && <SettingsTab onDone={done} onError={failed} />}

                {me && visible.length === 0 && (
                    <div className={card}>
                        <Text>
                            Once your app account is linked you can book work trips in the Kastaem app. Approving trips, budgets and
                            spending are for the people your organisation gives those permissions to.
                        </Text>
                    </div>
                )}
            </div>
        </ApplicationLayout>
    );
}

type Handlers = { onDone: (text: string) => void; onError: (e: unknown) => void };

// ============================================================================
// My own app account
// ============================================================================

function MyAccountCard({ status, onDone, onError }: { status: string | null } & Handlers) {
    const [phone, setPhone] = useState('');
    const link = useMutation({
        mutationFn: () => linkMyAccount(phone),
        onSuccess: () => onDone('Invitation sent to your app. Open Kastaem and accept it under Services → Work.'),
        onError,
    });
    return (
        <div className={card}>
            <Heading level={2}>Your Kastaem app</Heading>
            {status === 'active' && <Text className="mt-2">Linked. Book work trips from the Rides tab in the app.</Text>}
            {status === 'invited' && <Text className="mt-2">Waiting for you to accept in the app (Services → Work).</Text>}
            {!status && (
                <>
                    <Text className="mt-2">
                        Link the app account you ride with, by its phone number, to take work trips (and to approve from your phone if
                        you're an approver). Your personal trips stay personal.
                    </Text>
                    <div className="mt-4 flex max-w-md gap-2">
                        <input className={input} placeholder="07XX XXX XXX" value={phone} onChange={(e) => setPhone(e.target.value)} />
                        <button className={primary} disabled={phone.trim().length < 9 || link.isPending} onClick={() => link.mutate()}>
                            Link
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}

// ============================================================================
// Approvals
// ============================================================================

function ApprovalsTab({ trips, claims, onDone, onError }: { trips: TripRequest[]; claims: Claim[] } & Handlers) {
    const [rejecting, setRejecting] = useState<{ id: string; claim: boolean } | null>(null);
    const [reason, setReason] = useState('');
    const decide = useMutation({
        // A trip decision returns the request, a claim decision the claim; nothing here
        // reads either (the lists are refetched), so the mutation returns nothing.
        mutationFn: async (v: { id: string; claim: boolean; approve: boolean; note?: string }): Promise<void> => {
            if (v.claim) await decideClaim(v.id, v.approve, v.note);
            else await decideTrip(v.id, v.approve, v.note);
        },
        onSuccess: (_d, v) =>
            onDone(v.approve ? (v.claim ? 'Claim approved and paid to their wallet.' : 'Trip approved. A driver is being found.') : v.claim ? 'Claim rejected.' : 'Trip declined.'),
        onError,
    });

    if (trips.length === 0 && claims.length === 0) {
        return (
            <div className={card}>
                <Text>Nothing waiting for you.</Text>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {trips.map((t) => (
                <div key={t.id} className={card}>
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <div className="font-semibold">
                                Trip · {t.requester_name} <Badge color="yellow">Billed trip</Badge>
                            </div>
                            <Text>
                                {t.pickup_address ?? 'Pickup'} → {t.destination_address ?? 'Destination'} · {t.distance_km.toFixed(1)} km
                            </Text>
                            <Text className="mt-1">{t.purpose}</Text>
                            <Text className="mt-1 text-sm text-zinc-500">
                                {[t.department, t.approval_reason, `lapses ${when(t.expires_at)}`].filter(Boolean).join(' · ')}
                            </Text>
                        </div>
                        <div className="text-right text-lg font-bold">{kes(t.fare)}</div>
                    </div>
                    <div className="mt-4 flex gap-2">
                        <button className={primary} disabled={decide.isPending} onClick={() => decide.mutate({ id: t.id, claim: false, approve: true })}>
                            Approve
                        </button>
                        <button className={danger} disabled={decide.isPending} onClick={() => setRejecting({ id: t.id, claim: false })}>
                            Decline
                        </button>
                    </div>
                </div>
            ))}
            {claims.map((c) => (
                <div key={c.id} className={card}>
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <div className="font-semibold">
                                Claim {c.claim_number} · {c.claimant_name} <Badge color="blue">Paid by {paidWithLabel(c.paid_with)}</Badge>
                            </div>
                            <Text>
                                {c.pickup_address ?? 'Pickup'} → {c.destination_address ?? 'Destination'} · {when(c.trip_date)}
                            </Text>
                            <Text className="mt-1">{c.purpose}</Text>
                            <Text className="mt-1 text-sm text-zinc-500">
                                {[c.department, `receipt ${c.receipt_number}`].filter(Boolean).join(' · ')}
                            </Text>
                        </div>
                        <div className="text-right text-lg font-bold">{kes(c.amount)}</div>
                    </div>
                    <div className="mt-4 flex gap-2">
                        <button className={primary} disabled={decide.isPending} onClick={() => decide.mutate({ id: c.id, claim: true, approve: true })}>
                            Approve and pay
                        </button>
                        <button className={danger} disabled={decide.isPending} onClick={() => setRejecting({ id: c.id, claim: true })}>
                            Reject
                        </button>
                    </div>
                </div>
            ))}

            {rejecting && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div className={`${card} w-full max-w-md`}>
                        <Heading level={2}>{rejecting.claim ? 'Reject this claim?' : 'Decline this trip?'}</Heading>
                        <textarea
                            className={`${input} mt-4`}
                            rows={3}
                            placeholder={rejecting.claim ? 'Reason (they will see it)' : 'Reason (optional)'}
                            value={reason}
                            onChange={(e) => setReason(e.target.value.slice(0, 255))}
                        />
                        <div className="mt-4 flex justify-end gap-2">
                            <button className={secondary} onClick={() => { setRejecting(null); setReason(''); }}>
                                Back
                            </button>
                            <button
                                className={danger}
                                disabled={rejecting.claim && !reason.trim()}
                                onClick={() => {
                                    decide.mutate({ id: rejecting.id, claim: rejecting.claim, approve: false, note: reason });
                                    setRejecting(null);
                                    setReason('');
                                }}
                            >
                                {rejecting.claim ? 'Reject' : 'Decline'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// ============================================================================
// Trips, claims, spending
// ============================================================================

function TripsTab() {
    const [department, setDepartment] = useState('');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const { data = [], isLoading, error } = useQuery({
        queryKey: ['workTrips', department, from, to],
        queryFn: () => listTrips({ department, from, to, limit: 100 }),
    });
    const total = data.filter((t) => t.status === 'completed').reduce((s, t) => s + t.fare, 0);
    const receipts = useReceiptViewer();
    return (
        <div className={card}>
            {receipts.viewer}
            <div className="mb-4 grid gap-3 sm:grid-cols-4">
                <input className={input} placeholder="Department" value={department} onChange={(e) => setDepartment(e.target.value)} />
                <input className={input} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                <input className={input} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                <div className="self-center text-right text-sm">
                    Completed: <span className="font-bold">{kes(total)}</span>
                </div>
            </div>
            {error && <Text className="text-[#941C3B]">{workError(error)}</Text>}
            {isLoading ? (
                <Text>Loading…</Text>
            ) : data.length === 0 ? (
                <Text>No work trips for these filters.</Text>
            ) : (
                <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                        <thead className="text-left text-zinc-500">
                        <tr>
                            <th className="py-2 pr-4">Date</th>
                            <th className="py-2 pr-4">Staff</th>
                            <th className="py-2 pr-4">Trip</th>
                            <th className="py-2 pr-4">Purpose</th>
                            <th className="py-2 pr-4">Paid</th>
                            <th className="py-2 pr-4 text-right">Fare</th>
                            <th className="py-2">Receipt</th>
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {data.map((t) => (
                            <tr key={t.ride_id}>
                                <td className="py-2 pr-4 whitespace-nowrap">{when(t.completed_at ?? t.requested_at)}</td>
                                <td className="py-2 pr-4">
                                    {t.passenger_name}
                                    {t.department && <div className="text-xs text-zinc-500">{t.department}</div>}
                                </td>
                                <td className="py-2 pr-4">
                                    {t.pickup_address ?? 'Pickup'} → {t.destination_address ?? 'Destination'}
                                </td>
                                <td className="py-2 pr-4">{t.purpose ?? '—'}</td>
                                <td className="py-2 pr-4">
                                    {t.payment_method === 'organization' ? (
                                        <Badge color="blue">Billed</Badge>
                                    ) : (
                                        <Badge color={t.claim_status === 'paid' ? 'green' : 'yellow'}>
                                            Claim {t.claim_status === 'paid' ? 'paid' : 'waiting'} · {paidWithLabel(t.payment_method)}
                                        </Badge>
                                    )}
                                    {t.status === 'cancelled' && <Badge color="zinc">Cancelled</Badge>}
                                </td>
                                <td className="py-2 pr-4 text-right font-semibold">{kes(t.fare)}</td>
                                <td className="py-2 font-mono text-xs">
                                    <button
                                        className="text-[#292E6F] underline hover:opacity-80 disabled:opacity-50 dark:text-indigo-300"
                                        disabled={receipts.loading === t.ride_id}
                                        onClick={() => receipts.show(t.ride_id)}
                                        title="Open the receipt PDF"
                                    >
                                        {receipts.loading === t.ride_id ? 'Opening…' : t.receipt_number}
                                    </button>
                                </td>
                            </tr>
                        ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

const CLAIM_BADGE: Record<string, 'yellow' | 'green' | 'red' | 'zinc'> = {
    submitted: 'yellow',
    paid: 'green',
    rejected: 'red',
    cancelled: 'zinc',
};

function ClaimsTab() {
    const [status, setStatus] = useState('');
    const { data = [], isLoading, error } = useQuery({
        queryKey: ['workClaims', status],
        queryFn: () => listClaims({ status, limit: 100 }),
    });
    const receipts = useReceiptViewer();
    return (
        <div className={card}>
            {receipts.viewer}
            <div className="mb-4 max-w-xs">
                <select className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">All claims</option>
                    <option value="submitted">Waiting</option>
                    <option value="paid">Paid</option>
                    <option value="rejected">Rejected</option>
                    <option value="cancelled">Cancelled</option>
                </select>
            </div>
            {error && <Text className="text-[#941C3B]">{workError(error)}</Text>}
            {isLoading ? (
                <Text>Loading…</Text>
            ) : data.length === 0 ? (
                <Text>No claims.</Text>
            ) : (
                <table className="min-w-full text-sm">
                    <thead className="text-left text-zinc-500">
                    <tr>
                        <th className="py-2 pr-4">Claim</th>
                        <th className="py-2 pr-4">Staff</th>
                        <th className="py-2 pr-4">Purpose</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 pr-4">Decided</th>
                        <th className="py-2 text-right">Amount</th>
                    </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {data.map((c) => (
                        <tr key={c.id}>
                            <td className="py-2 pr-4 font-mono text-xs">
                                {c.claim_number}
                                <div>
                                    <button
                                        className="text-zinc-500 underline hover:text-[#292E6F] disabled:opacity-50"
                                        disabled={receipts.loading === c.ride_id}
                                        onClick={() => receipts.show(c.ride_id)}
                                        title="Open the receipt PDF"
                                    >
                                        {receipts.loading === c.ride_id ? 'Opening…' : c.receipt_number}
                                    </button>
                                </div>
                            </td>
                            <td className="py-2 pr-4">
                                {c.claimant_name}
                                {c.department && <div className="text-xs text-zinc-500">{c.department}</div>}
                            </td>
                            <td className="py-2 pr-4">{c.purpose}</td>
                            <td className="py-2 pr-4">
                                <Badge color={CLAIM_BADGE[c.status] ?? 'zinc'}>{c.status}</Badge>
                                {c.decision_note && <div className="text-xs text-zinc-500">{c.decision_note}</div>}
                            </td>
                            <td className="py-2 pr-4">{c.decided_by_name ? `${c.decided_by_name}, ${when(c.decided_at)}` : '—'}</td>
                            <td className="py-2 text-right font-semibold">{kes(c.amount)}</td>
                        </tr>
                    ))}
                    </tbody>
                </table>
            )}
        </div>
    );
}

function SpendingTab() {
    const thisYear = new Date().getFullYear();
    const [year, setYear] = useState(thisYear);
    const { data = [], isLoading, error } = useQuery({ queryKey: ['workSpending', year], queryFn: () => getSpending(year) });
    const totals = useMemo(
        () =>
            data.reduce(
                (t, r) => ({ trips: t.trips + r.trip_count, billed: t.billed + r.billed_amount, claimed: t.claimed + r.claimed_amount }),
                { trips: 0, billed: 0, claimed: 0 },
            ),
        [data],
    );
    return (
        <div className={card}>
            <div className="mb-4 flex items-center gap-4">
                <select className={`${input} max-w-[8rem]`} value={year} onChange={(e) => setYear(Number(e.target.value))}>
                    {[thisYear, thisYear - 1, thisYear - 2].map((y) => (
                        <option key={y} value={y}>
                            {y}
                        </option>
                    ))}
                </select>
                <Text>
                    {totals.trips} trips · billed {kes(totals.billed)} · claims paid {kes(totals.claimed)} · total{' '}
                    <span className="font-bold">{kes(totals.billed + totals.claimed)}</span>
                </Text>
            </div>
            {error && <Text className="text-[#941C3B]">{workError(error)}</Text>}
            {isLoading ? (
                <Text>Loading…</Text>
            ) : data.length === 0 ? (
                <Text>No paid work trips in {year}.</Text>
            ) : (
                <table className="min-w-full text-sm">
                    <thead className="text-left text-zinc-500">
                    <tr>
                        <th className="py-2 pr-4">Month</th>
                        <th className="py-2 pr-4">Department</th>
                        <th className="py-2 pr-4 text-right">Trips</th>
                        <th className="py-2 pr-4 text-right">Distance</th>
                        <th className="py-2 pr-4 text-right">Billed</th>
                        <th className="py-2 pr-4 text-right">Claims paid</th>
                        <th className="py-2 text-right">Total</th>
                    </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {data.map((r, i) => (
                        <tr key={i}>
                            <td className="py-2 pr-4">{MONTHS[r.month - 1]}</td>
                            <td className="py-2 pr-4">{r.department ?? 'No department'}</td>
                            <td className="py-2 pr-4 text-right">{r.trip_count}</td>
                            <td className="py-2 pr-4 text-right">{r.total_distance_km.toFixed(0)} km</td>
                            <td className="py-2 pr-4 text-right">{kes(r.billed_amount)}</td>
                            <td className="py-2 pr-4 text-right">{kes(r.claimed_amount)}</td>
                            <td className="py-2 text-right font-semibold">{kes(r.billed_amount + r.claimed_amount)}</td>
                        </tr>
                    ))}
                    </tbody>
                </table>
            )}
        </div>
    );
}

// ============================================================================
// Administrators: staff, approvers and budgets, settings
// ============================================================================

const toNumber = (s: string) => (s.trim() === '' ? null : Number(s));

function StaffTab({ onDone, onError }: Handlers) {
    const { data = [], isLoading } = useQuery({ queryKey: ['workStaffLinks'], queryFn: listStaffLinks });
    const [phone, setPhone] = useState('');
    const [department, setDepartment] = useState('');
    const [canBill, setCanBill] = useState(true);
    const [limit, setLimit] = useState('');
    const [editing, setEditing] = useState<StaffLink | null>(null);

    const invite = useMutation({
        mutationFn: () =>
            inviteStaff({ phone_number: phone, department: department.trim() || null, can_bill_org: canBill, monthly_limit: toNumber(limit) }),
        onSuccess: () => {
            setPhone('');
            setLimit('');
            onDone('Invitation sent. They accept it in the Kastaem app.');
        },
        onError,
    });
    const revoke = useMutation({ mutationFn: revokeStaffLink, onSuccess: () => onDone('Removed.'), onError });
    const update = useMutation({
        mutationFn: (l: StaffLink) => updateStaffLink(l.id, { department: l.department, can_bill_org: l.can_bill_org, monthly_limit: l.monthly_limit }),
        onSuccess: () => {
            setEditing(null);
            onDone('Saved.');
        },
        onError,
    });

    return (
        <div className="space-y-6">
            <div className={card}>
                <Heading level={2}>Add a staff member</Heading>
                <Text className="mt-1">
                    By the phone number of their Kastaem app account. Staff can also link themselves from this page.
                </Text>
                <div className="mt-4 grid gap-3 sm:grid-cols-5">
                    <input className={input} placeholder="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
                    <input className={input} placeholder="Department" value={department} onChange={(e) => setDepartment(e.target.value)} />
                    <input className={input} placeholder="Monthly limit (KES, optional)" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} />
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={canBill} onChange={(e) => setCanBill(e.target.checked)} /> Can bill trips to us
                    </label>
                    <button className={primary} disabled={phone.trim().length < 9 || invite.isPending} onClick={() => invite.mutate()}>
                        Invite
                    </button>
                </div>
            </div>

            <div className={card}>
                <Heading level={2}>Linked staff</Heading>
                {isLoading ? (
                    <Text className="mt-2">Loading…</Text>
                ) : data.length === 0 ? (
                    <Text className="mt-2">Nobody linked yet.</Text>
                ) : (
                    <table className="mt-4 min-w-full text-sm">
                        <thead className="text-left text-zinc-500">
                        <tr>
                            <th className="py-2 pr-4">Name</th>
                            <th className="py-2 pr-4">Phone</th>
                            <th className="py-2 pr-4">Department</th>
                            <th className="py-2 pr-4">Billing</th>
                            <th className="py-2 pr-4">Monthly limit</th>
                            <th className="py-2 pr-4">Status</th>
                            <th className="py-2" />
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {data.map((l) =>
                            editing?.id === l.id ? (
                                <tr key={l.id}>
                                    <td className="py-2 pr-4">{l.first_name} {l.last_name}</td>
                                    <td className="py-2 pr-4">{l.phone_hint}</td>
                                    <td className="py-2 pr-4">
                                        <input className={input} value={editing.department ?? ''} onChange={(e) => setEditing({ ...editing, department: e.target.value || null })} />
                                    </td>
                                    <td className="py-2 pr-4">
                                        <input type="checkbox" checked={editing.can_bill_org} onChange={(e) => setEditing({ ...editing, can_bill_org: e.target.checked })} />
                                    </td>
                                    <td className="py-2 pr-4">
                                        <input className={input} inputMode="numeric" value={editing.monthly_limit ?? ''} onChange={(e) => setEditing({ ...editing, monthly_limit: toNumber(e.target.value) })} />
                                    </td>
                                    <td className="py-2 pr-4">{l.status}</td>
                                    <td className="py-2 text-right whitespace-nowrap">
                                        <button className={primary} disabled={update.isPending} onClick={() => update.mutate(editing)}>Save</button>{' '}
                                        <button className={secondary} onClick={() => setEditing(null)}>Cancel</button>
                                    </td>
                                </tr>
                            ) : (
                                <tr key={l.id}>
                                    <td className="py-2 pr-4">
                                        {l.first_name} {l.last_name}
                                        {!l.staff_id && <div className="text-xs text-zinc-500">Not matched to a staff record</div>}
                                    </td>
                                    <td className="py-2 pr-4">{l.phone_hint}</td>
                                    <td className="py-2 pr-4">{l.department ?? '—'}</td>
                                    <td className="py-2 pr-4">{l.can_bill_org ? 'Yes' : 'Claims only'}</td>
                                    <td className="py-2 pr-4">{l.monthly_limit == null ? 'None' : kes(l.monthly_limit)}</td>
                                    <td className="py-2 pr-4">
                                        <Badge color={l.status === 'active' ? 'green' : 'yellow'}>{l.status === 'active' ? 'Linked' : 'Invited'}</Badge>
                                    </td>
                                    <td className="py-2 text-right whitespace-nowrap">
                                        <button className={secondary} onClick={() => setEditing(l)}>Edit</button>{' '}
                                        <button className={danger} disabled={revoke.isPending} onClick={() => revoke.mutate(l.id)}>Remove</button>
                                    </td>
                                </tr>
                            ),
                        )}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}

/** Managers set approvers and budgets; finance sees the budgets only. */
function ApproversTab({ canManage, onDone, onError }: { canManage: boolean } & Handlers) {
    const { data: approvers = [] } = useQuery({ queryKey: ['workApprovers'], queryFn: listApprovers, enabled: canManage });
    const { data: links = [] } = useQuery({ queryKey: ['workStaffLinks'], queryFn: listStaffLinks, enabled: canManage });
    const { data: budgets = [] } = useQuery({ queryKey: ['workBudgets'], queryFn: listBudgets });

    // Approvers are chosen from linked staff (their staff record is known)
    const candidates = links.filter((l) => l.staff_id && l.status === 'active');
    const nameOf = (staffId: string) => {
        const l = links.find((x) => x.staff_id === staffId);
        return l ? `${l.first_name} ${l.last_name}` : 'Staff member';
    };

    const [who, setWho] = useState('');
    const [dept, setDept] = useState('');
    const [max, setMax] = useState('');
    const add = useMutation({
        mutationFn: () => addApprover({ approver_id: who, department: dept.trim() || null, max_approval_amount: toNumber(max) }),
        onSuccess: () => {
            setWho('');
            setDept('');
            setMax('');
            onDone('Approver added.');
        },
        onError,
    });
    const remove = useMutation({ mutationFn: removeApprover, onSuccess: () => onDone('Approver removed.'), onError });

    const now = new Date();
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const lastOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    const [bDept, setBDept] = useState('');
    const [bAmount, setBAmount] = useState('');
    const [bStart, setBStart] = useState(firstOfMonth);
    const [bEnd, setBEnd] = useState(lastOfMonth);
    const addBudget = useMutation({
        mutationFn: () => saveBudget({ department: bDept, monthly_budget: Number(bAmount), budget_period_start: bStart, budget_period_end: bEnd }),
        onSuccess: () => {
            setBDept('');
            setBAmount('');
            onDone('Budget saved.');
        },
        onError,
    });
    const dropBudget = useMutation({ mutationFn: removeBudget, onSuccess: () => onDone('Budget removed.'), onError });

    return (
        <div className="space-y-6">
            {canManage && (
                <div className={card}>
                    <Heading level={2}>Approvers</Heading>
                    <Text className="mt-1">
                        Administrators can always approve. Add staff who approve billed trips and claims for a department (or all), up to
                        an amount. Approvers who linked their app can approve from their phone. Nobody approves their own trip.
                    </Text>
                    <div className="mt-4 grid gap-3 sm:grid-cols-4">
                        <select className={input} value={who} onChange={(e) => setWho(e.target.value)}>
                            <option value="">Choose a linked staff member</option>
                            {candidates.map((l) => (
                                <option key={l.id} value={l.staff_id!}>
                                    {l.first_name} {l.last_name}
                                </option>
                            ))}
                        </select>
                        <input className={input} placeholder="Department (empty = all)" value={dept} onChange={(e) => setDept(e.target.value)} />
                        <input className={input} placeholder="Up to KES (empty = no limit)" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} />
                        <button className={primary} disabled={!who || add.isPending} onClick={() => add.mutate()}>
                            Add approver
                        </button>
                    </div>
                    {candidates.length === 0 && (
                        <Text className="mt-2 text-sm text-zinc-500">
                            No linked staff with a staff record yet. Staff link themselves from this page, then appear here.
                        </Text>
                    )}
                    <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
                        {approvers.map((a) => (
                            <li key={a.id} className="flex items-center justify-between py-2 text-sm">
              <span>
                <span className="font-semibold">{nameOf(a.approver_id)}</span> · {a.department ?? 'All departments'} ·{' '}
                  {a.max_approval_amount == null ? 'no limit' : `up to ${kes(a.max_approval_amount)}`}
              </span>
                                <button className={danger} disabled={remove.isPending} onClick={() => remove.mutate(a.id)}>
                                    Remove
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div className={card}>
                <Heading level={2}>Department budgets</Heading>
                <Text className="mt-1">
                    Billed trips can't take a department over its budget; claims count against it when paid.
                </Text>
                {canManage && (
                    <div className="mt-4 grid gap-3 sm:grid-cols-5">
                        <input className={input} placeholder="Department" value={bDept} onChange={(e) => setBDept(e.target.value)} />
                        <input className={input} placeholder="Budget (KES)" inputMode="numeric" value={bAmount} onChange={(e) => setBAmount(e.target.value)} />
                        <input className={input} type="date" value={bStart} onChange={(e) => setBStart(e.target.value)} />
                        <input className={input} type="date" value={bEnd} onChange={(e) => setBEnd(e.target.value)} />
                        <button className={primary} disabled={!bDept.trim() || !bAmount || addBudget.isPending} onClick={() => addBudget.mutate()}>
                            Save budget
                        </button>
                    </div>
                )}
                <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
                    {budgets.map((b) => {
                        const pct = b.monthly_budget > 0 ? Math.min(100, (b.current_usage / b.monthly_budget) * 100) : 0;
                        return (
                            <li key={b.id} className="py-3 text-sm">
                                <div className="flex items-center justify-between">
                  <span>
                    <span className="font-semibold">{b.department}</span> · {b.budget_period_start} to {b.budget_period_end} ·{' '}
                      {kes(b.current_usage)} of {kes(b.monthly_budget)}
                  </span>
                                    {canManage && (
                                        <button className={danger} disabled={dropBudget.isPending} onClick={() => dropBudget.mutate(b.id)}>
                                            Remove
                                        </button>
                                    )}
                                </div>
                                <div className="mt-2 h-2 rounded bg-zinc-100 dark:bg-zinc-800">
                                    <div className={`h-2 rounded ${pct >= 90 ? 'bg-[#941C3B]' : 'bg-[#292E6F]'}`} style={{ width: `${pct}%` }} />
                                </div>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </div>
    );
}

function SettingsTab({ onDone, onError }: Handlers) {
    const { data } = useQuery({ queryKey: ['workSettings'], queryFn: getSettings });
    const [form, setForm] = useState<WorkSettings | null>(null);
    useEffect(() => {
        if (data) setForm(data);
    }, [data]);
    const save = useMutation({ mutationFn: (s: WorkSettings) => saveSettings(s), onSuccess: () => onDone('Settings saved.'), onError });
    if (!form) return <div className={card}><Text>Loading…</Text></div>;
    const set = (patch: Partial<WorkSettings>) => setForm({ ...form, ...patch });

    return (
        <div className={`${card} max-w-2xl space-y-5`}>
            <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1" checked={form.billing_enabled} onChange={(e) => set({ billing_enabled: e.target.checked })} />
                <span>
          <span className="font-semibold">Staff can bill trips to us</span>
          <Text>Paid from the organisation's Kastaem wallet. Keep it topped up.</Text>
        </span>
            </label>
            <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1" checked={form.claims_enabled} onChange={(e) => set({ claims_enabled: e.target.checked })} />
                <span>
          <span className="font-semibold">Staff can claim back trips they paid for</span>
          <Text>Each claim carries the trip's receipt; approving it pays them from the wallet.</Text>
        </span>
            </label>
            <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1" checked={form.require_approval} onChange={(e) => set({ require_approval: e.target.checked })} />
                <span>
          <span className="font-semibold">Billed trips need approval</span>
          <Text>Above the auto-approve amount below (or always, if it's empty).</Text>
        </span>
            </label>
            <div className="grid gap-4 sm:grid-cols-3">
                <label className="text-sm">
                    Auto-approve up to (KES)
                    <input
                        className={`${input} mt-1`}
                        inputMode="numeric"
                        value={form.auto_approve_limit ?? ''}
                        onChange={(e) => set({ auto_approve_limit: toNumber(e.target.value) })}
                    />
                </label>
                <label className="text-sm">
                    Approval wait (minutes)
                    <input
                        className={`${input} mt-1`}
                        type="number"
                        min={5}
                        max={1440}
                        value={form.approval_timeout_minutes}
                        onChange={(e) => set({ approval_timeout_minutes: Number(e.target.value) })}
                    />
                </label>
                <label className="text-sm">
                    Claims allowed within (days)
                    <input
                        className={`${input} mt-1`}
                        type="number"
                        min={1}
                        max={365}
                        value={form.claim_window_days}
                        onChange={(e) => set({ claim_window_days: Number(e.target.value) })}
                    />
                </label>
            </div>
            <button className={primary} disabled={save.isPending} onClick={() => save.mutate(form)}>
                Save settings
            </button>
        </div>
    );
}


