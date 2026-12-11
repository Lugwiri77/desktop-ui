/**
 * Pieces the fundraising screens share: status badges, the progress bar and the card.
 * No 'use client': only client pages import it.
 */

import { CheckBadgeIcon, ClockIcon } from '@heroicons/react/16/solid'
import { CampaignStatus, CampaignVerificationStatus, type FundraisingCampaign } from '@/lib/groups-api'
import { formatCurrency } from '@/lib/formatting-utils'
import { Badge } from '../components/badge'
import { Link } from '../components/link'

const STATUS: Record<CampaignStatus, { label: string; color: 'zinc' | 'green' | 'amber' | 'blue' | 'red' }> = {
    [CampaignStatus.Draft]: { label: 'Draft', color: 'zinc' },
    [CampaignStatus.Active]: { label: 'Active', color: 'green' },
    [CampaignStatus.Paused]: { label: 'Paused', color: 'amber' },
    [CampaignStatus.Completed]: { label: 'Completed', color: 'blue' },
    [CampaignStatus.Cancelled]: { label: 'Cancelled', color: 'red' },
}

export function StatusBadge({ status }: { status: CampaignStatus }) {
    const s = STATUS[status] ?? { label: status, color: 'zinc' as const }
    return <Badge color={s.color}>{s.label}</Badge>
}

export function VerificationBadge({ status }: { status: CampaignVerificationStatus }) {
    if (status === CampaignVerificationStatus.Verified)
        return (
            <Badge color="green">
                <CheckBadgeIcon className="size-3.5" />
                Verified
            </Badge>
        )
    if (status === CampaignVerificationStatus.Rejected) return <Badge color="red">Not approved</Badge>
    return <Badge color="amber">Awaiting checks</Badge>
}

export const raisedShare = (c: Pick<FundraisingCampaign, 'currentAmount' | 'targetAmount'>) => {
    const target = Number(c.targetAmount)
    return target > 0 ? (Number(c.currentAmount) / target) * 100 : 0
}

export function Progress({ percent }: { percent: number }) {
    return (
        <div className="h-2 overflow-hidden rounded-full bg-line-soft" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.min(percent, 100)}%` }} />
        </div>
    )
}

/** "Ends 12 Jan 2027", or "Ended …" once it's past. */
export function endsLabel(endDate: string) {
    const end = new Date(endDate)
    const text = end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    return end < new Date() ? `Ended ${text}` : `Ends ${text}`
}

export function CampaignCard({ campaign: c }: { campaign: FundraisingCampaign }) {
    const percent = raisedShare(c)
    const currency = c.currency || 'KES'
    return (
        <Link href={`/campaigns/view?id=${c.id}`} className="card group flex flex-col overflow-hidden transition-shadow hover:shadow-lift">
            {c.coverImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- a URL the organiser typed, from any site
                <img src={c.coverImageUrl} alt="" className="aspect-video w-full bg-line-soft object-cover" />
            ) : (
                <div className="aspect-video w-full bg-gradient-to-br from-navy-700 to-navy-900" />
            )}
            <div className="flex flex-1 flex-col p-5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={c.status} />
                    {c.verificationStatus === CampaignVerificationStatus.Verified && <VerificationBadge status={c.verificationStatus} />}
                    {c.category && <span className="text-xs text-ink-faint">{c.category}</span>}
                </div>
                <p className="mt-2 line-clamp-2 font-semibold text-ink group-hover:text-primary">{c.title}</p>
                {c.description && <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{c.description}</p>}

                <div className="mt-auto pt-4">
                    <div className="mb-2 flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-semibold text-ink tabular-nums">{formatCurrency(c.currentAmount, currency)}</span>
                        <span className="text-ink-faint tabular-nums">of {formatCurrency(c.targetAmount, currency)}</span>
                    </div>
                    <Progress percent={percent} />
                    <div className="mt-2 flex items-center justify-between text-xs text-ink-faint">
                        <span>
                            {Math.round(percent)}% · {c.totalDonors} {c.totalDonors === 1 ? 'donor' : 'donors'}
                        </span>
                        {c.endDate && (
                            <span className="flex items-center gap-1">
                                <ClockIcon className="size-3.5" />
                                {endsLabel(c.endDate)}
                            </span>
                        )}
                    </div>
                </div>
            </div>
        </Link>
    )
}
