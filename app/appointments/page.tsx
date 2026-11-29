'use client';

/**
 * Appointments (§18).
 *
 * ---------------------------------------------------------------------------
 * Not the Visitors screen, and not Meetings
 * ---------------------------------------------------------------------------
 *
 * An appointment reserves a **person's time**; a pre-visit clears entry to a **place**.
 * The Visitors and Security Gate screens answer the second question — who is expected at
 * the gate, who is inside — and they read the same `pre_visit_requests` rows this screen
 * does. Separate screens because they are separate jobs: a guard needs today's arrivals,
 * a receptionist needs next Thursday's diary.
 *
 * Meetings (§17) is a third thing again: a live video call. An appointment may have no
 * call at all, and usually does not.
 *
 * ---------------------------------------------------------------------------
 * Three tabs, by who is asking
 * ---------------------------------------------------------------------------
 *
 * | tab | answers | who sees it |
 * |---|---|---|
 * | Appointments | what am I part of | everyone |
 * | Diary | what does this provider's day look like | staff |
 * | Services | what can be booked, by whom, when | administrators |
 *
 * The split is by question rather than by role, which is why a provider finds their own
 * bookings under Appointments and their colleague's under Diary: the same data, but one is
 * "mine" and the other is "theirs", and conflating them made the old staff screens hard to
 * read.
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, format, isToday, isTomorrow } from 'date-fns';
import {
  CalendarClock,
  CalendarDays,
  Check,
  Clock,
  Plus,
  ShieldCheck,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import { ApplicationLayout } from '../components/application-layout';
import { Heading } from '../components/heading';
import { Button } from '../components/button';
import { Badge } from '../components/badge';
import { isAuthenticated, get } from '@/lib/api';
import { loadUserInfo, isAdministrator, UserInfo } from '@/lib/roles';
import { createLayoutUserInfo } from '@/lib/layout-utils';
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
} from '@/lib/appointments-api';
import BookAppointmentDialog from './components/BookAppointmentDialog';
import ServiceManager from './components/ServiceManager';

type Tab = 'mine' | 'diary' | 'services';

/**
 * Appointments are asked for on every mount and never read from the persisted cache.
 *
 * The same reasoning as §17.13's session lists: a restored time for an appointment that
 * has been moved is not stale data, it is wrong information that looks exactly as
 * authoritative as a fresh fetch — and somebody acts on it.
 */
const APPOINTMENT_QUERY = {
  refetchOnMount: 'always',
  staleTime: 0,
  refetchInterval: 60_000,
} as const;

function whenLabel(date: string, time: string): string {
  const at = new Date(`${date}T${time}`);
  if (isToday(at)) return `Today ${shortTime(time)}`;
  if (isTomorrow(at)) return `Tomorrow ${shortTime(time)}`;
  return `${format(at, 'EEE d MMM')} ${shortTime(time)}`;
}

