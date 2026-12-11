'use client'

/**
 * The signed-in person's own details, as the server gave them at sign-in, with the way
 * to change their password and to sign out. Read-only: names, contact details and roles
 * are changed by the organisation's administrator (Staff), not here.
 */

import { ArrowRightStartOnRectangleIcon } from '@heroicons/react/16/solid'
import { getAccountTypeDisplayName, getUserRoleDisplayName } from '@/lib/roles'
import { Avatar } from '../components/avatar'
import { Button } from '../components/button'
import { DesktopPage, useSignOut } from '../components/desktop-page'
import { PageHeader, Panel } from '../components/kastaem-kit'
import { ChangePassword } from './change-password'

const STAFF_ROLES: Record<string, string> = {
    Administrator: 'Administrator',
    CEO: 'Chief executive',
    HRManager: 'HR manager',
    ITAdministrator: 'IT administrator',
    DepartmentManager: 'Department manager',
    Staff: 'Staff',
}

export default function ProfilePage() {
    const signOut = useSignOut()
    return (
        <DesktopPage>
            {(u) => {
                const rows: [string, string | undefined][] = [
                    ['Username', u.username],
                    ['Email', u.email],
                    ['Account', `${getUserRoleDisplayName(u.userRole)} · ${getAccountTypeDisplayName(u.accountType)}`],
                    ['Organisation', u.organizationName],
                    ['Role', u.staffRole ? STAFF_ROLES[u.staffRole] ?? u.staffRole : undefined],
                    ['Department', u.department],
                ]
                return (
                    <div className="space-y-6">
                        <PageHeader title="My profile" description="Your details at your organisation." />
                        <div className="grid gap-6 lg:grid-cols-3">
                            <Panel className="lg:col-span-2">
                                <div className="mb-6 flex items-center gap-4">
                                    <Avatar
                                        src={u.profilePicUrl}
                                        initials={(u.username || '?').slice(0, 2).toUpperCase()}
                                        className="size-14"
                                        alt=""
                                    />
                                    <div className="min-w-0">
                                        <p className="truncate font-display text-lg font-semibold text-ink">{u.username}</p>
                                        <p className="truncate text-sm text-ink-muted">{u.email}</p>
                                    </div>
                                </div>
                                <dl className="divide-y divide-line-soft text-sm">
                                    {rows
                                        .filter(([, v]) => v)
                                        .map(([k, v]) => (
                                            <div key={k} className="flex justify-between gap-6 py-3">
                                                <dt className="text-ink-muted">{k}</dt>
                                                <dd className="text-right text-ink">{v}</dd>
                                            </div>
                                        ))}
                                </dl>
                                <p className="mt-5 text-sm text-ink-muted">
                                    To change your name, contact details, role or department, ask your organisation’s administrator.
                                </p>
                            </Panel>
                            <Panel title="Sign-in">
                                <ChangePassword onChanged={signOut} />
                                <div className="mt-6 flex flex-col gap-3 border-t border-line-soft pt-5">
                                    <Button plain onClick={signOut}>
                                        <ArrowRightStartOnRectangleIcon data-slot="icon" className="size-4" />
                                        Sign out
                                    </Button>
                                </div>
                            </Panel>
                        </div>
                    </div>
                )
            }}
        </DesktopPage>
    )
}
