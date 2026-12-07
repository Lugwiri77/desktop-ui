/**
 * Reception's queue: everyone who has come through the gate and isn't with anybody yet.
 *
 *   Arrivals             checked in and waiting to be sent somewhere, longest wait first
 *   Sent, not picked up  sent more than 15 minutes ago and nobody has started with them
 *
 * Destinations are picked from the organisation's departments and people (with who is
 * online), never typed as an id.
 *
 * No 'use client': only the Visitors page imports it.
 */

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightIcon, ClockIcon, UserGroupIcon } from '@heroicons/react/16/solid'
import { getActiveVisitors, getRoutingDestinations, routeVisitor, verifyVisitorOtp, VisitorLog } from '@/lib/visitor-management'
import { GranularPermissions } from '@/lib/graphql'
import { EmptyState, LoadingRows, Notice, Panel } from '../../components/kastaem-kit'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'

/** Not picked up after this long, a visitor comes back to reception's attention. */
const NOT_PICKED_UP_MINUTES = 15

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
const clockTime = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', hour12: true })
const waitColour = (minutes: number): 'green' | 'amber' | 'red' => (minutes >= 20 ? 'red' : minutes >= 10 ? 'amber' : 'green')

export default function CustomerCareRouting({ permissions }: { permissions: GranularPermissions | null }) {
  const qc = useQueryClient()
  const canRoute = !!permissions?.can_route_visitors
  const canSeeQueue = canRoute || !!permissions?.can_view_visitor_logs

  const { data: visitors = [], isLoading } = useQuery({
    queryKey: ['activeVisitors'],
    queryFn: () => getActiveVisitors(),
    enabled: canSeeQueue,
    refetchInterval: 15_000,
  })
  const { data: destinations = [] } = useQuery({
    queryKey: ['routingDestinations'],
    queryFn: getRoutingDestinations,
    enabled: canRoute,
    staleTime: 60_000,
  })

  // Waiting times move without a refetch
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const [routing, setRouting] = useState<VisitorLog | null>(null)

  const arrivals = visitors
      .filter((v) => v.status === 'checked_in' || v.status === 'pending_routing')
      .sort((a, b) => a.entryTime.localeCompare(b.entryTime))
  const notPickedUp = visitors.filter(
      (v) => (v.status === 'routed' || v.status === 'transferred') && minutesSince(v.updatedAt ?? v.entryTime) >= NOT_PICKED_UP_MINUTES,
  )

  return (
      <div className="space-y-6">
        <Panel title="Arrivals" actions={arrivals.length > 0 && <span className="text-sm text-ink-faint tabular-nums">{arrivals.length}</span>}>
          <p className="-mt-3 mb-5 text-sm text-ink-muted">Checked in at the gate and waiting to be sent to someone. Longest wait first.</p>
          {isLoading ? (
              <LoadingRows rows={2} />
          ) : arrivals.length === 0 ? (
              <EmptyState icon={UserGroupIcon} title="Nobody is waiting" />
          ) : (
              <ul className="divide-y divide-line-soft">
                {arrivals.map((v) => (
                    <VisitorRow key={v.id} visitor={v} canRoute={canRoute} onRoute={() => setRouting(v)} />
                ))}
              </ul>
          )}
        </Panel>

        {notPickedUp.length > 0 && (
            <Panel title="Sent, not picked up" className="ring-accent/40">
              <Notice tone="attention" className="mb-4">
                Sent more than {NOT_PICKED_UP_MINUTES} minutes ago and nobody has started with them. Call the department, or send them elsewhere.
              </Notice>
              <ul className="divide-y divide-line-soft">
                {notPickedUp.map((v) => (
                    <VisitorRow key={v.id} visitor={v} canRoute={canRoute} onRoute={() => setRouting(v)} rerouting />
                ))}
              </ul>
            </Panel>
        )}

        {routing && (
            <RouteDialog
                visitor={routing}
                destinations={destinations}
                onClose={() => setRouting(null)}
                onDone={() => {
                  setRouting(null)
                  qc.invalidateQueries({ queryKey: ['activeVisitors'] })
                  qc.invalidateQueries({ queryKey: ['visitorStats'] })
                }}
            />
        )}
      </div>
  )
}

