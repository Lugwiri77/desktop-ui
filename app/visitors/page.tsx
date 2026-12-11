'use client';

/**
 * Visitor management: the tabs a person's permissions allow (gate, customer care routing,
 * their own visitors), plus visit requests, approved visits and history for everyone.
 *
 * Fixed here: sign-out cleared only this computer's storage, leaving the session open on
 * the server.
 */

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getActiveVisitors, getVisitorStats, getMyVisitorAccess, asGranularPermissions } from '@/lib/visitor-management';
import { listVisitRequestsToReview } from '@/lib/visit-requests-api';
import { listApprovedVisitsAwaitingArrival } from '@/lib/desktop-visit-records-api';
import { isAdministrator, UserInfo } from '@/lib/roles';
import { DesktopPage } from '../components/desktop-page';
import { Notice, PageHeader, Tabs } from '../components/kastaem-kit';
import SecurityGate from './components/SecurityGate';
import CustomerCareRouting from './components/CustomerCareRouting';
import MyVisitors from './components/MyVisitors';
import VisitorDashboard from './components/VisitorDashboard';
import VisitRequestsReview from './components/VisitRequestsReview';
import ApprovedVisits, { APPROVED_VISITS_KEY } from './components/desktop-ApprovedVisits';
import VisitRequestHistory from './components/desktop-VisitRequestHistory';
import VisitApprovers from './components/VisitApprovers';

type Tab = 'dashboard' | 'requests' | 'approved' | 'history' | 'approvers' | 'security' | 'routing' | 'service';

export default function VisitorsPage() {
  return <DesktopPage>{(user) => <Visitors userInfo={user} />}</DesktopPage>;
}

function Visitors({ userInfo }: { userInfo: UserInfo }) {
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');

  // The signed-in person's own permissions. (This used `staffRbacRole`, which is for
  // administrators reading other people's, so everyone else got an error and no
  // permissions, and the page then asked for data they may not see.)
  const { data: access } = useQuery({
    queryKey: ['myVisitorAccess', userInfo.userId],
    queryFn: getMyVisitorAccess,
    staleTime: 60_000,
  });
  const permissions = access ? asGranularPermissions(access) : null;
  const canSeeLogs = !!access?.canViewVisitorLogs;
  const canSeeStats = !!access?.canViewVisitorAnalytics;

  // Who is inside right now. Asked for only by people allowed to see it; it was polled
  // for everyone, and refused every 30 seconds for anyone without the permission.
  const { data: activeVisitors = [] } = useQuery({
    queryKey: ['activeVisitors'],
    queryFn: () => getActiveVisitors(),
    enabled: canSeeLogs,
    refetchInterval: 30000,
  });

  const { data: stats } = useQuery({
    queryKey: ['visitorStats'],
    queryFn: getVisitorStats,
    enabled: canSeeStats,
    refetchInterval: 15000,
  });

  // Visit requests waiting for this person. The server decides who sees which: the host
  // or department manager, customer care for general reception, security for the optional
  // second step, administrators everything. Anybody may have some, so the tab is shown to
  // everyone and the count says whether it's worth opening.
  const { data: requestsToReview = [] } = useQuery({
    queryKey: ['visitRequestsToReview'],
    queryFn: listVisitRequestsToReview,
    refetchInterval: 30000,
  });

  // Approved visits not yet arrived. Same reach as the requests list; shared with the
  // dashboard's "Expected today" card and the Approved tab through the query key.
  const { data: approvedVisits = [] } = useQuery({
    queryKey: APPROVED_VISITS_KEY,
    queryFn: listApprovedVisitsAwaitingArrival,
    refetchInterval: 30000,
  });

  // Determine which tabs to show based on permissions
  const canAccessSecurity = permissions?.can_scan_visitor_entry || permissions?.can_scan_visitor_exit;
  const canAccessRouting = permissions?.can_route_visitors || permissions?.can_assign_visitor_destination;
  // Every member of staff: anyone can have a visitor sent to them by name. (This needed
  // "view assigned visitors", so a visitor routed to plain staff reached nobody.)
  // Administrators have no staff record to be sent visitors at.
  const canAccessService = !isAdministrator(userInfo.userRole);

  const isAdmin = isAdministrator(userInfo.userRole);

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'requests', label: 'Visit requests', count: requestsToReview.length || undefined },
    { id: 'approved', label: 'Approved, awaiting arrival', count: approvedVisits.length || undefined },
    { id: 'history', label: 'History' },
    ...(isAdmin ? [{ id: 'approvers' as Tab, label: 'Approvers' }] : []),
    ...(canAccessSecurity ? [{ id: 'security' as Tab, label: 'Security gate' }] : []),
    ...(canAccessRouting ? [{ id: 'routing' as Tab, label: 'Customer care', count: stats?.pendingRouting || undefined }] : []),
    ...(canAccessService ? [{ id: 'service' as Tab, label: 'My visitors' }] : []),
  ];

  return (
        <div className="space-y-6">
          <PageHeader title="Visitor management" description="Visit requests, who is expected, and the screens your permissions allow." />
          <Tabs<Tab> value={activeTab} onChange={setActiveTab} tabs={tabs} />
          <div>
            {activeTab === 'dashboard' && (
                <div className="space-y-6">
                  {/* Pre-visit arrivals: the counters below only count people already at the gate */}
                  <ApprovedVisits todayOnly />
                  {canSeeLogs || canSeeStats ? (
                      <VisitorDashboard
                          activeVisitors={activeVisitors}
                          stats={stats}
                          permissions={permissions}
                      />
                  ) : (
                      <Notice>
                        Who is on the premises right now is shown to security, reception and administrators.
                        Your visit requests, approved visits and history are in the tabs above.
                      </Notice>
                  )}
                </div>
            )}
            {activeTab === 'requests' && <VisitRequestsReview />}
            {activeTab === 'approved' && <ApprovedVisits />}
            {activeTab === 'history' && <VisitRequestHistory />}
            {activeTab === 'approvers' && isAdmin && <VisitApprovers isAdmin />}
            {activeTab === 'security' && canAccessSecurity && (
                <SecurityGate permissions={permissions} />
            )}
            {activeTab === 'routing' && canAccessRouting && (
                <CustomerCareRouting permissions={permissions} />
            )}
            {activeTab === 'service' && canAccessService && (
                <MyVisitors currentUserId={userInfo.userId} />
            )}
          </div>
        </div>
  );
}

