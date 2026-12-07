'use client'

/**
 * Reports. Not built yet: one honest panel listing what's planned, instead of six cards
 * with six disabled "Coming soon" buttons.
 */

import { ChartBarIcon } from '@heroicons/react/24/outline'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LinkCard, PageHeader, Panel } from '../components/kastaem-kit'
import { BanknotesIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { isAdministrator } from '@/lib/roles'

const PLANNED = [
  ['Staff', 'Headcount, attendance and activity'],
  ['Money', 'Collections, invoices and arrears'],
  ['Departments', 'Visits and workload by department'],
  ['Audit log', 'Who changed what, and when'],
  ['Custom', 'Choose the figures and the period'],
  ['Export', 'PDF, Excel and CSV'],
]

export default function ReportsPage() {
  return (
      <DesktopPage>
        {(user) => (
            <div className="space-y-6">
              <PageHeader title="Reports" description="Figures about your organisation, ready to read and download." />
              <Panel>
                <EmptyState icon={ChartBarIcon} title="Coming soon" text="Reports aren’t available yet. These are planned:" />
                <dl className="mx-auto grid max-w-3xl gap-x-8 gap-y-3 border-t border-line-soft pt-5 sm:grid-cols-2 lg:grid-cols-3">
                  {PLANNED.map(([name, text]) => (
                      <div key={name}>
                        <dt className="text-sm font-medium text-ink">{name}</dt>
                        <dd className="text-sm text-ink-muted">{text}</dd>
                      </div>
                  ))}
                </dl>
              </Panel>
              <div className="grid gap-4 md:grid-cols-2">
                <LinkCard href="/visitors" icon={UserGroupIcon} title="Visitor figures" text="Today’s visitors are on the Visitors screen" />
                {isAdministrator(user.userRole) && <LinkCard href="/payments" icon={BanknotesIcon} title="Payment figures" text="Collections and arrears are under Payments" />}
              </div>
            </div>
        )}
      </DesktopPage>
  )
}

