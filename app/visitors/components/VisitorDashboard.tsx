/**
 * Who is on the premises now, and today's figures.
 *
 * One list, longest inside first, with where each person is in their visit. (It used to
 * list everyone, then list them again under "Pending routing", "In service" and
 * "Completed".)
 *
 * No 'use client': only the Visitors page imports it.
 */

import { BuildingOffice2Icon } from '@heroicons/react/16/solid'
import { VisitorLog, VisitorStats } from '@/lib/visitor-management'
import { GranularPermissions } from '@/lib/graphql'
import { EmptyState, Panel, StatGrid } from '../../components/kastaem-kit'
import { Badge } from '../../components/badge'

type BadgeColor = 'zinc' | 'amber' | 'blue' | 'green' | 'purple'

export const VISIT_STAGE: Record<string, { label: string; color: BadgeColor }> = {
  checked_in: { label: 'Just arrived', color: 'zinc' },
  pending_routing: { label: 'At reception', color: 'amber' },
  routed: { label: 'On the way', color: 'amber' },
  transferred: { label: 'Passed on', color: 'purple' },
  in_service: { label: 'Being seen', color: 'blue' },
  completed: { label: 'Done, leaving', color: 'green' },
  checked_out: { label: 'Left', color: 'zinc' },
}

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
const clockTime = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', hour12: true })

export default function VisitorDashboard({
                                           activeVisitors,
                                           stats,
                                           permissions,
                                         }: {
  activeVisitors: VisitorLog[]
  stats: VisitorStats | undefined
  permissions: GranularPermissions | null
}) {
  const inside = [...activeVisitors].sort((a, b) => a.entryTime.localeCompare(b.entryTime))

  return (
      <div className="space-y-6">
        {permissions?.can_view_visitor_analytics && stats && (
            <StatGrid
                items={[
                  { label: 'Inside now', value: stats.checkedIn, tone: 'primary' },
                  { label: 'Waiting at reception', value: stats.pendingRouting, tone: stats.pendingRouting > 0 ? 'warning' : 'default' },
                  { label: 'Being seen', value: stats.inService, tone: 'primary' },
                  { label: 'Seen today', value: stats.completedToday, tone: 'success' },
                  { label: 'Left today', value: stats.checkedOutToday },
                ]}
            />
        )}

        {permissions?.can_view_visitor_logs && (
            <Panel title="On the premises" actions={inside.length > 0 && <span className="text-sm text-ink-faint tabular-nums">{inside.length}</span>}>
              {inside.length === 0 ? (
                  <EmptyState icon={BuildingOffice2Icon} title="Nobody is inside" text="Visitors appear here from the moment they check in at the gate." />
              ) : (
                  <ul className="divide-y divide-line-soft">
                    {inside.map((v) => {
                      const stage = VISIT_STAGE[v.status] ?? { label: v.status.replace(/_/g, ' '), color: 'zinc' as const }
                      const where = [
                        v.destinationDepartment?.name,
                        v.destinationStaff && `${v.destinationStaff.firstName} ${v.destinationStaff.lastName}`,
                        v.destinationOfficeLocation,
                      ]
                          .filter(Boolean)
                          .join(' · ')
                      return (
                          <li key={v.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-ink">{v.visitorFullName}</span>
                                <Badge color={stage.color}>{stage.label}</Badge>
                                {v.otpVerified && <Badge color="green">Code checked</Badge>}
                              </div>
                              <p className="mt-0.5 truncate text-sm text-ink-muted">{v.purposeOfVisit || 'Purpose not given'}</p>
                              {where && <p className="mt-0.5 text-xs text-ink-faint">Going to {where}</p>}
                            </div>
                            <div className="text-right text-xs text-ink-faint">
                              <p className="font-medium text-ink tabular-nums">{minutesSince(v.entryTime)} min inside</p>
                              <p>in at {clockTime(v.entryTime)}</p>
                              <p>{v.visitorPhoneNumber}</p>
                            </div>
                          </li>
                      )
                    })}
                  </ul>
              )}
            </Panel>
        )}
      </div>
  )
}


