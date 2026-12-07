/**
 * The support desk's settings (§15.9).
 *
 *   Everyone on the desk   their own break
 *   Desk managers          on/off, who may contact you, who answers
 *
 * A plain agent doesn't see the desk-wide controls at all: a greyed-out "Turn off support"
 * is noise to someone whose job is answering threads. No 'use client': only rendered from
 * the customer support page.
 */

import { useState } from 'react'
import clsx from 'clsx'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon, UserMinusIcon, UserPlusIcon } from '@heroicons/react/16/solid'
import { addAgent, getDesk, listAgents, removeAgent, setOwnBreak, updateDesk, SupportAccessPolicy } from '@/lib/support-api'
import { useStaffList } from '@/lib/hooks/use-cached-api'
import { useSupportAccess } from '@/lib/hooks/use-support-access'
import { Button } from '../../components/button'
import { Checkbox, CheckboxField } from '../../components/checkbox'
import { Description, Label } from '../../components/fieldset'
import { Input, InputGroup } from '../../components/input'
import { Radio, RadioField, RadioGroup } from '../../components/radio'
import { Switch, SwitchField } from '../../components/switch'
import { LoadingRows, Notice, Panel } from '../../components/kastaem-kit'

interface Props {
  organizationId: string
  /** Organisation administrator. Implies canManage. */
  isAdmin: boolean
  /** The signed-in user, so they can join the desk and set their own break. */
  currentUserId: string
}

/** A row from /auth/staff: only what the picker needs. */
interface StaffOption {
  id: string
  first_name?: string
  last_name?: string
  username?: string
  department?: string
  designation?: string
  is_active?: boolean
}

const POLICIES: { value: SupportAccessPolicy; title: string; text: string }[] = [
  { value: 'anyone', title: 'Anyone', text: 'Any Kastaem user can start a conversation with you. Right for shops and services.' },
  {
    value: 'connected_only',
    title: 'Existing customers only',
    text: 'Enrolled students, tenants of your properties, and anyone you’ve already replied to. Right for schools and landlords.',
  },
]

