/**
 * The gate inside Visitors: check a visitor in from their QR code, or check one out.
 *
 * Confirmations and results are shown on the page, not with alert() or window.confirm(),
 * which the desktop webview may not show at all.
 *
 * No 'use client': only the Visitors page imports it.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowRightStartOnRectangleIcon, CheckCircleIcon, MagnifyingGlassIcon, QrCodeIcon } from '@heroicons/react/16/solid'
import { getActiveVisitors, scanVisitorEntry, verifyVisitorOtp, VisitorLog } from '@/lib/visitor-management'
import { checkOutVisitor } from '@/lib/visitor-manual-entry-api'
import { GranularPermissions } from '@/lib/graphql'
import { LoadingRows, Notice, Panel } from '../../components/kastaem-kit'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../components/alert'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Field, Label } from '../../components/fieldset'
import { Input, InputGroup } from '../../components/input'
import { Textarea } from '../../components/textarea'
import { VISIT_STAGE } from './VisitorDashboard'

type Mode = 'entry' | 'exit'

const clockTime = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', hour12: true })

export default function SecurityGate({ permissions }: { permissions: GranularPermissions | null }) {
  const canEnter = !!permissions?.can_scan_visitor_entry
  const canExit = !!permissions?.can_scan_visitor_exit
  // Opens on what this person may do: an exit-only officer used to see an empty screen
  const [mode, setMode] = useState<Mode>(canEnter ? 'entry' : 'exit')
  const [done, setDone] = useState<string | null>(null)

  const tabs = [
    ...(canEnter ? [{ id: 'entry' as const, label: 'Check in' }] : []),
    ...(canExit ? [{ id: 'exit' as const, label: 'Check out' }] : []),
  ]

  return (
      <div className="space-y-6">
        {tabs.length > 1 && (
            <div className="inline-flex rounded-lg bg-line-soft p-1" role="radiogroup" aria-label="Check in or out">
              {tabs.map((t) => (
                  <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={mode === t.id}
                      onClick={() => {
                        setDone(null)
                        setMode(t.id)
                      }}
                      className={clsx(
                          'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
                          mode === t.id ? 'bg-white text-primary shadow-sm' : 'text-ink-muted hover:text-ink',
                      )}
                  >
                    {t.label}
                  </button>
              ))}
            </div>
        )}
        {done && (
            <Notice tone="success" onDismiss={() => setDone(null)}>
              {done}
            </Notice>
        )}
        {mode === 'entry' && canEnter && <CheckIn onDone={setDone} />}
        {mode === 'exit' && canExit && <CheckOut onDone={setDone} />}
      </div>
  )
}

function CheckIn({ onDone }: { onDone: (message: string) => void }) {
  const qc = useQueryClient()
  const [qrData, setQrData] = useState('')
  const [notes, setNotes] = useState('')
  const [arrived, setArrived] = useState<VisitorLog | null>(null)
  const [code, setCode] = useState('')
  const [codeWrong, setCodeWrong] = useState(false)

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['activeVisitors'] })
    qc.invalidateQueries({ queryKey: ['visitorStats'] })
  }

  const scan = useMutation({
    mutationFn: scanVisitorEntry,
    onSuccess: (visitor) => {
      refresh()
      setArrived(visitor)
      setCode('')
      setCodeWrong(false)
      setQrData('')
      setNotes('')
    },
  })

  const verify = useMutation({
    mutationFn: () => verifyVisitorOtp(arrived!.id, code),
    onSuccess: (ok) => {
      if (!ok) return setCodeWrong(true)
      // The server moves them to "waiting for reception" once the code checks out
      refresh()
      onDone(`${arrived?.visitorFullName ?? 'The visitor'} is checked in and sent to reception.`)
      setArrived(null)
    },
  })

  const skip = () => {
    onDone(`${arrived?.visitorFullName ?? 'The visitor'} is checked in. Their code wasn’t checked, so reception will ask for it.`)
    setArrived(null)
  }

  return (
      <Panel title="Check a visitor in">
        <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault()
              if (qrData.trim()) scan.mutate({ qrData: qrData.trim(), entryNotes: notes.trim() || undefined })
            }}
        >
          <Field>
            <Label>QR code</Label>
            {/* A handheld scanner types into whatever has focus, so this is focused on arrival */}
            <Textarea value={qrData} onChange={(e) => setQrData(e.target.value)} rows={3} placeholder="Scan the visitor’s code, or paste it here" autoFocus />
          </Field>
          <Field>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Optional, e.g. carrying equipment" />
          </Field>
          {scan.isError && <Notice tone="error">{(scan.error as Error).message}</Notice>}
          <Button type="submit" className="btn-primary" disabled={scan.isPending || !qrData.trim()}>
            <QrCodeIcon className="size-4" />
            {scan.isPending ? 'Checking…' : 'Check in'}
          </Button>
        </form>

        <Dialog open={!!arrived} onClose={skip}>
          <DialogTitle>Check {arrived?.visitorFullName}’s code</DialogTitle>
          <DialogDescription>A six-digit code was just texted to {arrived?.visitorPhoneNumber}. Ask them to read it out.</DialogDescription>
          <DialogBody className="space-y-3">
            <Input
                value={code}
                onChange={(e) => {
                  setCodeWrong(false)
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }}
                inputMode="numeric"
                placeholder="6-digit code"
                aria-label="Code"
                invalid={codeWrong}
                autoFocus
                className="font-mono tracking-[0.3em]"
            />
            {codeWrong && <Notice tone="error">That code is wrong. Check it with the visitor and try again.</Notice>}
            {verify.isError && <Notice tone="error">{(verify.error as Error).message}</Notice>}
          </DialogBody>
          <DialogActions>
            <Button plain onClick={skip}>
              Skip for now
            </Button>
            <Button className="btn-primary" onClick={() => verify.mutate()} disabled={verify.isPending || code.length !== 6}>
              <CheckCircleIcon className="size-4" />
              {verify.isPending ? 'Checking…' : 'Confirm'}
            </Button>
          </DialogActions>
        </Dialog>
      </Panel>
  )
}

