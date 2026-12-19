/**
 * Payouts: where Kastaem pays what it owes the organisation (stays hosted, event tickets
 * sold) or the person (paid chats, trips), what's owed, and the payouts made.
 * /api/payouts (backend src/services/earnings_payouts.rs). Organisations: administrators.
 */

import { get, put } from './api'

/** mpesa | paybill | till | bank | wallet */
export type PayoutMethod = 'mpesa' | 'paybill' | 'till' | 'bank' | 'wallet'

export interface PayoutDestination {
    method: PayoutMethod
    /** "M-Pesa 0712 ••• 678", "Paybill 247247, account ••5678" */
    label: string
    /** False: a person's account number, used until they choose */
    chosen: boolean
    usable_from: string
    /** A change waits a day before money goes there */
    waiting: boolean
    failed_at: string | null
    /** Why M-Pesa couldn't pay it: nothing is paid until it's changed */
    failure: string | null
}

export interface OwedFor {
    /** stay | event | paid_chat | taxi */
    source: string
    label: string | null
    payable: number
    held: number
}

export interface Payout {
    id: string
    source: string
    amount: number
    method: string
    destination: string | null
    /** sending | due (to be sent by bank) | sent | failed (owed again) */
    status: 'sending' | 'due' | 'sent' | 'failed'
    reference: string | null
    failure: string | null
    created_at: string
    sent_at: string | null
}

export interface Payouts {
    destination: PayoutDestination | null
    /** The ways this caller may be paid */
    methods: PayoutMethod[]
    owed: OwedFor[]
    payouts: Payout[]
    /** Kastaem pays out once a day by itself */
    automatic: boolean
}

export interface DestinationInput {
    method: PayoutMethod
    phone?: string
    paybill?: string
    account?: string
    till?: string
    bank?: { bank_name: string; branch?: string; account_name: string; account_number: string }
}

export const getPayouts = () => get<Payouts>('/api/payouts')

export const setPayoutDestination = (input: DestinationInput) => put<{ destination: PayoutDestination }>('/api/payouts/destination', input)

export const METHOD_LABEL: Record<PayoutMethod, string> = {
    mpesa: 'M-Pesa number',
    paybill: 'Paybill',
    till: 'Till (Buy Goods)',
    bank: 'Bank account',
    wallet: 'Kastaem wallet',
}

export const SOURCE_LABEL: Record<string, string> = {
    stay: 'Places to stay',
    event: 'Event tickets',
    paid_chat: 'Paid chats',
    taxi: 'Trips',
}
