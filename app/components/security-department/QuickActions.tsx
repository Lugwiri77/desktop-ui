import { CalendarIcon, ChartBarIcon, MapPinIcon, UserPlusIcon } from '@heroicons/react/24/outline'
import { LinkCard } from '../kastaem-kit'

/** Shortcuts on the security department's dashboard. */
export function QuickActions() {
  return (
      <section className="space-y-3">
        <h2 className="font-display text-base font-semibold text-ink">Shortcuts</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <LinkCard href="/dashboard/department/security/external/register" icon={UserPlusIcon} title="Register hired security" text="Add a contractor" />
          <LinkCard href="/dashboard/department/security/gates" icon={MapPinIcon} title="Assign a gate" text="Put staff on a gate" />
          <LinkCard href="/dashboard/department/security/shifts" icon={CalendarIcon} title="Add a shift" text="Schedule who is on when" />
          <LinkCard href="/dashboard/department/security/reports" icon={ChartBarIcon} title="Reports" text="Visits and incidents" />
        </div>
      </section>
  )
}


