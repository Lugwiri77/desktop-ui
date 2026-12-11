/**
 * Shared by the wallet screens. No 'use client': only client pages import it.
 */

import type { WalletTransaction } from '@/lib/payments-api'
import { Badge } from '../components/badge'

export const TX_LABEL: Record<WalletTransaction['transactionType'], string> = {
    deposit: 'Money in',
    withdrawal: 'Withdrawal',
    payment: 'Payment',
    refund: 'Refund',
    transfer: 'Transfer',
    fee: 'Fee',
    reversal: 'Reversal',
    hold: 'Held',
    release: 'Released',
}

/** Movements that add to the balance; the rest take from it. */
export const isCredit = (t: WalletTransaction['transactionType']) => t === 'deposit' || t === 'refund' || t === 'release' || t === 'reversal'

export function TxStatus({ status }: { status: WalletTransaction['status'] }) {
    switch (status) {
        case 'completed':
            return <Badge color="green">Done</Badge>
        case 'pending':
        case 'processing':
            return <Badge color="amber">Waiting</Badge>
        case 'failed':
            return <Badge color="red">Failed</Badge>
        case 'cancelled':
            return <Badge color="zinc">Cancelled</Badge>
        default:
            return <Badge color="zinc">{status.charAt(0).toUpperCase() + status.slice(1)}</Badge>
    }
}
