'use client'

/**
 * Reception: the front desk's workspace and, for customer-care staff and their manager,
 * their home (/dashboard sends them here). Open to anyone who routes visitors; an
 * administrator gets it too.
 *
 *   Overview        what needs attention now
 *   Queue           route the people waiting
 *   Expected today  booked visitors due today who haven't arrived
 *   Visit requests  general-reception requests to decide
 *   History         past requests reception can see
 *   Team            (managers) the desk's people and who else may approve its visits
 *
 * Anyone holding "view visitor statistics" also sees the day's numbers.
 */

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRightIcon } from '@heroicons/react/16/solid'
import { InboxArrowDownIcon, UsersIcon } from '@heroicons/react/24/outline'
import { asGranularPermissions, getActiveVisitors, getMyVisitorAccess, getVisitorStats, MyVisitorAccess, VisitorLog } from '@/lib/visitor-management'
import { listVisitRequestsToReview } from '@/lib/visit-requests-api'
import { listApprovedVisitsAwaitingArrival } from '@/lib/desktop-visit-records-api'
import { getMyDepartment } from '@/lib/department-api'
import { UserInfo } from '@/lib/roles'
import { Badge } from '@/app/components/badge'
import { DesktopPage } from '@/app/components/desktop-page'
import { EmptyState, LoadingRows, PageHeader, Panel, StatGrid, Tabs } from '@/app/components/kastaem-kit'
import CustomerCareRouting from '@/app/visitors/components/CustomerCareRouting'
import ApprovedVisits, { APPROVED_VISITS_KEY } from '@/app/visitors/components/desktop-ApprovedVisits'
import VisitRequestsReview from '@/app/visitors/components/VisitRequestsReview'
import VisitRequestHistory from '@/app/visitors/components/desktop-VisitRequestHistory'
import VisitApprovers from '@/app/visitors/components/VisitApprovers'

type Tab = 'overview' | 'queue' | 'expected' | 'requests' | 'history' | 'team'

/** Matches the queue: routed this long ago with nobody started, they count as not met. */
const NOT_PICKED_UP_MINUTES = 15
/** Matches the escalation push. */
const ESCALATE_MINUTES = 10

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
const isWaiting = (v: VisitorLog) => v.status === 'checked_in' || v.status === 'pending_routing'
const isNotMet = (v: VisitorLog) =>
    (v.status === 'routed' || v.status === 'transferred') && minutesSince(v.updatedAt ?? v.entryTime) >= NOT_PICKED_UP_MINUTES

export default function ReceptionPage() {
    return <DesktopPage>{(user) => <Reception user={user} />}</DesktopPage>
}

