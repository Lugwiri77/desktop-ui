'use client'

/**
 * Appointments (§18): time reserved with a person.
 *
 * Not Visitors (who may come through the gate, read from the same pre-visit rows) and not
 * Meetings (a live call). Three tabs, by the question asked:
 *
 *   Appointments  what am I part of                         everyone
 *   Diary         what does this provider's day look like    staff
 *   Services      what can be booked, by whom, when          administrators
 *
 * Appointments are fetched on every visit and never read from the saved cache: a restored
 * time for an appointment that has since moved looks just as true as a fresh one, and
 * somebody acts on it.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, format, isToday, isTomorrow, parseISO } from 'date-fns'
import { ArrowPathIcon, CalendarDaysIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, ShieldCheckIcon, XMarkIcon } from '@heroicons/react/16/solid'
import { get } from '@/lib/api'
import { isAdministrator } from '@/lib/roles'
import {
  Appointment,
  appointmentNeedsAttention,
  appointmentStateLabel,
  cancelAppointment,
  isAppointmentOver,
  listMyAppointments,
  listProviderSchedule,
  respondToAppointment,
  shortTime,
} from '@/lib/appointments-api'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, Tabs } from '../components/kastaem-kit'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../components/alert'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { Checkbox, CheckboxField } from '../components/checkbox'
import { Label } from '../components/fieldset'
import { Input } from '../components/input'
import { Select } from '../components/select'
import BookAppointmentDialog from './components/BookAppointmentDialog'
import ServiceManager from './components/ServiceManager'

type Tab = 'mine' | 'diary' | 'services'

const FRESH = { refetchOnMount: 'always', staleTime: 0, refetchInterval: 60_000 } as const

/** Dates arrive as `YYYY-MM-DD`; parseISO reads them as local days, not UTC midnight. */
function whenLabel(date: string, time: string): string {
  const at = parseISO(`${date}T${time}`)
  if (isToday(at)) return `Today ${shortTime(time)}`
  if (isTomorrow(at)) return `Tomorrow ${shortTime(time)}`
  return `${format(at, 'EEE d MMM')} ${shortTime(time)}`
}

export default function AppointmentsPage() {
  return (
      <DesktopPage>
        {(user) => (
            <Appointments userId={user.userId} isPersonal={user.accountType === 'Personal'} isAdmin={isAdministrator(user.userRole)} />
        )}
      </DesktopPage>
  )
}

function Appointments({ userId, isPersonal, isAdmin }: { userId: string; isPersonal: boolean; isAdmin: boolean }) {
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('mine')
  const [includePast, setIncludePast] = useState(false)
  const [booking, setBooking] = useState(false)

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['appointments', 'mine', includePast],
    queryFn: () => listMyAppointments(includePast),
    ...FRESH,
  })

  // Waiting on somebody first, then by time: "awaiting confirmation" at the bottom of a
  // long list is a confirmation nobody gives
  const sorted = useMemo(
      () =>
          [...appointments].sort((a, b) => {
            const attention = Number(appointmentNeedsAttention(b)) - Number(appointmentNeedsAttention(a))
            return attention || `${a.scheduledDate}T${a.scheduledTimeStart}`.localeCompare(`${b.scheduledDate}T${b.scheduledTimeStart}`)
          }),
      [appointments],
  )
  const upcoming = sorted.filter((a) => !isAppointmentOver(a))
  const finished = sorted.filter(isAppointmentOver)
  const attention = upcoming.filter(appointmentNeedsAttention).length

  const refresh = () => qc.invalidateQueries({ queryKey: ['appointments'] })

  const tabs = [
    { id: 'mine' as const, label: 'Appointments', count: attention },
    { id: 'diary' as const, label: 'Diary' },
    ...(isAdmin ? [{ id: 'services' as const, label: 'Services' }] : []),
  ]

  return (
      <div className="space-y-6">
        <PageHeader
            title="Appointments"
            description="Time booked with a person. People expected at the gate are under Visitors."
            actions={
              <Button className="btn-primary" onClick={() => setBooking(true)}>
                <PlusIcon className="size-4" />
                {isPersonal ? 'Book' : 'Book somebody in'}
              </Button>
            }
        />

        {!isPersonal && <Tabs tabs={tabs} value={tab} onChange={setTab} />}

        {tab === 'mine' && (
            <>
              {isLoading ? (
                  <Panel>
                    <LoadingRows rows={4} />
                  </Panel>
              ) : upcoming.length === 0 && (!includePast || finished.length === 0) ? (
                  <Panel>
                    <EmptyState
                        icon={CalendarDaysIcon}
                        title="No appointments coming up"
                        text={
                          isPersonal
                              ? 'When an organisation books you in, it shows here and you get an email with the time.'
                              : 'Book somebody in with the button above. Services and opening hours are set under Services.'
                        }
                    />
                  </Panel>
              ) : (
                  <div className="space-y-6">
                    {upcoming.length > 0 && (
                        <Panel title="Coming up">
                          <ul className="divide-y divide-line-soft">
                            {upcoming.map((a) => (
                                <AppointmentRow key={a.id} appointment={a} onChanged={refresh} />
                            ))}
                          </ul>
                        </Panel>
                    )}
                    {includePast && finished.length > 0 && (
                        <Panel title="Finished">
                          <ul className="divide-y divide-line-soft">
                            {finished.map((a) => (
                                <AppointmentRow key={a.id} appointment={a} onChanged={refresh} />
                            ))}
                          </ul>
                        </Panel>
                    )}
                  </div>
              )}

              <CheckboxField>
                <Checkbox color="blue" checked={includePast} onChange={setIncludePast} />
                <Label>Show finished appointments</Label>
              </CheckboxField>
            </>
        )}

        {tab === 'diary' && !isPersonal && <Diary currentUserId={userId} />}
        {tab === 'services' && isAdmin && <ServiceManager currentUserId={userId} />}

        <BookAppointmentDialog open={booking} onClose={() => setBooking(false)} bookingForSelf={isPersonal} />
      </div>
  )
}

