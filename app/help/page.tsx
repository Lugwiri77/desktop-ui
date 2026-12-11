'use client'

/**
 * Guides for administrators setting up their organisation.
 *
 * Fixed here: sign-out cleared only this computer's storage, leaving the session open on
 * the server; "Need more help?" pointed at system logs and database documentation, which an
 * organisation's administrator doesn't have, and at a support page that doesn't exist.
 */

import { AcademicCapIcon, BuildingOfficeIcon, ShieldCheckIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { isAdministrator } from '@/lib/roles'
import { DesktopPage } from '../components/desktop-page'
import { LinkCard, Notice, PageHeader } from '../components/kastaem-kit'

const GUIDES = [
    { href: '/help/roles-permissions', icon: AcademicCapIcon, title: 'Roles and permissions', text: 'Staff roles, fine-grained permissions, and how to give them out.' },
    { href: '/help/departments', icon: BuildingOfficeIcon, title: 'Departments', text: 'Organising departments and choosing their managers.' },
    { href: '/help/ceo-secretary-setup', icon: UserGroupIcon, title: 'CEO and secretaries', text: 'Setting up the CEO and secretaries for each department.' },
    { href: '/help/auto-routing', icon: ShieldCheckIcon, title: 'Visitor routing', text: 'How visitors are sent from the gate to the right person.' },
]

export default function HelpPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole)}>
            {() => (
                <div className="space-y-6">
                    <PageHeader title="Help" description="Guides for setting up your organisation." />
                    <Notice>New here? Start with roles and permissions: everything else builds on who can do what.</Notice>
                    <div className="grid gap-4 sm:grid-cols-2">
                        {GUIDES.map((g) => (
                            <LinkCard key={g.href} {...g} />
                        ))}
                    </div>
                </div>
            )}
        </DesktopPage>
    )
}
