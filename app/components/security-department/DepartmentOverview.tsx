'use client'

import clsx from 'clsx'
import { ArrowTrendingDownIcon, ArrowTrendingUpIcon } from '@heroicons/react/16/solid'
import { useSecurityDepartmentOverview } from '@/hooks/use-security-department'
import { Notice, StatGrid } from '../kastaem-kit'

/** The security department's figures for today, with the change on the last period. */
export function DepartmentOverview() {
  const { data: overview, isLoading } = useSecurityDepartmentOverview()

  if (!isLoading && !overview) return <Notice tone="error">Couldn’t load the department’s figures.</Notice>

  // More incidents is bad news, so their colours are the other way round
  const trend = (n?: number, worseWhenUp = false) =>
      n ? (
          <span className={clsx('inline-flex items-center gap-1', n > 0 !== worseWhenUp ? 'text-success' : 'text-danger')}>
        {n > 0 ? <ArrowTrendingUpIcon className="size-3.5" /> : <ArrowTrendingDownIcon className="size-3.5" />}
            {Math.abs(n)}% on last period
      </span>
      ) : undefined

  const t = overview?.trends
  return (
      <div className="space-y-2">
        <StatGrid
            loading={isLoading}
            items={[
              { label: 'Internal staff', value: overview?.internalStaffCount ?? 0, tone: 'primary' },
              { label: 'Hired security', value: overview?.externalStaffCount ?? 0 },
              { label: 'Visitors today', value: overview?.visitorsToday ?? 0, tone: 'success' },
              { label: 'Open incidents', value: overview?.activeIncidents ?? 0, tone: overview?.activeIncidents ? 'danger' : 'default' },
            ]}
        />
        {t && (t.staffChange || t.visitorsChange || t.incidentsChange) ? (
            <p className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-faint">
              {t.staffChange ? <span>Staff: {trend(t.staffChange)}</span> : null}
              {t.visitorsChange ? <span>Visitors: {trend(t.visitorsChange)}</span> : null}
              {t.incidentsChange ? <span>Incidents: {trend(t.incidentsChange, true)}</span> : null}
            </p>
        ) : null}
      </div>
  )
}


