/** Shared by the payment-account screens. No 'use client': only client pages import it. */

import type { PaymentAccount } from '@/lib/payments-api'
import { Badge } from '../../components/badge'

/** "Paybill 400200", "Equity Bank ••••4821", in one line. */
export function accountDetail(a: PaymentAccount) {
    if (a.paymentMethodType === 'mpesa') return a.mpesaPaybill ? `M-Pesa paybill ${a.mpesaPaybill}` : 'M-Pesa till'
    if (a.paymentMethodType === 'bank_account') return `${a.bankName ?? 'Bank'}${a.bankAccountNumber ? ` ••••${a.bankAccountNumber.slice(-4)}` : ''}`
    if (a.paymentMethodType === 'card') return `${a.cardBrand ?? 'Card'} ••••${a.cardLastFour ?? ''}`
    return 'Kastaem wallet'
}

export function AccountBadges({ account: a }: { account: PaymentAccount }) {
    return (
        <span className="flex flex-wrap gap-1.5">
            {a.isDefault && <Badge color="blue">Default</Badge>}
            {a.status === 'active' ? (
                a.isVerified ? <Badge color="green">Verified</Badge> : <Badge color="amber">Not verified yet</Badge>
            ) : a.status === 'pending_verification' ? (
                <Badge color="amber">Being checked</Badge>
            ) : a.status === 'suspended' ? (
                <Badge color="red">Suspended</Badge>
            ) : (
                <Badge color="zinc">Switched off</Badge>
            )}
        </span>
    )
}
