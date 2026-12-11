/**
 * Shared by the rent-automation list and form. Kept out of page.tsx files, which may only
 * export the page itself (an extra export there is what caused the TS2344 error before).
 */

/** The server's PaymentFrequency values, as people say them. */
export const FREQUENCY_LABEL: Record<string, string> = {
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
    quarterly: 'Quarterly',
    yearly: 'Yearly',
    custom: 'Custom',
}

/** 1 → 1st, 2 → 2nd, 11 → 11th, 22 → 22nd */
export function ordinal(n: number) {
    const tens = n % 100
    if (tens >= 11 && tens <= 13) return `${n}th`
    return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

/**
 * What a schedule brings in per month on average: a quarterly rent counts a third of its
 * amount, a yearly one a twelfth. Adding the raw amounts overstated the monthly total.
 */
export function monthlyShare(s: { amountKes: string; frequency: string; customMonths: number | null }) {
    const amount = Number(s.amountKes) || 0
    switch (s.frequency) {
        case 'daily':
            return (amount * 365) / 12
        case 'weekly':
            return (amount * 52) / 12
        case 'quarterly':
            return amount / 3
        case 'yearly':
            return amount / 12
        case 'custom':
            return s.customMonths ? amount / s.customMonths : amount
        default:
            return amount
    }
}