function Reception({ user }: { user: UserInfo }) {
    const [tab, setTab] = useState<Tab>('overview')

    const { data: access, isLoading } = useQuery({
        queryKey: ['myVisitorAccess', user.userId],
        queryFn: getMyVisitorAccess,
        staleTime: 60_000,
    })
    const canRoute = !!access?.canRouteVisitors
    const isManager = !!access?.managesDepartment || !!access?.isAdministrator

    const { data: visitors = [] } = useQuery({ queryKey: ['activeVisitors'], queryFn: () => getActiveVisitors(), enabled: canRoute, refetchInterval: 15_000 })
    const { data: toReview = [] } = useQuery({ queryKey: ['visitRequestsToReview'], queryFn: listVisitRequestsToReview, enabled: canRoute, refetchInterval: 30_000 })
    const { data: approved = [] } = useQuery({ queryKey: APPROVED_VISITS_KEY, queryFn: listApprovedVisitsAwaitingArrival, enabled: canRoute, refetchInterval: 30_000 })

    // Waiting times move without a refetch
    const [, setTick] = useState(0)
    useEffect(() => {
        const t = setInterval(() => setTick((n) => n + 1), 30_000)
        return () => clearInterval(t)
    }, [])

    const waiting = visitors.filter(isWaiting)
    const notMet = visitors.filter(isNotMet)
    const expectedToday = approved.filter((v) => v.isToday)

    return (
        <div className="space-y-6">
            <PageHeader title="Reception" description={canRoute ? (isManager ? 'Front desk · manager view' : 'Front desk') : undefined} />

            {isLoading ? (
                <LoadingRows />
            ) : !canRoute ? (
                <Panel>
                    <EmptyState
                        icon={InboxArrowDownIcon}
                        title="Reception is for staff who route visitors"
                        text="An administrator can give you the “Can route visitors” permission in Staff."
                    />
                </Panel>
            ) : (
                <>
                    <Tabs<Tab>
                        value={tab}
                        onChange={setTab}
                        tabs={[
                            { id: 'overview', label: 'Overview' },
                            { id: 'queue', label: 'Queue', count: waiting.length + notMet.length },
                            { id: 'expected', label: 'Expected today', count: expectedToday.length },
                            { id: 'requests', label: 'Visit requests', count: toReview.length },
                            { id: 'history', label: 'History' },
                            ...(access?.managesDepartment ? [{ id: 'team' as const, label: 'Team' }] : []),
                        ]}
                    />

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
    )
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
    access: MyVisitorAccess
    isManager: boolean
    waiting: VisitorLog[]
    notMet: VisitorLog[]
    expectedToday: number
    lateToday: number
    requests: number
    visitors: VisitorLog[]
    go: (t: Tab) => void
}) {
    const showNumbers = isManager || access.canViewVisitorAnalytics
    const { data: stats } = useQuery({
        queryKey: ['visitorStats'],
        queryFn: getVisitorStats,
        enabled: showNumbers && access.canViewVisitorAnalytics,
        refetchInterval: 30_000,
    })

    const waits = waiting.map((v) => minutesSince(v.entryTime))
    const longest = waits.length ? Math.max(...waits) : 0
    const average = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : 0
    const overdue = waits.filter((m) => m >= ESCALATE_MINUTES).length

    const byDepartment = visitors.reduce<Record<string, number>>((acc, v) => {
        if (v.destinationDepartment) acc[v.destinationDepartment.name] = (acc[v.destinationDepartment.name] ?? 0) + 1
        return acc
    }, {})

    return (
        <div className="space-y-6">
            <StatGrid
                items={[
                    {
                        label: 'Waiting now',
                        value: waiting.length,
                        hint: overdue > 0 ? `${overdue} over ${ESCALATE_MINUTES} min` : 'Nobody kept waiting',
                        tone: overdue > 0 ? 'danger' : 'primary',
                        onClick: () => go('queue'),
                    },
                    {
                        label: 'Longest wait',
                        value: `${longest} min`,
                        hint: waits.length ? `Average ${average} min` : '—',
                        tone: longest >= ESCALATE_MINUTES ? 'warning' : 'default',
                        onClick: () => go('queue'),
                    },
                    {
                        label: 'Sent, not met',
                        value: notMet.length,
                        hint: `Routed over ${NOT_PICKED_UP_MINUTES} min ago`,
                        tone: notMet.length > 0 ? 'warning' : 'default',
                        onClick: () => go('queue'),
                    },
                    {
                        label: 'Expected today',
                        value: expectedToday,
                        hint: lateToday > 0 ? `${lateToday} running late` : 'Booked, not yet arrived',
                        tone: lateToday > 0 ? 'warning' : 'success',
                        onClick: () => go('expected'),
                    },
                    { label: 'Requests to decide', value: requests, hint: 'General-reception visit requests', onClick: () => go('requests') },
                ]}
            />

            {waiting.length > 0 && (
                <Panel
                    title="Next up"
                    actions={
                        <button type="button" onClick={() => go('queue')} className="group inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                            Open the queue
                            <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
                        </button>
                    }
                >
                    <ul className="divide-y divide-line-soft">
                        {[...waiting]
                            .sort((a, b) => a.entryTime.localeCompare(b.entryTime))
                            .slice(0, 5)
                            .map((v) => {
                                const m = minutesSince(v.entryTime)
                                return (
                                    <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate text-ink">
                      {v.visitorFullName}
                        <span className="text-ink-faint"> · {v.purposeOfVisit || 'purpose not given'}</span>
                    </span>
                                        <Badge color={m >= 20 ? 'rose' : m >= ESCALATE_MINUTES ? 'amber' : 'green'}>{m} min</Badge>
                                    </li>
                                )
                            })}
                    </ul>
                </Panel>
            )}

            {showNumbers && (
                <div className="grid gap-6 lg:grid-cols-2">
                    {stats && (
                        <Panel title="Today so far">
                            <dl className="grid grid-cols-2 gap-4">
                                {(
                                    [
                                        ['Inside now', stats.checkedIn + stats.pendingRouting + stats.routed + stats.inService],
                                        ['With someone', stats.inService],
                                        ['Served today', stats.completedToday],
                                        ['Left today', stats.checkedOutToday],
                                    ] as [string, number][]
                                ).map(([label, n]) => (
                                    <div key={label}>
                                        <dt className="text-sm text-ink-muted">{label}</dt>
                                        <dd className="font-display text-2xl font-semibold tabular-nums text-ink">{n}</dd>
                                    </div>
                                ))}
                            </dl>
                        </Panel>
                    )}
                    <Panel title="Inside now, by department">
                        {Object.keys(byDepartment).length === 0 ? (
                            <p className="text-sm text-ink-faint">Nobody has been sent to a department yet.</p>
                        ) : (
                            <ul className="divide-y divide-line-soft">
                                {Object.entries(byDepartment)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([name, n]) => (
                                        <li key={name} className="flex justify-between py-2 text-sm first:pt-0 last:pb-0">
                                            <span className="text-ink">{name}</span>
                                            <span className="font-medium tabular-nums text-ink">{n}</span>
                                        </li>
                                    ))}
                            </ul>
                        )}
                    </Panel>
                </div>
            )}
        </div>
    )
}