export default function DeskSettings({ organizationId, isAdmin, currentUserId }: Props) {
  const qc = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [grantManage, setGrantManage] = useState(false)

  // An administrator, or staff they delegated to. A plain agent sees only their own break
  const { canManage, me } = useSupportAccess(currentUserId, isAdmin)
  const { data: desk } = useQuery({ queryKey: ['supportDesk', organizationId], queryFn: () => getDesk(organizationId) })
  const { data: agents = [] } = useQuery({ queryKey: ['supportAgents'], queryFn: listAgents })
  // The organisation's staff, so agents are picked by name
  const { data: staffResponse } = useStaffList()
  const staff: StaffOption[] = staffResponse?.staff ?? []

  const after = {
    onSuccess: () => {
      setError(null)
      qc.invalidateQueries({ queryKey: ['supportDesk', organizationId] })
      qc.invalidateQueries({ queryKey: ['supportAgents'] })
    },
    onError: (e: Error) => setError(e.message),
  }
  const toggle = useMutation({ mutationFn: (enabled: boolean) => updateDesk({ is_enabled: enabled }), ...after })
  const takeBreak = useMutation({ mutationFn: (onBreak: boolean) => setOwnBreak(onBreak), ...after })
  const setPolicy = useMutation({ mutationFn: (p: SupportAccessPolicy) => updateDesk({ access_policy: p }), ...after })
  const standDown = useMutation({ mutationFn: (id: string) => removeAgent(id), ...after })
  const add = useMutation({
    mutationFn: (id: string) => addAgent(id, grantManage),
    ...after,
    onSuccess: () => {
      setQuery('')
      after.onSuccess()
    },
  })

  if (!desk) {
    return (
        <Panel>
          <LoadingRows />
        </Panel>
    )
  }

  const active = agents.filter((a) => a.is_active)
  const onDesk = new Set(active.map((a) => a.agent_id))
  const label = (s: StaffOption) => [s.first_name, s.last_name].filter(Boolean).join(' ') || s.username || s.id

  // Everyone not on the desk, matching the search. Inactive staff are listed but can't be
  // picked: they haven't signed in yet, and a desk "staffed" by them would answer nobody.
  const q = query.trim().toLowerCase()
  const candidates = staff
      .filter((s) => !onDesk.has(s.id))
      .filter((s) => !q || [label(s), s.username, s.department].some((v) => (v ?? '').toLowerCase().includes(q)))
      .slice(0, 10)

  return (
      <div className="max-w-2xl space-y-6">
        {/* Two conditions, said separately: "on, but nobody answers" is the confusing case */}
        <Notice tone={desk.accepting_threads ? 'success' : 'attention'}>
          <strong>{desk.accepting_threads ? 'Customers can reach you.' : 'Customers can’t reach you yet.'}</strong>{' '}
          {desk.accepting_threads
              ? `Support is on and ${desk.active_agent_count} ${desk.active_agent_count === 1 ? 'person is' : 'people are'} answering.`
              : !desk.is_enabled
                  ? 'Support chat is switched off.'
                  : 'Support is on, but nobody is answering. Add at least one person below.'}
        </Notice>

        {error && (
            <Notice tone="error" onDismiss={() => setError(null)}>
              {error}
            </Notice>
        )}

        {/* A break holds nothing up (threads come from a shared queue); it tells colleagues
          you've stepped away */}
        {me && (
            <Panel>
              <SwitchField>
                <Label>I’m at the desk</Label>
                <Description>
                  {me.is_on_break ? 'You’re on a break. Colleagues and your administrator can see it.' : 'Threads come from the shared queue, so a break holds nothing up.'}
                </Description>
                <Switch color="blue" checked={!me.is_on_break} disabled={takeBreak.isPending} onChange={(atDesk) => takeBreak.mutate(!atDesk)} />
              </SwitchField>
            </Panel>
        )}

        {!canManage ? (
            <p className="text-sm text-ink-muted">Your administrator manages this desk’s settings.</p>
        ) : (
            <>
              <Panel>
                <SwitchField>
                  <Label>Support chat</Label>
                  <Description>Lets customers start a conversation with your organisation.</Description>
                  <Switch color="blue" checked={desk.is_enabled} disabled={toggle.isPending} onChange={(v) => toggle.mutate(v)} />
                </SwitchField>
              </Panel>

              <Panel title="Who can contact you">
                <RadioGroup value={desk.access_policy} onChange={(v) => setPolicy.mutate(v as SupportAccessPolicy)} disabled={setPolicy.isPending}>
                  {POLICIES.map((p) => (
                      <RadioField key={p.value}>
                        <Radio value={p.value} color="blue" />
                        <Label>{p.title}</Label>
                        <Description>{p.text}</Description>
                      </RadioField>
                  ))}
                </RadioGroup>
                {/* Said before it bites: the check fails closed */}
                {desk.access_policy === 'connected_only' && (
                    <Notice tone="attention" className="mt-4">
                      Someone we hold no student, tenant or earlier-conversation record for can’t reach you at all. Choose “Anyone” to get new enquiries.
                    </Notice>
                )}
              </Panel>

              <Panel title={`Answering (${active.length})`}>
                <ul className="divide-y divide-line-soft">
                  {agents.length === 0 && <li className="py-2 text-sm text-ink-faint">Nobody yet.</li>}
                  {agents.map((a) => (
                      <li key={a.agent_id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{a.agent_name || a.agent_id}</p>
                          <p className="text-xs text-ink-faint">
                            {a.agent_type.replace(/_/g, ' ')}
                            {/* Stood-down agents stay listed: their old threads still show their name */}
                            {!a.is_active && ' · stood down'}
                          </p>
                        </div>
                        {a.is_active ? (
                            <Button plain disabled={standDown.isPending} onClick={() => standDown.mutate(a.agent_id)}>
                              <UserMinusIcon data-slot="icon" className="size-4" />
                              Stand down
                            </Button>
                        ) : (
                            <Button plain disabled={add.isPending} onClick={() => add.mutate(a.agent_id)}>
                              <UserPlusIcon data-slot="icon" className="size-4" />
                              Bring back
                            </Button>
                        )}
                      </li>
                  ))}
                </ul>

                <div className="mt-5 space-y-4 border-t border-line-soft pt-5">
                  {/* The fastest way to make an enabled desk reachable */}
                  {!onDesk.has(currentUserId) && (
                      <Button className="btn-primary w-full justify-center" disabled={add.isPending} onClick={() => add.mutate(currentUserId)}>
                        <UserPlusIcon data-slot="icon" className="size-4" />
                        Answer support myself
                      </Button>
                  )}

                  <InputGroup>
                    <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                    <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Add someone: search by name, username or department" aria-label="Search staff" />
                  </InputGroup>

                  {/* Only an administrator can delegate: a delegated manager can't make more */}
                  {isAdmin && (
                      <CheckboxField>
                        <Checkbox color="blue" checked={grantManage} onChange={setGrantManage} />
                        <Label>Let them run the desk</Label>
                        <Description>Switch support on or off, change who can contact you, and add others.</Description>
                      </CheckboxField>
                  )}

                  <ul className="space-y-1.5">
                    {candidates.map((s) => {
                      const inactive = s.is_active === false
                      return (
                          <li key={s.id}>
                            <button
                                type="button"
                                onClick={() => !inactive && add.mutate(s.id)}
                                disabled={add.isPending || inactive}
                                title={inactive ? 'They haven’t signed in yet' : undefined}
                                className={clsx(
                                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ring-1 ring-line',
                                    inactive ? 'cursor-not-allowed opacity-60' : 'hover:bg-primary-soft hover:ring-primary/20',
                                )}
                            >
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-ink">{label(s)}</span>
                          <span className="block truncate text-xs text-ink-faint">
                            {inactive ? 'Hasn’t signed in yet, so can’t answer' : [s.designation, s.department].filter(Boolean).join(' · ') || s.username}
                          </span>
                        </span>
                              {!inactive && <UserPlusIcon className="size-4 shrink-0 text-primary" />}
                            </button>
                          </li>
                      )
                    })}
                    {candidates.length === 0 && (
                        <li className="px-1 py-2 text-sm text-ink-faint">
                          {staff.length === 0 ? 'No staff records for this organisation.' : q ? 'Nobody matches that.' : 'Everyone is already answering.'}
                        </li>
                    )}
                  </ul>
                </div>
              </Panel>
            </>
        )}
      </div>
  )
}



