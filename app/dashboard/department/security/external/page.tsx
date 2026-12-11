'use client'

/**
 * Guards: hired security staff with a sign-in for the gate app, for the Security
 * department's manager. Change a guard's role, or stop and restore their access.
 *
 * Fixed here: stopping access, restoring it, changing the gate and resetting passwords all
 * called operations the server doesn't have. Role, access and password changes now work;
 * gates are given by shifts.
 */

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon, UserPlusIcon } from '@heroicons/react/16/solid'
import { UserGroupIcon } from '@heroicons/react/24/outline'
import { resetGuardPassword, roleFromLabel, ROLE_LABEL, updateGuard, type ExternalSecurityStaff, type SecurityRole } from '@/lib/security-department-api'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../../../components/alert'
import { Badge } from '../../../../components/badge'
import { Button } from '../../../../components/button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../../components/dialog'
import { Description, Field, Label } from '../../../../components/fieldset'
import { Input, InputGroup } from '../../../../components/input'
import { Select } from '../../../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../components/table'
import { DesktopPage } from '../../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../../../components/kastaem-kit'
import { message } from '../../../../payments/payments-ui'
import { isSecurityManager, newPassword, passwordOk, useStaffNames } from '../security-ui'

export default function GuardsPage() {
    return <DesktopPage allow={isSecurityManager}>{() => <Guards />}</DesktopPage>
}

type View = 'active' | 'stopped'