function VisitorRow({ visitor: v, canRoute, onRoute, rerouting = false }: { visitor: VisitorLog; canRoute: boolean; onRoute: () => void; rerouting?: boolean }) {
  const waited = minutesSince(rerouting ? (v.updatedAt ?? v.entryTime) : v.entryTime)
  const needsCode = v.status === 'checked_in' && !v.otpVerified
  const sentTo = [v.destinationDepartment?.name, v.destinationStaff && `${v.destinationStaff.firstName} ${v.destinationStaff.lastName}`].filter(Boolean).join(', ')

  return (
      <li className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">{v.visitorFullName}</span>
            <Badge color={waitColour(waited)}>
              <ClockIcon className="size-3.5" />
              {waited} min
            </Badge>
            {needsCode && <Badge color="amber">Code not checked</Badge>}
            {v.preVisitRequestId && <Badge color="blue">Booked</Badge>}
          </div>
          <p className="mt-1 truncate text-sm text-ink-muted">
            {v.purposeOfVisit || 'Purpose not given'}
            {rerouting && sentTo && ` · sent to ${sentTo}`}
          </p>
          <p className="mt-0.5 text-xs text-ink-faint">
            {v.visitorPhoneNumber} · in at {clockTime(v.entryTime)}
          </p>
        </div>
        {canRoute &&
            (rerouting ? (
                <Button outline onClick={onRoute}>
                  <ArrowRightIcon className="size-4" />
                  Send elsewhere
                </Button>
            ) : (
                <Button className="btn-primary" onClick={onRoute}>
                  <ArrowRightIcon className="size-4" />
                  Send
                </Button>
            ))}
      </li>
  )
}

function RouteDialog({
                       visitor,
                       destinations,
                       onClose,
                       onDone,
                     }: {
  visitor: VisitorLog
  destinations: Awaited<ReturnType<typeof getRoutingDestinations>>
  onClose: () => void
  onDone: () => void
}) {
  const [purpose, setPurpose] = useState(visitor.purposeOfVisit ?? '')
  const [departmentId, setDepartmentId] = useState(visitor.destinationDepartment?.id ?? '')
  const [staffId, setStaffId] = useState('')
  const [office, setOffice] = useState('')
  const [code, setCode] = useState('')

  const needsCode = visitor.status === 'checked_in' && !visitor.otpVerified
  const department = destinations.find((d) => d.id === departmentId)

  const submit = useMutation({
    mutationFn: async () => {
      if (needsCode) {
        const ok = await verifyVisitorOtp(visitor.id, code.trim())
        if (!ok) throw new Error('That code is wrong. Check it with the visitor.')
      }
      return routeVisitor({
        visitorLogId: visitor.id,
        destinationDepartmentId: departmentId || undefined,
        destinationStaffId: staffId || undefined,
        destinationOfficeLocation: office.trim() || undefined,
        purposeOfVisit: purpose.trim(),
      })
    },
    onSuccess: onDone,
  })

  const ready = purpose.trim() && (departmentId || staffId || office.trim()) && (!needsCode || code.trim())

  return (
      <Dialog open onClose={onClose} size="xl">
        <DialogTitle>Send {visitor.visitorFullName}</DialogTitle>
        <DialogDescription>Choose where they’re going. The person or department is told.</DialogDescription>
        <DialogBody>
          <FieldGroup>
            {needsCode && (
                <Field>
                  <Label>Code texted to the visitor</Label>
                  <Description>The gate didn’t check it, so check it here</Description>
                  <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" className="font-mono tracking-[0.3em]" />
                </Field>
            )}
            <Field>
              <Label>Purpose of the visit</Label>
              <Input value={purpose} onChange={(e) => setPurpose(e.target.value)} />
            </Field>
            <Field>
              <Label>Department</Label>
              <Select
                  value={departmentId}
                  onChange={(e) => {
                    setDepartmentId(e.target.value)
                    setStaffId('')
                  }}
              >
                <option value="">Choose a department…</option>
                {destinations.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                ))}
              </Select>
            </Field>
            {department && department.staff.length > 0 && (
                <Field>
                  <Label>Person</Label>
                  <Select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                    <option value="">Anyone in {department.name}</option>
                    {department.staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {s.designation ? ` · ${s.designation}` : ''}
                          {s.isOnline ? ' · online' : ''}
                        </option>
                    ))}
                  </Select>
                </Field>
            )}
            <Field>
              <Label>Office or room</Label>
              <Input value={office} onChange={(e) => setOffice(e.target.value)} placeholder="e.g. Block A, 3rd floor, room 305" />
            </Field>
            {submit.isError && <Notice tone="error">{(submit.error as Error).message}</Notice>}
          </FieldGroup>
        </DialogBody>
        <DialogActions>
          <Button plain onClick={onClose}>
            Cancel
          </Button>
          <Button className="btn-primary" onClick={() => submit.mutate()} disabled={!ready || submit.isPending}>
            {submit.isPending ? 'Sending…' : 'Send'}
          </Button>
        </DialogActions>
      </Dialog>
  )
}





