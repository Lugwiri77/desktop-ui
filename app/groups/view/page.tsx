'use client'

/**
 * One group: overview, members and its money.
 *
 * Fixed here:
 *   - Inviting, changing a role and approving a request all sent fields the server's
 *     inputs don't have (inviteeId; groupId on the other two), so every one failed.
 *   - "Admin" controls showed whenever anyone in the group was an admin, not only when
 *     you are. The server only lets the group's admins do these, so they now show to them.
 *   - Members were listed by raw ID; staff now show by name.
 *   - The Money and Activity tabs were "next phase" placeholders with buttons that did
 *     nothing. Money now lists the real contributions, withdrawals and loans.
 *   - The Edit button led to a page that doesn't exist.
 *   - alert() popups, which the desktop window may not show, are now notices.
 */

import { useIdParam } from '@/app/components/use-id-param'
import { useMemo, useState, Suspense } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckIcon, UserPlusIcon, XMarkIcon } from '@heroicons/react/16/solid'
import { BanknotesIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import {
    approveMembership,
    getGroup,
    getGroupContributions,
    getGroupLoans,
    getGroupMembers,
    getGroupStats,
    getGroupWithdrawals,
    GroupMemberRole,
    inviteMember,
    updateMemberRole,
    type GroupMember,
} from '@/lib/groups-api'
import { useStaffList } from '@/lib/hooks/use-cached-api'
import { AccountType, type UserInfo } from '@/lib/roles'
import { Badge } from '../../components/badge'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Select } from '../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../components/kastaem-kit'
import { GroupStatusBadge, groupTypeLabel } from '../group-ui'

type Tab = 'overview' | 'members' | 'money'

const ROLE_LABEL: Record<string, string> = {
    admin: 'Admin',
    chairperson: 'Chairperson',
    treasurer: 'Treasurer',
    secretary: 'Secretary',
    member: 'Member',
}
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ')

type Staff = { id: string; first_name: string; middle_name?: string; last_name: string; staff_type?: string; designation?: string }
const staffName = (s: Staff) => [s.first_name, s.last_name].filter(Boolean).join(' ')

function GroupPageBody() {
    return <DesktopPage>{(user) => <Group user={user} />}</DesktopPage>
}

