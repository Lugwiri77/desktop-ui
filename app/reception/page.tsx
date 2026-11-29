'use client';

/**
 * Reception: the front desk's workspace and, for customer-care staff and their
 * manager, their home page (/dashboard sends them here). Open to anyone who routes
 * visitors, whatever their department; an administrator gets it too.
 *
 *   Overview        what needs attention now: who's waiting and for how long, who was
 *                   sent but not met, who's expected, requests to decide
 *   Queue           route the people waiting
 *   Expected today  booked visitors due today who haven't arrived
 *   Visit requests  general-reception requests to approve
 *   History         past requests reception can see
 *   Team            (managers) the desk's people, who's online, and who else may
 *                   approve the department's visits
 *
 * Staff and manager see the same desk; the manager also gets the day's numbers on the
 * Overview and the Team tab. Anybody holding "view visitor statistics" sees the numbers.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ApplicationLayout } from '@/app/components/application-layout';
import { Heading } from '@/app/components/heading';
import { Badge } from '@/app/components/badge';
import { isAuthenticated } from '@/lib/api';
import { loadUserInfo, getUserRoleDisplayName, isAdministrator, UserInfo } from '@/lib/roles';
import { createLayoutUserInfo } from '@/lib/layout-utils';
import {
    asGranularPermissions,
    getActiveVisitors,
    getMyVisitorAccess,
    getVisitorStats,
    MyVisitorAccess,
    VisitorLog,
} from '@/lib/visitor-management';
import { listVisitRequestsToReview } from '@/lib/visit-requests-api';
import { listApprovedVisitsAwaitingArrival } from '@/lib/desktop-visit-records-api';
import { getMyDepartment} from "@/lib/department-api";
import CustomerCareRouting from '@/app/visitors/components/CustomerCareRouting';
import ApprovedVisits, { APPROVED_VISITS_KEY } from '@/app/visitors/components/desktop-ApprovedVisits';
import VisitRequestsReview from '@/app/visitors/components/VisitRequestsReview';
import VisitRequestHistory from '@/app/visitors/components/desktop-VisitRequestHistory';
import VisitApprovers from '@/app/visitors/components/VisitApprovers';

type Tab = 'overview' | 'queue' | 'expected' | 'requests' | 'history' | 'team';

/** Matches the queue: routed this long ago with nobody started, they count as not met. */
const NOT_PICKED_UP_MINUTES = 15;
/** Matches the escalation push. */
const ESCALATE_MINUTES = 10;

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
const isWaiting = (v: VisitorLog) => v.status === 'checked_in' || v.status === 'pending_routing';
const isNotMet = (v: VisitorLog) =>
    (v.status === 'routed' || v.status === 'transferred') &&
    minutesSince(v.updatedAt ?? v.entryTime) >= NOT_PICKED_UP_MINUTES;

const card = 'rounded-lg border border-zinc-950/10 bg-white p-6 dark:border-white/10 dark:bg-zinc-900';

