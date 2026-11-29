'use client';

/**
 * Internal organisation chat (§16).
 *
 * The rooms an organisation runs for its own people — a department room, a standing
 * group, an announcement channel. Separate page from Customer Support because the other
 * party is different: there the counterpart is a customer and the work is a queue, here
 * everyone in the room is a colleague and it is an ordinary conversation.
 *
 * Desktop-first for the same reason the support console is: this is work done at a desk,
 * and the mobile apps already show these rooms in their room list because `GET /rooms`
 * returns them to participants.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MessagesSquare } from 'lucide-react';
import { ApplicationLayout } from '../components/application-layout';
import { Heading } from '../components/heading';
import { isAuthenticated } from '@/lib/api';
import { loadUserInfo, getUserRoleDisplayName, isAdministrator, UserInfo } from '@/lib/roles';
import { createLayoutUserInfo } from '@/lib/layout-utils';
import { OrgRoom } from '@/lib/org-chat-api';
import { AccountTypeWire } from '@/lib/chat-websocket';
import RoomList from './components/RoomList';
import RoomView from './components/RoomView';
import CreateRoomDialog from './components/CreateRoomDialog';

export default function TeamChatPage() {
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [selected, setSelected] = useState<OrgRoom | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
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

  if (!userInfo) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-sm text-zinc-500">Loading…</p>
      </div>
    );
  }

  const isAdmin = isAdministrator(userInfo.userRole);
  const logout = () => {
    localStorage.clear();
    router.push('/login');
  };

  const layout = (children: React.ReactNode) => (
    <ApplicationLayout
      userInfo={createLayoutUserInfo(userInfo)}
      onLogout={logout}
      roleDisplayName={getUserRoleDisplayName(userInfo.userRole)}
      isAdmin={isAdmin}
    >
      {children}
    </ApplicationLayout>
  );

  // Every endpoint here resolves the organisation from the caller's own employment
  // record, so an account with no organisation has no internal rooms and no way to
  // create one.
  if (!userInfo.organizationId) {
    return layout(
      <>
        <Heading>Team Chat</Heading>
        <p className="mt-3 text-sm text-zinc-500">
          This account is not linked to an organisation, so it has no internal rooms.
        </p>
      </>
    );
  }

  return layout(
    <>
      <div className="flex items-center justify-between">
        <Heading>Team Chat</Heading>
        <p className="text-sm text-zinc-500">
          {userInfo.organizationName ?? 'Your organisation'} · internal
        </p>
      </div>

      <div className="mt-4 flex h-[calc(100vh-12rem)] overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
        <RoomList
          selectedRoomId={selected?.id ?? null}
          onSelect={setSelected}
          // Creation is administrator-only server-side, so the button is not offered to
          // staff who would only get a 403 from it.
          canCreate={isAdmin}
          onCreate={() => setCreating(true)}
        />

        {selected ? (
          <RoomView
            // Keyed by room so switching remounts rather than carrying the previous
            // draft and scroll position across.
            key={selected.id}
            room={selected}
            currentUserId={userInfo.userId}
            isOrgAdmin={isAdmin}
            // Lowercased: the socket's Connect frame and participant rows both use the
            // database's account_type labels, not the PascalCase UI form.
            userType={userInfo.accountType.toLowerCase() as AccountTypeWire}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
            <MessagesSquare className="h-10 w-10 text-zinc-300 dark:text-zinc-700" />
            <p className="text-sm text-zinc-500">Select a room to open it.</p>
          </div>
        )}
      </div>

      {creating && (
        <CreateRoomDialog
          organizationId={userInfo.organizationId}
          // accountType, NOT organizationType. The server wants "Business" or
          // "Institution"; organizationType holds a subcategory string such as
          // "EducationalInstitution", which it would reject.
          accountType={userInfo.accountType}
          onClose={() => setCreating(false)}
          onCreated={(room) => {
            setCreating(false);
            setSelected(room);
          }}
        />
      )}
    </>
  );
}
