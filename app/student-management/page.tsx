'use client'

import dynamic from 'next/dynamic'
import { isEducationInstitution } from '@/lib/roles'
import { DesktopPage } from '../components/desktop-page'
import { LoadingRows, PageHeader } from '../components/kastaem-kit'

// Client-only: the section uses browser-only components
const StudentManagementSection = dynamic(() => import('../components/institution/StudentManagementSection'), {
  ssr: false,
  loading: () => <LoadingRows rows={4} />,
})

/** Students of an educational institution. Other organisations go back to the dashboard. */
export default function StudentManagementPage() {
  return (
      <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>
        {(user) => (
            <div className="space-y-6">
              <PageHeader title="Students" description="Registration, guardians and enrolment." />
              <StudentManagementSection institutionId={user.organizationId || ''} organizationType={user.organizationType} />
            </div>
        )}
      </DesktopPage>
  )
}


