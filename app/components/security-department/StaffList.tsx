/**
 * Security staff, internal or hired (external). The row menu offers only what the screen
 * passed a handler for. No 'use client': only rendered from client pages.
 */

import { useState } from 'react'
import { CalendarIcon, EllipsisVerticalIcon, KeyIcon, MapPinIcon, UserMinusIcon, UserPlusIcon } from '@heroicons/react/16/solid'
import { UsersIcon } from '@heroicons/react/24/outline'
import { Avatar } from '../avatar'
import { Badge } from '../badge'
import { Dropdown, DropdownButton, DropdownItem, DropdownLabel, DropdownMenu } from '../dropdown'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../table'
import { EmptyState, LoadingRows } from '../kastaem-kit'
import { ExternalSecurityStaff, InternalSecurityStaff } from '@/lib/security-api'
import { ResetPasswordModal } from './ResetPasswordModal'

type Staff = ExternalSecurityStaff | InternalSecurityStaff

interface StaffListProps {
  staff: Staff[]
  isLoading?: boolean
  isExternal?: boolean
  onResetPassword?: (staffId: string, staffName: string) => void
  onDeactivate?: (staffId: string, staffName: string) => void
  onReactivate?: (staffId: string) => void
  onAssignGate?: (staffId: string) => void
  onCreateShift?: (staffId: string) => void
}

const words = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
const menuIcon = 'size-4 shrink-0'

export function StaffList({ staff, isLoading = false, isExternal = false, onResetPassword, onDeactivate, onReactivate, onAssignGate, onCreateShift }: StaffListProps) {
  const [resetting, setResetting] = useState<{ id: string; name: string } | null>(null)

  if (isLoading) {
    return (
        <div className="card p-6">
          <LoadingRows />
        </div>
    )
  }
  if (staff.length === 0) {
    return (
        <div className="card">
          <EmptyState icon={UsersIcon} title="Nobody here yet" />
        </div>
    )
  }

  return (
      <>
        <div className="card px-6 py-2">
          <Table className="[--gutter:--spacing(6)]" bleed>
            <TableHead>
              <TableRow>
                <TableHeader>Name</TableHeader>
                <TableHeader>Contact</TableHeader>
                <TableHeader>Role</TableHeader>
                <TableHeader>Gate</TableHeader>
                {isExternal && <TableHeader>Source</TableHeader>}
                <TableHeader>Status</TableHeader>
                <TableHeader />
              </TableRow>
            </TableHead>
            <TableBody>
              {staff.map((m) => {
                const name = `${m.firstName} ${m.lastName}`
                const external = isExternal ? (m as ExternalSecurityStaff) : null
                return (
                    <TableRow key={m.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar src={m.profilePicUrl || undefined} initials={`${m.firstName[0] ?? ''}${m.lastName[0] ?? ''}`} className="size-9 bg-primary-soft text-primary" />
                          <div>
                            <p className="font-medium text-ink">{name}</p>
                            <p className="text-xs text-ink-faint">{m.badgeNumber ? `Badge ${m.badgeNumber}` : 'No badge'}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="text-ink">{m.workEmail}</p>
                        <p className="text-xs text-ink-faint">{m.phoneNumber}</p>
                      </TableCell>
                      <TableCell>
                        <Badge color="blue">{words(m.securityRole)}</Badge>
                      </TableCell>
                      <TableCell>
                        {m.assignedGate ? (
                            <span className="flex items-center gap-1.5 text-ink">
                        <MapPinIcon className="size-4 text-success" />
                              {words(m.assignedGate)}
                      </span>
                        ) : (
                            <span className="text-ink-faint">Not assigned</span>
                        )}
                      </TableCell>
                      {isExternal && <TableCell>{external && <Badge color={external.source === 'nominated' ? 'amber' : 'zinc'}>{words(external.source)}</Badge>}</TableCell>}
                      <TableCell>{m.isActive ? <Badge color="green">Active</Badge> : <Badge color="zinc">Inactive</Badge>}</TableCell>
                      <TableCell>
                        <div className="flex justify-end">
                          <Dropdown>
                            <DropdownButton plain aria-label={`Actions for ${name}`}>
                              <EllipsisVerticalIcon data-slot="icon" className="size-4" />
                            </DropdownButton>
                            <DropdownMenu anchor="bottom end">
                              {isExternal && onResetPassword && (
                                  <DropdownItem onClick={() => setResetting({ id: m.id, name })}>
                                    <KeyIcon data-slot="icon" className={menuIcon} />
                                    <DropdownLabel>Set a new password</DropdownLabel>
                                  </DropdownItem>
                              )}
                              {onAssignGate && (
                                  <DropdownItem onClick={() => onAssignGate(m.id)}>
                                    <MapPinIcon data-slot="icon" className={menuIcon} />
                                    <DropdownLabel>Assign a gate</DropdownLabel>
                                  </DropdownItem>
                              )}
                              {onCreateShift && (
                                  <DropdownItem onClick={() => onCreateShift(m.id)}>
                                    <CalendarIcon data-slot="icon" className={menuIcon} />
                                    <DropdownLabel>Add a shift</DropdownLabel>
                                  </DropdownItem>
                              )}
                              {m.isActive
                                  ? onDeactivate && (
                                  <DropdownItem onClick={() => onDeactivate(m.id, name)}>
                                    <UserMinusIcon data-slot="icon" className={menuIcon} />
                                    <DropdownLabel>Deactivate</DropdownLabel>
                                  </DropdownItem>
                              )
                                  : onReactivate && (
                                  <DropdownItem onClick={() => onReactivate(m.id)}>
                                    <UserPlusIcon data-slot="icon" className={menuIcon} />
                                    <DropdownLabel>Reactivate</DropdownLabel>
                                  </DropdownItem>
                              )}
                            </DropdownMenu>
                          </Dropdown>
                        </div>
                      </TableCell>
                    </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>

        {resetting && <ResetPasswordModal isOpen onClose={() => setResetting(null)} staffId={resetting.id} staffName={resetting.name} />}
      </>
  )
}


