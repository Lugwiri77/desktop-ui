'use client'

/** How the invitations to the mobile app are going: sent, waiting, accepted, expired. */

import { useEffect, useState } from 'react'
import { CheckCircleIcon, ClockIcon, EnvelopeIcon, XCircleIcon } from '@heroicons/react/16/solid'
import { getInvitationStats, type InvitationStats as StatsType } from '@/lib/invitation-api'
import { Notice } from './kastaem-kit'

interface InvitationStatsProps {
  organizationType: 'business' | 'institution'
  organizationId: string
}

export function InvitationStatsCard({ organizationType, organizationId }: InvitationStatsProps) {
  const [stats, setStats] = useState<StatsType | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setStats(null)
    setError(null)
    getInvitationStats(organizationType, organizationId)
        .then((s) => live && setStats(s))
        .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Couldn’t load the invitation figures.'))
    return () => {
      live = false
    }
  }, [organizationType, organizationId])

  if (error) return <Notice tone="error">{error}</Notice>

  const items = [
    { label: 'Sent', value: stats?.totalInvitations, icon: EnvelopeIcon, tone: 'bg-primary-soft text-primary' },
    { label: 'Waiting', value: stats?.pendingInvitations, icon: ClockIcon, tone: 'bg-accent-soft text-accent-text' },
    { label: 'Accepted', value: stats?.acceptedInvitations, icon: CheckCircleIcon, tone: 'bg-success-soft text-success' },
    { label: 'Expired', value: stats?.expiredInvitations, icon: XCircleIcon, tone: 'bg-zinc-100 text-ink-muted' },
  ]
  const rate = stats?.acceptanceRate ?? 0
  const share = stats && stats.totalInvitations > 0 ? (stats.acceptedInvitations / stats.totalInvitations) * 100 : 0

  return (
      <section className="card space-y-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">App invitations</h2>
            <p className="mt-0.5 text-sm text-ink-muted">People invited to register on the Kastaem app.</p>
          </div>
          {stats && stats.totalInvitations > 0 && (
              <div className="text-right">
                <p className="text-xs font-medium text-ink-faint">Accepted</p>
                <p className={rate >= 70 ? 'font-display text-xl font-semibold text-success' : rate >= 50 ? 'font-display text-xl font-semibold text-accent-text' : 'font-display text-xl font-semibold text-danger'}>
                  {rate.toFixed(0)}%
                </p>
              </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {items.map((it) => (
              <div key={it.label} className="rounded-xl p-4 ring-1 ring-line-soft">
                <div className="flex items-center gap-2">
              <span className={`flex size-7 items-center justify-center rounded-lg ${it.tone}`}>
                <it.icon className="size-4" />
              </span>
                  <span className="text-sm text-ink-muted">{it.label}</span>
                </div>
                <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-ink">
                  {stats ? it.value : <span className="inline-block h-7 w-10 animate-pulse rounded bg-line-soft align-middle" />}
                </p>
              </div>
          ))}
        </div>

        {stats &&
            (stats.totalInvitations > 0 ? (
                <div>
                  <div className="mb-1.5 flex justify-between text-xs text-ink-muted">
                    <span>Registered</span>
                    <span className="tabular-nums">
                {stats.acceptedInvitations} of {stats.totalInvitations}
              </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-line-soft">
                    <div className="h-full rounded-full bg-success transition-all duration-500" style={{ width: `${share}%` }} />
                  </div>
                </div>
            ) : (
                <p className="border-t border-line-soft pt-5 text-center text-sm text-ink-faint">No invitations yet. Invite people from their records to register on the app.</p>
            ))}
      </section>
  )
}

