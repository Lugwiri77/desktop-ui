'use client';

import { useQuery } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ApplicationLayout } from '../components/application-layout';
import { Heading } from '../components/heading';
import { getActiveVisitors, getVisitorStats, getMyVisitorAccess, asGranularPermissions } from '@/lib/visitor-management';
import { listVisitRequestsToReview } from '@/lib/visit-requests-api';
import { listApprovedVisitsAwaitingArrival } from '@/lib/desktop-visit-records-api';
import { isAuthenticated } from '@/lib/api';
import { loadUserInfo, getUserRoleDisplayName, isAdministrator, UserInfo } from '@/lib/roles';
import { createLayoutUserInfo } from '@/lib/layout-utils';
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
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');

  useEffect(() => {
    // Check authentication
    if (!isAuthenticated()) {
      router.push('/login');
      return;
    }

    const info = loadUserInfo();
    if (!info) {
      router.push('/login');
      return;
    }

    setUserInfo(info);
  }, [router]);

  // The signed-in person's own permissions. (This used `staffRbacRole`, which is for
  // administrators reading other people's, so everyone else got an error and no
  // permissions, and the page then asked for data they may not see.)
  const { data: access } = useQuery({
    queryKey: ['myVisitorAccess', userInfo?.userId],
    queryFn: getMyVisitorAccess,
    enabled: !!userInfo,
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
    enabled: !!userInfo,
    refetchInterval: 30000,
  });

  // Approved visits not yet arrived. Same reach as the requests list; shared with the
  // dashboard's "Expected today" card and the Approved tab through the query key.
  const { data: approvedVisits = [] } = useQuery({
    queryKey: APPROVED_VISITS_KEY,
    queryFn: listApprovedVisitsAwaitingArrival,
    enabled: !!userInfo,
    refetchInterval: 30000,
  });

  // Determine which tabs to show based on permissions
  const canAccessSecurity = permissions?.can_scan_visitor_entry || permissions?.can_scan_visitor_exit;
  const canAccessRouting = permissions?.can_route_visitors || permissions?.can_assign_visitor_destination;
  // Every member of staff: anyone can have a visitor sent to them by name. (This needed
  // "view assigned visitors", so a visitor routed to plain staff reached nobody.)
  // Administrators have no staff record to be sent visitors at.
  const canAccessService = !!userInfo && !isAdministrator(userInfo.userRole);

  const handleLogout = async () => {
    localStorage.clear();
    router.push('/login');
  };

  if (!userInfo) {
    return (
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-gray-600">Loading...</div>
        </div>
    );
  }

  const isAdmin = isAdministrator(userInfo.userRole);
  const roleDisplayName = getUserRoleDisplayName(userInfo.userRole);

  const tabClass = (tab: Tab) =>
      `${
          activeTab === tab
              ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
              : 'border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-300'
      } relative whitespace-nowrap border-b-2 px-1 py-4 text-sm font-medium`;

  return (
      <ApplicationLayout
          userInfo={createLayoutUserInfo(userInfo)}
          onLogout={handleLogout}
          roleDisplayName={roleDisplayName}
          isAdmin={isAdmin}
      >
        <div className="mx-auto max-w-7xl">
          <Heading>Visitor Management</Heading>
          <div className="mt-6 border-b border-zinc-950/10 dark:border-white/10">
            <nav className="-mb-px flex space-x-8 overflow-x-auto">
              <button onClick={() => setActiveTab('dashboard')} className={tabClass('dashboard')}>
                Dashboard
              </button>

              <button onClick={() => setActiveTab('requests')} className={tabClass('requests')}>
                Visit requests
                {requestsToReview.length > 0 && (
                    <span className="ml-2 inline-flex items-center justify-center rounded-full bg-indigo-600 px-2 py-1 text-xs font-bold text-white">
                {requestsToReview.length}
              </span>
                )}
              </button>

              <button onClick={() => setActiveTab('approved')} className={tabClass('approved')}>
                Approved, awaiting arrival
                {approvedVisits.length > 0 && (
                    <span className="ml-2 inline-flex items-center justify-center rounded-full bg-green-600 px-2 py-1 text-xs font-bold text-white">
                {approvedVisits.length}
              </span>
                )}
              </button>

              <button onClick={() => setActiveTab('history')} className={tabClass('history')}>
                History
              </button>

              {isAdmin && (
                  <button onClick={() => setActiveTab('approvers')} className={tabClass('approvers')}>
                    Approvers
                  </button>
              )}

              {canAccessSecurity && (
                  <button onClick={() => setActiveTab('security')} className={tabClass('security')}>
                    Security Gate
                  </button>
              )}

              {canAccessRouting && (
                  <button onClick={() => setActiveTab('routing')} className={tabClass('routing')}>
                    Customer Care
                    {stats && stats.pendingRouting > 0 && (
                        <span className="ml-2 inline-flex items-center justify-center rounded-full bg-amber-500 px-2 py-1 text-xs font-bold text-white">
                  {stats.pendingRouting}
                </span>
                    )}
                  </button>
              )}

              {canAccessService && (
                  <button onClick={() => setActiveTab('service')} className={tabClass('service')}>
                    My visitors
                  </button>
              )}
            </nav>
          </div>

          <div className="mt-6">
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
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        Who is on the premises right now is shown to security, reception and administrators.
                        Your visit requests, approved visits and history are in the tabs above.
                      </p>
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
                <MyVisitors currentUserId={userInfo!.userId} />
            )}
          </div>
        </div>
      </ApplicationLayout>
  );
}