export default function AppointmentsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [tab, setTab] = useState<Tab>('mine');
  const [includePast, setIncludePast] = useState(false);
  const [booking, setBooking] = useState(false);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.push('/login');
      return;
    }
    const info = loadUserInfo();
    if (!info) {
      router.push('/login');
      return;
    }
    setUserInfo(info);
  }, [router]);

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['appointments', 'mine', includePast],
    queryFn: () => listMyAppointments(includePast),
    enabled: !!userInfo,
    ...APPOINTMENT_QUERY,
  });

  // Attention first, then by time. "Awaiting confirmation" at the bottom of a long list is
  // a confirmation nobody gives.
  //
  // Above the `!userInfo` return, not below it. This sat after the early return and broke
  // the page outright: the first render has no `userInfo` yet and bailed before reaching
  // this hook, so React counted seventeen hooks; the render after `setUserInfo` reached it
  // and counted eighteen. "Rendered more hooks than during the previous render" — every
  // hook has to run on every render, so the early return goes last.
  const sorted = useMemo(() => {
    const copy = [...appointments];
    copy.sort((a, b) => {
      const attention = Number(appointmentNeedsAttention(b)) - Number(appointmentNeedsAttention(a));
      if (attention !== 0) return attention;
      return (
        `${a.scheduledDate}T${a.scheduledTimeStart}`.localeCompare(
          `${b.scheduledDate}T${b.scheduledTimeStart}`
        )
      );
    });
    return copy;
  }, [appointments]);

  if (!userInfo) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-sm text-zinc-500">Loading…</p>
      </div>
    );
  }

  const isPersonal = userInfo.accountType === 'Personal';
  const isAdmin = isAdministrator(userInfo.userRole);

  // Deliberately NOT read from `userInfo.organizationType`: that field holds the
  // organisation's *category* — `LimitedLiabilityCompany`, `EducationalInstitution` — and
  // not the polymorphic `business`/`institution` the appointment API wants. Sending it
  // earned `invalid input value for enum organization_type: "limited_liability_company"`
  // and refused every service an administrator tried to create.
  //
  // Staff send nothing: the server resolves their organisation from the token, which is
  // the only side that reliably knows. A personal account picks an organisation in the
  // dialog, and that list carries the correct kind.

  const upcoming = sorted.filter((a) => !isAppointmentOver(a));
  const finished = sorted.filter(isAppointmentOver);

  return (
    <ApplicationLayout
      userInfo={createLayoutUserInfo(userInfo)}
      onLogout={() => {
        localStorage.clear();
        router.push('/login');
      }}
    >
      <div className="mx-auto max-w-5xl px-4 py-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Heading>Appointments</Heading>
            <p className="mt-1 text-sm text-zinc-500">
              Time reserved with a person. Arrivals at the gate are under Visitors.
            </p>
          </div>

          <Button onClick={() => setBooking(true)}>
            <Plus className="size-4" /> {isPersonal ? 'Book' : 'Book somebody in'}
          </Button>
        </div>

        {!isPersonal && (
          <nav className="mb-5 flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
            <TabButton active={tab === 'mine'} onClick={() => setTab('mine')}>
              <CalendarClock className="size-4" /> Appointments
            </TabButton>
            <TabButton active={tab === 'diary'} onClick={() => setTab('diary')}>
              <CalendarDays className="size-4" /> Diary
            </TabButton>
            {isAdmin && (
              <TabButton active={tab === 'services'} onClick={() => setTab('services')}>
                <Sliders className="size-4" /> Services
              </TabButton>
            )}
          </nav>
        )}

        {tab === 'mine' && (
          <>
            {isLoading ? (
              <p className="py-8 text-center text-sm text-zinc-500">Loading…</p>
            ) : upcoming.length === 0 && (!includePast || finished.length === 0) ? (
              <EmptyState isPersonal={isPersonal} />
            ) : (
              <div className="space-y-6">
                {upcoming.length > 0 && (
                  <Section title="Coming up">
                    {upcoming.map((a) => (
                      <AppointmentRow key={a.id} appointment={a} onChanged={() => qc.invalidateQueries({ queryKey: ['appointments'] })} />
                    ))}
                  </Section>
                )}

                {includePast && finished.length > 0 && (
                  <Section title="Finished">
                    {finished.map((a) => (
                      <AppointmentRow key={a.id} appointment={a} onChanged={() => qc.invalidateQueries({ queryKey: ['appointments'] })} />
                    ))}
                  </Section>
                )}
              </div>
            )}

            <label className="mt-6 flex items-center gap-2 text-sm text-zinc-500">
              <input
                type="checkbox"
                checked={includePast}
                onChange={(e) => setIncludePast(e.target.checked)}
              />
              Show appointments that have finished
            </label>
          </>
        )}

        {tab === 'diary' && !isPersonal && (
          <DiaryTab currentUserId={userInfo.userId} />
        )}

        {tab === 'services' && isAdmin && (
          <ServiceManager currentUserId={userInfo.userId} />
        )}
      </div>

      <BookAppointmentDialog
        open={booking}
        onClose={() => setBooking(false)}
        bookingForSelf={isPersonal}
      />
    </ApplicationLayout>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? 'flex items-center gap-1.5 border-b-2 border-blue-600 px-3 py-2 text-sm font-medium text-blue-700 dark:text-blue-400'
          : 'flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
      }
    >
      {children}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        {title}
      </h2>
      <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {children}
      </ul>
    </section>
  );
}

