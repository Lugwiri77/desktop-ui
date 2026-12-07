/**
 * A new internal room: its kind, name and first members. Administrators only.
 *
 * No 'use client': only the Team chat page imports it.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { HashtagIcon, MagnifyingGlassIcon, MegaphoneIcon, UserGroupIcon } from '@heroicons/react/16/solid'
import { colleagueName, createOrgRoom, listColleagues, OrgRoom, OrgRoomType } from '@/lib/org-chat-api'
import { Notice } from '../../components/kastaem-kit'
import { Button } from '../../components/button'
import { Checkbox, CheckboxField } from '../../components/checkbox'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Description, Field, Label } from '../../components/fieldset'
import { Input, InputGroup } from '../../components/input'

interface Props {
  open: boolean
  /** "Business" or "Institution": UserInfo.accountType, not organizationType. */
  accountType: string
  organizationId: string
  onClose: () => void
  onCreated: (room: OrgRoom) => void
}

type Kind = 'department' | 'team' | 'announcement'

const KINDS: { kind: Kind; label: string; hint: string; icon: typeof HashtagIcon }[] = [
  { kind: 'department', label: 'Department', hint: 'One team’s day-to-day work.', icon: HashtagIcon },
  { kind: 'team', label: 'Group', hint: 'A standing group or a project across departments.', icon: UserGroupIcon },
  { kind: 'announcement', label: 'Announcements', hint: 'Notices to the whole organisation.', icon: MegaphoneIcon },
]

function roomTypeFor(kind: Kind, accountType: string): OrgRoomType {
  const business = accountType.toLowerCase() === 'business'
  if (kind === 'announcement') return 'OfficialAnnouncement'
  if (kind === 'department') return business ? 'BusinessDepartment' : 'InstitutionDepartment'
  return business ? 'BusinessGroup' : 'InstitutionGroup'
}

export default function CreateRoomDialog({ open, accountType, organizationId, onClose, onCreated }: Props) {
  const qc = useQueryClient()
  const [kind, setKind] = useState<Kind>('department')
  const [name, setName] = useState('')
  const [department, setDepartment] = useState('')
  const [description, setDescription] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')

  const { data: colleagues = [] } = useQuery({
    queryKey: ['colleagues'],
    queryFn: listColleagues,
    enabled: open,
    staleTime: 0,
  })

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return colleagues
        .filter(
            (c) =>
                !q ||
                colleagueName(c).toLowerCase().includes(q) ||
                (c.username ?? '').toLowerCase().includes(q) ||
                (c.department ?? '').toLowerCase().includes(q),
        )
        .sort((a, b) => colleagueName(a).localeCompare(colleagueName(b)))
  }, [colleagues, filter])

  const reset = () => {
    setKind('department')
    setName('')
    setDepartment('')
    setDescription('')
    setSelected(new Set())
    setFilter('')
    create.reset()
  }

  const close = () => {
    reset()
    onClose()
  }

  const create = useMutation({
    mutationFn: () =>
        createOrgRoom({
          name: name.trim(),
          room_type: roomTypeFor(kind, accountType),
          // Only department rooms take a department, and the server insists on it for them
          department: kind === 'department' ? department.trim() : undefined,
          description: description.trim() || undefined,
          organization_id: organizationId,
          organization_type: accountType,
          member_ids: Array.from(selected),
        }),
    onSuccess: (room) => {
      qc.invalidateQueries({ queryKey: ['orgRooms'] })
      reset()
      onCreated(room)
    },
  })

  const toggle = (id: string) =>
      setSelected((prev) => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })

  const ready = name.trim() && (kind !== 'department' || department.trim())

  return (
      <Dialog open={open} onClose={close} size="xl">
        <DialogTitle>New room</DialogTitle>
        <DialogDescription>Internal rooms belong to the organisation and aren’t end-to-end encrypted.</DialogDescription>

        <DialogBody className="space-y-6">
          {create.isError && <Notice tone="error">{(create.error as Error).message}</Notice>}

          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Kind of room">
            {KINDS.map(({ kind: k, label, icon: Icon }) => (
                <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
                    onClick={() => setKind(k)}
                    className={clsx(
                        'flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-sm font-medium ring-1 transition-colors',
                        kind === k ? 'bg-primary text-white ring-primary' : 'text-ink-muted ring-line hover:bg-primary-soft hover:text-primary',
                    )}
                >
                  <Icon className="size-5" />
                  {label}
                </button>
            ))}
          </div>
          <p className="-mt-4 text-sm text-ink-faint">{KINDS.find((k) => k.kind === kind)?.hint}</p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field className={kind === 'department' ? '' : 'sm:col-span-2'}>
              <Label>Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'announcement' ? 'Notices' : 'Bursary office'} autoFocus />
            </Field>
            {kind === 'department' && (
                <Field>
                  <Label>Department</Label>
                  <Input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Bursary" />
                </Field>
            )}
            <Field className="sm:col-span-2">
              <Label>What it’s for</Label>
              <Description>Optional</Description>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </div>

          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <p className="text-sm/6 font-medium text-ink">Members</p>
              <p className="text-xs text-ink-faint">{selected.size > 0 ? `${selected.size} chosen` : 'You can add people later'}</p>
            </div>
            <InputGroup>
              <MagnifyingGlassIcon data-slot="icon" className="size-4" />
              <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search colleagues" aria-label="Search colleagues" />
            </InputGroup>
            <ul className="mt-2 max-h-56 overflow-y-auto rounded-lg ring-1 ring-line-soft">
              {shown.map((c) => (
                  <li key={c.id} className="px-3 py-2 hover:bg-canvas">
                    <CheckboxField>
                      <Checkbox color="blue" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                      <Label className="truncate">{colleagueName(c)}</Label>
                      <Description className="truncate">
                        {[c.staff_type === 'administrator' ? 'Administrator' : 'Staff', c.department].filter(Boolean).join(' · ') || c.username}
                      </Description>
                    </CheckboxField>
                  </li>
              ))}
              {shown.length === 0 && (
                  <li className="px-3 py-3 text-sm text-ink-faint">{colleagues.length === 0 ? 'No colleagues found.' : 'Nobody matches that.'}</li>
              )}
            </ul>
          </div>
        </DialogBody>

        <DialogActions>
          <Button plain onClick={close}>
            Cancel
          </Button>
          <Button className="btn-primary" onClick={() => create.mutate()} disabled={!ready || create.isPending}>
            {create.isPending ? 'Creating…' : 'Create room'}
          </Button>
        </DialogActions>
      </Dialog>
  )
}


