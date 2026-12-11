'use client'

/**
 * Classes and streams for an academic year, with their class teachers and how full they
 * are. Administrators add classes.
 *
 * Fixed here: the year started at this calendar year whatever the term; failures were
 * alert() popups the desktop window may not show; the class teacher couldn't be set;
 * and every save logged the form to the console.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { AcademicCapIcon } from '@heroicons/react/24/outline'
import { addClass, getInstitutionClasses } from '@/lib/education-api'
import { useStaffList } from '@/lib/hooks/use-cached-api'
import { isAdministrator, isEducationInstitution, type UserInfo } from '@/lib/roles'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../../components/kastaem-kit'
import { academicYearOptions, currentPeriod } from '../../school-fees/terms'

type Staff = { id: string; first_name: string; last_name: string; designation?: string }
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function ClassesPage() {
    return <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>{(user) => <Classes user={user} />}</DesktopPage>
}

function Classes({ user }: { user: UserInfo }) {
    const institutionId = user.organizationId ?? ''
    const admin = isAdministrator(user.userRole)
    const [year, setYear] = useState(() => currentPeriod(user).academicYear)
    const [adding, setAdding] = useState(false)
    const [notice, setNotice] = useState('')

    const classes = useQuery({ queryKey: ['classes', institutionId, year], enabled: !!institutionId, queryFn: () => getInstitutionClasses(institutionId, year) })
    const list = [...(classes.data ?? [])].sort((a, b) => (a.gradeLevel ?? '').localeCompare(b.gradeLevel ?? '', undefined, { numeric: true }) || a.className.localeCompare(b.className))
    const students = list.reduce((n, c) => n + (c.currentStudents ?? 0), 0)
    const seats = list.reduce((n, c) => n + (c.maxStudents ?? 0), 0)

    return (
        <div className="space-y-6">
            <PageHeader
                title="Classes"
                actions={
                    <>
                        <Select aria-label="Academic year" value={year} onChange={(e) => setYear(e.target.value)} className="max-w-40">
                            {academicYearOptions(user).map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </Select>
                        {admin && (
                            <Button className="btn-primary" onClick={() => setAdding(true)}>
                                <PlusIcon data-slot="icon" className="size-4" />
                                New class
                            </Button>
                        )}
                    </>
                }
            />

            {notice && (
                <Notice tone="success" onDismiss={() => setNotice('')}>
                    {notice}
                </Notice>
            )}

            {classes.error ? (
                <Notice tone="error">{message(classes.error, 'Couldn’t load the classes.')}</Notice>
            ) : (
                <StatGrid
                    loading={classes.isLoading}
                    items={[
                        { label: 'Classes', value: list.length },
                        { label: 'Students', value: students },
                        { label: 'Places left', value: seats ? Math.max(0, seats - students) : '—', hint: seats ? `${seats} places in all` : undefined },
                    ]}
                />
            )}

            <Panel>
                {classes.isLoading ? (
                    <LoadingRows />
                ) : !list.length ? (
                    !classes.error && <EmptyState icon={AcademicCapIcon} title={`No classes for ${year}`} text={admin ? 'Add your classes and streams for the year.' : 'An administrator adds the year’s classes.'} />
                ) : (
                    <Table bleed className="[--gutter:--spacing(6)]">
                        <TableHead>
                            <TableRow>
                                <TableHeader>Class</TableHeader>
                                <TableHeader>Grade</TableHeader>
                                <TableHeader>Class teacher</TableHeader>
                                <TableHeader className="text-right">Students</TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {list.map((c) => {
                                const full = c.maxStudents && (c.currentStudents ?? 0) >= c.maxStudents
                                return (
                                    <TableRow key={c.id}>
                                        <TableCell>
                                            <span className="font-medium text-ink">{c.className}</span>
                                            {c.section && <span className="text-ink-muted"> · {c.section}</span>}
                                            {c.isActive === false && (
                                                <Badge color="zinc" className="ml-2">
                                                    Closed
                                                </Badge>
                                            )}
                                        </TableCell>
                                        <TableCell>{c.gradeLevel ?? '—'}</TableCell>
                                        <TableCell className={c.classTeacherName ? 'text-ink' : 'text-ink-faint'}>{c.classTeacherName ?? 'Not set'}</TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {c.currentStudents ?? 0}
                                            {c.maxStudents ? <span className="text-ink-faint"> / {c.maxStudents}</span> : null}
                                            {full ? (
                                                <Badge color="amber" className="ml-2">
                                                    Full
                                                </Badge>
                                            ) : null}
                                        </TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                )}
            </Panel>

            {adding && (
                <AddClassDialog
                    institutionId={institutionId}
                    year={year}
                    onClose={() => setAdding(false)}
                    onDone={(name) => {
                        setAdding(false)
                        setNotice(`${name} added.`)
                    }}
                />
            )}
        </div>
    )
}

function AddClassDialog({ institutionId, year, onClose, onDone }: { institutionId: string; year: string; onClose: () => void; onDone: (name: string) => void }) {
    const qc = useQueryClient()
    const staff = useStaffList()
    const [f, setF] = useState({ className: '', gradeLevel: '', section: '', maxStudents: '40', classTeacherId: '' })
    const text = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))

    const save = useMutation({
        mutationFn: async () => {
            if (!f.className.trim()) throw new Error('Give the class a name, like Form 2 East.')
            if (!f.gradeLevel.trim()) throw new Error('Enter the grade, like Form 2 or Grade 6.')
            const max = Number(f.maxStudents)
            if (!(Number.isInteger(max) && max >= 1)) throw new Error('The most students must be a whole number, 1 or more.')
            await addClass({
                institutionId,
                className: f.className.trim(),
                gradeLevel: f.gradeLevel.trim(),
                section: f.section.trim() || undefined,
                academicYear: year,
                maxStudents: max,
                classTeacherId: f.classTeacherId || undefined,
            })
            return f.className.trim()
        },
        onSuccess: (name) => {
            qc.invalidateQueries({ queryKey: ['classes'] })
            onDone(name)
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>New class for {year}</DialogTitle>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t add the class.')}
                    </Notice>
                )}
                <FieldGroup>
                    <Field>
                        <Label>Name</Label>
                        <Input value={f.className} onChange={text('className')} placeholder="e.g. Form 2 East" autoFocus />
                    </Field>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Grade</Label>
                            <Input value={f.gradeLevel} onChange={text('gradeLevel')} placeholder="e.g. Form 2" />
                            <Description>Fees are billed by grade, so use the same wording everywhere.</Description>
                        </Field>
                        <Field>
                            <Label>Stream (optional)</Label>
                            <Input value={f.section} onChange={text('section')} placeholder="e.g. East" />
                        </Field>
                    </div>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Most students</Label>
                            <Input type="number" min="1" value={f.maxStudents} onChange={text('maxStudents')} />
                        </Field>
                        <Field>
                            <Label>Class teacher (optional)</Label>
                            <Select value={f.classTeacherId} onChange={text('classTeacherId')}>
                                <option value="">{staff.isLoading ? 'Loading…' : 'Not yet'}</option>
                                {((staff.data?.staff ?? []) as Staff[]).map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.first_name} {s.last_name}
                                        {s.designation ? `, ${s.designation}` : ''}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Adding…' : 'Add class'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
