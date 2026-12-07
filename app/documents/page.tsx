'use client'

/**
 * Documents. Not built yet, so this says so plainly instead of showing "--" figures and
 * category buttons that can't be pressed.
 */

import { DocumentTextIcon } from '@heroicons/react/24/outline'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, PageHeader, Panel } from '../components/kastaem-kit'

const COMING = ['Upload files and keep them in folders', 'Share with a department or a person', 'Contracts, policies and staff documents in one place']

export default function DocumentsPage() {
  return (
      <DesktopPage>
        {() => (
            <div className="space-y-6">
              <PageHeader title="Documents" description="Your organisation’s documents and files." />
              <Panel>
                <EmptyState icon={DocumentTextIcon} title="Coming soon" text="Document storage isn’t available yet." />
                <ul className="mx-auto grid max-w-2xl gap-2 border-t border-line-soft pt-5 text-sm text-ink-muted sm:grid-cols-3">
                  {COMING.map((c) => (
                      <li key={c} className="flex items-start gap-2">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                        {c}
                      </li>
                  ))}
                </ul>
              </Panel>
            </div>
        )}
      </DesktopPage>
  )
}

