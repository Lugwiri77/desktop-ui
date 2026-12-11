'use client'

/** Every invoice the organisation has sent, by status, with search. Administrators only. */

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/16/solid'
import { DocumentTextIcon } from '@heroicons/react/24/outline'
import { getInvoicesByIssuer, InvoiceStatus } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { Input, InputGroup } from '../../components/input'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, Tabs } from '../../components/kastaem-kit'
import { InvoiceTable } from '../invoice-table'
import { isLate, message } from '../payments-ui'

type Filter = 'all' | 'unpaid' | 'late' | 'paid' | 'closed'

export default function InvoicesPage() {
    return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Invoices />}</DesktopPage>
}

function Invoices() {
    const [filter, setFilter] = useState<Filter>('all')
    const [search, setSearch] = useState('')
    const invoices = useQuery({ queryKey: ['invoices'], queryFn: () => getInvoicesByIssuer() })

    const all = useMemo(() => [...(invoices.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [invoices.data])
    const closed = (s: string) => s === InvoiceStatus.Cancelled || s === InvoiceStatus.Refunded
    const groups: Record<Filter, typeof all> = {
        all,
        unpaid: all.filter((i) => Number(i.balanceKes) > 0 && !closed(i.status)),
        late: all.filter(isLate),
        paid: all.filter((i) => i.status === InvoiceStatus.Paid),
        closed: all.filter((i) => closed(i.status)),
    }
    const q = search.trim().toLowerCase()
    const shown = groups[filter].filter((i) => !q || i.title.toLowerCase().includes(q) || i.invoiceNumber.toLowerCase().includes(q))

    return (
        <div className="space-y-6">
            <BackButton href="/payments">Payments</BackButton>
            <PageHeader
                title="Invoices"
                actions={
                    <Button className="btn-primary" href="/payments/invoices/create">
                        <PlusIcon data-slot="icon" className="size-4" />
                        New invoice
                    </Button>
                }
            />

            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <Tabs
                    value={filter}
                    onChange={setFilter}
                    tabs={[
                        { id: 'all', label: 'All', count: groups.all.length },
                        { id: 'unpaid', label: 'Unpaid', count: groups.unpaid.length },
                        { id: 'late', label: 'Overdue', count: groups.late.length },
                        { id: 'paid', label: 'Paid', count: groups.paid.length },
                        { id: 'closed', label: 'Cancelled', count: groups.closed.length },
                    ]}
                />
                <InputGroup className="lg:max-w-xs">
                    <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                    <Input type="search" placeholder="Title or number" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search invoices" />
                </InputGroup>
            </div>

            <Panel>
                {invoices.error ? (
                    <Notice tone="error">{message(invoices.error, 'Couldn’t load your invoices.')}</Notice>
                ) : invoices.isLoading ? (
                    <LoadingRows />
                ) : shown.length ? (
                    <InvoiceTable invoices={shown} />
                ) : (
                    <EmptyState icon={DocumentTextIcon} title={q ? `Nothing matches “${search.trim()}”` : 'No invoices here'} text={all.length ? 'Try another tab.' : 'Invoices you send appear here.'} />
                )}
            </Panel>
        </div>
    )
}
