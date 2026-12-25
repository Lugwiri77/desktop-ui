/**
 * The desktop frame: sidebar, account menu and the page. The sidebar is built from one
 * list of links, each saying who sees it, so the rules sit in one place:
 *
 *   - Front-desk staff work from Reception, so they get no Dashboard or Visitor Management
 *     link (both would be the same screens twice).
 *   - A department manager's Dashboard is their department's (Security has its own screens).
 *   - Customer Support only for agents; Settings, money and staff only for administrators.
 *
 * The props are unchanged, so every page that uses the layout keeps working.
 */

import { usePathname } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import {
  AcademicCapIcon,
  BanknotesIcon,
  BookOpenIcon,
  BuildingOffice2Icon,
  CakeIcon,
  BuildingOfficeIcon,
  CalendarIcon,
  ChartBarIcon,
  ChatBubbleLeftEllipsisIcon,
  ChatBubbleLeftRightIcon,
  CheckCircleIcon,
  ClipboardDocumentCheckIcon,
  ClipboardDocumentListIcon,
  Cog6ToothIcon,
  CreditCardIcon,
  DocumentDuplicateIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  HeartIcon,
  QrCodeIcon,
  HomeIcon,
  InboxArrowDownIcon,
  KeyIcon,
  MagnifyingGlassIcon,
  MapIcon,
  MapPinIcon,
  NewspaperIcon,
  QuestionMarkCircleIcon,
  ReceiptPercentIcon,
  MegaphoneIcon,
  HomeModernIcon,
  ScaleIcon,
  IdentificationIcon,
  ShieldCheckIcon,
  SquaresPlusIcon,
  TicketIcon,
  TruckIcon,
  UserGroupIcon,
  UsersIcon,
  VideoCameraIcon,
  WalletIcon,
} from '@heroicons/react/20/solid'
import {
  ArrowRightStartOnRectangleIcon,
  ChevronUpIcon,
  Cog8ToothIcon,
  ShieldCheckIcon as ShieldSmallIcon,
  UserIcon,
} from '@heroicons/react/16/solid'
import { Avatar } from './avatar'
import { Dropdown, DropdownButton, DropdownDivider, DropdownItem, DropdownLabel, DropdownMenu } from './dropdown'
import { Navbar, NavbarItem, NavbarSection, NavbarSpacer } from './navbar'
import {
  Sidebar,
  SidebarBody,
  SidebarFooter,
  SidebarHeader,
  SidebarHeading,
  SidebarItem,
  SidebarLabel,
  SidebarSection,
  SidebarSpacer,
} from './sidebar'
import { SidebarLayout } from './sidebar-layout'
import { Logo } from './logo'
import { isEducationInstitution, AccountType, loadUserInfo } from '@/lib/roles'
import { useSupportAccess } from '@/lib/hooks/use-support-access'
import { getMyVisitorAccess, isFrontDesk } from '@/lib/visitor-management'
import { departmentManagerHome, isSecurityDepartment } from '@/lib/department-home'
import { staysApi } from '@/lib/stays-api'
import { transportApi } from '@/lib/transport-api'
import { foodApi } from '@/lib/food-api'
import { deliveryApi } from '@/lib/delivery-api'

interface LayoutUser {
  username: string
  email: string
  profilePicUrl?: string
  logoUrl?: string
  organizationName?: string
  accountType: string
  organizationType?: string
  isAdministrator: boolean
  staffRole?: string
  department?: string
  educationalInstitutionSubcategory?: string
  realEstateBusinessSubcategory?: string
}

interface ApplicationLayoutProps {
  children: React.ReactNode
  userInfo: LayoutUser
  onLogout: () => void
  roleDisplayName?: string
  isAdmin?: boolean
}

type IconType = React.ComponentType<React.SVGProps<SVGSVGElement>>

/** Everything the link rules need to know about the person signed in. */
interface Who {
  u: LayoutUser
  admin: boolean
  education: boolean
  realEstate: boolean
  manager: boolean
  security: boolean
  frontDesk: boolean
  canRoute: boolean
  supportAgent: boolean
  managerHome: string
  /** A business that hosts places to stay, or may ask to (real estate, accommodation) */
  stays: boolean
  /** A public transport operator, or a Transportation → Public transit business that may ask */
  transport: boolean
  /** A restaurant selling on Kastaem, or a Food & beverage business that may ask */
  food: boolean
  /** A courier firm (Transportation → Courier or Trucking), approved or not yet */
  deliveries: boolean
}

