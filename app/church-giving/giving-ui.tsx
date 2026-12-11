/**
 * Shared by the giving pages. No 'use client': only client pages import it.
 */

import { isAdministrator, UserInfo } from '@/lib/roles'
import { localDate } from '../payments/payments-ui'

/** Churches, mosques and other religious organisations */
export const isReligious = (organizationType?: string) => /church|religious/i.test(organizationType ?? '')

/** Giving is the organisation's money: its administrator manages it. */
export const canManageGiving = (u: UserInfo) => isAdministrator(u.userRole) && isReligious(u.organizationType)

export type Period = 'week' | 'month' | 'last-month' | 'year'

export const PERIODS: { id: Period; label: string }[] = [
    { id: 'week', label: 'This week' },
    { id: 'month', label: 'This month' },
    { id: 'last-month', label: 'Last month' },
    { id: 'year', label: 'This year' },
]

/** The period's first and last local dates (YYYY-MM-DD); weeks start on Monday. */
export function periodRange(period: Period, now = new Date()): { from: string; to: string } {
    const y = now.getFullYear()
    const m = now.getMonth()
    switch (period) {
        case 'week': {
            const monday = new Date(y, m, now.getDate() - ((now.getDay() + 6) % 7))
            return { from: localDate(monday), to: localDate(now) }
        }
        case 'month':
            return { from: localDate(new Date(y, m, 1)), to: localDate(now) }
        case 'last-month':
            return { from: localDate(new Date(y, m - 1, 1)), to: localDate(new Date(y, m, 0)) }
        case 'year':
            return { from: localDate(new Date(y, 0, 1)), to: localDate(now) }
    }
}

export const giftTime = (iso: string) =>
    new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export const giftDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
