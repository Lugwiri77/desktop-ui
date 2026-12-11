'use client'

/**
 * Where the organisation is paid: M-Pesa paybills and tills, and bank accounts.
 * Administrators only.
 *
 * Fixed here: it loaded through a query the server doesn't have (paymentAccounts), so
 * the list was always empty.
 */

import { useQuery } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { BanknotesIcon } from '@heroicons/react/24/outline'
import { getPaymentAccountsByOwner } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { Link } from '../../components/link'
import { message } from '../payments-ui'
import { AccountBadges, accountDetail } from './account-ui'

export default function PaymentAccountsPage() {
    return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Accounts />}</DesktopPage>
}

function Accounts() {
    const accounts = useQuery({ queryKey: ['payment-accounts'], queryFn: getPaymentAccountsByOwner })
    const list = [...(accounts.data ?? [])].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.accountName.localeCompare(b.accountName))

    return (
        <div className="space-y-6">
            <BackButton href="/payments">Payments</BackButton>
            <PageHeader
                title="Where you’re paid"
                description="Paybills, tills and bank accounts that invoices can be paid into."
                actions={
                    <Button className="btn-primary" href="/payments/accounts/create">
                        <PlusIcon data-slot="icon" className="size-4" />
                        Add an account
                    </Button>
                }
            />

            {accounts.error ? (
                <Notice tone="error">{message(accounts.error, 'Couldn’t load your accounts.')}</Notice>
            ) : accounts.isLoading ? (
                <Panel>
                    <LoadingRows />
                </Panel>
            ) : !list.length ? (
                <Panel>
                    <EmptyState
                        icon={BanknotesIcon}
                        title="No accounts yet"
                        text="Add your paybill, till or bank account so payments reach you."
                        action={
                            <Button className="btn-primary" href="/payments/accounts/create">
                                Add an account
                            </Button>
                        }
                    />
                </Panel>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {list.map((a) => (
                        <Link key={a.id} href={`/payments/accounts/view?id=${a.id}`} className="card group block p-5 transition hover:border-primary/40 hover:shadow-md">
                            <p className="font-display text-base font-semibold text-ink group-hover:text-primary">{a.accountName}</p>
                            <p className="mt-1 text-sm text-ink-muted">{accountDetail(a)}</p>
                            <div className="mt-4">
                                <AccountBadges account={a} />
                            </div>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    )
}
