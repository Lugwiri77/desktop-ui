/**
 * Shared by the payments screens. No 'use client': only client pages import it.
 */

import { InvoiceStatus, type Invoice, type InvoiceType } from '@/lib/payments-api'
import { Badge } from '../components/badge'

export const INVOICE_TYPE_LABEL: Record<InvoiceType, string> = {
    service: 'Service',
    subscription: 'Subscription',
    tuition: 'School fees',
    membership: 'Membership',
    rent: 'Rent',
    utilities: 'Utilities',
    maintenance: 'Maintenance',
    license: 'Licence',
    custom: 'Other',
}
export const invoiceTypeLabel = (t: string) => INVOICE_TYPE_LABEL[t as InvoiceType] ?? t

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus | string }) {
    switch (status) {
        case InvoiceStatus.Paid:
            return <Badge color="green">Paid</Badge>
        case InvoiceStatus.PartiallyPaid:
            return <Badge color="blue">Part paid</Badge>
        case InvoiceStatus.Overdue:
            return <Badge color="red">Overdue</Badge>
        case InvoiceStatus.Cancelled:
            return <Badge color="zinc">Cancelled</Badge>
        case InvoiceStatus.Refunded:
            return <Badge color="zinc">Refunded</Badge>
        default:
            return <Badge color="amber">Unpaid</Badge>
    }
}

const pad = (n: number) => String(n).padStart(2, '0')
/** YYYY-MM-DD on this computer's calendar, not UTC's. */
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const addDays = (days: number) => {
    const d = new Date()
    d.setDate(d.getDate() + days)
    return localDate(d)
}
/** "12 Mar 2026" from a YYYY-MM-DD or a timestamp, without a UTC shift for plain dates. */
export const day = (s?: string | null) => {
    if (!s) return '—'
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s)
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
/** Whole days since a YYYY-MM-DD due date, on the local calendar. */
export const daysLate = (due: string) => Math.max(0, Math.round((new Date(`${localDate()}T00:00:00`).getTime() - new Date(`${due}T00:00:00`).getTime()) / 86_400_000))

/** Still owed and past due, even if the server hasn't flipped it to overdue yet. */
export const isLate = (i: Invoice) => Number(i.balanceKes) > 0 && i.status !== InvoiceStatus.Cancelled && i.status !== InvoiceStatus.Refunded && i.dueDate < localDate()

export const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
