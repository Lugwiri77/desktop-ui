'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { FullPageSpinner } from '../../components/kastaem-kit'

/** An older copy of the wallet screen. Everything it did (freezing included) is on /wallet. */
export default function PaymentsWalletPage() {
    const router = useRouter()
    useEffect(() => router.replace('/wallet'), [router])
    return <FullPageSpinner />
}