function Group({ user }: { user: UserInfo }) {
    const id = useIdParam()
    const qc = useQueryClient()
    const [tab, setTab] = useState<Tab>('overview')
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
    const [inviting, setInviting] = useState(false)

    const group = useQuery({ queryKey: ['group', id], queryFn: () => getGroup(id) })
    const stats = useQuery({ queryKey: ['group', id, 'stats'], queryFn: () => getGroupStats(id) })
    const members = useQuery({ queryKey: ['group', id, 'members'], queryFn: () => getGroupMembers(id) })
    const staff = useStaffList()

    const names = useMemo(() => new Map(((staff.data?.staff ?? []) as Staff[]).map((s) => [s.id, staffName(s)])), [staff.data])
    const nameOf = (m: GroupMember) => (m.memberId === user.userId ? 'You' : names.get(m.memberId) ?? 'Member outside your staff')

    const all = members.data ?? []
    const pending = all.filter((m) => m.approvalStatus === 'pending')
    const active = all.filter((m) => m.approvalStatus === 'approved' && m.isActive)
    const iAmAdmin = active.some((m) => m.memberId === user.userId && m.role === GroupMemberRole.Admin)

    const done = (text: string) => {
        qc.invalidateQueries({ queryKey: ['group', id] })
        setNotice({ ok: true, text })
    }
    const failed = (fallback: string) => (e: unknown) => setNotice({ ok: false, text: message(e, fallback) })
    const check = (r: { success: boolean; message: string }) => {
        if (!r.success) throw new Error(r.message)
    }

    const changeRole = useMutation({
        mutationFn: (v: { memberId: string; newRole: GroupMemberRole }) => updateMemberRole(v).then(check),
        onSuccess: () => done('Role changed.'),
        onError: failed('Couldn’t change the role.'),
    })
    const decide = useMutation({
        mutationFn: (v: { memberId: string; approve: boolean }) => approveMembership(v).then(check),
        onSuccess: (_, v) => done(v.approve ? 'Request accepted.' : 'Request declined.'),
        onError: failed('Couldn’t answer the request.'),
    })

    if (group.isLoading)
        return (
            <Panel>
                <LoadingRows rows={5} />
            </Panel>
        )
    const g = group.data
    if (group.error || !g)
        return (
            <div className="space-y-6">
                <BackButton href="/groups">Groups</BackButton>
                <Panel>
                    <EmptyState icon={UserGroupIcon} title="This group isn’t available" text={message(group.error, 'It may have closed, or be private.')} />
                </Panel>
            </div>
        )

    const s = stats.data

    return (
        <div className="space-y-6">
            <BackButton href="/groups">Groups</BackButton>
            <PageHeader
                eyebrow={groupTypeLabel(g.groupType)}
                title={g.name}
                description={g.description}
                actions={
                    <div className="flex items-center gap-3">
                        <GroupStatusBadge status={g.status} />
                        {iAmAdmin && (
                            <Button className="btn-primary" onClick={() => setInviting(true)}>
                                <UserPlusIcon data-slot="icon" className="size-4" />
                                Add member
                            </Button>
                        )}
                    </div>
                }
            />

            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            <StatGrid
                loading={stats.isLoading}
                items={[
                    { label: 'Balance', value: formatCurrency(s?.currentBalance ?? g.currentBalance, 'KES') },
                    { label: 'Members', value: s?.activeMembers ?? g.currentMemberCount, hint: s?.pendingMembers ? `${s.pendingMembers} waiting to join` : undefined, onClick: () => setTab('members') },
                    { label: 'Contributed', value: formatCurrency(s?.totalContributions ?? '0', 'KES'), onClick: () => setTab('money') },
                    { label: 'Loans out', value: s?.activeLoans ?? 0, hint: s ? `${formatCurrency(s.totalLoansDisbursed, 'KES')} lent in all` : undefined, onClick: () => setTab('money') },
                ]}
            />

            <Tabs
                value={tab}
                onChange={setTab}
                tabs={[
                    { id: 'overview', label: 'Overview' },
                    { id: 'members', label: 'Members', count: pending.length || undefined },
                    { id: 'money', label: 'Money' },
                ]}
            />

            {tab === 'overview' && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Panel title="How the group runs">
                        <dl className="space-y-3 text-sm">
                            {[
                                ['Contribution', g.contributionAmount ? `${formatCurrency(g.contributionAmount, 'KES')}${g.contributionFrequency ? `, ${g.contributionFrequency.replace('-', ' ')}` : ''}` : 'Not set'],
                                ['Members', g.maxMembers ? `${g.currentMemberCount} of ${g.maxMembers}` : String(g.currentMemberCount)],
                                ['Joining', g.requiresApproval ? 'An admin accepts each request' : 'Open to anyone'],
                                ['Loans', g.allowLoans ? 'Members can borrow' : 'No loans'],
                                ['Visibility', g.isPublic ? 'Anyone can find it' : 'Invitation only'],
                                ['Meets', [g.meetingSchedule, g.location].filter(Boolean).join(', ') || '—'],
                                ['Started', day(g.createdAt)],
                            ].map(([k, v]) => (
                                <div key={k} className="flex justify-between gap-6">
                                    <dt className="text-ink-faint">{k}</dt>
                                    <dd className="text-right text-ink">{v}</dd>
                                </div>
                            ))}
                        </dl>
                    </Panel>
                    <Panel title="Rules">
                        {g.rules ? <p className="whitespace-pre-wrap text-sm text-ink">{g.rules}</p> : <p className="text-sm text-ink-muted">No rules written down yet.</p>}
                    </Panel>
                </div>
            )}

            {tab === 'members' && (
                <div className="space-y-6">
                    {members.error && <Notice tone="error">{message(members.error, 'Couldn’t load the members.')}</Notice>}

                    {iAmAdmin && pending.length > 0 && (
                        <Panel title="Asking to join">
                            <ul className="divide-y divide-line-soft">
                                {pending.map((m) => (
                                    <li key={m.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                        <div>
                                            <p className="text-sm font-medium text-ink">{nameOf(m)}</p>
                                            <p className="text-xs text-ink-faint">Asked {day(m.joinedAt)}</p>
                                        </div>
                                        <div className="flex gap-2">
                                            <Button plain disabled={decide.isPending} onClick={() => decide.mutate({ memberId: m.id, approve: false })}>
                                                <XMarkIcon data-slot="icon" className="size-4" />
                                                Decline
                                            </Button>
                                            <Button className="btn-primary" disabled={decide.isPending} onClick={() => decide.mutate({ memberId: m.id, approve: true })}>
                                                <CheckIcon data-slot="icon" className="size-4" />
                                                Accept
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    )}

                    <Panel title="Members">
                        {members.isLoading ? (
                            <LoadingRows />
                        ) : !active.length ? (
                            <p className="text-sm text-ink-muted">No members yet.</p>
                        ) : (
                            <Table bleed className="[--gutter:--spacing(6)]">
                                <TableHead>
                                    <TableRow>
                                        <TableHeader>Member</TableHeader>
                                        <TableHeader>Role</TableHeader>
                                        <TableHeader className="text-right">Contributed</TableHeader>
                                        <TableHeader className="text-right">Withdrawn</TableHeader>
                                        <TableHeader className="text-right">Loans (repaid)</TableHeader>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {active.map((m) => (
                                        <TableRow key={m.id}>
                                            <TableCell>
                                                <p className="font-medium text-ink">{nameOf(m)}</p>
                                                <p className="text-xs text-ink-faint">Joined {day(m.joinedAt)}</p>
                                            </TableCell>
                                            <TableCell>
                                                {iAmAdmin && m.memberId !== user.userId ? (
                                                    <Select
                                                        aria-label={`Role for ${nameOf(m)}`}
                                                        value={m.role}
                                                        disabled={changeRole.isPending}
                                                        onChange={(e) => changeRole.mutate({ memberId: m.id, newRole: e.target.value as GroupMemberRole })}
                                                    >
                                                        {Object.values(GroupMemberRole).map((r) => (
                                                            <option key={r} value={r}>
                                                                {ROLE_LABEL[r]}
                                                            </option>
                                                        ))}
                                                    </Select>
                                                ) : (
                                                    <Badge color={m.role === 'member' ? 'zinc' : 'blue'}>{ROLE_LABEL[m.role] ?? m.role}</Badge>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">{formatCurrency(m.totalContributed, 'KES')}</TableCell>
                                            <TableCell className="text-right tabular-nums">{formatCurrency(m.totalWithdrawn, 'KES')}</TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                {formatCurrency(m.totalLoansTaken, 'KES')}
                                                <span className="block text-xs text-ink-faint">{formatCurrency(m.totalLoansRepaid, 'KES')} repaid</span>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                    </Panel>
                </div>
            )}

            {tab === 'money' && <Money groupId={id} nameOf={(memberId) => (memberId === user.userId ? 'You' : names.get(memberId) ?? 'A member')} />}

            {inviting && (
                <InviteDialog
                    groupId={id}
                    user={user}
                    staff={(staff.data?.staff ?? []) as Staff[]}
                    already={new Set(all.map((m) => m.memberId))}
                    onClose={() => setInviting(false)}
                    onDone={(name) => {
                        setInviting(false)
                        done(`${name} added to the group.`)
                    }}
                />
            )}
        </div>
    )
}

function Money({ groupId, nameOf }: { groupId: string; nameOf: (memberId: string) => string }) {
    const contributions = useQuery({ queryKey: ['group', groupId, 'contributions'], queryFn: () => getGroupContributions(groupId, { limit: 50 }) })
    const withdrawals = useQuery({ queryKey: ['group', groupId, 'withdrawals'], queryFn: () => getGroupWithdrawals(groupId, { limit: 50 }) })
    const loans = useQuery({ queryKey: ['group', groupId, 'loans'], queryFn: () => getGroupLoans(groupId, { limit: 50 }) })

    const empty = (q: { isLoading: boolean; error: unknown; data?: unknown[] }, what: string) =>
        q.error ? <Notice tone="error">{message(q.error, `Couldn’t load ${what}.`)}</Notice> : q.isLoading ? <LoadingRows rows={3} /> : !q.data?.length ? <p className="text-sm text-ink-muted">No {what} yet.</p> : null

    return (
        <div className="space-y-6">
            <Notice tone="info">Members contribute, withdraw and borrow from the Kastaem app. Everything they do shows here.</Notice>

            <Panel title="Contributions">
                {empty(contributions, 'contributions') ?? (
                    <Table bleed className="[--gutter:--spacing(6)]">
                        <TableHead>
                            <TableRow>
                                <TableHeader>Member</TableHeader>
                                <TableHeader>Kind</TableHeader>
                                <TableHeader>Date</TableHeader>
                                <TableHeader>Status</TableHeader>
                                <TableHeader className="text-right">Amount</TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {contributions.data!.map((c) => (
                                <TableRow key={c.id}>
                                    <TableCell className="font-medium text-ink">{nameOf(c.memberId)}</TableCell>
                                    <TableCell>
                                        {label(c.contributionType)}
                                        {c.contributionPeriod && <span className="block text-xs text-ink-faint">{c.contributionPeriod}</span>}
                                    </TableCell>
                                    <TableCell>{day(c.contributedAt)}</TableCell>
                                    <TableCell>
                                        <StatusBadge status={c.status} />
                                    </TableCell>
                                    <TableCell className="text-right font-semibold tabular-nums">{formatCurrency(c.amount, 'KES')}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Panel>

            <div className="grid gap-6 xl:grid-cols-2">
                <Panel title="Withdrawals">
                    {empty(withdrawals, 'withdrawals') ?? (
                        <ul className="divide-y divide-line-soft">
                            {withdrawals.data!.map((w) => (
                                <li key={w.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium text-ink">
                                            {label(w.withdrawalType)}
                                            {w.memberId && <span className="font-normal text-ink-muted"> · {nameOf(w.memberId)}</span>}
                                        </p>
                                        <p className="truncate text-xs text-ink-faint">
                                            {day(w.requestedAt)} · {w.reason}
                                        </p>
                                    </div>
                                    <div className="shrink-0 text-right">
                                        <p className="font-semibold text-ink tabular-nums">{formatCurrency(w.amount, 'KES')}</p>
                                        <StatusBadge status={w.status} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>

                <Panel title="Loans">
                    {empty(loans, 'loans') ?? (
                        <ul className="divide-y divide-line-soft">
                            {loans.data!.map((l) => (
                                <li key={l.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium text-ink">{nameOf(l.borrowerMemberId)}</p>
                                        <p className="text-xs text-ink-faint">
                                            {formatCurrency(l.loanAmount, 'KES')} at {l.interestRate}% over {l.loanTermMonths} months · due {day(l.dueDate)}
                                        </p>
                                    </div>
                                    <div className="shrink-0 text-right">
                                        <p className="font-semibold text-ink tabular-nums">{formatCurrency(l.outstandingBalance, 'KES')}</p>
                                        <p className="text-xs text-ink-faint">left to pay</p>
                                        <StatusBadge status={l.status} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>
            </div>

            {!contributions.isLoading && !withdrawals.isLoading && !loans.isLoading && !contributions.data?.length && !withdrawals.data?.length && !loans.data?.length && (
                <EmptyState icon={BanknotesIcon} title="No money has moved yet" text="Contributions, withdrawals and loans appear here once members start using the group." />
            )}
        </div>
    )
}

function StatusBadge({ status }: { status: string }) {
    const color = ({ completed: 'green', paid: 'green', approved: 'blue', disbursed: 'blue', active: 'blue', pending: 'amber', failed: 'red', rejected: 'red', defaulted: 'red', reversed: 'zinc', written_off: 'zinc' } as const)[status] ?? 'zinc'
    return <Badge color={color}>{label(status)}</Badge>
}

/**
 * Add one of the organisation's staff to the group. The server takes the member's type
 * (business or institution, staff or administrator) with the id, so it comes from the
 * staff record and the signed-in account.
 */
function InviteDialog({
                          groupId,
                          user,
                          staff,
                          already,
                          onClose,
                          onDone,
                      }: {
    groupId: string
    user: UserInfo
    staff: Staff[]
    already: Set<string>
    onClose: () => void
    onDone: (name: string) => void
}) {
    const choices = staff.filter((s) => !already.has(s.id))
    const [memberId, setMemberId] = useState(choices[0]?.id ?? '')
    const [role, setRole] = useState<GroupMemberRole>(GroupMemberRole.Member)

    const invite = useMutation({
        mutationFn: async () => {
            const person = choices.find((s) => s.id === memberId)
            if (!person) throw new Error('Pick someone to add.')
            const org = user.accountType === AccountType.Institution ? 'institution' : 'business'
            const kind = person.staff_type === 'administrator' ? 'administrator' : 'staff'
            const r = await inviteMember({ groupId, memberId, memberType: `${org}_${kind}`, role })
            if (!r.success) throw new Error(r.message)
            return staffName(person)
        },
        onSuccess: onDone,
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Add a member</DialogTitle>
            <DialogDescription>Anyone on your staff can be added. They can leave the group from the Kastaem app.</DialogDescription>
            <DialogBody>
                {invite.error && (
                    <Notice tone="error" className="mb-4">
                        {message(invite.error, 'Couldn’t add them.')}
                    </Notice>
                )}
                {choices.length === 0 ? (
                    <p className="text-sm text-ink-muted">Everyone on your staff is already in this group.</p>
                ) : (
                    <FieldGroup>
                        <Field>
                            <Label>Person</Label>
                            <Select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                                {choices.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {staffName(s)}
                                        {s.designation ? `, ${s.designation}` : ''}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field>
                            <Label>Role</Label>
                            <Select value={role} onChange={(e) => setRole(e.target.value as GroupMemberRole)}>
                                {Object.values(GroupMemberRole).map((r) => (
                                    <option key={r} value={r}>
                                        {ROLE_LABEL[r]}
                                    </option>
                                ))}
                            </Select>
                            <Description>Officials can be changed later.</Description>
                        </Field>
                    </FieldGroup>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={!choices.length || invite.isPending} onClick={() => invite.mutate()}>
                    {invite.isPending ? 'Adding…' : 'Add to group'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

/** useIdParam reads the query string, which needs a Suspense boundary in the static export. */
export default function GroupPage() {
    return (
        <Suspense>
            <GroupPageBody />
        </Suspense>
    )
}