export default function ReceptionPage() {
    const router = useRouter();
    const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
    const [tab, setTab] = useState<Tab>('overview');

    useEffect(() => {
        if (!isAuthenticated()) {
            router.push('/login');
            return;
        }
        const info = loadUserInfo();
        if (!info) {
            router.push('/login');
            return;
        }
        setUserInfo(info);
    }, [router]);

    const { data: access, isLoading } = useQuery({
        queryKey: ['myVisitorAccess', userInfo?.userId],
        queryFn: getMyVisitorAccess,
        enabled: !!userInfo,
        staleTime: 60_000,
    });
    const canRoute = !!access?.canRouteVisitors;
    const isManager = !!access?.managesDepartment || !!access?.isAdministrator;

    const { data: visitors = [] } = useQuery({
        queryKey: ['activeVisitors'],
        queryFn: () => getActiveVisitors(),
        enabled: canRoute,
        refetchInterval: 15_000,
    });
    const { data: toReview = [] } = useQuery({
        queryKey: ['visitRequestsToReview'],
        queryFn: listVisitRequestsToReview,
        enabled: canRoute,
        refetchInterval: 30_000,
    });
    const { data: approved = [] } = useQuery({
        queryKey: APPROVED_VISITS_KEY,
        queryFn: listApprovedVisitsAwaitingArrival,
        enabled: canRoute,
        refetchInterval: 30_000,
    });

    // Waiting times move without a refetch
    const [, setTick] = useState(0);
    useEffect(() => {
        const t = setInterval(() => setTick((n) => n + 1), 30_000);
        return () => clearInterval(t);
    }, []);

    if (!userInfo) {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <div className="text-gray-600">Loading...</div>
            </div>
        );
    }

    const waiting = visitors.filter(isWaiting);
    const notMet = visitors.filter(isNotMet);
    const expectedToday = approved.filter((v) => v.isToday);

    const tabClass = (t: Tab) =>
        `${
            tab === t
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'
        } whitespace-nowrap border-b-2 px-1 py-4 text-sm font-medium`;
    const count = (n: number, colour: string) =>
        n > 0 ? (
            <span className={`ml-2 inline-flex rounded-full px-2 py-0.5 text-xs font-bold text-white ${colour}`}>{n}</span>
        ) : null;

    return (
        <ApplicationLayout
            userInfo={createLayoutUserInfo(userInfo)}
            onLogout={() => {
                localStorage.clear();
                router.push('/login');
            }}
            roleDisplayName={getUserRoleDisplayName(userInfo.userRole)}
            isAdmin={isAdministrator(userInfo.userRole)}
        >
            <div className="mx-auto max-w-7xl space-y-6">
                <div>
                    <Heading>Reception</Heading>
                    {canRoute && (
                        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                            {isManager ? 'Front desk · manager view' : 'Front desk'}
                        </p>
                    )}
                </div>

                {isLoading ? (
                    <p className="text-sm text-zinc-500">Loading…</p>
                ) : !canRoute ? (
                    <p className="max-w-prose text-sm text-zinc-500">
                        Reception is for staff who route visitors. An administrator can give you the &ldquo;Can route
                        visitors&rdquo; permission.
                    </p>
                ) : (
                    <>
                        <div className="border-b border-zinc-950/10 dark:border-white/10">
                            <nav className="-mb-px flex space-x-8 overflow-x-auto">
                                <button onClick={() => setTab('overview')} className={tabClass('overview')}>
                                    Overview
                                </button>
                                <button onClick={() => setTab('queue')} className={tabClass('queue')}>
                                    Queue{count(waiting.length + notMet.length, 'bg-amber-500')}
                                </button>
                                <button onClick={() => setTab('expected')} className={tabClass('expected')}>
                                    Expected today{count(expectedToday.length, 'bg-green-600')}
                                </button>
                                <button onClick={() => setTab('requests')} className={tabClass('requests')}>
                                    Visit requests{count(toReview.length, 'bg-indigo-600')}
                                </button>
                                <button onClick={() => setTab('history')} className={tabClass('history')}>
                                    History
                                </button>
                                {access?.managesDepartment && (
                                    <button onClick={() => setTab('team')} className={tabClass('team')}>
                                        Team
                                    </button>
                                )}
                            </nav>
                        </div>

                        {tab === 'overview' && (
                            <Overview
                                access={access!}
                                isManager={isManager}
                                waiting={waiting}
                                notMet={notMet}
                                expectedToday={expectedToday.length}
                                lateToday={expectedToday.filter((v) => v.runningLate).length}
                                requests={toReview.length}
                                visitors={visitors}
                                go={setTab}
                            />
                        )}
                        {tab === 'queue' && <CustomerCareRouting permissions={asGranularPermissions(access!)} />}
                        {tab === 'expected' && <ApprovedVisits todayOnly />}
                        {tab === 'requests' && <VisitRequestsReview />}
                        {tab === 'history' && <VisitRequestHistory />}
                        {tab === 'team' && access?.managesDepartment && <Team />}
                    </>
                )}
            </div>
        </ApplicationLayout>
    );
}

