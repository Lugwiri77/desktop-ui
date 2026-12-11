'use client'

/**
 * Payments overview: what's been billed, collected and is still owed, the latest
 * invoices, and where the organisation is paid. Administrators only.
 *
 * Fixed here: invoices were fetched twice on every visit, and a failed load showed
 * zeros as if nothing had been billed.
 */

import { useQuery } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { BanknotesIcon, DocumentTextIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { getInvoicesByIssuer, getPaymentAccountsByOwner, InvoiceStatus } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LinkCard, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../components/kastaem-kit'
import { InvoiceTable } from './invoice-table'
import { isLate, message } from './payments-ui'

const kes = (n: number) => formatCurrency(String(n), 'KES')

export default function PaymentsPage() {
    return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Payments />}</DesktopPage>
}

function Payments() {
    const invoices = useQuery({ queryKey: ['invoices'], queryFn: () => getInvoicesByIssuer() })
    const accounts = useQuery({ queryKey: ['payment-accounts'], queryFn: getPaymentAccountsByOwner })

    const live = (invoices.data ?? []).filter((i) => i.status !== InvoiceStatus.Cancelled && i.status !== InvoiceStatus.Refunded)
    const sum = (f: (i: (typeof live)[number]) => string, list = live) => list.reduce((n, i) => n + (Number(f(i)) || 0), 0)
    const late = live.filter(isLate)
    const recent = [...(invoices.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)

    return (
        <div className="space-y-6">
            <PageHeader
                title="Payments"
                description="What you’ve billed, what’s come in and what’s still owed."
                actions={
                    <Button className="btn-primary" href="/payments/invoices/create">
                        <PlusIcon data-slot="icon" className="size-4" />
                        New invoice
                    </Button>
                }
            />

            {invoices.error ? (
                <Notice tone="error">{message(invoices.error, 'Couldn’t load your invoices.')}</Notice>
            ) : (
                <StatGrid
                    loading={invoices.isLoading}
                    items={[
                        { label: 'Billed', value: kes(sum((i) => i.totalAmountKes)), hint: `${live.length} invoices` },
                        { label: 'Collected', value: kes(sum((i) => i.paidAmountKes)), tone: 'success' },
                        { label: 'Still owed', value: kes(sum((i) => i.balanceKes)) },
                        { label: 'Overdue', value: kes(sum((i) => i.balanceKes, late)), hint: `${late.length} invoices`, tone: late.length ? 'danger' : undefined },
                    ]}
                />
            )}

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <LinkCard href="/payments/invoices" title="Invoices" text="Everything you’ve billed, and payments received by hand." />
                <LinkCard href="/payments/arrears" title="Arrears" text="Who’s past due, and by how much." />
                <LinkCard href="/payments/reconciliation" title="Reconciliation" text="Match bank and M-Pesa statements to payments." />
                <LinkCard href="/payments/accounts" title="Where you’re paid" text="Paybills, tills and bank accounts." />
            </div>

            <Panel
                title="Latest invoices"
                actions={
                    <Button plain href="/payments/invoices">
                        See all
                    </Button>
                }
            >
                {invoices.isLoading ? (
                    <LoadingRows />
                ) : recent.length ? (
                    <InvoiceTable invoices={recent} />
                ) : (
                    !invoices.error && (
                        <EmptyState
                            icon={DocumentTextIcon}
                            title="No invoices yet"
                            text="Bill a customer, tenant or member, and they can pay from the Kastaem app."
                            action={
                                <Button className="btn-primary" href="/payments/invoices/create">
                                    New invoice
                                </Button>
                            }
                        />
                    )
                )}
            </Panel>

            {!accounts.isLoading && !accounts.error && !accounts.data?.length && (
                <Panel>
                    <EmptyState
                        icon={BanknotesIcon}
                        title="Add where you’re paid"
                        text="Add your paybill, till or bank account so payments reach you."
                        action={
                            <Button className="btn-primary" href="/payments/accounts/create">
                                Add an account
                            </Button>
                        }
                    />
                </Panel>
            )}
        </div>
    )
}
