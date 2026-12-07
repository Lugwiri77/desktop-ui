'use client';

/**
 * Work trips: the organisation's side of staff rides.
 *
 * Staff ride with the Kastaem app on their own personal account, which also has their
 * personal trips. Linking it here lets them take work trips:
 *   - billed to the organisation's wallet (above the limits, an approver says yes first)
 *   - or paid by them and claimed back: approving a claim means the organisation owes
 *     them the fare; it reimburses them itself (M-Pesa, bank, payroll, cash) and marks
 *     the claim reimbursed here. With both Kastaem wallets, approving pays at once.
 *
 * Who sees what (from the server's permissions, not the role name):
 *   - everyone: link their own app account
 *   - approvers (and administrators): Approvals, only what they may decide
 *   - "View work trip spending" (finance, audit): Trips, Claims, Spending, Statements,
 *     read only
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
    getStatement, getStatementFile, getStatementMonths, getHireRequests, decideHire, WorkHire,
    getKraPin, saveKraPin, validKraPin, reimburseClaim, reimbursedLabel, REIMBURSE_METHODS, ReimburseMethod,
} from '@/lib/work-trips-api';
import { BillingTab } from './billing-tab';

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
            {error && <Text className="mb-2 text-danger">{error}</Text>}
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

type Tab = 'approvals' | 'trips' | 'claims' | 'spending' | 'statements' | 'billing' | 'staff' | 'approvers' | 'settings';

const card = 'card p-6';
const input = 'w-full rounded-lg border border-zinc-950/10 bg-white px-3 py-2 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary-hover disabled:opacity-50';
const secondary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-ink ring-1 ring-zinc-950/10 hover:bg-primary-soft disabled:opacity-50';
const danger = 'inline-flex items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold text-danger ring-1 ring-danger/40 hover:bg-danger-soft disabled:opacity-50';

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
    // Work car hires waiting for an approver (administrators and transport managers too)
    const { data: hireRequests = [] } = useQuery({
        queryKey: ['workHireRequests'],
        queryFn: getHireRequests,
        enabled: !!me && (me.is_admin || me.is_approver || me.can_manage),
        refetchInterval: 30_000,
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
                <span className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent" aria-label="Loading" />
            </div>
        );
    }

    const tabs: { id: Tab; label: string; show: boolean; count?: number }[] = [
        {
            id: 'approvals',
            label: 'Approvals',
            show: canApprove || hireRequests.length > 0,
            count: (approvals?.trips.length ?? 0) + (approvals?.claims.length ?? 0) + hireRequests.filter((h) => h.can_decide).length,
        },
        { id: 'trips', label: 'Trips', show: canSee },
        { id: 'claims', label: 'Claims', show: canSee },
        { id: 'spending', label: 'Spending', show: canSee },
        { id: 'statements', label: 'Statements', show: canSee },
        // Postpaid: the account, monthly bills, paying them
        { id: 'billing', label: 'Billing', show: !!me && (me.is_admin || me.can_view_spending) },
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

                {meError && <div className={`${card} text-danger`}>{workError(meError)}</div>}

                {message && (
                    <div
                        onClick={() => setMessage(null)}
                        className={`cursor-pointer rounded-md p-3 text-sm ${message.error ? 'bg-danger/10 text-danger' : 'bg-accent/10'}`}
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
                                    onClick={() => {
                                        setTab(t.id);
                                        // Fresh figures on every tab: trips, claims and bills change from the apps
                                        qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('work') });
                                    }}
                                    className={`${
                                        current === t.id
                                            ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                                            : 'border-transparent text-zinc-500 hover:text-zinc-700 dark:text-zinc-400'
                                    } whitespace-nowrap border-b-2 px-1 py-4 text-sm font-medium`}
                                >
                                    {t.label}
                                    {!!t.count && (
                                        <span className="ml-2 rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-white">{t.count}</span>
                                    )}
                                </button>
                            ))}
                        </nav>
                    </div>
                )}

                {current === 'approvals' && (
                    <div className="space-y-4">
                        <HireApprovals hires={hireRequests.filter((h) => h.can_decide)} onDone={done} onError={failed} />
                        <ApprovalsTab
                            trips={approvals?.trips ?? []}
                            claims={approvals?.claims ?? []}
                            hasHires={hireRequests.some((h) => h.can_decide)}
                            onDone={done}
                            onError={failed}
                        />
                    </div>
                )}
                {current === 'trips' && <TripsTab />}
                {current === 'claims' && <ClaimsTab onDone={done} onError={failed} />}
                {current === 'spending' && <SpendingTab />}
                {current === 'statements' && <StatementsTab />}
                {current === 'billing' && <BillingTab onDone={done} onError={failed} />}
                {current === 'staff' && <StaffTab onDone={done} onError={failed} />}
                {current === 'approvers' && <ApproversTab canManage={canManage} onDone={done} onError={failed} />}
                {current === 'settings' && (
                    <div className="space-y-6">
                        <SettingsTab onDone={done} onError={failed} />
                        <KraPinCard onDone={done} onError={failed} />
                    </div>
                )}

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

/** Work car hires: approving holds the rent and refundable deposit from the wallet. */
function HireApprovals({ hires, onDone, onError }: { hires: WorkHire[] } & Handlers) {
    const queryClient = useQueryClient();
    const [rejecting, setRejecting] = useState<WorkHire | null>(null);
    const [reason, setReason] = useState('');
    const decide = useMutation({
        mutationFn: async (v: { id: string; approve: boolean; note?: string }): Promise<void> => {
            await decideHire(v.id, v.approve, v.note);
        },
        onSuccess: (_d, v) => {
            queryClient.invalidateQueries({ queryKey: ['workHireRequests'] });
            onDone(v.approve ? 'Car hire approved. The rent and deposit are held; the owner confirms next.' : 'Car hire declined.');
            setRejecting(null);
            setReason('');
        },
        onError,
    });
    if (hires.length === 0) return null;
    const day = (iso: string) => new Date(iso).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

    return (
        <>
            {hires.map((h) => (
                <div key={h.id} className={card}>
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <div className="font-semibold">
                                Car hire · {h.hirer_name} <Badge color="purple">{h.hire_type === 'with_driver' ? 'With a driver' : 'Self-drive'}</Badge>
                            </div>
                            <Text>
                                {h.car} · {h.total_days} day{h.total_days === 1 ? '' : 's'} · {day(h.start_date)} to {day(h.end_date)}
                            </Text>
                            <Text className="mt-1">{h.purpose}</Text>
                            <Text className="mt-1 text-sm text-zinc-500">
                                {[
                                    h.department,
                                    h.journey_destination && `going to ${h.journey_destination}`,
                                    h.pickup_area && `collected in ${h.pickup_area}`,
                                    h.approval_expires_at && `lapses ${when(h.approval_expires_at)}`,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </Text>
                        </div>
                        <div className="text-right">
                            <div className="text-lg font-bold">{kes(h.total_amount)}</div>
                            <div className="text-xs text-zinc-500">+ {kes(h.security_deposit)} refundable deposit</div>
                        </div>
                    </div>
                    <div className="mt-4 flex gap-2">
                        <button className={primary} disabled={decide.isPending} onClick={() => decide.mutate({ id: h.id, approve: true })}>
                            Approve (holds {kes(h.total_held)})
                        </button>
                        <button className={danger} disabled={decide.isPending} onClick={() => setRejecting(h)}>
                            Decline
                        </button>
                    </div>
                </div>
            ))}
            {rejecting && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div className={`${card} w-full max-w-md`}>
                        <Heading level={2}>Decline this car hire?</Heading>
                        <textarea
                            className={`${input} mt-4`}
                            rows={3}
                            placeholder="Reason (optional; they will see it)"
                            value={reason}
                            onChange={(e) => setReason(e.target.value.slice(0, 255))}
                        />
                        <div className="mt-4 flex justify-end gap-2">
                            <button className={secondary} onClick={() => { setRejecting(null); setReason(''); }}>
                                Back
                            </button>
                            <button
                                className={danger}
                                disabled={decide.isPending}
                                onClick={() => decide.mutate({ id: rejecting.id, approve: false, note: reason })}
                            >
                                Decline
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

function ApprovalsTab({ trips, claims, hasHires, onDone, onError }: { trips: TripRequest[]; claims: Claim[]; hasHires: boolean } & Handlers) {
    const qc = useQueryClient();
    const [rejecting, setRejecting] = useState<{ id: string; claim: boolean } | null>(null);
    const [reason, setReason] = useState('');
    const decide = useMutation({
        // A trip decision returns the request, a claim decision the claim; nothing here
        // reads either (the lists are refetched), so the mutation returns nothing.
        mutationFn: async (v: { id: string; claim: boolean; approve: boolean; note?: string }): Promise<void> => {
            if (v.claim) {
                await decideClaim(v.id, v.approve, v.note);
                return;
            }
            const request = await decideTrip(v.id, v.approve, v.note);
            // Approving books the trip straight away; if that fails (no wallet, not enough
            // in it, the rider unlinked) the request comes back "failed" with the reason.
            // Say so, rather than "a driver is being found".
            if (v.approve && request.status === 'failed') {
                throw new Error(`Approved, but the trip couldn't be booked: ${request.decision_note ?? 'unknown reason'}`);
            }
        },
        onSuccess: (_d, v) =>
            onDone(
                v.approve
                    ? v.claim
                        ? 'Claim approved. Reimburse them, then mark it reimbursed under Claims.'
                        : 'Trip approved. A driver is being found.'
                    : v.claim
                        ? 'Claim rejected.'
                        : 'Trip declined.',
            ),
        onError,
        // Whatever happened (booked, approved but not booked, or someone else decided it
        // first), the request has left the list: refresh it so it can't be tapped again
        onSettled: () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('work') }),
    });

    if (trips.length === 0 && claims.length === 0) {
        if (hasHires) return null;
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
            {error && <Text className="text-danger">{workError(error)}</Text>}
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
                                        <Badge color={!t.claim_status ? 'zinc' : (CLAIM_BADGE[t.claim_status] ?? 'zinc')}>
                                            {!t.claim_status
                                                ? 'Paid by staff, not claimed'
                                                : t.claim_status === 'paid'
                                                    ? 'Claim reimbursed'
                                                    : t.claim_status === 'approved'
                                                        ? 'Claim approved, to reimburse'
                                                        : t.claim_status === 'submitted'
                                                            ? 'Claim waiting'
                                                            : `Claim ${t.claim_status}`}{' '}
                                            · {paidWithLabel(t.payment_method)}
                                        </Badge>
                                    )}
                                    {t.status === 'cancelled' && <Badge color="zinc">Cancelled</Badge>}
                                </td>
                                <td className="py-2 pr-4 text-right font-semibold">{kes(t.fare)}</td>
                                <td className="py-2 font-mono text-xs">
                                    <button
                                        className="text-primary underline hover:opacity-80 disabled:opacity-50 "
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

const CLAIM_BADGE: Record<string, 'yellow' | 'blue' | 'green' | 'red' | 'zinc'> = {
    submitted: 'yellow',
    approved: 'blue',
    paid: 'green',
    rejected: 'red',
    cancelled: 'zinc',
};

const CLAIM_STATUS: Record<string, string> = {
    submitted: 'Waiting',
    approved: 'Approved · to reimburse',
    paid: 'Reimbursed',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
};

function ClaimsTab({ onDone, onError }: Handlers) {
    const [status, setStatus] = useState('');
    const [paying, setPaying] = useState<Claim | null>(null);
    const [method, setMethod] = useState<ReimburseMethod>('mpesa');
    const [reference, setReference] = useState('');
    const qc = useQueryClient();
    const reimburse = useMutation({
        mutationFn: (v: { id: string; method: ReimburseMethod; reference: string }) => reimburseClaim(v.id, v.method, v.reference),
        onSuccess: () => {
            setPaying(null);
            onDone('Marked reimbursed. They have been told.');
        },
        onError,
        onSettled: () => {
            qc.invalidateQueries({ queryKey: ['workClaims'] });
            qc.invalidateQueries({ queryKey: ['workTrips'] });
            qc.invalidateQueries({ queryKey: ['workSpending'] });
        },
    });
    const needsReference = method === 'mpesa' || method === 'bank';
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
                    <option value="submitted">Waiting for approval</option>
                    <option value="approved">Approved · to reimburse</option>
                    <option value="paid">Reimbursed</option>
                    <option value="rejected">Rejected</option>
                    <option value="cancelled">Cancelled</option>
                </select>
            </div>
            {error && <Text className="text-danger">{workError(error)}</Text>}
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
                                        className="text-zinc-500 underline hover:text-primary disabled:opacity-50"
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
                                <Badge color={CLAIM_BADGE[c.status] ?? 'zinc'}>{CLAIM_STATUS[c.status] ?? c.status}</Badge>
                                {c.decision_note && <div className="text-xs text-zinc-500">{c.decision_note}</div>}
                                {c.status === 'paid' && c.reimbursed_method && (
                                    <div className="text-xs text-zinc-500">
                                        {reimbursedLabel(c.reimbursed_method)}
                                        {c.reimbursed_reference && ` · ${c.reimbursed_reference}`}
                                        {c.paid_at && ` · ${when(c.paid_at)}`}
                                        {c.reimbursed_by_name && ` · by ${c.reimbursed_by_name}`}
                                    </div>
                                )}
                                {c.status === 'approved' && (
                                    <button
                                        className="mt-1 block text-xs font-semibold text-primary underline hover:opacity-80 "
                                        onClick={() => {
                                            setPaying(c);
                                            setMethod('mpesa');
                                            setReference('');
                                        }}
                                    >
                                        Mark reimbursed
                                    </button>
                                )}
                            </td>
                            <td className="py-2 pr-4">{c.decided_by_name ? `${c.decided_by_name}, ${when(c.decided_at)}` : '—'}</td>
                            <td className="py-2 text-right font-semibold">{kes(c.amount)}</td>
                        </tr>
                    ))}
                    </tbody>
                </table>
            )}

            {paying && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <div className={`${card} w-full max-w-md space-y-4`}>
                        <Heading level={2}>Mark claim {paying.claim_number} reimbursed</Heading>
                        <Text>
                            {paying.claimant_name} · {kes(paying.amount)}. Record how the organisation paid them back; they get a
                            notification.
                        </Text>
                        <label className="block text-sm">
                            How
                            <select className={`${input} mt-1`} value={method} onChange={(e) => setMethod(e.target.value as ReimburseMethod)}>
                                {REIMBURSE_METHODS.map((m) => (
                                    <option key={m.value} value={m.value}>
                                        {m.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="block text-sm">
                            {method === 'mpesa'
                                ? 'M-Pesa code'
                                : method === 'bank'
                                    ? 'Bank reference'
                                    : method === 'payroll'
                                        ? 'Payroll reference (optional, e.g. the month)'
                                        : 'Note (optional)'}
                            <input
                                className={`${input} mt-1`}
                                maxLength={100}
                                value={reference}
                                onChange={(e) => setReference(e.target.value)}
                            />
                        </label>
                        <div className="flex justify-end gap-2">
                            <button className={secondary} onClick={() => setPaying(null)}>
                                Cancel
                            </button>
                            <button
                                className={primary}
                                disabled={reimburse.isPending || (needsReference && !reference.trim())}
                                onClick={() => reimburse.mutate({ id: paying.id, method, reference })}
                            >
                                {reimburse.isPending ? 'Saving…' : 'Mark reimbursed'}
                            </button>
                        </div>
                    </div>
                </div>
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
                    {totals.trips} trips · billed {kes(totals.billed)} · claims {kes(totals.claimed)} · total{' '}
                    <span className="font-bold">{kes(totals.billed + totals.claimed)}</span>
                </Text>
            </div>
            {error && <Text className="text-danger">{workError(error)}</Text>}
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
// Monthly statements
// ============================================================================

const money = (n: number) =>
    `${n < 0 ? '-' : ''}KES ${Math.abs(n).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const shortPlace = (a: string | null) => (a ?? '').split(',')[0].trim() || '—';

function StatementsTab() {
    const { data: months = [], isLoading, error } = useQuery({ queryKey: ['workStatementMonths'], queryFn: getStatementMonths });
    const [chosen, setChosen] = useState<string | null>(null);
    const selected = months.find((m) => `${m.year}-${m.month}` === chosen) ?? months[0];
    const statement = useQuery({
        queryKey: ['workStatement', selected?.year, selected?.month],
        queryFn: () => getStatement(selected!.year, selected!.month),
        enabled: !!selected,
    });
    const [file, setFile] = useState<{ filename: string; url: string } | null>(null);
    const [preparing, setPreparing] = useState<'pdf' | 'csv' | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);

    const open = async (format: 'pdf' | 'csv') => {
        if (!selected || preparing) return;
        setPreparing(format);
        setFileError(null);
        try {
            const f = await getStatementFile(selected.year, selected.month, format);
            if (format === 'pdf') {
                setFile(f);
            } else {
                const a = document.createElement('a');
                a.href = f.url;
                a.download = f.filename;
                a.click();
                setTimeout(() => URL.revokeObjectURL(f.url), 10_000);
            }
        } catch (e) {
            setFileError(workError(e));
        } finally {
            setPreparing(null);
        }
    };
    const closeFile = () => {
        if (file) URL.revokeObjectURL(file.url);
        setFile(null);
    };
    const s = statement.data;

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[16rem_1fr]">
            <div className={`${card} h-fit p-3`}>
                {error && <Text className="p-2 text-danger">{workError(error)}</Text>}
                {isLoading && <Text className="p-2">Loading…</Text>}
                <ul className="space-y-1">
                    {months.map((m) => {
                        const key = `${m.year}-${m.month}`;
                        const active = selected && `${selected.year}-${selected.month}` === key;
                        return (
                            <li key={key}>
                                <button
                                    onClick={() => setChosen(key)}
                                    className={`w-full rounded-md px-3 py-2 text-left text-sm ${
                                        active ? 'bg-primary text-white' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                    }`}
                                >
                                    <span className="font-semibold">{m.period}</span>
                                    {m.in_progress && (
                                        <span className={`ml-2 text-xs ${active ? 'text-white/80' : 'text-danger'}`}>in progress</span>
                                    )}
                                    <span className={`block text-xs ${active ? 'text-white/80' : 'text-zinc-500'}`}>
                                        {m.trips} trip{m.trips === 1 ? '' : 's'} · {kes(m.total)}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </div>

            <div className={card}>
                {statement.error && <Text className="text-danger">{workError(statement.error)}</Text>}
                {statement.isLoading && <Text>Loading…</Text>}
                {s && (
                    <div className="space-y-6">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                                <Heading level={2}>{s.period}</Heading>
                                <Text className="text-sm">
                                    Statement {s.number}
                                    {s.organization.tax_pin ? ` · KRA PIN ${s.organization.tax_pin}` : ''}
                                </Text>
                                {s.in_progress && (
                                    <div className="mt-2">
                                        <Badge color="amber">Month in progress: it grows until the month ends</Badge>
                                    </div>
                                )}
                            </div>
                            <div className="flex gap-2">
                                <button className={primary} onClick={() => open('pdf')} disabled={preparing !== null}>
                                    {preparing === 'pdf' ? 'Preparing…' : 'Open PDF'}
                                </button>
                                <button className={secondary} onClick={() => open('csv')} disabled={preparing !== null}>
                                    {preparing === 'csv' ? 'Preparing…' : 'Download CSV'}
                                </button>
                            </div>
                        </div>
                        {fileError && <Text className="text-danger">{fileError}</Text>}

                        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                            {[
                                ['Billed to you', `${s.summary.billed_trips} trips`, money(s.summary.billed)],
                                ['Claims paid', `${s.summary.claims} claims`, money(s.summary.claimed)],
                                ['Total spent', `${s.summary.distance_km.toFixed(0)} km`, money(s.summary.total)],
                                ...(s.wallet
                                    ? [[s.in_progress ? 'Wallet now' : 'Wallet at month end', `opened at ${money(s.wallet.opening)}`, money(s.wallet.closing)]]
                                    : []),
                            ].map(([label, hint, value]) => (
                                <div key={label} className="rounded-lg bg-zinc-50 p-4 dark:bg-zinc-800">
                                    <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{label}</div>
                                    <div className="mt-1 text-lg font-bold text-primary ">{value}</div>
                                    <div className="text-xs text-zinc-500">{hint}</div>
                                </div>
                            ))}
                        </div>

                        {s.wallet && (
                            <Text className="text-sm">
                                Wallet: opened at {money(s.wallet.opening)}, {money(s.wallet.money_in)} in, {money(s.wallet.money_out)} out,{' '}
                                {s.in_progress ? 'now' : 'closed at'} <span className="font-semibold">{money(s.wallet.closing)}</span>.
                                {s.wallet.held_now ? ` ${money(s.wallet.held_now)} is held for trips not yet paid.` : ''}
                            </Text>
                        )}

                        {s.departments.length > 0 && (
                            <table className="min-w-full text-sm">
                                <thead className="text-left text-zinc-500">
                                <tr>
                                    <th className="py-2 pr-4">Department</th>
                                    <th className="py-2 pr-4 text-right">Trips</th>
                                    <th className="py-2 pr-4 text-right">Billed</th>
                                    <th className="py-2 pr-4 text-right">Claims paid</th>
                                    <th className="py-2 text-right">Total</th>
                                </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                {s.departments.map((d) => (
                                    <tr key={d.department ?? '—'}>
                                        <td className="py-2 pr-4">{d.department ?? 'No department'}</td>
                                        <td className="py-2 pr-4 text-right">{d.trips}</td>
                                        <td className="py-2 pr-4 text-right">{money(d.billed)}</td>
                                        <td className="py-2 pr-4 text-right">{money(d.claimed)}</td>
                                        <td className="py-2 text-right font-semibold">{money(d.total)}</td>
                                    </tr>
                                ))}
                                </tbody>
                            </table>
                        )}

                        <div>
                            <div className="mb-2 text-sm font-semibold">Trips ({s.trips.length})</div>
                            {s.trips.length === 0 ? (
                                <Text>No work trips were paid this month.</Text>
                            ) : (
                                <div className="max-h-[28rem] overflow-y-auto">
                                    <table className="min-w-full text-sm">
                                        <thead className="sticky top-0 bg-white text-left text-zinc-500 dark:bg-zinc-900">
                                        <tr>
                                            <th className="py-2 pr-4">Paid</th>
                                            <th className="py-2 pr-4">Receipt</th>
                                            <th className="py-2 pr-4">Rider</th>
                                            <th className="py-2 pr-4">Department</th>
                                            <th className="py-2 pr-4">Route</th>
                                            <th className="py-2 text-right">Amount</th>
                                        </tr>
                                        </thead>
                                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                        {s.trips.map((t) => (
                                            <tr key={`${t.kind}-${t.ride_id}`}>
                                                <td className="py-2 pr-4 whitespace-nowrap">{when(t.paid_at)}</td>
                                                <td className="py-2 pr-4">
                                                    {t.receipt_number}
                                                    {t.kra_invoice_no != null && <span className="block text-xs text-zinc-500">KRA invoice {t.kra_invoice_no}</span>}
                                                    {t.claim_number && <span className="block text-xs text-zinc-500">claim {t.claim_number}</span>}
                                                    {t.ride_status === 'cancelled' && <span className="block text-xs text-zinc-500">cancellation fee</span>}
                                                </td>
                                                <td className="py-2 pr-4">{t.rider}</td>
                                                <td className="py-2 pr-4">{t.department ?? '—'}</td>
                                                <td className="py-2 pr-4">
                                                    {shortPlace(t.pickup)} to {shortPlace(t.destination)}
                                                </td>
                                                <td className="py-2 text-right font-semibold">{money(t.amount)}</td>
                                            </tr>
                                        ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            {s.truncated && (
                                <Text className="mt-2 text-sm text-danger">This month is long: the CSV has every row.</Text>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {file && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="flex h-[90vh] w-full max-w-4xl flex-col rounded-lg bg-white shadow-xl dark:bg-zinc-900">
                        <div className="flex items-center justify-between border-b p-3 dark:border-zinc-700">
                            <span className="font-semibold">{file.filename}</span>
                            <div className="flex gap-2">
                                <a href={file.url} download={file.filename} className={primary}>
                                    Download
                                </a>
                                <button className={secondary} onClick={closeFile}>
                                    Close
                                </button>
                            </div>
                        </div>
                        <iframe src={file.url} title={file.filename} className="w-full flex-1" />
                    </div>
                </div>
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
                    Billed trips can't take a department over its budget; claims count against it when approved.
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
                                    <div className={`h-2 rounded ${pct >= 90 ? 'bg-danger' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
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
          <Text>
            Staff claim from their trip history; each claim carries the trip's receipt. Once approved, you reimburse them
            (M-Pesa, bank, payroll or cash) and mark it reimbursed under Claims.
          </Text>
        </span>
            </label>
            <label className="flex items-start gap-3">
                <input
                    type="checkbox"
                    className="mt-1"
                    checked={form.auto_claim}
                    disabled={!form.claims_enabled}
                    onChange={(e) => set({ auto_claim: e.target.checked })}
                />
                <span>
          <span className="font-semibold">Claim automatically</span>
          <Text>
            When staff pay for a work trip themselves, send the claim for approval straight away. Leave off if you give staff
            cash ahead for some trips.
          </Text>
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

/**
 * The organisation's KRA PIN. Kastaem's eTIMS invoices to the organisation (billed work
 * trips, car hire, fees) carry it, so the organisation can claim the input VAT. Saving
 * it also updates invoices not yet accepted by KRA.
 */
function KraPinCard({ onDone, onError }: Handlers) {
    const queryClient = useQueryClient();
    const { data, error } = useQuery({ queryKey: ['workKraPin'], queryFn: getKraPin });
    const [pin, setPin] = useState('');
    useEffect(() => {
        if (data) setPin(data.pin ?? '');
    }, [data]);
    const save = useMutation({
        mutationFn: () => saveKraPin(pin.trim().toUpperCase()),
        onSuccess: (v) => {
            queryClient.setQueryData(['workKraPin'], v);
            onDone('KRA PIN saved. Your invoices will carry it.');
        },
        onError,
    });
    const typed = pin.trim().toUpperCase();
    const valid = validKraPin(typed);
    const changed = typed !== (data?.pin ?? '');

    return (
        <div className={`${card} max-w-2xl space-y-3`}>
            <div>
                <span className="font-semibold">KRA PIN for tax invoices</span>
                <Text>
                    Kastaem's eTIMS invoices for your work trips, car hire and fees carry this PIN, so you can claim the VAT on them.
                </Text>
            </div>
            {error ? (
                <Text className="text-danger">{workError(error)}</Text>
            ) : !data ? (
                <Text>Loading…</Text>
            ) : (
                <>
                    <div className="flex flex-wrap items-end gap-3">
                        <label className="text-sm">
                            KRA PIN
                            <input
                                className={`${input} mt-1 font-mono uppercase`}
                                maxLength={11}
                                placeholder="P051234567X"
                                value={pin}
                                disabled={!data.can_edit}
                                onChange={(e) => setPin(e.target.value.replace(/\s/g, ''))}
                            />
                        </label>
                        {data.can_edit && (
                            <button className={primary} disabled={!valid || !changed || save.isPending} onClick={() => save.mutate()}>
                                {save.isPending ? 'Saving…' : 'Save PIN'}
                            </button>
                        )}
                    </div>
                    {typed !== '' && !valid && <Text className="text-danger">A KRA PIN is a letter, 9 digits and a letter, like P051234567X.</Text>}
                    {!data.can_edit && <Text>Only an administrator can change the PIN.</Text>}
                    {data.updated_at && <Text>Last changed {when(data.updated_at)}</Text>}
                </>
            )}
        </div>
    );
}