function Overview({
                      access,
                      isManager,
                      waiting,
                      notMet,
                      expectedToday,
                      lateToday,
                      requests,
                      visitors,
                      go,
                  }: {
    access: MyVisitorAccess;
    isManager: boolean;
    waiting: VisitorLog[];
    notMet: VisitorLog[];
    expectedToday: number;
    lateToday: number;
    requests: number;
    visitors: VisitorLog[];
    go: (t: Tab) => void;
}) {
    const showNumbers = isManager || access.canViewVisitorAnalytics;
    const { data: stats } = useQuery({
        queryKey: ['visitorStats'],
        queryFn: getVisitorStats,
        enabled: showNumbers && access.canViewVisitorAnalytics,
        refetchInterval: 30_000,
    });

    const waits = waiting.map((v) => minutesSince(v.entryTime));
    const longest = waits.length ? Math.max(...waits) : 0;
    const average = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : 0;
    const overdue = waits.filter((m) => m >= ESCALATE_MINUTES).length;

    const attention: { label: string; value: number | string; hint: string; tone: string; tab: Tab }[] = [
        {
            label: 'Waiting now',
            value: waiting.length,
            hint: overdue > 0 ? `${overdue} over ${ESCALATE_MINUTES} min` : 'Nobody kept waiting',
            tone: overdue > 0 ? 'text-red-600 dark:text-red-400' : '',
            tab: 'queue',
        },
        {
            label: 'Longest wait',
            value: `${longest} min`,
            hint: waits.length ? `Average ${average} min` : '—',
            tone: longest >= ESCALATE_MINUTES ? 'text-amber-600 dark:text-amber-400' : '',
            tab: 'queue',
        },
        {
            label: 'Sent, not met',
            value: notMet.length,
            hint: `Routed over ${NOT_PICKED_UP_MINUTES} min ago`,
            tone: notMet.length > 0 ? 'text-amber-600 dark:text-amber-400' : '',
            tab: 'queue',
        },
        {
            label: 'Expected today',
            value: expectedToday,
            hint: lateToday > 0 ? `${lateToday} running late` : 'Booked, not yet arrived',
            tone: lateToday > 0 ? 'text-amber-600 dark:text-amber-400' : '',
            tab: 'expected',
        },
        {
            label: 'Requests to decide',
            value: requests,
            hint: 'General-reception visit requests',
            tone: '',
            tab: 'requests',
        },
    ];

    const byDepartment = visitors.reduce<Record<string, number>>((acc, v) => {
        if (v.destinationDepartment) acc[v.destinationDepartment.name] = (acc[v.destinationDepartment.name] ?? 0) + 1;
        return acc;
    }, {});

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {attention.map((a) => (
                    <button key={a.label} onClick={() => go(a.tab)} className={`${card} text-left hover:ring-1 hover:ring-indigo-300`}>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">{a.label}</p>
                        <p className={`mt-2 text-3xl font-semibold tabular-nums text-zinc-950 dark:text-white ${a.tone}`}>{a.value}</p>
                        <p className="mt-1 text-xs text-zinc-500">{a.hint}</p>
                    </button>
                ))}
            </div>

            {waiting.length > 0 && (
                <div className={card}>
                    <h3 className="text-base font-semibold text-zinc-950 dark:text-white">Next up</h3>
                    <ul className="mt-3 divide-y divide-zinc-950/5 dark:divide-white/5">
                        {[...waiting]
                            .sort((a, b) => a.entryTime.localeCompare(b.entryTime))
                            .slice(0, 5)
                            .map((v) => {
                                const m = minutesSince(v.entryTime);
                                return (
                                    <li key={v.id} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-zinc-800 dark:text-zinc-200">
                      {v.visitorFullName}
                        <span className="text-zinc-500"> · {v.purposeOfVisit || 'purpose not given'}</span>
                    </span>
                                        <Badge color={m >= 20 ? 'red' : m >= ESCALATE_MINUTES ? 'amber' : 'green'}>{m} min</Badge>
                                    </li>
                                );
                            })}
                    </ul>
                    <button onClick={() => go('queue')} className="mt-3 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                        Open the queue
                    </button>
                </div>
            )}

            {showNumbers && (
                <div className="grid gap-6 lg:grid-cols-2">
                    {stats && (
                        <div className={card}>
                            <h3 className="text-base font-semibold text-zinc-950 dark:text-white">Today so far</h3>
                            <dl className="mt-3 grid grid-cols-2 gap-4 text-sm">
                                {(
                                    [
                                        ['Inside now', stats.checkedIn + stats.pendingRouting + stats.routed + stats.inService],
                                        ['With someone', stats.inService],
                                        ['Served today', stats.completedToday],
                                        ['Left today', stats.checkedOutToday],
                                    ] as [string, number][]
                                ).map(([label, n]) => (
                                    <div key={label}>
                                        <dt className="text-zinc-500">{label}</dt>
                                        <dd className="text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">{n}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                    )}
                    <div className={card}>
                        <h3 className="text-base font-semibold text-zinc-950 dark:text-white">Inside now, by department</h3>
                        {Object.keys(byDepartment).length === 0 ? (
                            <p className="mt-2 text-sm text-zinc-500">Nobody has been sent to a department yet.</p>
                        ) : (
                            <ul className="mt-3 divide-y divide-zinc-950/5 dark:divide-white/5">
                                {Object.entries(byDepartment)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([name, n]) => (
                                        <li key={name} className="flex justify-between py-2 text-sm">
                                            <span className="text-zinc-700 dark:text-zinc-300">{name}</span>
                                            <span className="font-medium tabular-nums text-zinc-950 dark:text-white">{n}</span>
                                        </li>
                                    ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

/** The manager's view of the desk: who's on it, and who may approve its visits. */
function Team() {
    const { data: department, isLoading } = useQuery({
        queryKey: ['myDepartment'],
        queryFn: getMyDepartment,
        refetchInterval: 30_000,
    });
    const online = department?.staff.filter((s) => s.isOnline).length ?? 0;

    return (
        <div className="space-y-6">
            <div className={card}>
                <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                    {department?.name ?? 'Your team'}
                    {department && (
                        <span className="ml-2 text-sm font-normal text-zinc-500">
              {online} of {department.staff.length} online
            </span>
                    )}
                </h3>
                {isLoading ? (
                    <p className="mt-3 text-sm text-zinc-500">Loading…</p>
                ) : !department || department.staff.length === 0 ? (
                    <p className="mt-3 text-sm text-zinc-500">Nobody is assigned to this department yet.</p>
                ) : (
                    <ul className="mt-3 divide-y divide-zinc-950/5 dark:divide-white/5">
                        {department.staff.map((m) => (
                            <li key={m.id} className="flex items-center justify-between gap-4 py-3">
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-zinc-950 dark:text-white">
                                        {m.name}
                                        {m.isManager && <span className="ml-2 text-xs font-normal text-zinc-500">Manager</span>}
                                    </p>
                                    <p className="truncate text-xs text-zinc-500">{m.designation || '—'}</p>
                                </div>
                                <Badge color={m.isOnline ? 'green' : 'zinc'}>{m.isOnline ? 'Online' : 'Offline'}</Badge>
                            </li>
                        ))}
                    </ul>
                )}
                <p className="mt-3 text-xs text-zinc-500">
                    When a visitor waits over {ESCALATE_MINUTES} minutes, whoever is online here is notified; if nobody is, the
                    whole desk and you are.
                </p>
            </div>
            <VisitApprovers isAdmin={false} />
        </div>
    );
}

