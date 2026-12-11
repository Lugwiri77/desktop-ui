'use client'

/** Find public groups to join, by name or type. */

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MagnifyingGlassIcon } from '@heroicons/react/16/solid'
import { UserGroupIcon } from '@heroicons/react/24/outline'
import { GroupType, listGroups, searchGroups } from '@/lib/groups-api'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { Input, InputGroup } from '../../components/input'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, Tabs } from '../../components/kastaem-kit'
import { GROUP_TYPE_LABEL, GroupCard } from '../group-ui'

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function DiscoverGroupsPage() {
    return <DesktopPage>{() => <Discover />}</DesktopPage>
}

function Discover() {
    const [text, setText] = useState('')
    const [term, setTerm] = useState('')
    const [type, setType] = useState<GroupType | 'all'>('all')

    // Wait for a pause in typing before asking the server
    useEffect(() => {
        const t = setTimeout(() => setTerm(text.trim()), 300)
        return () => clearTimeout(t)
    }, [text])

    const groupType = type === 'all' ? undefined : type
    const groups = useQuery({
        queryKey: ['groups', 'discover', term, type],
        queryFn: () => (term ? searchGroups(term, { groupType, limit: 50 }) : listGroups({ groupType, limit: 50 })),
    })

    return (
        <div className="space-y-6">
            <BackButton href="/groups">Groups</BackButton>
            <PageHeader title="Find groups" description="Public chamas, savings groups and clubs you can ask to join." />

            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <Tabs
                    value={type}
                    onChange={setType}
                    tabs={[{ id: 'all' as const, label: 'All' }, ...Object.values(GroupType).map((t) => ({ id: t, label: GROUP_TYPE_LABEL[t] }))]}
                />
                <InputGroup className="lg:max-w-xs">
                    <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                    <Input type="search" placeholder="Search by name" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search groups" />
                </InputGroup>
            </div>

            {groups.error ? (
                <Notice tone="error">{message(groups.error, 'Couldn’t load groups.')}</Notice>
            ) : groups.isLoading ? (
                <Panel>
                    <LoadingRows />
                </Panel>
            ) : !groups.data?.length ? (
                <Panel>
                    <EmptyState
                        icon={UserGroupIcon}
                        title={term ? `Nothing matches “${term}”` : 'No public groups yet'}
                        text="You can start one and invite people."
                        action={
                            <Button className="btn-primary" href="/groups/create">
                                New group
                            </Button>
                        }
                    />
                </Panel>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {groups.data.map((g) => (
                        <GroupCard key={g.id} group={g} />
                    ))}
                </div>
            )}
        </div>
    )
}