interface NavLink {
  href: string
  label: string
  icon: IconType
  /** Paths that also mark this link as current (defaults to the link and below). */
  match?: (path: string) => boolean
  show?: (w: Who) => boolean
}

interface NavGroup {
  heading?: string
  show?: (w: Who) => boolean
  links: NavLink[]
}

const PRIMARY = ['PrimarySchool', 'Primary']
const SECONDARY = ['SecondarySchool', 'Secondary']
const exact = (href: string) => (p: string) => p === href

const NAV: NavGroup[] = [
  {
    links: [
      {
        href: '/dashboard',
        label: 'Dashboard',
        icon: HomeIcon,
        match: exact('/dashboard'),
        show: (w) => !w.frontDesk && !w.manager && !w.education,
      },
      { href: '/education', label: 'Dashboard', icon: HomeIcon, match: exact('/education'), show: (w) => !w.frontDesk && !w.manager && w.education },
      { href: '/visitors', label: 'Visitors', icon: UserGroupIcon, show: (w) => !w.frontDesk },
      { href: '/reception', label: 'Reception', icon: InboxArrowDownIcon, show: (w) => w.canRoute },
      { href: '/team-chat', label: 'Team chat', icon: ChatBubbleLeftEllipsisIcon, show: (w) => w.u.accountType !== 'Personal' },
      { href: '/meetings', label: 'Meetings', icon: VideoCameraIcon, show: (w) => w.u.accountType !== 'Personal' },
      { href: '/appointments', label: 'Appointments', icon: CalendarIcon },
      { href: '/events', label: 'Events', icon: TicketIcon },
      { href: '/customer-support', label: 'Customer support', icon: ChatBubbleLeftRightIcon, show: (w) => w.supportAgent },
      { href: '/work-trips', label: 'Work trips', icon: MapIcon },
    ],
  },
  {
    heading: 'School',
    show: (w) => w.education,
    links: [
      { href: '/student-management', label: 'Students', icon: UsersIcon, show: (w) => w.admin },
      { href: '/education/security-gate', label: 'Student check-in', icon: ShieldCheckIcon, show: (w) => w.security || w.admin },
      { href: '/education/attendance', label: 'Attendance', icon: ClipboardDocumentCheckIcon },
      { href: '/education/transport', label: 'School transport', icon: TruckIcon },
      { href: '/education/classes', label: 'Classes', icon: UserGroupIcon, show: (w) => w.admin },
      {
        href: '/education/timetable',
        label: 'Timetable',
        icon: CalendarIcon,
        show: (w) => [...PRIMARY, ...SECONDARY].includes(w.u.educationalInstitutionSubcategory ?? ''),
      },
      { href: '/education/library', label: 'Library', icon: BookOpenIcon },
      { href: '/education/diary', label: 'Diary', icon: NewspaperIcon, show: (w) => PRIMARY.includes(w.u.educationalInstitutionSubcategory ?? '') },
    ],
  },
  {
    heading: 'Property',
    show: (w) => w.realEstate,
    links: [
      { href: '/dashboard/real-estate/properties', label: 'Properties', icon: BuildingOffice2Icon, show: (w) => w.admin },
      { href: '/dashboard/real-estate/units', label: 'Units', icon: SquaresPlusIcon, show: (w) => w.admin },
      { href: '/dashboard/real-estate/tenants', label: 'Tenants', icon: KeyIcon, show: (w) => w.admin },
      { href: '/property-management/rent-automation', label: 'Rent automation', icon: CalendarIcon, show: (w) => w.admin },
      { href: '/dashboard/real-estate/approvals', label: 'Approvals', icon: CheckCircleIcon },
      {
        href: '/dashboard/real-estate/pre-registrations',
        label: 'Pre-registrations',
        icon: ClipboardDocumentCheckIcon,
        show: (w) => w.admin || w.security,
      },
      { href: '/dashboard/real-estate/parking', label: 'Parking', icon: TruckIcon, show: (w) => w.admin || w.security },
    ],
  },
  {
    heading: 'Money',
    show: (w) => w.admin,
    links: [
      { href: '/payments', label: 'Payments', icon: BanknotesIcon, match: exact('/payments') },
      { href: '/wallet', label: 'Wallet', icon: WalletIcon },
      { href: '/payouts', label: 'Payouts', icon: BanknotesIcon },
      { href: '/payments/accounts', label: 'Payment accounts', icon: CreditCardIcon },
      { href: '/payments/invoices', label: 'Invoices', icon: DocumentDuplicateIcon },
      { href: '/payments/transactions', label: 'Transactions', icon: ClipboardDocumentListIcon },
      { href: '/payments/arrears', label: 'Arrears', icon: ReceiptPercentIcon },
      { href: '/payments/reconciliation', label: 'Reconciliation', icon: ScaleIcon },
      { href: '/adverts', label: 'Adverts', icon: MegaphoneIcon },
      { href: '/school-fees', label: 'School fees', icon: AcademicCapIcon, show: (w) => w.education },
      { href: '/church-giving', label: 'Giving', icon: HeartIcon, match: exact('/church-giving'), show: (w) => /church|religious/i.test(w.u.organizationType ?? '') },
      { href: '/church-giving/funds', label: 'Giving funds and QR', icon: QrCodeIcon, show: (w) => /church|religious/i.test(w.u.organizationType ?? '') },
    ],
  },
  {
    // Staff check guests in, so this isn't under Money (administrators only)
    heading: 'Hosting',
    show: (w) => w.stays,
    links: [{ href: '/stays', label: 'Places to stay', icon: HomeModernIcon }],
  },
  {
    // Matatus, buses, shuttles: dispatch and parcel staff work here too
    heading: 'Public transport',
    show: (w) => w.transport,
    links: [{ href: '/transport', label: 'Public transport', icon: TruckIcon }],
  },
  {
    // Restaurants, cafés, fast food: kitchen staff take orders here too
    heading: 'Food',
    show: (w) => w.food,
    links: [{ href: '/food', label: 'Food orders', icon: CakeIcon }],
  },
  {
    // Courier firms: riders, deliveries, earnings
    heading: 'Deliveries',
    show: (w) => w.deliveries,
    links: [{ href: '/deliveries', label: 'Deliveries', icon: TruckIcon }],
  },
  {
    // Churches, mosques, temples: members, services, notices, prayer (staff by permission)
    heading: 'Congregation',
    show: (w) => /church|religious/i.test(w.u.organizationType ?? ''),
    links: [{ href: '/congregation', label: 'Congregation', icon: UserGroupIcon }],
  },
  {
    heading: 'Groups',
    show: (w) => w.admin || w.u.staffRole === 'ITAdministrator',
    links: [
      { href: '/groups', label: 'My groups', icon: UserGroupIcon, match: (p) => p === '/groups' || (p.startsWith('/groups/') && !p.startsWith('/groups/discover')) },
      { href: '/campaigns', label: 'Fundraising', icon: HeartIcon },
      { href: '/groups/discover', label: 'Discover groups', icon: MagnifyingGlassIcon },
    ],
  },
  {
    heading: 'Security department',
    // Its manager, and the administrator (who answers for it and may have no manager)
    show: (w) => w.admin || (w.manager && isSecurityDepartment(w.u.department)),
    links: [
      { href: '/dashboard/department/security', label: 'Overview', icon: ChartBarIcon, match: (p) => p === '/dashboard/department/security' },
      { href: '/dashboard/department/security/gates', label: 'Gates and shifts', icon: ShieldCheckIcon },
      { href: '/dashboard/department/security/incidents', label: 'Incidents', icon: ExclamationTriangleIcon },
      { href: '/dashboard/department/security/external', label: 'Guards', icon: UserGroupIcon },
      { href: '/dashboard/department/security/internal', label: 'Department staff', icon: UsersIcon },
    ],
  },
  {
    heading: 'Organisation',
    links: [
      { href: '/staff', label: 'Staff', icon: UsersIcon, show: (w) => w.admin },
      { href: '/departments', label: 'Departments', icon: BuildingOfficeIcon, show: (w) => w.admin },
      { href: '/locations', label: 'Locations and gates', icon: MapPinIcon, show: (w) => w.admin },
      { href: '/reports', label: 'Reports', icon: ChartBarIcon },
      { href: '/documents', label: 'Documents', icon: DocumentTextIcon },
      { href: '/verification', label: 'Verification', icon: IdentificationIcon, show: (w) => w.admin },
      { href: '/settings', label: 'Settings', icon: Cog6ToothIcon, show: (w) => w.admin },
    ],
  },
  {
    heading: 'Help',
    show: (w) => w.admin,
    links: [
      { href: '/help', label: 'Guides', icon: QuestionMarkCircleIcon, match: exact('/help') },
      { href: '/help/roles-permissions', label: 'Roles and permissions', icon: AcademicCapIcon },
      { href: '/help/ceo-secretary-setup', label: 'CEO and secretary setup', icon: BookOpenIcon },
    ],
  },
]

