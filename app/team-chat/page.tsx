'use client'

/**
 * Internal organisation chat (§16): a department's room, a standing group, an
 * announcement channel. Everyone in a room is a colleague, so it is an ordinary
 * conversation, unlike Customer Support where the other side is a customer and the work
 * is a queue.
 *
 * Mobile shows these rooms too, because `GET /rooms` returns them to their members.
 */

import { useState } from 'react'
import { ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline'
import { isAdministrator, UserInfo } from '@/lib/roles'
import { OrgRoom } from '@/lib/org-chat-api'
import { AccountTypeWire } from '@/lib/chat-websocket'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, PageHeader, Panel } from '../components/kastaem-kit'
import RoomList from './components/RoomList'
import RoomView from './components/RoomView'
import CreateRoomDialog from './components/CreateRoomDialog'

export default function TeamChatPage() {
  return <DesktopPage>{(user) => <TeamChat user={user} />}</DesktopPage>
}

function TeamChat({ user }: { user: UserInfo }) {
  const [selected, setSelected] = useState<OrgRoom | null>(null)
  const [creating, setCreating] = useState(false)
  const isAdmin = isAdministrator(user.userRole)

  // Every endpoint here finds the organisation from the caller's employment record, so an
  // account with no organisation has no rooms and can't make one
  if (!user.organizationId) {
    return (
        <div className="space-y-6">
          <PageHeader title="Team chat" />
          <Panel>
            <EmptyState icon={ChatBubbleLeftRightIcon} title="No organisation" text="This account isn’t linked to an organisation, so it has no internal rooms." />
          </Panel>
        </div>
    )
  }

  return (
      <div className="space-y-6">
        <PageHeader title="Team chat" description={`${user.organizationName ?? 'Your organisation'} · internal rooms`} />

        <div className="card flex h-[calc(100dvh-13rem)] min-h-[28rem] overflow-hidden p-0">
          <RoomList
              selectedRoomId={selected?.id ?? null}
              onSelect={setSelected}
              // Only administrators may create rooms; the server refuses anyone else
              canCreate={isAdmin}
              onCreate={() => setCreating(true)}
          />

          {selected ? (
              <RoomView
                  // Keyed by room so switching starts clean instead of carrying the last draft over
                  key={selected.id}
                  room={selected}
                  currentUserId={user.userId}
                  isOrgAdmin={isAdmin}
                  // Lower case: the socket and the participant rows use the database's labels
                  userType={user.accountType.toLowerCase() as AccountTypeWire}
              />
          ) : (
              <div className="flex flex-1 items-center justify-center">
                <EmptyState icon={ChatBubbleLeftRightIcon} title="Choose a room" text="Pick a room on the left to read and write in it." />
              </div>
          )}
        </div>

        <CreateRoomDialog
            open={creating}
            organizationId={user.organizationId}
            // accountType ("Business" or "Institution"), not organizationType, which holds a
            // subcategory such as "EducationalInstitution" that the server rejects here
            accountType={user.accountType}
            onClose={() => setCreating(false)}
            onCreated={(room) => {
              setCreating(false)
              setSelected(room)
            }}
        />
      </div>
  )
}


