'use client'

/**
 * The Security department at a glance, for its manager: who is inside, which gates have a
 * guard, and what needs dealing with.
 *
 * Fixed here: the figures came from a server stub that always answered zero (now real), the
 * visitor panel asked for fields that don't exist, and sign-out left the session open.
 */

import { useQuery } from '@tanstack/react-query'
import { ExclamationTriangleIcon, MapPinIcon, UserGroupIcon, UserPlusIcon, UsersIcon } from '@heroicons/react/24/outline'
import { getIncidents, getOrganizationGates, getSecurityOverview, getShifts, getVisitorStatistics, gateLabel } from '@/lib/security-department-api'
import { localDate, message } from '../../../payments/payments-ui'
import { Button } from '../../../components/button'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, LinkCard, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../../../components/kastaem-kit'
import { ago, isOnNow, isSecurityManager, SeverityBadge, useStaffNames } from './security-ui'

export default function SecurityDepartmentPage() {
    return <DesktopPage allow={isSecurityManager}>{() => <Overview />}</DesktopPage>
}

function Overview() {
    const today = localDate()
    const overview = useQuery({ queryKey: ['security-overview'], queryFn: getSecurityOverview, refetchInterval: 60_000 })
    const visitors = useQuery({ queryKey: ['security-visitor-stats'], queryFn: getVisitorStatistics, refetchInterval: 60_000 })
    const open = useQuery({ queryKey: ['security-incidents', 'open'], queryFn: () => getIncidents({ resolved: false }) })
    const gates = useQuery({ queryKey: ['organization-gates'], queryFn: getOrganizationGates })
    const shifts = useQuery({ queryKey: ['security-shifts', today], queryFn: () => getShifts({ startDate: today, endDate: today }) })
    const { names } = useStaffNames()

    const o = overview.data
    const v = visitors.data
    const onNow = (shifts.data ?? []).filter((s) => isOnNow(s))
    const activeGates = (gates.data ?? []).filter((g) => g.isActive)
    const urgent = (open.data ?? []).sort((a, b) => ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].indexOf(a.severity) - ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].indexOf(b.severity))

    return (
        <div className="space-y-6">
            <PageHeader eyebrow="Security department" title="Overview" description="Who is inside, which gates are covered, and what needs dealing with." />

            {overview.error && <Notice tone="error">{message(overview.error, 'Couldn’t load the department’s figures.')}</Notice>}

            <StatGrid
                loading={overview.isLoading}
                items={[
                    { label: 'Visitors inside', value: o?.activeVisitorsCount ?? '—' },
                    {
                        label: 'Gates covered now',
                        value: o ? `${Math.round(o.coveragePercentage)}%` : '—',
                        hint: o ? `${o.gatesCount} gate${o.gatesCount === 1 ? '' : 's'}` : undefined,
                        tone: o && o.gatesCount > 0 && o.coveragePercentage < 100 ? 'warning' : undefined,
                    },
                    { label: 'Incidents today', value: o?.incidentsTodayCount ?? '—', tone: o?.incidentsTodayCount ? 'danger' : undefined },
                    { label: 'Guards', value: o?.externalStaffCount ?? '—', hint: o ? `${o.internalStaffCount} in the department` : undefined },
                ]}
            />

            <div className="grid gap-6 lg:grid-cols-2">
                <Panel
                    title="Open incidents"
                    actions={
                        <Button plain href="/dashboard/department/security/incidents">
                            All incidents
                        </Button>
                    }
                >
                    {open.isLoading ? (
                        <LoadingRows rows={2} />
                    ) : open.error ? (
                        <p className="text-sm text-ink-faint">{message(open.error, 'Couldn’t load incidents.')}</p>
                    ) : !urgent.length ? (
                        <EmptyState icon={ExclamationTriangleIcon} title="Nothing open" text="Incidents reported at the gates appear here until resolved." />
                    ) : (
                        <ul className="divide-y divide-line-soft">
                            {urgent.slice(0, 5).map((i) => (
                                <li key={i.id} className="flex items-start justify-between gap-4 py-3">
                                    <div className="min-w-0">
                                        <p className="truncate font-medium text-ink">{i.incidentType}</p>
                                        <p className="truncate text-sm text-ink-muted">{i.description}</p>
                                        <p className="text-xs text-ink-faint">
                                            {gateLabel(i.location) || 'Unknown place'} · {ago(i.incidentTime)}
                                        </p>
                                    </div>
                                    <SeverityBadge severity={i.severity} />
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>

                <Panel
                    title="On duty now"
                    actions={
                        <Button plain href="/dashboard/department/security/gates">
                            Gates and shifts
                        </Button>
                    }
                >
                    {shifts.isLoading || gates.isLoading ? (
                        <LoadingRows rows={2} />
                    ) : !activeGates.length ? (
                        <EmptyState icon={MapPinIcon} title="No gates yet" text="Add your gates under Locations and gates, then put guards on them." />
                    ) : !onNow.length ? (
                        <Notice tone="attention">No guard is on duty at any gate right now.</Notice>
                    ) : (
                        <ul className="divide-y divide-line-soft">
                            {onNow.map((s) => (
                                <li key={s.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                                    <span className="font-medium text-ink">{names.get(s.staffId) ?? 'Guard'}</span>
                                    <span className="text-ink-muted">
                                        {gateLabel(s.gateLocation)} · until {new Date(s.shiftEnd).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>
            </div>

            {v && (
                <Panel title="Visitors">
                    <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                        <Figure label="Checked in today" value={v.checkedInToday} />
                        <Figure label="Left today" value={v.checkedOutToday} />
                        <Figure label="Waiting to be routed" value={v.pendingRouting} />
                        <Figure label="Average visit" value={v.averageDurationMinutes ? `${v.averageDurationMinutes} min` : '—'} />
                        <Figure label="This week" value={v.totalThisWeek} hint={v.comparisonWithLastWeek ? `${v.comparisonWithLastWeek > 0 ? '+' : ''}${v.comparisonWithLastWeek}% on last week` : undefined} />
                        {v.peakHour && <Figure label="Busiest hour" value={v.peakHour} />}
                    </dl>
                </Panel>
            )}

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <LinkCard href="/dashboard/department/security/external" icon={UserGroupIcon} title="Guards" text="Hired security staff and their gate sign-ins." />
                <LinkCard href="/dashboard/department/security/external/register" icon={UserPlusIcon} title="Add a guard" text="Give a new guard a sign-in for the gate app." />
                <LinkCard href="/dashboard/department/security/gates" icon={MapPinIcon} title="Gates and shifts" text="Put guards on gates and see who is next." />
                <LinkCard href="/dashboard/department/security/internal" icon={UsersIcon} title="Department staff" text="Employees in the Security department." />
            </div>
        </div>
    )
}

function Figure({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
    return (
        <div>
            <dt className="text-ink-faint">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{value}</dd>
            {hint && <dd className="text-xs text-ink-faint">{hint}</dd>}
        </div>
    )
}
