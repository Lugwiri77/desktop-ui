/**
 * Pieces shared by the groups screens. No 'use client': only client pages import it.
 */

import { UsersIcon } from '@heroicons/react/16/solid'
import { formatCurrency } from '@/lib/formatting-utils'
import { GroupStatus, GroupType, type Group } from '@/lib/groups-api'
import { Badge } from '../components/badge'
import { Link } from '../components/link'

export const GROUP_TYPE_LABEL: Record<GroupType, string> = {
    [GroupType.SavingsGroup]: 'Savings group',
    [GroupType.Chama]: 'Chama',
    [GroupType.Fundraising]: 'Fundraising',
    [GroupType.InvestmentClub]: 'Investment club',
}

export const groupTypeLabel = (t: string) => GROUP_TYPE_LABEL[t as GroupType] ?? t.replace(/_/g, ' ')

export function GroupStatusBadge({ status }: { status: GroupStatus | string }) {
    switch (status) {
        case GroupStatus.Active:
            return <Badge color="green">Active</Badge>
        case GroupStatus.Suspended:
            return <Badge color="red">Suspended</Badge>
        case GroupStatus.Closed:
            return <Badge color="zinc">Closed</Badge>
        default:
            return <Badge color="amber">Inactive</Badge>
    }
}

export function GroupCard({ group }: { group: Group }) {
    return (
        <Link href={`/groups/view?id=${group.id}`} className="card group block p-5 transition hover:border-primary/40 hover:shadow-md">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="eyebrow">{groupTypeLabel(group.groupType)}</p>
                    <h3 className="mt-1 truncate font-display text-base font-semibold text-ink group-hover:text-primary">{group.name}</h3>
                </div>
                <GroupStatusBadge status={group.status} />
            </div>
            {group.description && <p className="mt-2 line-clamp-2 text-sm text-ink-muted">{group.description}</p>}
            <div className="mt-4 flex items-center justify-between text-sm">
                <span className="flex items-center gap-1.5 text-ink-muted">
                    <UsersIcon className="size-4 text-ink-faint" />
                    {group.currentMemberCount}
                    {group.maxMembers ? ` of ${group.maxMembers}` : ''} members
                </span>
                <span className="font-semibold text-ink tabular-nums">{formatCurrency(group.currentBalance, 'KES')}</span>
            </div>
        </Link>
    )
}
