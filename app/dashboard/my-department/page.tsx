'use client';

/**
 * A department manager's dashboard, for any department: IT, Administration, People, or
 * whatever an organisation creates. One page, not one per department; what it shows
 * comes from the server.
 *
 *   - `myDepartment`: the department the signed-in manager runs (from their role, not
 *     the URL), today's visits to it and its people.
 *   - Visit requests / Approved / History: the same lists as Visitor Management, which
 *     the server already narrows to this manager's department and the visits they host.
 *   - Shortcuts: only for permissions this person actually holds.
 *
 * Security managers have their own screens under /dashboard/department/security.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { logout, isAuthenticated } from '@/lib/api';
import { loadUserInfo, isAdministrator, getUserRoleDisplayName, isAllowedUser, UserInfo } from '@/lib/roles';
import { createLayoutUserInfo } from '@/lib/layout-utils';
import { getMyVisitorAccess, getMyAssignedVisitors } from '@/lib/visitor-management';
import { getMyDepartment, DepartmentVisit } from '@/lib/department-api';
import { listVisitRequestsToReview } from '@/lib/visit-requests-api';
import { listApprovedVisitsAwaitingArrival, clock } from '@/lib/desktop-visit-records-api';
import { gateErrorMessage } from '@/lib/gate-errors';
import { ApplicationLayout } from '@/app/components/application-layout';
import { Heading } from '@/app/components/heading';
import { Text } from '@/app/components/text';
import { Badge } from '@/app/components/badge';
import VisitRequestsReview from '@/app/visitors/components/VisitRequestsReview';
import ApprovedVisits, { APPROVED_VISITS_KEY } from '@/app/visitors/components/desktop-ApprovedVisits';
import VisitRequestHistory from '@/app/visitors/components/desktop-VisitRequestHistory';
import VisitApprovers from '@/app/visitors/components/VisitApprovers';

type Tab = 'overview' | 'requests' | 'approved' | 'history' | 'people';

const BADGE_COLOUR: Record<string, 'yellow' | 'blue' | 'green' | 'zinc' | 'red'> = {
    pending_approval: 'yellow',
    approved: 'blue',
    confirmed: 'blue',
    checked_in: 'green',
    checked_out: 'zinc',
    completed: 'zinc',
    no_show: 'red',
};

const card = 'rounded-lg bg-white p-6 shadow-sm ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10';

export default function MyDepartmentPage() {
    const router = useRouter();
    const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
    const [tab, setTab] = useState<Tab>('overview');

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
        if (info.staffRole !== 'DepartmentManager') {
            router.push('/dashboard');
            return;
        }
        setUserInfo(info);
    }, [router]);

    const { data: department, isLoading, error } = useQuery({
        queryKey: ['myDepartment'],
        queryFn: getMyDepartment,
        enabled: !!userInfo,
        refetchInterval: 30_000,
    });

    // Counts for the tab badges; the tabs themselves share these query keys
    const { data: toReview = [] } = useQuery({
        queryKey: ['visitRequestsToReview'],
        queryFn: listVisitRequestsToReview,
        enabled: !!userInfo,
        refetchInterval: 30_000,
    });
    const { data: approved = [] } = useQuery({
        queryKey: APPROVED_VISITS_KEY,
        queryFn: listApprovedVisitsAwaitingArrival,
        enabled: !!userInfo,
        refetchInterval: 30_000,
    });

    // What else this person may do, for the shortcuts (their own permissions; the
    // administrator-only `staffRbacRole` refused department managers)
    const { data: access } = useQuery({
        queryKey: ['myVisitorAccess', userInfo?.userId],
        queryFn: getMyVisitorAccess,
        enabled: !!userInfo,
        staleTime: 60_000,
    });

    // Visitors in the building for this department: sent to the department as a whole,
    // or to someone in it (the manager sees all of them)
    const { data: hereNow = [] } = useQuery({
        queryKey: ['myAssignedVisitors'],
        queryFn: getMyAssignedVisitors,
        enabled: !!userInfo,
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

    if (!userInfo) {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <div className="text-gray-600">Loading...</div>
            </div>
        );
    }

    const tabClass = (t: Tab) =>
        `${
            tab === t
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'
        } whitespace-nowrap border-b-2 px-1 py-4 text-sm font-medium`;

    const count = (n: number, colour: string) =>
        n > 0 ? (
            <span className={`ml-2 inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold text-white ${colour}`}>
        {n}
      </span>
        ) : null;

    const shortcuts = [
        access?.canRouteVisitors && {
            href: '/reception',
            label: 'Reception',
            hint: 'The arrivals queue: route visitors waiting at reception',
        },
        (access?.canScanVisitorEntry || access?.canRouteVisitors || access?.canViewAssignedVisitors) && {
            href: '/visitors',
            label: 'Visitor management',
            hint: 'Gate, routing and service screens your permissions allow',
        },
    ].filter(Boolean) as { href: string; label: string; hint: string }[];

    return (
        <ApplicationLayout
            userInfo={createLayoutUserInfo(userInfo)}
            onLogout={handleLogout}
            roleDisplayName={getUserRoleDisplayName(userInfo.userRole)}
            isAdmin={isAdministrator(userInfo.userRole)}
        >
            <div className="mx-auto max-w-7xl space-y-6">
                <div>
                    <Heading>{department?.name ?? userInfo.department ?? 'My department'}</Heading>
                    <Text className="mt-2">{department?.description || 'You manage this department.'}</Text>
                </div>

                {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/30">
                        <p className="text-sm text-red-800 dark:text-red-200">
                            {gateErrorMessage(error, 'Could not load your department.')}
                        </p>
                    </div>
                )}

                <div className="border-b border-zinc-950/10 dark:border-white/10">
                    <nav className="-mb-px flex space-x-8 overflow-x-auto">
                        <button onClick={() => setTab('overview')} className={tabClass('overview')}>
                            Overview
                        </button>
                        <button onClick={() => setTab('requests')} className={tabClass('requests')}>
                            Visit requests{count(toReview.length, 'bg-indigo-600')}
                        </button>
                        <button onClick={() => setTab('approved')} className={tabClass('approved')}>
                            Approved, awaiting arrival{count(approved.length, 'bg-green-600')}
                        </button>
                        <button onClick={() => setTab('history')} className={tabClass('history')}>
                            History
                        </button>
                        <button onClick={() => setTab('people')} className={tabClass('people')}>
                            People{department ? ` (${department.staff.length})` : ''}
                        </button>
                    </nav>
                </div>

                {tab === 'overview' && (
                    <div className="space-y-6">
                        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                            <Stat label="Expected today" value={department?.expectedToday} loading={isLoading} />
                            <Stat
                                label="Awaiting approval"
                                value={department?.awaitingApprovalToday}
                                loading={isLoading}
                                onClick={() => setTab('requests')}
                            />
                            <Stat label="Arrived" value={department?.arrivedToday} loading={isLoading} />
                            <Stat label="Left" value={department?.leftToday} loading={isLoading} />
                        </div>

                        <div className={card}>
                            <Heading level={2} className="mb-4">
                                Here now{hereNow.length > 0 ? ` (${hereNow.length})` : ''}
                            </Heading>
                            {hereNow.length === 0 ? (
                                <Text>No visitors are with your department right now.</Text>
                            ) : (
                                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                    {hereNow.map((v) => (
                                        <li key={v.id} className="flex items-start justify-between gap-4 py-3">
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium text-zinc-950 dark:text-white">{v.visitorFullName}</p>
                                                <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                                                    {v.purposeOfVisit || 'Purpose not given'}
                                                    {v.destinationStaff
                                                        ? ` · for ${v.destinationStaff.firstName} ${v.destinationStaff.lastName}`
                                                        : ' · for the department'}
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-3">
                        <span className="text-sm text-zinc-500">
                          in at{' '}
                            {new Date(v.entryTime).toLocaleTimeString('en-KE', {
                                hour: 'numeric',
                                minute: '2-digit',
                                hour12: true,
                            })}
                        </span>
                                                <Badge color={v.status === 'in_service' ? 'green' : v.status === 'completed' ? 'zinc' : 'blue'}>
                                                    {v.status === 'in_service'
                                                        ? 'With someone'
                                                        : v.status === 'completed'
                                                            ? 'Done'
                                                            : 'On the way'}
                                                </Badge>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {hereNow.length > 0 && (
                                <p className="mt-3 text-sm text-zinc-500">
                                    Start and finish with a visitor in{' '}
                                    <Link href="/visitors" className="text-indigo-600 hover:underline dark:text-indigo-400">
                                        Visitor management → My visitors
                                    </Link>
                                    .
                                </p>
                            )}
                        </div>

                        <div className={card}>
                            <Heading level={2} className="mb-4">
                                Booked for today
                            </Heading>
                            {isLoading ? (
                                <Text>Loading…</Text>
                            ) : !department || department.visitsToday.length === 0 ? (
                                <Text>No visits to your department today.</Text>
                            ) : (
                                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                    {department.visitsToday.map((v: DepartmentVisit) => (
                                        <li key={v.preVisitRequestId} className="flex items-start justify-between gap-4 py-3">
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium text-zinc-950 dark:text-white">
                                                    {v.visitorName}
                                                    {v.numberOfVisitors > 1 && (
                                                        <span className="font-normal text-zinc-500"> · group of {v.numberOfVisitors}</span>
                                                    )}
                                                </p>
                                                <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                                                    {v.purposeOfVisit}
                                                    {v.hostName ? ` · to see ${v.hostName}` : ''}
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-3">
                        <span className="text-sm tabular-nums text-zinc-700 dark:text-zinc-300">
                          {clock(v.scheduledTimeStart)} – {clock(v.scheduledTimeEnd)}
                        </span>
                                                <Badge color={BADGE_COLOUR[v.status] ?? 'zinc'}>{v.statusLabel}</Badge>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        {shortcuts.length > 0 && (
                            <div className={card}>
                                <Heading level={2} className="mb-4">
                                    Also available to you
                                </Heading>
                                <ul className="space-y-2">
                                    {shortcuts.map((s) => (
                                        <li key={s.href}>
                                            <Link href={s.href} className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                                                {s.label}
                                            </Link>
                                            <span className="ml-2 text-sm text-zinc-500">{s.hint}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                )}

                {/* The server lists this department's requests and any naming this manager as host */}
                {tab === 'requests' && <VisitRequestsReview />}
                {tab === 'approved' && <ApprovedVisits />}
                {tab === 'history' && <VisitRequestHistory />}

                {tab === 'people' && (
                    <div className="space-y-6">
                        <div className={card}>
                            {isLoading ? (
                                <Text>Loading…</Text>
                            ) : !department || department.staff.length === 0 ? (
                                <Text>Nobody is assigned to this department yet.</Text>
                            ) : (
                                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                    {department.staff.map((m) => (
                                        <li key={m.id} className="flex items-center justify-between gap-4 py-3">
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium text-zinc-950 dark:text-white">
                                                    {m.name}
                                                    {m.isManager && <span className="ml-2 text-xs font-normal text-zinc-500">Manager</span>}
                                                </p>
                                                <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                                                    {[m.designation, m.workEmail].filter(Boolean).join(' · ')}
                                                </p>
                                            </div>
                                            <Badge color={m.isOnline ? 'green' : 'zinc'}>{m.isOnline ? 'Online' : 'Offline'}</Badge>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        {/* Who else may approve this department's visits (a secretary or deputy) */}
                        <VisitApprovers isAdmin={false} />
                    </div>
                )}
            </div>
        </ApplicationLayout>
    );
}

function Stat({
                  label,
                  value,
                  loading,
                  onClick,
              }: {
    label: string;
    value?: number;
    loading: boolean;
    onClick?: () => void;
}) {
    const body = (
        <>
            <Text className="text-sm text-zinc-500 dark:text-zinc-400">{label}</Text>
            <div className="mt-2 text-3xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                {loading ? '…' : value ?? 0}
            </div>
        </>
    );
    return onClick ? (
        <button onClick={onClick} className={`${card} text-left hover:ring-indigo-300`}>
            {body}
        </button>
    ) : (
        <div className={card}>{body}</div>
    );
}

