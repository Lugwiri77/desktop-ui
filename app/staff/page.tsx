'use client'

/**
 * Everyone registered to the organisation. Administrators only.
 *
 * Edit changes a person's details; Roles sets what they may do. Administrators have every
 * permission by definition, so only staff get a Roles button.
 */

import { useRouter } from 'next/navigation'
import { ArrowPathIcon, PlusIcon, UsersIcon } from '@heroicons/react/16/solid'
import { isAdministrator } from '@/lib/roles'
import { useStaffList } from '@/lib/hooks/use-cached-api'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../components/kastaem-kit'
import { Avatar } from '../components/avatar'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'

export default function StaffPage() {
  return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Staff />}</DesktopPage>
}

function Staff() {
  const router = useRouter()
  const { data, isLoading, isError, error, refetch, isFetching } = useStaffList()
  const staff = data?.staff ?? []

  return (
      <div className="space-y-6">
        <PageHeader
            eyebrow="Organisation"
            title="Staff"
            description={staff.length > 0 ? `${staff.length} ${staff.length === 1 ? 'person' : 'people'} registered.` : undefined}
            actions={
              <>
                <Button outline onClick={() => refetch()} disabled={isFetching} aria-label="Refresh">
                  <ArrowPathIcon className={isFetching ? 'size-4 animate-spin' : 'size-4'} />
                </Button>
                <Button className="btn-primary" onClick={() => router.push('/staff/register')}>
                  <PlusIcon className="size-4" />
                  Register staff
                </Button>
              </>
            }
        />

        {isError && <Notice tone="error">{(error as Error)?.message || 'Could not load the staff list.'}</Notice>}

        <Panel>
          {isLoading ? (
              <LoadingRows rows={4} />
          ) : staff.length === 0 ? (
              <EmptyState
                  icon={UsersIcon}
                  title="Nobody registered yet"
                  text="Register your staff so they can sign in, receive visitors and use the desk."
                  action={
                    <Button className="btn-primary" onClick={() => router.push('/staff/register')}>
                      <PlusIcon className="size-4" />
                      Register staff
                    </Button>
                  }
              />
          ) : (
              <Table className="[--gutter:--spacing(5)]">
                <TableHead>
                  <TableRow>
                    <TableHeader>Name</TableHeader>
                    <TableHeader>Role</TableHeader>
                    <TableHeader>Department</TableHeader>
                    <TableHeader>Contact</TableHeader>
                    <TableHeader>Status</TableHeader>
                    <TableHeader className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {staff.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <Avatar
                                src={m.profile_pic_url}
                                initials={`${m.first_name.charAt(0)}${m.last_name.charAt(0)}`}
                                className="size-9 bg-primary-soft text-primary"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">
                                {[m.first_name, m.middle_name, m.last_name].filter(Boolean).join(' ')}
                              </p>
                              <p className="truncate text-xs text-ink-faint">@{m.username}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="text-ink">{m.designation || '—'}</p>
                          <p className="text-xs text-ink-faint">{m.staff_type === 'administrator' ? 'Administrator' : 'Staff'}</p>
                        </TableCell>
                        <TableCell className="text-ink-muted">{m.department || '—'}</TableCell>
                        <TableCell>
                          <a href={`mailto:${m.work_email}`} className="text-sm text-primary hover:underline">
                            {m.work_email}
                          </a>
                          <p className="text-xs text-ink-faint">{m.phone_number}</p>
                        </TableCell>
                        <TableCell>{m.is_active ? <Badge color="green">Active</Badge> : <Badge color="zinc">Inactive</Badge>}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <Button outline onClick={() => router.push(`/staff/edit?id=${m.id}`)}>
                              Edit
                            </Button>
                            {m.staff_type === 'staff' && (
                                <Button outline onClick={() => router.push(`/staff/roles?id=${m.id}`)}>
                                  Roles
                                </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                  ))}
                </TableBody>
              </Table>
          )}
        </Panel>
      </div>
  )
}