/**
 * One appointment, with only the actions this viewer may take. `viewerIsVisitor` and
 * `viewerCanManage` come from the server, so the rules live in one place.
 */
function AppointmentRow({ appointment: a, onChanged }: { appointment: Appointment; onChanged: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const answer = useMutation({
    mutationFn: (which: 'confirm' | 'decline' | 'request_reschedule') => respondToAppointment(a.id, which, note.trim() || undefined),
    onSuccess: (r) => {
      if (!r.success) return setError(r.message)
      setError(null)
      setAsking(false)
      setNote('')
      onChanged()
    },
    onError: (e: Error) => setError(e.message),
  })

  const drop = useMutation({
    mutationFn: () => cancelAppointment(a.id),
    onSuccess: (r) => {
      setCancelling(false)
      if (r.success) onChanged()
      else setError(r.message)
    },
    onError: (e: Error) => {
      setCancelling(false)
      setError(e.message)
    },
  })

  const attention = appointmentNeedsAttention(a)
  const over = isAppointmentOver(a)
  // Only the person booked may answer: a receptionist confirming on a patient's behalf is
  // how a diary fills with appointments nobody agreed to
  const canAnswer = a.viewerIsVisitor && a.visitorResponse === 'pending'
  const canCancel = a.viewerCanManage || (a.viewerIsVisitor && a.visitorResponse !== 'pending')

  return (
      <li className={attention ? '-mx-6 bg-accent-soft/60 px-6 py-4' : 'py-4'}>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-medium text-ink">
              {a.serviceName ?? a.purposeOfVisit}
              {a.requiresSecurityClearance && (
                  <span title="Needs clearance at the gate" className="inline-flex text-accent-text">
                <ShieldCheckIcon className="size-4" />
              </span>
              )}
            </p>
            <p className="mt-0.5 text-sm text-ink-muted">
              {whenLabel(a.scheduledDate, a.scheduledTimeStart)} · {a.durationMinutes} min
              {a.providerName && ` · with ${a.providerName}`}
              {!a.viewerIsVisitor && ` · for ${a.visitorName}`}
            </p>
            {a.rescheduleCount > 0 && a.previousScheduledTimeStart && (
                <p className="mt-0.5 text-xs text-ink-faint">
                  Moved from {a.previousScheduledDate ? format(parseISO(a.previousScheduledDate), 'd MMM') : ''} {shortTime(a.previousScheduledTimeStart)}
                </p>
            )}
            {a.visitorResponseNote && <p className="mt-1 text-sm text-ink-muted italic">“{a.visitorResponseNote}”</p>}
          </div>
          <Badge color={over ? 'zinc' : attention ? 'amber' : a.status === 'confirmed' ? 'green' : 'blue'}>{appointmentStateLabel(a)}</Badge>
        </div>

        {error && (
            <Notice tone="error" className="mt-3" onDismiss={() => setError(null)}>
              {error}
            </Notice>
        )}

        {!over && (canAnswer || canCancel) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {canAnswer && (
                  <>
                    <Button className="btn-primary" onClick={() => answer.mutate('confirm')} disabled={answer.isPending}>
                      <CheckIcon className="size-4" />
                      Confirm
                    </Button>
                    <Button outline onClick={() => setAsking((v) => !v)}>
                      <ArrowPathIcon className="size-4" />
                      Ask for another time
                    </Button>
                    <Button plain onClick={() => answer.mutate('decline')} disabled={answer.isPending}>
                      <XMarkIcon className="size-4" />
                      Decline
                    </Button>
                  </>
              )}
              {canCancel && (
                  <Button plain onClick={() => setCancelling(true)}>
                    Cancel appointment
                  </Button>
              )}
            </div>
        )}

        {asking && (
            <form
                className="mt-3 flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  answer.mutate('request_reschedule')
                }}
            >
              <div className="min-w-60 flex-1">
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Could it be in the morning?" aria-label="When would suit you" />
              </div>
              <Button type="submit" className="btn-primary" disabled={answer.isPending}>
                Send
              </Button>
            </form>
        )}

        <Alert open={cancelling} onClose={() => setCancelling(false)}>
          <AlertTitle>Cancel this appointment?</AlertTitle>
          <AlertDescription>
            {a.serviceName ?? a.purposeOfVisit}, {whenLabel(a.scheduledDate, a.scheduledTimeStart)}. The other side is told.
          </AlertDescription>
          <AlertActions>
            <Button plain onClick={() => setCancelling(false)}>
              Keep it
            </Button>
            <Button className="btn-danger" onClick={() => drop.mutate()} disabled={drop.isPending}>
              {drop.isPending ? 'Cancelling…' : 'Cancel it'}
            </Button>
          </AlertActions>
        </Alert>
      </li>
  )
}

