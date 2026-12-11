'use client'

/**
 * The Security department's own employees, for its manager. Hiring, roles and leaving are
 * handled by the administrator under Staff; this is the department's list.
 *
 * Fixed here: the server answered every request with nobody (a stub, now real).
 */

import { useState } from 'react'
import { MagnifyingGlassIcon } from '@heroicons/react/16/solid'
import { UsersIcon } from '@heroicons/react/24/outline'
import { Badge } from '../../../../components/badge'
import { Input, InputGroup } from '../../../../components/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../components/table'
import { DesktopPage } from '../../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../../../components/kastaem-kit'
import { message } from '../../../../payments/payments-ui'
import { isSecurityManager, useStaffNames } from '../security-ui'

export default function DepartmentStaffPage() {
    return <DesktopPage allow={isSecurityManager}>{() => <DepartmentStaff />}</DesktopPage>
}

function DepartmentStaff() {
    const { internal } = useStaffNames()
    const [search, setSearch] = useState('')
    const q = search.trim().toLowerCase()
    const shown = (internal.data ?? []).filter((s) => !q || `${s.fullName} ${s.email} ${s.role}`.toLowerCase().includes(q))

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Security department"
                title="Department staff"
                description="Employees in the Security department. Your administrator adds people and changes their roles."
                actions={
                    <InputGroup className="sm:w-72">
                        <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or role" aria-label="Search" />
                    </InputGroup>
                }
            />
            {internal.error && <Notice tone="error">{message(internal.error, 'Couldn’t load the department’s staff.')}</Notice>}
            <Panel>
                {internal.isLoading ? (
                    <LoadingRows />
                ) : !shown.length ? (
                    !internal.error && <EmptyState icon={UsersIcon} title={q ? 'Nobody matches' : 'Nobody in the department yet'} />
                ) : (
                    <Table bleed className="[--gutter:--spacing(6)]">
                        <TableHead>
                            <TableRow>
                                <TableHeader>Name</TableHeader>
                                <TableHeader>Role</TableHeader>
                                <TableHeader>Status</TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {shown.map((s) => (
                                <TableRow key={s.id}>
                                    <TableCell>
                                        <p className="font-medium text-ink">{s.fullName}</p>
                                        <p className="text-xs text-ink-faint">{s.email}</p>
                                    </TableCell>
                                    <TableCell className="text-ink-muted">{s.role}</TableCell>
                                    <TableCell>{s.isActive ? <Badge color="lime">Active</Badge> : <Badge color="zinc">Deactivated</Badge>}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Panel>
        </div>
    )
}
