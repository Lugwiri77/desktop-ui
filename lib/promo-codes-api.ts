/**
 * An organisation's own promo codes, for its tickets or places to stay: /api/promo-codes
 * (backend src/services/promo_codes_admin.rs). The organisation pays for its codes: the
 * discount comes off its takings. Codes are switched off, never deleted.
 */

import { get, patch, post } from './api'

export type PromoService = 'event_ticket' | 'stay'
export type PromoState = 'live' | 'scheduled' | 'expired' | 'used_up' | 'off'

export interface PromoCode {
    id: string
    code: string
    service: PromoService
    fundedBy: 'seller' | 'kastaem'
    event: { id: string; title: string | null } | null
    listing: { id: string; title: string | null } | null
    percentOff: string | null
    amountOffKes: string | null
    maxDiscountKes: string | null
    minSpendKes: string | null
    startsAt: string | null
    endsAt: string | null
    maxUses: number | null
    maxUsesPerPerson: number
    active: boolean
    state: PromoState
    note: string | null
    uses: number
    /** Taken off orders and bookings that were paid */
    discountGivenKes: string
    createdAt: string
}

export interface NewPromoCode {
    service: PromoService
    code: string
    percentOff?: number
    amountOffKes?: number
    maxDiscountKes?: number
    minSpendKes?: number
    startsAt?: string
    endsAt?: string
    maxUses?: number
    maxUsesPerPerson?: number
    eventId?: string
    listingId?: string
    note?: string
}

export interface PromoChange {
    active?: boolean
    endsAt?: string
    clearEndsAt?: boolean
    maxUses?: number
    clearMaxUses?: boolean
    note?: string
}

export const promoCodesApi = {
    list: (service: PromoService) => get<{ codes: PromoCode[] }>(`/api/promo-codes?service=${service}`).then((r) => r.codes),
    create: (body: NewPromoCode) => post<PromoCode>('/api/promo-codes', body),
    change: (id: string, body: PromoChange) => patch<PromoCode>(`/api/promo-codes/${id}`, body),
}

/** "20% off (at most KES 500)" or "KES 300 off" */
export function describeDiscount(c: Pick<PromoCode, 'percentOff' | 'amountOffKes' | 'maxDiscountKes'>): string {
    const kes = (v: string) => `KES ${Number(v).toLocaleString('en-KE')}`
    if (c.percentOff) return `${Number(c.percentOff)}% off${c.maxDiscountKes ? ` (at most ${kes(c.maxDiscountKes)})` : ''}`
    return `${kes(c.amountOffKes ?? '0')} off`
}

export const PROMO_STATE_LABEL: Record<PromoState, string> = {
    live: 'Live',
    scheduled: 'Not started',
    expired: 'Ended',
    used_up: 'Used up',
    off: 'Switched off',
}
