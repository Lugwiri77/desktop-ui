'use client'

/**
 * Departments: create, rename and remove the organisation's departments. Administrators
 * only. Default departments (Security, Customer care, …) can be described but not renamed
 * or removed, because parts of Kastaem look them up by name.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/16/solid'
import { BuildingOfficeIcon } from '@heroicons/react/24/outline'
import { post, put, del } from '@/lib/api'
import { getDepartments, type Department } from '@/lib/graphql'
import { isAdministrator } from '@/lib/roles'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../components/alert'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../components/dialog'
import { Description, Field, Label } from '../components/fieldset'
import { Input } from '../components/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'
import { Textarea } from '../components/textarea'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../components/kastaem-kit'

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function DepartmentsPage() {
  return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Departments />}</DesktopPage>
}

function Departments() {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Department | 'new' | null>(null)
  const [removing, setRemoving] = useState<Department | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const { data: departments = [], isLoading, error } = useQuery<Department[]>({ queryKey: ['departments'], queryFn: getDepartments })

  const done = (text: string) => {
    qc.invalidateQueries({ queryKey: ['departments'] })
    setNotice({ ok: true, text })
  }

  const remove = useMutation({
    mutationFn: (id: string) => del(`/auth/departments/${id}`),
    onSuccess: () => done('Department removed.'),
    onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t remove the department.') }),
    onSettled: () => setRemoving(null),
  })

  return (
      <div className="space-y-6">
        <PageHeader
            title="Departments"
            description="The teams your staff belong to. Visitors can be sent to a department, and its manager approves its visits."
            actions={
              <Button className="btn-primary" onClick={() => setEditing('new')}>
                <PlusIcon data-slot="icon" className="size-4" />
                New department
              </Button>
            }
        />

        {notice && (
            <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
              {notice.text}
            </Notice>
        )}
        {error && <Notice tone="error">{message(error, 'Couldn’t load your departments.')}</Notice>}

        <Panel>
          {isLoading ? (
              <LoadingRows />
          ) : departments.length === 0 ? (
              <EmptyState
                  icon={BuildingOfficeIcon}
                  title="No departments yet"
                  text="Create one, then assign staff to it from Staff."
                  action={
                    <Button className="btn-primary" onClick={() => setEditing('new')}>
                      New department
                    </Button>
                  }
              />
          ) : (
              <Table className="[--gutter:--spacing(6)]" bleed>
                <TableHead>
                  <TableRow>
                    <TableHeader>Department</TableHeader>
                    <TableHeader>Manager</TableHeader>
                    <TableHeader className="text-right">Staff</TableHeader>
                    <TableHeader>Status</TableHeader>
                    <TableHeader />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {departments.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="max-w-sm whitespace-normal">
                          <p className="flex items-center gap-2 font-medium text-ink">
                            {d.name}
                            {d.isDefault && <Badge color="zinc">Default</Badge>}
                          </p>
                          {d.description && <p className="mt-0.5 line-clamp-2 text-xs text-ink-faint">{d.description}</p>}
                        </TableCell>
                        <TableCell>
                          {d.manager ? (
                              <>
                                <p className="text-ink">
                                  {d.manager.firstName} {d.manager.lastName}
                                </p>
                                <p className="text-xs text-ink-faint">{d.manager.workEmail}</p>
                              </>
                          ) : (
                              <span className="text-ink-faint">None yet</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{d.staffCount}</TableCell>
                        <TableCell>{d.isActive ? <Badge color="green">Active</Badge> : <Badge color="zinc">Inactive</Badge>}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button plain onClick={() => setEditing(d)} aria-label={`Edit ${d.name}`}>
                              <PencilSquareIcon data-slot="icon" className="size-4" />
                            </Button>
                            {!d.isDefault && (
                                <Button plain onClick={() => setRemoving(d)} aria-label={`Remove ${d.name}`}>
                                  <TrashIcon data-slot="icon" className="size-4 !text-danger" />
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

        {editing && (
            <DepartmentDialog
                department={editing === 'new' ? null : editing}
                onClose={() => setEditing(null)}
                onSaved={(text) => {
                  setEditing(null)
                  done(text)
                }}
            />
        )}

        <Alert open={!!removing} onClose={() => setRemoving(null)}>
          <AlertTitle>Remove {removing?.name}?</AlertTitle>
          <AlertDescription>Its staff stay registered but no longer belong to a department. Visitors can’t be sent to it any more.</AlertDescription>
          <AlertActions>
            <Button plain onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button className="btn-danger" disabled={remove.isPending} onClick={() => removing && remove.mutate(removing.id)}>
              {remove.isPending ? 'Removing…' : 'Remove'}
            </Button>
          </AlertActions>
        </Alert>
      </div>
  )
}

function DepartmentDialog({ department, onClose, onSaved }: { department: Department | null; onClose: () => void; onSaved: (text: string) => void }) {
  const [name, setName] = useState(department?.name ?? '')
  const [description, setDescription] = useState(department?.description ?? '')
  const [error, setError] = useState('')
  const locked = !!department?.isDefault

  const save = useMutation({
    mutationFn: () => {
      if (!department) return post('/auth/departments', { name: name.trim(), description: description.trim() || undefined })
      // Only what changed
      return put(`/auth/departments/${department.id}`, {
        name: !locked && name.trim() !== department.name ? name.trim() : undefined,
        description: description.trim() !== (department.description ?? '') ? description.trim() : undefined,
      })
    },
    onSuccess: () => onSaved(department ? 'Department updated.' : 'Department created.'),
    onError: (e) => setError(message(e, 'Couldn’t save the department.')),
  })

  return (
      <Dialog open onClose={onClose}>
        <DialogTitle>{department ? `Edit ${department.name}` : 'New department'}</DialogTitle>
        <DialogDescription>{department ? 'Change its name or description.' : 'A team your staff can belong to.'}</DialogDescription>
        <form
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) save.mutate()
            }}
        >
          <DialogBody className="space-y-5">
            {error && <Notice tone="error">{error}</Notice>}
            <Field disabled={locked}>
              <Label>Name</Label>
              {locked && <Description>Default departments keep their name: parts of Kastaem look them up by it.</Description>}
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Human resources" autoFocus={!locked} />
            </Field>
            <Field>
              <Label>Description</Label>
              <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What the team does, so reception knows when to send visitors there" />
            </Field>
          </DialogBody>
          <DialogActions>
            <Button plain onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="btn-primary" disabled={!name.trim() || save.isPending}>
              {save.isPending ? 'Saving…' : department ? 'Save' : 'Create'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
  )
}