function CheckOut({ onDone }: { onDone: (message: string) => void }) {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [leaving, setLeaving] = useState<VisitorLog | null>(null)
  const [notes, setNotes] = useState('')

  const { data: visitors = [], isLoading } = useQuery({
    queryKey: ['activeVisitors'],
    queryFn: () => getActiveVisitors(),
    refetchInterval: 30_000,
  })

  const q = search.trim().toLowerCase()
  const shown = [...visitors]
      // Those done with their visit first: they're the ones at the gate now
      .sort((a, b) => Number(b.status === 'completed') - Number(a.status === 'completed') || a.entryTime.localeCompare(b.entryTime))
      .filter((v) => !q || v.visitorFullName.toLowerCase().includes(q) || v.visitorPhoneNumber.includes(q))

  const checkOut = useMutation({
    mutationFn: () => checkOutVisitor({ visitorLogId: leaving!.id, exitNotes: notes.trim() || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['activeVisitors'] })
      qc.invalidateQueries({ queryKey: ['visitorStats'] })
      onDone(`${leaving?.visitorFullName ?? 'The visitor'} is checked out.`)
      setLeaving(null)
      setNotes('')
    },
  })

  return (
      <Panel
          title="Check a visitor out"
          actions={
            <div className="w-64">
              <InputGroup>
                <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or phone" aria-label="Find a visitor" />
              </InputGroup>
            </div>
          }
      >
        {isLoading ? (
            <LoadingRows rows={3} />
        ) : shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-faint">{q ? 'Nobody inside matches that.' : 'Nobody is inside.'}</p>
        ) : (
            <ul className="divide-y divide-line-soft">
              {shown.map((v) => {
                const stage = VISIT_STAGE[v.status] ?? { label: v.status.replace(/_/g, ' '), color: 'zinc' as const }
                return (
                    <li key={v.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="font-medium text-ink">{v.visitorFullName}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
                          <Badge color={stage.color}>{stage.label}</Badge>
                          {v.visitorPhoneNumber} · in at {clockTime(v.entryTime)}
                        </p>
                      </div>
                      <Button outline onClick={() => setLeaving(v)}>
                        <ArrowRightStartOnRectangleIcon className="size-4" />
                        Check out
                      </Button>
                    </li>
                )
              })}
            </ul>
        )}

        <Alert open={!!leaving} onClose={() => setLeaving(null)}>
          <AlertTitle>Check out {leaving?.visitorFullName}?</AlertTitle>
          <AlertDescription>
            {leaving && leaving.status !== 'completed' ? 'Nobody has marked their visit as finished yet. ' : ''}They’re recorded as having left now.
          </AlertDescription>
          <div className="mt-4">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Notes (optional)" aria-label="Notes" />
          </div>
          {checkOut.isError && (
              <Notice tone="error" className="mt-3">
                {(checkOut.error as Error).message}
              </Notice>
          )}
          <AlertActions>
            <Button plain onClick={() => setLeaving(null)}>
              Cancel
            </Button>
            <Button className="btn-primary" onClick={() => checkOut.mutate()} disabled={checkOut.isPending}>
              {checkOut.isPending ? 'Checking out…' : 'Check out'}
            </Button>
          </AlertActions>
        </Alert>
      </Panel>
  )
}


