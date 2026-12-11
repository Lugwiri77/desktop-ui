'use client'

/**
 * Fundraising: public campaigns to browse, and the ones your organisation runs.
 *
 * "Yours" now loads straight away alongside the public list, so its count is right before
 * you open the tab (it used to show nothing until you did). Search filters whichever list
 * is open.
 *
 * Administrators and IT administrators only, as before.
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/16/solid'
import { HeartIcon } from '@heroicons/react/24/outline'
import { CampaignStatus, getMyCampaigns, listCampaigns, type FundraisingCampaign } from '@/lib/groups-api'
import { formatCurrency } from '@/lib/formatting-utils'
import { isAdministrator } from '@/lib/roles'
import { Button } from '../components/button'
import { Input, InputGroup } from '../components/input'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, Notice, PageHeader, StatGrid, Tabs } from '../components/kastaem-kit'
import { CampaignCard } from './campaign-ui'

type Tab = 'discover' | 'mine'

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function CampaignsPage() {
    // staffRole, not userRole: ITAdministrator is a staff role
    return <DesktopPage allow={(u) => isAdministrator(u.userRole) || u.staffRole === 'ITAdministrator'}>{() => <Campaigns />}</DesktopPage>
}

function Campaigns() {
    const [tab, setTab] = useState<Tab>('discover')
    const [search, setSearch] = useState('')

    const discover = useQuery({ queryKey: ['campaigns', 'public'], queryFn: () => listCampaigns() })
    const mine = useQuery({ queryKey: ['campaigns', 'mine'], queryFn: () => getMyCampaigns() })

    const current = tab === 'discover' ? discover : mine
    const term = search.trim().toLowerCase()
    const shown = (current.data ?? []).filter(
        (c: FundraisingCampaign) => !term || [c.title, c.description, c.category].some((v) => v?.toLowerCase().includes(term)),
    )

    const my = mine.data ?? []
    const raised = my.reduce((sum, c) => sum + (Number(c.currentAmount) || 0), 0)
    const donors = my.reduce((sum, c) => sum + c.totalDonors, 0)
    const running = my.filter((c) => c.status === CampaignStatus.Active).length

    return (
        <div className="space-y-6">
            <PageHeader
                title="Fundraising"
                description="Raise money for a cause, with progress and donors in one place."
                actions={
                    <Button className="btn-primary" href="/campaigns/create">
                        <PlusIcon data-slot="icon" className="size-4" />
                        New campaign
                    </Button>
                }
            />

            <Tabs<Tab>
                value={tab}
                onChange={setTab}
                tabs={[
                    { id: 'discover', label: 'Discover' },
                    { id: 'mine', label: 'Your campaigns', count: my.length },
                ]}
            />

            {tab === 'mine' && (
                <StatGrid
                    loading={mine.isLoading}
                    items={[
                        { label: 'Running', value: running, hint: `${my.length} in all`, tone: 'success' },
                        // Summed in KES: campaigns in another currency are rare here, and the
                        // hint says so rather than pretend to convert
                        { label: 'Raised', value: formatCurrency(raised), hint: my.some((c) => c.currency && c.currency !== 'KES') ? 'Mixed currencies, added as shown' : 'Across your campaigns', tone: 'primary' },
                        { label: 'Donors', value: donors, hint: 'Across your campaigns' },
                    ]}
                />
            )}

            <InputGroup>
                <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title, description or category" aria-label="Search campaigns" className="max-w-md" />
            </InputGroup>

            {current.error ? (
                <Notice tone="error">{message(current.error, 'Couldn’t load campaigns.')}</Notice>
            ) : current.isLoading ? (
                <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {Array.from({ length: 3 }, (_, i) => (
                        <div key={i} className="card h-80 animate-pulse bg-line-soft" />
                    ))}
                </div>
            ) : shown.length === 0 ? (
                <div className="card">
                    <EmptyState
                        icon={HeartIcon}
                        title={term ? 'Nothing matches that' : tab === 'discover' ? 'No public campaigns right now' : 'You haven’t started a campaign'}
                        text={term ? 'Try another word.' : tab === 'discover' ? 'Verified public campaigns appear here.' : 'A campaign is checked before it can take donations.'}
                        action={
                            tab === 'mine' &&
                            !term && (
                                <Button className="btn-primary" href="/campaigns/create">
                                    New campaign
                                </Button>
                            )
                        }
                    />
                </div>
            ) : (
                <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {shown.map((c) => (
                        <CampaignCard key={c.id} campaign={c} />
                    ))}
                </div>
            )}
        </div>
    )
}
