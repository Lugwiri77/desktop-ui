'use client'

/**
 * Adverts: the organisation's adverts in the Kastaem apps. Administrators only (the
 * server refuses staff too). See app/components/adverts-manager.tsx.
 */

import { isAdministrator } from '@/lib/roles'
import { advertsApi } from '@/lib/adverts-api'
import { AdvertsManager } from '../components/adverts-manager'
import { DesktopPage } from '../components/desktop-page'
import { PageHeader } from '../components/kastaem-kit'

export default function AdvertsPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole)} elsewhere="/dashboard">
            {() => (
                <div className="space-y-6">
                    <PageHeader title="Adverts" description="Show your organisation in the Kastaem apps. Kastaem reviews each advert; you pay only once it’s approved." />
                    <AdvertsManager api={advertsApi} />
                </div>
            )}
        </DesktopPage>
    )
}
