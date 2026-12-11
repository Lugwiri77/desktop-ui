'use client'

/**
 * A list of every payment received. The server has no query for that yet (only payments
 * still to be matched, and per-property history), so this was a blank placeholder. It
 * now says so and points to where payments can be seen today.
 */

import { BanknotesIcon } from '@heroicons/react/24/outline'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { ComingSoon, PageHeader } from '../../components/kastaem-kit'

export default function TransactionsPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole)}>
            {() => (
                <div className="space-y-6">
                    <BackButton href="/payments">Payments</BackButton>
                    <PageHeader title="Payments received" />
                    <ComingSoon
                        icon={BanknotesIcon}
                        title="One list of every payment"
                        text="Until it’s here, each invoice shows the payments made against it, and reconciliation lists the ones still to be matched."
                        planned={['Every payment in one place, by day, method and invoice', 'Search by M-Pesa receipt, phone or reference', 'Export for your accountant']}
                        action={
                            <>
                                <Button className="btn-primary" href="/payments/invoices">
                                    Invoices
                                </Button>
                                <Button outline href="/payments/reconciliation">
                                    Reconciliation
                                </Button>
                            </>
                        }
                    />
                </div>
            )}
        </DesktopPage>
    )
}
