'use client'

/**
 * The first screen after sign-in. It sends people who have a better home there:
 *   front-desk staff → Reception, department managers → their department,
 *   property administrators → Property management.
 * Everyone else sees figures that are real (schools' come from the server) and links to
 * the screens they can use. No placeholder numbers.
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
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
import { logout, isAuthenticated } from '@/lib/api'
import { departmentManagerHome } from '@/lib/department-home'
import { getMyVisitorAccess, isFrontDesk } from '@/lib/visitor-management'
import { loadUserInfo, isAdministrator, getUserRoleDisplayName, getAccountTypeDisplayName, isAllowedUser, UserInfo } from '@/lib/roles'
import { createLayoutUserInfo } from '@/lib/layout-utils'
import { graphql } from '@/lib/graphql'
import { ApplicationLayout } from '../components/application-layout'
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
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null)
  const [stats, setStats] = useState<InstitutionStatistics | null>(null)
  const [statsError, setStatsError] = useState(false)

  useEffect(() => {
    if (!isAuthenticated()) return router.replace('/login')
    const info = loadUserInfo()
    if (!info || !isAllowedUser(info.userRole)) {
      localStorage.clear()
      return router.replace('/login')
    }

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
            else setUserInfo(info)
          })
      return () => {
        cancelled = true
      }
    }

    if (info.realEstateBusinessSubcategory) return router.replace('/property-management')
    setUserInfo(info)
  }, [router])

  const isSchool = userInfo?.organizationType === 'EducationalInstitution'

  useEffect(() => {
    if (!userInfo?.organizationId || !isSchool) return
    graphql<{ getInstitutionStatistics: InstitutionStatistics }>(INSTITUTION_STATISTICS, { institutionId: userInfo.organizationId })
        .then((r) => setStats(r.getInstitutionStatistics))
        .catch((e: unknown) => {
          setStatsError(true)
          console.error('Institution statistics failed:', e instanceof Error ? e.message : String(e))
        })
  }, [userInfo, isSchool])

  const handleLogout = async () => {
    try {
      await logout()
    } catch {
      localStorage.clear()
    }
    router.push('/login')
  }

  if (!userInfo) return <FullPageSpinner />

  const admin = isAdministrator(userInfo.userRole)
  const layoutUser = createLayoutUserInfo(userInfo)
  const sub = layoutUser.educationalInstitutionSubcategory ?? ''
  const higher = sub === 'University' || sub === 'College'

  return (
      <ApplicationLayout userInfo={layoutUser} onLogout={handleLogout} roleDisplayName={getUserRoleDisplayName(userInfo.userRole)} isAdmin={admin}>
        <div className="space-y-8">
          <PageHeader
              eyebrow={getAccountTypeDisplayName(userInfo.accountType)}
              title={layoutUser.organizationName ? `Welcome, ${layoutUser.organizationName}` : 'Welcome'}
              description={`Signed in as ${getUserRoleDisplayName(userInfo.userRole)}.`}
          />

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
      </ApplicationLayout>
  )
}


