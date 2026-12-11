'use client'

/**
 * Arrears: invoices past their due date with money still owed, oldest first.
 *
 * Fixed here: it only listed invoices the server had already flipped to "overdue";
 * ones past due that the nightly job hadn't reached yet were missing. Lateness is now
 * worked out from the due date on this computer's calendar.
 */

import { useQuery } from '@tanstack/react-query'
import { CheckCircleIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { getInvoicesByIssuer } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../components/back-button'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../../components/kastaem-kit'
import { InvoiceTable } from '../invoice-table'
import { daysLate, isLate, message } from '../payments-ui'

export default function ArrearsPage() {
    return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Arrears />}</DesktopPage>
}

function Arrears() {
    const invoices = useQuery({ queryKey: ['invoices'], queryFn: () => getInvoicesByIssuer() })
    const late = (invoices.data ?? []).filter(isLate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    const owed = (list: typeof late) => formatCurrency(String(list.reduce((n, i) => n + Number(i.balanceKes), 0)), 'KES')
    const over30 = late.filter((i) => daysLate(i.dueDate) > 30)
    const over90 = late.filter((i) => daysLate(i.dueDate) > 90)

    return (
        <div className="space-y-6">
            <BackButton href="/payments">Payments</BackButton>
            <PageHeader title="Arrears" description="Invoices past their due date with money still owed, oldest first." />

            {invoices.error ? (
                <Notice tone="error">{message(invoices.error, 'Couldn’t load your invoices.')}</Notice>
            ) : (
                <StatGrid
                    loading={invoices.isLoading}
                    items={[
                        { label: 'Overdue', value: owed(late), hint: `${late.length} invoices`, tone: late.length ? 'danger' : undefined },
                        { label: 'Over 30 days', value: owed(over30), hint: `${over30.length} invoices`, tone: over30.length ? 'warning' : undefined },
                        { label: 'Over 90 days', value: owed(over90), hint: `${over90.length} invoices`, tone: over90.length ? 'danger' : undefined },
                    ]}
                />
            )}

            <Panel>
                {invoices.isLoading ? (
                    <LoadingRows />
                ) : late.length ? (
                    <InvoiceTable invoices={late} />
                ) : (
                    !invoices.error && <EmptyState icon={CheckCircleIcon} title="Nobody is behind" text="Invoices show here once they pass their due date unpaid." />
                )}
            </Panel>
        </div>
    )
}
