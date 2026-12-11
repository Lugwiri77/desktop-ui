'use client'

/**
 * The first screen after sign-in. It sends people who have a better home there:
 *   front-desk staff → Reception, department managers → their department,
 *   property administrators → Property management.
 * Everyone else sees figures that are real (schools' come from the server) and links to
 * the screens they can use. No placeholder numbers.
 *
 * Guards go to the gate screen. They used to have their stored sign-in wiped and land on the
 * sign-in page, with their session still open on the server.
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import {
  BanknotesIcon,
  BuildingOfficeIcon,
  CalendarIcon,
  ChatBubbleLeftEllipsisIcon,
  MapPinIcon,
  UserGroupIcon,
  UsersIcon,
  VideoCameraIcon,
} from '@heroicons/react/24/outline'
import { isAuthenticated } from '@/lib/api'
import { departmentManagerHome } from '@/lib/department-home'
import { getMyVisitorAccess, isFrontDesk } from '@/lib/visitor-management'
import { loadUserInfo, isAdministrator, getUserRoleDisplayName, getAccountTypeDisplayName, isAllowedUser, UserInfo } from '@/lib/roles'
import { createLayoutUserInfo } from '@/lib/layout-utils'
import { graphql } from '@/lib/graphql'
import { DesktopPage } from '../components/desktop-page'
import { VerifyBanner } from '../components/verify-banner'
import { FullPageSpinner, LinkCard, Notice, PageHeader, StatGrid } from '../components/kastaem-kit'

interface InstitutionStatistics {
  totalStudents: number
  studentsCheckedIn: number
  pendingApprovals: number
  todaysActivities: number
}

const INSTITUTION_STATISTICS = `
  query GetInstitutionStatistics($institutionId: String!) {
    getInstitutionStatistics(institutionId: $institutionId) {
      totalStudents
      studentsCheckedIn
      pendingApprovals
      todaysActivities
    }
  }
`

const SUBCATEGORY_NAME: Record<string, string> = {
  PrimarySchool: 'Primary school',
  SecondarySchool: 'Secondary school',
  University: 'University',
  College: 'College',
  VocationalSchool: 'Vocational school',
  SpecialEducation: 'Special education',
  OnlineLearningPlatform: 'Online learning',
  LanguageSchool: 'Language school',
}

export default function DashboardPage() {
  const router = useRouter()
  // Whether this person stays here; decided before anything is drawn, so nobody sees the
  // dashboard flash before being sent to their own home screen.
  const [stays, setStays] = useState(false)

  useEffect(() => {
    if (!isAuthenticated()) return router.replace('/login')
    if (localStorage.getItem('security_staff_info')) return router.replace('/security-gate')
    const info = loadUserInfo()
    if (!info || !isAllowedUser(info.userRole)) return router.replace('/login')

    if (!isAdministrator(info.userRole)) {
      // Front desk → Reception; department managers → their department
      let cancelled = false
      getMyVisitorAccess()
          .then(isFrontDesk)
          .catch(() => false)
          .then((frontDesk) => {
            if (cancelled) return
            if (frontDesk) router.replace('/reception')
            else if (info.staffRole === 'DepartmentManager') router.replace(departmentManagerHome(info.department))
            else setStays(true)
          })
      return () => {
        cancelled = true
      }
    }

    if (info.realEstateBusinessSubcategory) return router.replace('/property-management')
    setStays(true)
  }, [router])

  if (!stays) return <FullPageSpinner />
  return <DesktopPage>{(user) => <Home userInfo={user} />}</DesktopPage>
}

function Home({ userInfo }: { userInfo: UserInfo }) {
  const isSchool = userInfo.organizationType === 'EducationalInstitution'
  const admin = isAdministrator(userInfo.userRole)

  const { data: stats, isError: statsError } = useQuery({
    queryKey: ['institutionStatistics', userInfo.organizationId],
    queryFn: () =>
        graphql<{ getInstitutionStatistics: InstitutionStatistics }>(INSTITUTION_STATISTICS, { institutionId: userInfo.organizationId })
            .then((r) => r.getInstitutionStatistics),
    enabled: admin && isSchool && !!userInfo.organizationId,
  })

  const layoutUser = createLayoutUserInfo(userInfo)
  const sub = layoutUser.educationalInstitutionSubcategory ?? ''
  const higher = sub === 'University' || sub === 'College'

  return (
        <div className="space-y-8">
          <PageHeader
              eyebrow={getAccountTypeDisplayName(userInfo.accountType)}
              title={layoutUser.organizationName ? `Welcome, ${layoutUser.organizationName}` : 'Welcome'}
              description={`Signed in as ${getUserRoleDisplayName(userInfo.userRole)}.`}
          />

          {admin && <VerifyBanner />}

          {admin && isSchool && (
              <>
                {statsError ? (
                    <Notice tone="error">Couldn’t load today’s figures. They’ll appear next time you open the dashboard.</Notice>
                ) : (
                    <StatGrid
                        loading={!stats}
                        items={[
                          { label: 'Students', value: stats?.totalStudents ?? 0, hint: 'Registered', tone: 'primary' },
                          { label: 'In today', value: stats?.studentsCheckedIn ?? 0, hint: 'Checked in', tone: 'success' },
                          {
                            label: 'Waiting for approval',
                            value: stats?.pendingApprovals ?? 0,
                            hint: higher ? 'Student approvals' : 'Pick-up requests',
                            tone: 'warning',
                          },
                          { label: 'Movements today', value: stats?.todaysActivities ?? 0, hint: 'Check-ins and check-outs' },
                        ]}
                    />
                )}
                {sub && (
                    <Notice>
                      <strong>{SUBCATEGORY_NAME[sub] ?? sub} features are on.</strong>{' '}
                      {higher
                          ? 'Students register a next of kin as an emergency contact; there is no pick-up and drop-off.'
                          : 'Students register with guardians, who get app access when their email matches. Pick-up and drop-off need approval.'}
                    </Notice>
                )}
              </>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {admin ? (
                <>
                  <LinkCard href="/staff" icon={UsersIcon} title="Staff" text="Register staff and give them roles" />
                  <LinkCard href="/departments" icon={BuildingOfficeIcon} title="Departments" text="Organise your teams" />
                  <LinkCard href="/visitors" icon={UserGroupIcon} title="Visitors" text="Who is expected, and who is in" />
                  <LinkCard href="/payments" icon={BanknotesIcon} title="Payments" text="Invoices, transactions and arrears" />
                  <LinkCard href="/locations" icon={MapPinIcon} title="Locations and gates" text="Where visitors check in" />
                  <LinkCard href="/meetings" icon={VideoCameraIcon} title="Meetings" text="What’s on today across your rooms" />
                </>
            ) : (
                <>
                  <LinkCard href="/visitors" icon={UserGroupIcon} title="Visitors" text="The visitor screens your role allows" />
                  <LinkCard href="/team-chat" icon={ChatBubbleLeftEllipsisIcon} title="Team chat" text="Your department’s rooms" />
                  <LinkCard href="/meetings" icon={VideoCameraIcon} title="Meetings" text="What you’re in today" />
                  <LinkCard href="/appointments" icon={CalendarIcon} title="Appointments" text="Time booked with you" />
                </>
            )}
          </div>

          {!admin && <Notice>Some screens depend on your role. Ask your administrator if you need access to more.</Notice>}
        </div>
  )
}


