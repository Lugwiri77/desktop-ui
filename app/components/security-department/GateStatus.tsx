'use client'

import clsx from 'clsx'
import { ClockIcon, MapPinIcon, UserIcon } from '@heroicons/react/16/solid'
import { useSecurityDepartmentOverview } from '@/hooks/use-security-department'

/** Which gates have someone on them right now. */
export function GateStatus() {
  const { data: overview, isLoading } = useSecurityDepartmentOverview()

  if (isLoading) {
    return (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="card h-36 animate-pulse" />
          ))}
        </div>
    )
  }

  const gates = overview?.gateCoverage ?? []
  const manned = gates.filter((g) => g.covered).length

  return (
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-base font-semibold text-ink">Gates</h2>
          <p className="text-sm text-ink-muted">
            {manned} of {gates.length} manned
          </p>
        </div>
        {gates.length === 0 ? (
            <p className="card p-6 text-sm text-ink-faint">No gates yet. An administrator adds them under Locations and gates.</p>
        ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {gates.map((g) => (
                  <div key={g.gate} className="card relative overflow-hidden p-4 pl-5">
                    <span className={clsx('absolute inset-y-0 left-0 w-1', g.covered ? 'bg-success' : 'bg-danger')} />
                    <div className="flex items-start justify-between gap-2">
                      <p className="flex items-center gap-1.5 font-medium text-ink">
                        <MapPinIcon className={clsx('size-4 shrink-0', g.covered ? 'text-success' : 'text-danger')} />
                        {g.gateName}
                      </p>
                      <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', g.covered ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
                  {g.covered ? 'Manned' : 'Nobody on it'}
                </span>
                    </div>
                    {g.covered && g.staffName ? (
                        <div className="mt-3 space-y-1 text-sm">
                          <p className="flex items-center gap-1.5 text-ink">
                            <UserIcon className="size-4 shrink-0 text-ink-faint" />
                            {g.staffName}
                            {g.staffBadgeNumber && <span className="text-xs text-ink-faint">· {g.staffBadgeNumber}</span>}
                          </p>
                          {g.shiftStartTime && g.shiftEndTime && (
                              <p className="flex items-center gap-1.5 text-xs text-ink-faint">
                                <ClockIcon className="size-3.5 shrink-0" />
                                {g.shiftStartTime} – {g.shiftEndTime}
                              </p>
                          )}
                        </div>
                    ) : (
                        <p className="mt-3 text-sm text-ink-faint">Needs someone assigned.</p>
                    )}
                  </div>
              ))}
            </div>
        )}
      </section>
  )
}


