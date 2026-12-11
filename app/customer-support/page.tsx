'use client';

/**
 * Customer support console (§15).
 *
 * Desktop-only by design: triaging a queue of threads is a desk job, and mobile carries
 * only the customer side of the same conversation.
 *
 * A "channel" here is not one room — it is the set of per-customer `customer_support`
 * rooms this organisation has. Each row in the queue is one customer's thread.
 */

import { useState } from 'react';
import { MessagesSquare } from 'lucide-react';
import { isAdministrator, UserInfo } from '@/lib/roles';
import { SupportThread } from '@/lib/support-api';
import { useSupportAccess } from '@/lib/hooks/use-support-access';
import { DesktopPage } from '../components/desktop-page';
import { EmptyState, LoadingRows, PageHeader, Tabs } from '../components/kastaem-kit';
import ThreadQueue, { QueueView } from './components/ThreadQueue';
import ThreadView from './components/ThreadView';
import DeskSettings from './components/DeskSettings';

type Tab = 'inbox' | 'settings';

// Sign-out used to clear only this computer's storage, leaving the session open on the server.
export default function CustomerSupportPage() {
  return <DesktopPage>{(user) => <Support user={user} />}</DesktopPage>;
}

function Support({ user: userInfo }: { user: UserInfo }) {
  const [tab, setTab] = useState<Tab>('inbox');
  const [view, setView] = useState<QueueView>('unassigned');
  const [selected, setSelected] = useState<SupportThread | null>(null);
  const isAdmin = isAdministrator(userInfo.userRole);

  // Every support endpoint resolves the organisation from the caller's own staff record,
  // so a missing organizationId means this account is not attached to one — there is no
  // desk to show and no sensible fallback.
  if (!userInfo.organizationId) {
    return (
        <div className="space-y-6">
          <PageHeader title="Customer support" />
          <div className="card">
            <EmptyState icon={MessagesSquare} title="No support desk" text="This account isn’t linked to an organisation, so it has no support desk." />
          </div>
        </div>
    );
  }

  return <SupportConsole userInfo={userInfo} isAdmin={isAdmin} tab={tab} setTab={setTab}
                         view={view} setView={setView} selected={selected} setSelected={setSelected} />;
}

/**
 * Split from the page so the access check runs inside the layout, which is what renders
 * the sidebar the check also drives.
 */
function SupportConsole({ userInfo, isAdmin, tab, setTab, view, setView, selected, setSelected }: {
  userInfo: UserInfo;
  isAdmin: boolean;
  tab: Tab;
  setTab: (t: Tab) => void;
  view: QueueView;
  setView: (v: QueueView) => void;
  selected: SupportThread | null;
  setSelected: (t: SupportThread | null) => void;
}) {
  const { isAgent, isLoading } = useSupportAccess(userInfo.userId, isAdmin);

  if (isLoading) {
    return <LoadingRows />;
  }

  // Reached by URL rather than the menu, which is hidden for them. Says who to ask
  // rather than just refusing.
  if (!isAgent) {
    return (
        <div className="space-y-6">
          <PageHeader title="Customer support" />
          <div className="card">
            <EmptyState
                icon={MessagesSquare}
                title="You’re not on the support desk"
                text={`An administrator at ${userInfo.organizationName ?? 'your organisation'} can add you to the support desk.`}
            />
          </div>
        </div>
    );
  }

  return (
      <div className="space-y-6">
        <PageHeader title="Customer support" description="Customers’ questions to your organisation. Each thread is one customer." />
        <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'inbox', label: 'Inbox' },
              { id: 'settings', label: 'Desk' },
            ]}
        />

        {tab === 'settings' ? (
            <DeskSettings organizationId={userInfo.organizationId!} isAdmin={isAdmin} currentUserId={userInfo.userId} />
        ) : (
            <div className="card flex h-[calc(100vh-16rem)] overflow-hidden p-0">
              <ThreadQueue
                  view={view}
                  onViewChange={setView}
                  selectedRoomId={selected?.room_id ?? null}
                  onSelect={setSelected}
              />

              {selected ? (
                  <ThreadView
                      // Keyed by room so switching threads remounts rather than carrying the
                      // previous draft and scroll position across.
                      key={selected.room_id}
                      thread={selected}
                      currentUserId={userInfo.userId}
                      isAdmin={isAdmin}
                      onChanged={setSelected}
                  />
              ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                    <MessagesSquare className="size-10 text-ink-faint" />
                    <p className="text-sm text-ink-muted">Choose a thread to read it.</p>
                  </div>
              )}
            </div>
        )}
      </div>
  );
}



