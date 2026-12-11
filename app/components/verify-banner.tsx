/**
 * Dashboard reminder for an organisation that isn't verified yet. New organisations
 * start unverified: they can receive payments, but topping up and paying out wait until
 * their documents are approved. Administrators only. No 'use client': client pages import it.
 */

import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { getOrgVerification } from '@/lib/verification-api'
import { Notice } from './kastaem-kit'

export function VerifyBanner() {
    // A failed load shows nothing: the dashboard stays usable, the Verification page says why
    const { data: v } = useQuery({ queryKey: ['orgVerification'], queryFn: getOrgVerification, retry: false })
    if (!v || v.nextStep === 'none') return null

    const link = (text: string) => (
        <Link href="/verification" className="font-medium underline underline-offset-2">
            {text}
        </Link>
    )

    if (v.nextStep === 'in_review') {
        return <Notice tone="info">Your organisation’s documents are being checked, usually within a working day. Payments out open once they’re approved.</Notice>
    }
    if (v.request?.status === 'rejected') {
        return (
            <Notice tone="error">
                We couldn’t verify your organisation: {v.request.rejectionReason} {link('Send your documents again')}
            </Notice>
        )
    }
    return (
        <Notice tone="attention">
            Verify your organisation to make payments. You can already receive payments; topping up your wallet and paying from it open once your
            registration documents are approved. {link('Verify now')}
        </Notice>
    )
}
