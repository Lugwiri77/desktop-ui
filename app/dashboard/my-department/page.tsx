'use client'

/**
 * A department manager's dashboard, for any department (IT, Administration, People, …).
 * One page, not one per department; what it shows comes from the server:
 *
 *   - myDepartment: the department this manager runs (from their role, not the URL),
 *     today's visits to it and its people.
 *   - Visit requests / Approved / History: the Visitor Management lists, which the server
 *     narrows to this department and the visits this manager hosts.
 *   - Shortcuts: only for permissions this person actually holds.
 *
 * Security managers have their own screens under /dashboard/department/security.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ArrowRightIcon } from '@heroicons/react/16/solid'
import { CalendarDaysIcon, UserGroupIcon, UsersIcon } from '@heroicons/react/24/outline'
import { logout, isAuthenticated } from '@/lib/api'
import { loadUserInfo, isAdministrator, getUserRoleDisplayName, isAllowedUser, UserInfo } from '@/lib/roles'
import { createLayoutUserInfo } from '@/lib/layout-utils'
import { getMyVisitorAccess, getMyAssignedVisitors } from '@/lib/visitor-management'
import { getMyDepartment, DepartmentVisit } from '@/lib/department-api'
import { listVisitRequestsToReview } from '@/lib/visit-requests-api'
import { listApprovedVisitsAwaitingArrival, clock } from '@/lib/desktop-visit-records-api'
import { gateErrorMessage } from '@/lib/gate-errors'
import { ApplicationLayout } from '@/app/components/application-layout'
import { Badge } from '@/app/components/badge'
import { EmptyState, FullPageSpinner, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '@/app/components/kastaem-kit'
import VisitRequestsReview from '@/app/visitors/components/VisitRequestsReview'
import ApprovedVisits, { APPROVED_VISITS_KEY } from '@/app/visitors/components/desktop-ApprovedVisits'
import VisitRequestHistory from '@/app/visitors/components/desktop-VisitRequestHistory'
import VisitApprovers from '@/app/visitors/components/VisitApprovers'

type Tab = 'overview' | 'requests' | 'approved' | 'history' | 'people'

const BADGE_COLOUR: Record<string, 'amber' | 'blue' | 'green' | 'zinc' | 'rose'> = {
    pending_approval: 'amber',
    approved: 'blue',
    confirmed: 'blue',
    checked_in: 'green',
    checked_out: 'zinc',
    completed: 'zinc',
    no_show: 'rose',
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', hour12: true })

export default function MyDepartmentPage() {
    const router = useRouter()
    const [userInfo, setUserInfo] = useState<UserInfo | null>(null)
    const [tab, setTab] = useState<Tab>('overview')

    useEffect(() => {
        if (!isAuthenticated()) return router.replace('/login')
        const info = loadUserInfo()
        if (!info || !isAllowedUser(info.userRole)) return router.replace('/login')
        if (info.staffRole !== 'DepartmentManager') return router.replace('/dashboard')
        setUserInfo(info)
    }, [router])

    const enabled = !!userInfo
    const { data: department, isLoading, error } = useQuery({ queryKey: ['myDepartment'], queryFn: getMyDepartment, enabled, refetchInterval: 30_000 })
    // Counts for the tab badges; the tabs share these query keys
    const { data: toReview = [] } = useQuery({ queryKey: ['visitRequestsToReview'], queryFn: listVisitRequestsToReview, enabled, refetchInterval: 30_000 })
    const { data: approved = [] } = useQuery({ queryKey: APPROVED_VISITS_KEY, queryFn: listApprovedVisitsAwaitingArrival, enabled, refetchInterval: 30_000 })
    // This person's own permissions, for the shortcuts
    const { data: access } = useQuery({ queryKey: ['myVisitorAccess', userInfo?.userId], queryFn: getMyVisitorAccess, enabled, staleTime: 60_000 })
    // Visitors in the building for this department (sent to it, or to someone in it)
    const { data: hereNow = [] } = useQuery({ queryKey: ['myAssignedVisitors'], queryFn: getMyAssignedVisitors, enabled, refetchInterval: 30_000 })

    const handleLogout = async () => {
        try {
            await logout()
        } catch {
            localStorage.clear()
        }
        router.push('/login')
    }

    if (!userInfo) return <FullPageSpinner />

    const shortcuts = [
        access?.canRouteVisitors && { href: '/reception', label: 'Reception', hint: 'The arrivals queue: route visitors waiting at reception' },
        (access?.canScanVisitorEntry || access?.canRouteVisitors || access?.canViewAssignedVisitors) && {
            href: '/visitors',
            label: 'Visitor management',
            hint: 'Gate, routing and service screens your permissions allow',
        },
    ].filter(Boolean) as { href: string; label: string; hint: string }[]

    return (
        <ApplicationLayout
            userInfo={createLayoutUserInfo(userInfo)}
            onLogout={handleLogout}
            roleDisplayName={getUserRoleDisplayName(userInfo.userRole)}
            isAdmin={isAdministrator(userInfo.userRole)}
        >
            <div className="space-y-6">
                <PageHeader
                    eyebrow="My department"
                    title={department?.name ?? userInfo.department ?? 'My department'}
                    description={department?.description || 'You manage this department.'}
                />

                {error && <Notice tone="error">{gateErrorMessage(error, 'Couldn’t load your department.')}</Notice>}

                <Tabs<Tab>
                    value={tab}
                    onChange={setTab}
                    tabs={[
                        { id: 'overview', label: 'Overview' },
                        { id: 'requests', label: 'Visit requests', count: toReview.length },
                        { id: 'approved', label: 'Approved, awaiting arrival', count: approved.length },
                        { id: 'history', label: 'History' },
                        { id: 'people', label: 'People', count: department?.staff.length },
                    ]}
                />

                {tab === 'overview' && (
                    <div className="space-y-6">
                        <StatGrid
                            loading={isLoading}
                            items={[
                                { label: 'Expected today', value: department?.expectedToday ?? 0, tone: 'primary' },
                                { label: 'Awaiting approval', value: department?.awaitingApprovalToday ?? 0, tone: 'warning', onClick: () => setTab('requests') },
                                { label: 'Arrived', value: department?.arrivedToday ?? 0, tone: 'success' },
                                { label: 'Left', value: department?.leftToday ?? 0 },
                            ]}
                        />

                        <Panel title={`Here now${hereNow.length ? ` (${hereNow.length})` : ''}`}>
                            {hereNow.length === 0 ? (
                                <EmptyState icon={UserGroupIcon} title="Nobody is with your department right now" />
                            ) : (
                                <>
                                    <ul className="divide-y divide-line-soft">
                                        {hereNow.map((v) => (
                                            <li key={v.id} className="flex items-start justify-between gap-4 py-3 first:pt-0">
                                                <div className="min-w-0">
                                                    <p className="text-sm font-medium text-ink">{v.visitorFullName}</p>
                                                    <p className="truncate text-sm text-ink-muted">
                                                        {v.purposeOfVisit || 'Purpose not given'}
                                                        {v.destinationStaff ? ` · for ${v.destinationStaff.firstName} ${v.destinationStaff.lastName}` : ' · for the department'}
                                                    </p>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-3">
                                                    <span className="text-sm text-ink-faint">in at {time(v.entryTime)}</span>
                                                    <Badge color={v.status === 'in_service' ? 'green' : v.status === 'completed' ? 'zinc' : 'blue'}>
                                                        {v.status === 'in_service' ? 'With someone' : v.status === 'completed' ? 'Done' : 'On the way'}
                                                    </Badge>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                    <p className="mt-4 text-sm text-ink-muted">
                                        Start and finish with a visitor in{' '}
                                        <Link href="/visitors" className="font-medium text-primary hover:underline">
                                            Visitor management → My visitors
                                        </Link>
                                        .
                                    </p>
                                </>
                            )}
                        </Panel>

                        <Panel title="Booked for today">
                            {isLoading ? (
                                <LoadingRows />
                            ) : !department || department.visitsToday.length === 0 ? (
                                <EmptyState icon={CalendarDaysIcon} title="No visits to your department today" />
                            ) : (
                                <ul className="divide-y divide-line-soft">
                                    {department.visitsToday.map((v: DepartmentVisit) => (
                                        <li key={v.preVisitRequestId} className="flex items-start justify-between gap-4 py-3 first:pt-0">
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium text-ink">
                                                    {v.visitorName}
                                                    {v.numberOfVisitors > 1 && <span className="font-normal text-ink-faint"> · group of {v.numberOfVisitors}</span>}
                                                </p>
                                                <p className="truncate text-sm text-ink-muted">
                                                    {v.purposeOfVisit}
                                                    {v.hostName ? ` · to see ${v.hostName}` : ''}
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-3">
                        <span className="text-sm tabular-nums text-ink">
                          {clock(v.scheduledTimeStart)} – {clock(v.scheduledTimeEnd)}
                        </span>
                                                <Badge color={BADGE_COLOUR[v.status] ?? 'zinc'}>{v.statusLabel}</Badge>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Panel>

                        {shortcuts.length > 0 && (
                            <Panel title="Also available to you">
                                <ul className="space-y-3">
                                    {shortcuts.map((s) => (
                                        <li key={s.href}>
                                            <Link href={s.href} className="group inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
                                                {s.label}
                                                <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
                                            </Link>
                                            <p className="text-sm text-ink-muted">{s.hint}</p>
                                        </li>
                                    ))}
                                </ul>
                            </Panel>
                        )}
                    </div>
                )}

                {/* The server lists this department's requests and any naming this manager as host */}
                {tab === 'requests' && <VisitRequestsReview />}
                {tab === 'approved' && <ApprovedVisits />}
                {tab === 'history' && <VisitRequestHistory />}

                {tab === 'people' && (
                    <div className="space-y-6">
                        <Panel>
                            {isLoading ? (
                                <LoadingRows />
                            ) : !department || department.staff.length === 0 ? (
                                <EmptyState icon={UsersIcon} title="Nobody is assigned to this department yet" />
                            ) : (
                                <ul className="divide-y divide-line-soft">
                                    {department.staff.map((m) => (
                                        <li key={m.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium text-ink">
                                                    {m.name}
                                                    {m.isManager && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-text">Manager</span>}
                                                </p>
                                                <p className="truncate text-sm text-ink-muted">{[m.designation, m.workEmail].filter(Boolean).join(' · ')}</p>
                                            </div>
                                            <span className="flex items-center gap-1.5 text-xs text-ink-faint">
                        <span className={m.isOnline ? 'size-2 rounded-full bg-success' : 'size-2 rounded-full bg-zinc-300'} />
                                                {m.isOnline ? 'Online' : 'Offline'}
                      </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Panel>
                        {/* Who else may approve this department's visits (a secretary or deputy) */}
                        <VisitApprovers isAdmin={false} />
                    </div>
                )}
            </div>
        </ApplicationLayout>
    )
}