function Guards() {
    const { external } = useStaffNames()
    const [view, setView] = useState<View>('active')
    const [search, setSearch] = useState('')
    const [editing, setEditing] = useState<ExternalSecurityStaff | null>(null)
    const [toggling, setToggling] = useState<ExternalSecurityStaff | null>(null)
    const [resetting, setResetting] = useState<ExternalSecurityStaff | null>(null)

    const all = external.data ?? []
    const active = all.filter((g) => g.isActive)
    const q = search.trim().toLowerCase()
    const shown = (view === 'active' ? active : all.filter((g) => !g.isActive))
        .filter((g) => !q || `${g.firstName} ${g.lastName} ${g.badgeNumber ?? ''} ${g.phoneNumber ?? ''} ${g.workEmail}`.toLowerCase().includes(q))
        .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`))

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Security department"
                title="Guards"
                description="Security staff who sign in to the gate app. Put them on gates under Gates and shifts."
                actions={
                    <Button className="btn-primary" href="/dashboard/department/security/external/register">
                        <UserPlusIcon data-slot="icon" className="size-4" />
                        Add a guard
                    </Button>
                }
            />

            {external.error && <Notice tone="error">{message(external.error, 'Couldn’t load the guards.')}</Notice>}

            <StatGrid
                loading={external.isLoading}
                items={[
                    { label: 'Active guards', value: active.length, onClick: () => setView('active') },
                    { label: 'Team leads', value: active.filter((g) => roleFromLabel(g.securityRole) === 'TEAM_LEAD').length },
                    { label: 'Security managers', value: active.filter((g) => roleFromLabel(g.securityRole) === 'SECURITY_MANAGER').length },
                    { label: 'Access stopped', value: all.length - active.length, onClick: () => setView('stopped') },
                ]}
            />

            <Panel>
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <Tabs<View>
                        value={view}
                        onChange={setView}
                        tabs={[
                            { id: 'active', label: 'Active', count: active.length },
                            { id: 'stopped', label: 'Access stopped', count: all.length - active.length },
                        ]}
                    />
                    <InputGroup className="sm:w-72">
                        <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, badge or phone" aria-label="Search" />
                    </InputGroup>
                </div>

                <div className="mt-4">
                    {external.isLoading ? (
                        <LoadingRows />
                    ) : !shown.length ? (
                        !external.error && (
                            <EmptyState
                                icon={UserGroupIcon}
                                title={q ? 'Nobody matches' : view === 'active' ? 'No guards yet' : 'Nobody here'}
                                text={view === 'active' && !q ? 'Add guards to give them a sign-in for the gate app.' : undefined}
                            />
                        )
                    ) : (
                        <Table bleed className="[--gutter:--spacing(6)]">
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Guard</TableHeader>
                                    <TableHeader>Badge</TableHeader>
                                    <TableHeader>Role</TableHeader>
                                    <TableHeader>Phone</TableHeader>
                                    <TableHeader>
                                        <span className="sr-only">Actions</span>
                                    </TableHeader>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {shown.map((g) => (
                                    <TableRow key={g.id}>
                                        <TableCell>
                                            <p className="font-medium text-ink">
                                                {g.firstName} {g.lastName}
                                            </p>
                                            <p className="text-xs text-ink-faint">{g.workEmail}</p>
                                        </TableCell>
                                        <TableCell className="font-mono text-sm text-ink">{g.badgeNumber || '—'}</TableCell>
                                        <TableCell>
                                            <Badge color={roleFromLabel(g.securityRole) === 'SECURITY_GUARD' ? 'zinc' : 'blue'}>{ROLE_LABEL[roleFromLabel(g.securityRole)]}</Badge>
                                        </TableCell>
                                        <TableCell className="tabular-nums text-ink-muted">{g.phoneNumber || '—'}</TableCell>
                                        <TableCell className="text-right whitespace-nowrap">
                                            {g.isActive && (
                                                <>
                                                    <Button plain onClick={() => setEditing(g)}>
                                                        Edit
                                                    </Button>
                                                    <Button plain onClick={() => setResetting(g)}>
                                                        Reset password
                                                    </Button>
                                                </>
                                            )}
                                            <Button plain onClick={() => setToggling(g)}>
                                                {g.isActive ? 'Stop access' : 'Restore access'}
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </Panel>

            {editing && <EditGuardDialog guard={editing} onClose={() => setEditing(null)} />}
            {toggling && <AccessAlert guard={toggling} onClose={() => setToggling(null)} />}
            {resetting && <ResetPasswordDialog guard={resetting} onClose={() => setResetting(null)} />}
        </div>
    )
}

function EditGuardDialog({ guard, onClose }: { guard: ExternalSecurityStaff; onClose: () => void }) {
    const qc = useQueryClient()
    const [role, setRole] = useState<SecurityRole>(roleFromLabel(guard.securityRole))
    const [phone, setPhone] = useState(guard.phoneNumber ?? '')
    const save = useMutation({
        mutationFn: () => {
            const p = phone.replace(/\s/g, '')
            if (!/^\+?\d{9,15}$/.test(p)) throw new Error('Enter a valid phone number, e.g. +254712345678.')
            return updateGuard(guard.id, { role, phoneNumber: p })
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['security-external-staff'] })
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>
                {guard.firstName} {guard.lastName}
            </DialogTitle>
            <DialogBody className="space-y-4">
                {save.error && <Notice tone="error">{message(save.error, 'Couldn’t save.')}</Notice>}
                <Field>
                    <Label>Role</Label>
                    <Select value={role} onChange={(e) => setRole(e.target.value as SecurityRole)}>
                        <option value="SECURITY_GUARD">Guard: scans visitors in and out</option>
                        <option value="TEAM_LEAD">Team lead: also resolves incidents</option>
                        <option value="SECURITY_MANAGER">Security manager: also decides for unreachable tenants and runs gates</option>
                    </Select>
                </Field>
                <Field>
                    <Label>Phone</Label>
                    <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                    <Description>Their sign-in email doesn’t change here.</Description>
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>
                    {save.isPending ? 'Saving…' : 'Save'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function AccessAlert({ guard, onClose }: { guard: ExternalSecurityStaff; onClose: () => void }) {
    const qc = useQueryClient()
    const stop = guard.isActive
    const toggle = useMutation({
        mutationFn: () => updateGuard(guard.id, { isActive: !stop }),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['security-external-staff'] })
            qc.invalidateQueries({ queryKey: ['security-overview'] })
            onClose()
        },
    })
    const name = `${guard.firstName} ${guard.lastName}`
    return (
        <Alert open onClose={onClose}>
            <AlertTitle>{stop ? `Stop ${name}’s access?` : `Restore ${name}’s access?`}</AlertTitle>
            <AlertDescription>
                {stop
                    ? 'They can’t sign in to the gate app any more, and can’t be put on new shifts. You can restore it later.'
                    : 'They can sign in to the gate app again with their existing password.'}
                {toggle.error && <span className="mt-2 block text-danger">{message(toggle.error, 'That didn’t work.')}</span>}
            </AlertDescription>
            <AlertActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color={stop ? 'red' : undefined} className={stop ? undefined : 'btn-primary'} onClick={() => toggle.mutate()} disabled={toggle.isPending}>
                    {stop ? 'Stop access' : 'Restore access'}
                </Button>
            </AlertActions>
        </Alert>
    )
}

function ResetPasswordDialog({ guard, onClose }: { guard: ExternalSecurityStaff; onClose: () => void }) {
    const [password, setPassword] = useState(newPassword)
    const [copied, setCopied] = useState(false)
    const reset = useMutation({
        mutationFn: () => {
            if (!passwordOk(password)) throw new Error('The password needs at least 10 characters, with letters and numbers.')
            return resetGuardPassword(guard.id, password)
        },
    })
    const name = `${guard.firstName} ${guard.lastName}`

    if (reset.isSuccess) {
        return (
            <Dialog open onClose={onClose}>
                <DialogTitle>New password for {name}</DialogTitle>
                <DialogBody className="space-y-4">
                    <p className="text-sm text-ink-muted">Give it to them in person. It isn’t shown again. They’ve been signed out of the gate app everywhere.</p>
                    <p className="flex items-center gap-2 font-mono text-lg text-ink">
                        {password}
                        <Button
                            plain
                            onClick={() =>
                                navigator.clipboard.writeText(password).then(
                                    () => setCopied(true),
                                    () => setCopied(false),
                                )
                            }
                        >
                            {copied ? 'Copied' : 'Copy'}
                        </Button>
                    </p>
                </DialogBody>
                <DialogActions>
                    <Button className="btn-primary" onClick={onClose}>
                        Done
                    </Button>
                </DialogActions>
            </Dialog>
        )
    }

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Reset {name}’s password?</DialogTitle>
            <DialogBody className="space-y-4">
                {reset.error && <Notice tone="error">{message(reset.error, 'Couldn’t reset the password.')}</Notice>}
                <p className="text-sm text-ink-muted">Their old password stops working and they’re signed out of the gate app on every device.</p>
                <Field>
                    <Label>New password</Label>
                    <div className="flex gap-2">
                        <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" autoComplete="new-password" />
                        <Button outline onClick={() => setPassword(newPassword())}>
                            New one
                        </Button>
                    </div>
                    <Description>At least 10 characters, with letters and numbers.</Description>
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="red" onClick={() => reset.mutate()} disabled={reset.isPending}>
                    {reset.isPending ? 'Resetting…' : 'Reset password'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
