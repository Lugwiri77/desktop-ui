'use client'

/**
 * The organisation's groups (chamas, savings groups, investment clubs). Administrators
 * and IT administrators only.
 *
 * Fixed here: a failed load showed "No group statistics available" and an empty list as
 * if there were no groups; it now says it couldn't load.
 */

import { useQuery } from '@tanstack/react-query'
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/16/solid'
import { UserGroupIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { getMyGroups, GroupStatus } from '@/lib/groups-api'
import { isAdministrator } from '@/lib/roles'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../components/kastaem-kit'
import { GroupCard } from './group-ui'

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function GroupsPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole) || u.staffRole === 'ITAdministrator'}>
            {() => <Groups />}
        </DesktopPage>
    )
}

function Groups() {
    const groups = useQuery({ queryKey: ['groups', 'mine'], queryFn: () => getMyGroups() })
    const list = groups.data ?? []
    const active = list.filter((g) => g.status === GroupStatus.Active).length

    return (
        <div className="space-y-6">
            <PageHeader
                title="Groups"
                description="Chamas, savings groups and investment clubs you belong to."
                actions={
                    <>
                        <Button outline href="/groups/discover">
                            <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                            Find groups
                        </Button>
                        <Button className="btn-primary" href="/groups/create">
                            <PlusIcon data-slot="icon" className="size-4" />
                            New group
                        </Button>
                    </>
                }
            />

            {groups.error ? (
                <Notice tone="error">{message(groups.error, 'Couldn’t load your groups.')}</Notice>
            ) : (
                <StatGrid
                    loading={groups.isLoading}
                    items={[
                        { label: 'Groups', value: list.length, hint: `${active} active` },
                        { label: 'Members', value: list.reduce((n, g) => n + g.currentMemberCount, 0), hint: 'Across all groups' },
                        { label: 'Held in groups', value: formatCurrency(String(list.reduce((n, g) => n + (Number(g.currentBalance) || 0), 0)), 'KES') },
                    ]}
                />
            )}

            {groups.isLoading ? (
                <Panel>
                    <LoadingRows />
                </Panel>
            ) : !groups.error && list.length === 0 ? (
                <Panel>
                    <EmptyState
                        icon={UserGroupIcon}
                        title="No groups yet"
                        text="Start a chama or savings group, or find one to join."
                        action={
                            <Button className="btn-primary" href="/groups/create">
                                New group
                            </Button>
                        }
                    />
                </Panel>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {list.map((g) => (
                        <GroupCard key={g.id} group={g} />
                    ))}
                </div>
            )}

            <p className="text-sm text-ink-muted">
                Raising money for a cause instead?{' '}
                <a href="/campaigns" className="font-medium text-primary hover:underline">
                    Fundraising campaigns
                </a>
            </p>
        </div>
    )
}