// Catalyst sizes slot icons itself; the explicit size keeps them right regardless
const navIcon = 'size-5 shrink-0'
const menuIcon = 'size-4 shrink-0'

function AccountMenu({ onLogout, admin, anchor }: { onLogout: () => void; admin: boolean; anchor: 'top start' | 'bottom end' }) {
  return (
      <DropdownMenu className="min-w-64" anchor={anchor}>
        <DropdownItem href="/profile">
          <UserIcon data-slot="icon" className={menuIcon} />
          <DropdownLabel>My profile</DropdownLabel>
        </DropdownItem>
        {admin && (
            <DropdownItem href="/settings">
              <Cog8ToothIcon data-slot="icon" className={menuIcon} />
              <DropdownLabel>Settings</DropdownLabel>
            </DropdownItem>
        )}
        <DropdownDivider />
        <DropdownItem href="/privacy-policy">
          <ShieldSmallIcon data-slot="icon" className={menuIcon} />
          <DropdownLabel>Privacy policy</DropdownLabel>
        </DropdownItem>
        <DropdownDivider />
        <DropdownItem onClick={onLogout}>
          <ArrowRightStartOnRectangleIcon data-slot="icon" className={menuIcon} />
          <DropdownLabel>Sign out</DropdownLabel>
        </DropdownItem>
      </DropdownMenu>
  )
}