/**
 * One appointment, with only the actions this viewer may take.
 *
 * `viewerIsVisitor` and `viewerCanManage` come from the server. Deciding here would mean
 * three clients each carrying the rules for who may confirm and who may move an
 * appointment, and three copies of a permission rule is two too many.
 */
function AppointmentRow({
  appointment,
  onChanged,
}: {
  appointment: Appointment;
  onChanged: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);

  const answer = useMutation({
    mutationFn: (which: 'confirm' | 'decline' | 'request_reschedule') =>
      respondToAppointment(appointment.id, which, note.trim() || undefined),
    onSuccess: (r) => {
      if (!r.success) return setError(r.message);
      setError(null);
      setAsking(false);
      setNote('');
      onChanged();
    },
    onError: (e: Error) => setError(e.message),
  });

  const drop = useMutation({
    mutationFn: () => cancelAppointment(appointment.id),
    onSuccess: (r) => (r.success ? onChanged() : setError(r.message)),
    onError: (e: Error) => setError(e.message),
  });

  const attention = appointmentNeedsAttention(appointment);
  const over = isAppointmentOver(appointment);

  return (
    <li className={attention ? 'bg-amber-50/60 px-3 py-3 dark:bg-amber-950/20' : 'px-3 py-3'}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-white">
            {appointment.serviceName ?? appointment.purposeOfVisit}
            {appointment.requiresSecurityClearance && (
              <span title="Needs clearance at the gate" className="inline-flex">
                <ShieldCheck className="size-3.5 text-amber-600" />
              </span>
            )}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            {whenLabel(appointment.scheduledDate, appointment.scheduledTimeStart)}
            {' · '}
            {appointment.durationMinutes} min
            {appointment.providerName && ` · with ${appointment.providerName}`}
            {!appointment.viewerIsVisitor && ` · for ${appointment.visitorName}`}
          </p>

          {appointment.rescheduleCount > 0 && appointment.previousScheduledTimeStart && (
            <p className="mt-0.5 text-xs text-zinc-400">
              Moved from{' '}
              {appointment.previousScheduledDate
                ? format(new Date(appointment.previousScheduledDate), 'd MMM')
                : ''}{' '}
              {shortTime(appointment.previousScheduledTimeStart)}
            </p>
          )}

          {appointment.visitorResponseNote && (
            <p className="mt-1 text-xs italic text-zinc-600 dark:text-zinc-400">
              “{appointment.visitorResponseNote}”
            </p>
          )}
        </div>

        <div className="shrink-0">
          <Badge
            color={
              over
                ? 'zinc'
                : attention
                  ? 'amber'
                  : appointment.status === 'confirmed'
                    ? 'green'
                    : 'blue'
            }
          >
            {appointmentStateLabel(appointment)}
          </Badge>
        </div>
      </div>

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

      {!over && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {/* Only the person booked may answer — a receptionist marking a patient
              confirmed is how a diary fills with appointments nobody agreed to attend. */}
          {appointment.viewerIsVisitor && appointment.visitorResponse === 'pending' && (
            <>
              <Button onClick={() => answer.mutate('confirm')} disabled={answer.isPending}>
                <Check className="size-4" /> Confirm
              </Button>
              <Button plain onClick={() => setAsking((v) => !v)}>
                <Clock className="size-4" /> Ask for another time
              </Button>
              <Button plain onClick={() => answer.mutate('decline')} disabled={answer.isPending}>
                <X className="size-4" /> Decline
              </Button>
            </>
          )}

          {appointment.viewerCanManage && (
            <Button plain onClick={() => drop.mutate()} disabled={drop.isPending}>
              Cancel
            </Button>
          )}
          {!appointment.viewerCanManage && appointment.viewerIsVisitor &&
            appointment.visitorResponse !== 'pending' && (
              <Button plain onClick={() => drop.mutate()} disabled={drop.isPending}>
                Cancel
              </Button>
            )}
        </div>
      )}

      {asking && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Could it be the morning?"
            className="flex-1 rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
          <Button
            onClick={() => answer.mutate('request_reschedule')}
            disabled={answer.isPending}
          >
            Send
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * One provider's day.
 *
 * A separate tab from "mine" because a receptionist asks it about somebody else — seeing a
 * colleague's day in order to fill it is the whole point. The server refuses it for anyone
 * outside the provider's organisation.
 */
function DiaryTab({ currentUserId }: { currentUserId: string }) {
  const [providerId, setProviderId] = useState(currentUserId);
  const [day, setDay] = useState(() => format(new Date(), 'yyyy-MM-dd'));

  const { data: staff = [] } = useQuery({
    queryKey: ['orgStaff'],
    queryFn: async () => {
      // Administrators only; a non-admin still gets their own diary below, because the
      // picker simply stays on themselves.
      try {
        const res = await get<{ staff: Array<{ id: string; first_name: string; last_name: string; is_active: boolean }> }>(
          '/auth/staff'
        );
        return (res.staff ?? []).filter((s) => s.is_active);
      } catch {
        return [];
      }
    },
  });

  const { data: schedule = [], isLoading } = useQuery({
    queryKey: ['providerSchedule', providerId, day],
    queryFn: () => listProviderSchedule(providerId, day, day),
    enabled: !!providerId,
    ...APPOINTMENT_QUERY,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {staff.length > 0 && (
          <select
            value={providerId}
            onChange={(e) => setProviderId(e.target.value)}
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          >
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.first_name} {s.last_name}
                {s.id === currentUserId ? ' (you)' : ''}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => setDay(format(addDays(new Date(day), -1), 'yyyy-MM-dd'))}
          className="rounded px-2 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          ←
        </button>
        <input
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="button"
          onClick={() => setDay(format(addDays(new Date(day), 1), 'yyyy-MM-dd'))}
          className="rounded px-2 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          →
        </button>
        <span className="text-sm text-zinc-500">
          {format(new Date(day), 'EEEE d MMMM')}
        </span>
      </div>

      {isLoading ? (
        <p className="py-8 text-center text-sm text-zinc-500">Loading…</p>
      ) : schedule.length === 0 ? (
        <p className="rounded-md border border-dashed border-zinc-300 px-3 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Nothing booked that day.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {schedule.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="w-14 shrink-0 text-sm font-medium tabular-nums text-zinc-900 dark:text-white">
                {shortTime(a.scheduledTimeStart)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-zinc-900 dark:text-white">
                  {a.visitorName}
                </p>
                <p className="truncate text-xs text-zinc-500">
                  {a.serviceName ?? a.purposeOfVisit} · {a.durationMinutes} min
                </p>
              </div>
              <Badge color={a.status === 'confirmed' ? 'green' : 'blue'}>
                {appointmentStateLabel(a)}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmptyState({ isPersonal }: { isPersonal: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-zinc-300 px-4 py-14 text-center dark:border-zinc-700">
      <Users className="size-8 text-zinc-400" />
      <p className="text-sm font-medium text-zinc-900 dark:text-white">
        No appointments coming up
      </p>
      <p className="max-w-sm text-xs text-zinc-500">
        {isPersonal
          ? 'When an organisation books you in it appears here, and you will get an email with the time.'
          : 'Book somebody in with the button above. Services and hours are set up under the Services tab.'}
      </p>
    </div>
  );
}