/**
 * One provider's day. A receptionist reads a colleague's day in order to fill it; the
 * server refuses it for anyone outside the provider's organisation.
 */
function Diary({ currentUserId }: { currentUserId: string }) {
  const [providerId, setProviderId] = useState(currentUserId)
  const [day, setDay] = useState(() => format(new Date(), 'yyyy-MM-dd'))

  // Administrators can list staff; anyone else stays on their own diary
  const { data: staff = [] } = useQuery({
    queryKey: ['orgStaff'],
    queryFn: async () => {
      try {
        const res = await get<{ staff: { id: string; first_name: string; last_name: string; is_active: boolean }[] }>('/auth/staff')
        return (res.staff ?? []).filter((s) => s.is_active)
      } catch {
        return []
      }
    },
  })

  const { data: schedule = [], isLoading } = useQuery({
    queryKey: ['providerSchedule', providerId, day],
    queryFn: () => listProviderSchedule(providerId, day, day),
    ...FRESH,
  })

  const move = (by: number) => setDay(format(addDays(parseISO(day), by), 'yyyy-MM-dd'))

  return (
      <Panel
          title={format(parseISO(day), 'EEEE d MMMM')}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {staff.length > 0 && (
                  <Select value={providerId} onChange={(e) => setProviderId(e.target.value)} aria-label="Whose diary">
                    {staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.first_name} {s.last_name}
                          {s.id === currentUserId ? ' (you)' : ''}
                        </option>
                    ))}
                  </Select>
              )}
              <Button plain onClick={() => move(-1)} aria-label="Previous day">
                <ChevronLeftIcon className="size-4" />
              </Button>
              <Input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />
              <Button plain onClick={() => move(1)} aria-label="Next day">
                <ChevronRightIcon className="size-4" />
              </Button>
            </div>
          }
      >
        {isLoading ? (
            <LoadingRows rows={3} />
        ) : schedule.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-faint">Nothing booked that day.</p>
        ) : (
            <ul className="divide-y divide-line-soft">
              {schedule.map((a) => (
                  <li key={a.id} className="flex items-center gap-4 py-3">
                    <span className="w-16 shrink-0 font-medium text-primary tabular-nums">{shortTime(a.scheduledTimeStart)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-ink">{a.visitorName}</p>
                      <p className="truncate text-xs text-ink-faint">
                        {a.serviceName ?? a.purposeOfVisit} · {a.durationMinutes} min
                      </p>
                    </div>
                    <Badge color={a.status === 'confirmed' ? 'green' : 'blue'}>{appointmentStateLabel(a)}</Badge>
                  </li>
              ))}
            </ul>
        )}
      </Panel>
  )
}