const initials = (name: string) =>
    name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]!.toUpperCase())
        .join('') || '?'

export function ApplicationLayout({ children, userInfo, onLogout, roleDisplayName, isAdmin }: ApplicationLayoutProps) {
  const pathname = usePathname() ?? ''
  const userId = loadUserInfo()?.userId

  const supportAccess = useSupportAccess(userId, !!isAdmin)
  // Same query key as the visitor screens, so it's one request shared across the app
  const { data: visitorAccess } = useQuery({
    queryKey: ['myVisitorAccess', userId],
    queryFn: getMyVisitorAccess,
    enabled: !!userId,
    staleTime: 60_000,
    retry: false,
  })

  // Same query key as the Places to stay page
  const business = userInfo.accountType === 'Business'
  const { data: staysStatus } = useQuery({
    queryKey: ['stays', 'status'],
    queryFn: staysApi.status,
    enabled: business,
    staleTime: 5 * 60_000,
    retry: false,
  })

  // Same query key as the Public transport page
  const { data: transportStatus } = useQuery({
    queryKey: ['transport', 'status'],
    queryFn: transportApi.status,
    enabled: business,
    staleTime: 5 * 60_000,
    retry: false,
  })

  // Same query key as the Food orders page
  const { data: foodStatus } = useQuery({
    queryKey: ['food', 'status'],
    queryFn: foodApi.status,
    enabled: business,
    staleTime: 5 * 60_000,
    retry: false,
  })

  // Same query key as the Deliveries page
  const { data: firmStatus } = useQuery({
    queryKey: ['deliveries', 'status'],
    queryFn: deliveryApi.status,
    enabled: business,
    staleTime: 5 * 60_000,
    retry: false,
  })

  const who: Who = {
    u: userInfo,
    admin: userInfo.isAdministrator,
    education: isEducationInstitution(userInfo.accountType as AccountType, userInfo.organizationType),
    realEstate: !!userInfo.realEstateBusinessSubcategory,
    manager: userInfo.staffRole === 'DepartmentManager',
    security: userInfo.staffRole === 'Security' || userInfo.department === 'Security',
    frontDesk: isFrontDesk(visitorAccess),
    canRoute: !!visitorAccess?.canRouteVisitors,
    supportAgent: supportAccess.isAgent,
    managerHome: departmentManagerHome(userInfo.department),
    stays: business && !!(staysStatus?.enabled || staysStatus?.eligible),
    transport: business && !!(transportStatus?.enabled || transportStatus?.eligible),
    food: business && !!(foodStatus?.enabled || foodStatus?.eligible),
    deliveries: business && !!firmStatus?.eligible,
  }

  // A department manager's Dashboard points at their department
  const groups = NAV.map((g) =>
      g.heading
          ? g
          : {
            ...g,
            links: [
              {
                href: who.managerHome,
                label: 'Dashboard',
                icon: HomeIcon,
                match: (p: string) => p.startsWith('/dashboard/department') || p.startsWith('/dashboard/my-department'),
                show: (w: Who) => w.manager && !w.frontDesk,
              },
              ...g.links,
            ],
          },
  )

  const isCurrent = (l: NavLink) => (l.match ? l.match(pathname) : pathname === l.href || pathname.startsWith(`${l.href}/`))

  return (
      <SidebarLayout
          navbar={
            <Navbar>
              <Logo className="h-8 text-primary" />
              <NavbarSpacer />
              <NavbarSection>
                <Dropdown>
                  <DropdownButton as={NavbarItem} aria-label="Account">
                    <Avatar src={userInfo.profilePicUrl || undefined} initials={initials(userInfo.username)} className="bg-primary text-white" square />
                  </DropdownButton>
                  <AccountMenu onLogout={onLogout} admin={who.admin} anchor="bottom end" />
                </Dropdown>
              </NavbarSection>
            </Navbar>
          }
          sidebar={
            <Sidebar>
              <SidebarHeader>
                <div className="flex min-h-9 items-center px-2">
                  {userInfo.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={userInfo.logoUrl} alt={userInfo.organizationName ?? 'Organisation logo'} className="h-8 max-w-44 object-contain" />
                  ) : userInfo.organizationName ? (
                      <span className="truncate font-display text-base font-semibold text-primary">{userInfo.organizationName}</span>
                  ) : (
                      <Logo className="h-9 text-primary" />
                  )}
                </div>
              </SidebarHeader>

              <SidebarBody>
                {groups
                    .filter((g) => !g.show || g.show(who))
                    .map((g, gi) => {
                      const links = g.links.filter((l) => !l.show || l.show(who))
                      if (!links.length) return null
                      return (
                          <SidebarSection key={g.heading ?? gi}>
                            {g.heading && <SidebarHeading>{g.heading}</SidebarHeading>}
                            {links.map((l) => {
                              const current = isCurrent(l)
                              return (
                                  <SidebarItem key={l.href + l.label} href={l.href} current={current} className={clsx(current && '[&_[data-slot=icon]]:!fill-primary')}>
                                    <l.icon data-slot="icon" className={navIcon} />
                                    <SidebarLabel className={clsx(current && 'text-primary')}>{l.label}</SidebarLabel>
                                  </SidebarItem>
                              )
                            })}
                          </SidebarSection>
                      )
                    })}

                <SidebarSpacer />

              </SidebarBody>

              <SidebarFooter className="max-lg:hidden">
                <Dropdown>
                  <DropdownButton as={SidebarItem}>
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar
                      src={userInfo.profilePicUrl || undefined}
                      initials={initials(userInfo.username)}
                      className="size-9 bg-primary text-white"
                      square
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm/5 font-medium text-ink">{userInfo.username}</span>
                    <span className="block truncate text-xs/5 font-normal text-ink-faint">{roleDisplayName ?? userInfo.email}</span>
                  </span>
                </span>
                    <ChevronUpIcon data-slot="icon" className="size-4 shrink-0" />
                  </DropdownButton>
                  <AccountMenu onLogout={onLogout} admin={who.admin} anchor="top start" />
                </Dropdown>
              </SidebarFooter>
            </Sidebar>
          }
      >
        {children}
      </SidebarLayout>
  )
}