/** The manager's view of the desk: who's on it, and who may approve its visits. */
function Team() {
    const { data: department, isLoading } = useQuery({ queryKey: ['myDepartment'], queryFn: getMyDepartment, refetchInterval: 30_000 })
    const online = department?.staff.filter((s) => s.isOnline).length ?? 0

    return (
        <div className="space-y-6">
            <Panel
                title={
                    <>
                        {department?.name ?? 'Your team'}
                        {department && (
                            <span className="ml-2 text-sm font-normal text-ink-faint">
                {online} of {department.staff.length} online
              </span>
                        )}
                    </>
                }
            >
                {isLoading ? (
                    <LoadingRows />
                ) : !department || department.staff.length === 0 ? (
                    <EmptyState icon={UsersIcon} title="Nobody is assigned to this department yet" />
                ) : (
                    <ul className="divide-y divide-line-soft">
                        {department.staff.map((m) => (
                            <li key={m.id} className="flex items-center justify-between gap-4 py-3 first:pt-0">
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-ink">
                                        {m.name}
                                        {m.isManager && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-text">Manager</span>}
                                    </p>
                                    <p className="truncate text-xs text-ink-faint">{m.designation || '—'}</p>
                                </div>
                                <span className="flex items-center gap-1.5 text-xs text-ink-faint">
                  <span className={m.isOnline ? 'size-2 rounded-full bg-success' : 'size-2 rounded-full bg-zinc-300'} />
                                    {m.isOnline ? 'Online' : 'Offline'}
                </span>
                            </li>
                        ))}
                    </ul>
                )}
                <p className="mt-4 text-xs text-ink-faint">
                    When a visitor waits over {ESCALATE_MINUTES} minutes, whoever is online here is notified; if nobody is, the whole desk and you are.
                </p>
            </Panel>
            <VisitApprovers isAdmin={false} />
        </div>
    )
}


